// Settings > Groups: split the guests into named groups (bus groups, a boat, "Queen Victoria" and "Henry
// VI" for a guided tour...). A "split" is one such division; a guest is in ONE group of a split, and can be
// in a group of several splits at once. Not a roll call: just lists, with printable exports (exports.js).
//
// Every change goes through the one change function (changes.js), so it is in the Journal and Undo works.

import { h } from '../dom.js';
import { applyChange } from '../changes.js';
import { openSheet, closeSheet, showToast } from '../ui.js';
import { displayNames, alphabetical, capacityInfo, plural, joinNames, autoSplitPlan, GROUP_COLORS, colorOf, RESERVED_KINDS, tourSplitPlan, tourSplitState, bookedOnActivity, slotLabel } from '../rules.js';
import { pageHead , guestsSwitch } from './chrome.js';
import { undoButton } from './undo.js';
import { choiceRow, notice } from './move.js';
import { pickGuests } from './guestPicker.js';
import { GROUPS_UNDO_SCOPE } from '../journal.js';
import { openColourChange } from './colourQuick.js';
import { staleWarning } from './staleColours.js';
import { exportGroupsPdf, exportGroupsOverviewPdf, exportGroupsXlsx, exportGroupCards } from '../export.js';
import { putIn } from '../put.js';
import { contactsForTour } from '../contacts.js';

// A labelled field for the sheets: the label above (always readable), the input, then a hint below that wraps (a placeholder
// gets cut off on a phone, so nothing important is written as a placeholder).
const field = (label, input, hint) => h('div', { class: 'form-field' }, h('label', { class: 'form-label' }, label, input), hint ? h('div', { class: 'form-hint' }, hint) : null);

let saving = false;
// Saves one change; closes the sheet and redraws on success, shows the reason on failure.
async function save(ctx, trip, change, done) {
  if (saving) return null;
  saving = true;
  const result = await applyChange(ctx, trip.id, change);
  saving = false;
  if (result.ok) { closeSheet(); ctx.refresh(); if (done) showToast(done); return result; }
  showToast(result.error, true);
  return null;
}

const activeGuests = (trip) => trip.guests.filter((g) => !g.leftAt);
const membersOf = (trip, split, groupId) => activeGuests(trip).filter((g) => split.assignments[g.id] === groupId);

export function groupsSettingsPage(ctx, trip, splitId) {
  // "for-<tour id>": opened from a tour's card ("Colour groups"): the tour's split if it has one, else the list with the creation sheet open.
  if (splitId?.startsWith('for-')) {
    const activityId = splitId.slice(4);
    const existing = (trip.splits ?? []).find((s) => s.activityId === activityId);
    if (existing) return splitPage(ctx, trip, existing);
    setTimeout(() => newTourSplitSheet(ctx, trip, activityId), 0);
    return listPage(ctx, trip);
  }
  const split = splitId ? (trip.splits ?? []).find((s) => s.id === splitId) : null;
  return split ? splitPage(ctx, trip, split) : listPage(ctx, trip);
}

// ---------- Colour groups of a tour (v0.134.0) ----------
// A small square of a group's colour (with the colour's name for screen readers).
export function swatch(group, size = 18) {
  const color = colorOf(group.color);
  return color ? h('span', { class: 'swatch', style: `width:${size}px;height:${size}px;background:${color.hex}`, role: 'img', 'aria-label': color.name }) : null;
}
const tourOf = (trip, split) => trip.activities.find((a) => a.id === split.activityId) ?? null;
const tourLabel = (trip, activity) => { const slot = trip.slots.find((x) => x.id === activity.slotId); return `${slot ? `${slotLabel(trip, slot)} · ` : ''}${activity.name}`; };

// Choose the tour, how many groups, the most people per group, and whether one group is kept for the Easy Walkers. The groups get colours in order
// (Red, Blue, Green...), and the guests booked on the tour are spread at once (families together, travel-together groups whole when there is room).
function newTourSplitSheet(ctx, trip, activityId = null) {
  const taken = new Set((trip.splits ?? []).map((x) => x.activityId).filter(Boolean));
  const tours = trip.activities.filter((a) => !a.cancelled && !taken.has(a.id))
    .map((a) => ({ a, slot: trip.slots.find((x) => x.id === a.slotId) })).filter((t) => t.slot)
    .sort((x, y) => x.slot.date.localeCompare(y.slot.date) || x.slot.half.localeCompare(y.slot.half) || x.a.name.localeCompare(y.a.name));
  if (tours.length === 0) { openSheet({ eyebrow: 'Groups', title: 'Colour groups', body: [h('p', { class: 'empty' }, 'Every tour already has its colour groups.')], cancelLabel: 'Close' }); return; }
  const tourSelect = h('select', { class: 'text-input', 'aria-label': 'Tour' }, tours.map(({ a }) => h('option', { value: a.id, selected: a.id === activityId ? '' : null }, `${tourLabel(trip, a)} (${bookedOnActivity(trip, a.id).length})`)));
  const countSelect = h('select', { class: 'text-input', 'aria-label': 'Number of groups' }, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: String(n) }, n === 1 ? '1 group: the whole tour in one colour' : `${n} groups`)));
  const sizeInput = h('input', { class: 'text-input', type: 'number', min: '1', max: '500', inputmode: 'numeric', placeholder: 'No limit', 'aria-label': 'Most people per group' });
  const easy = h('input', { type: 'checkbox', 'aria-label': 'Keep a group for the Easy Walkers' });
  const easyMode = h('select', { class: 'text-input', 'aria-label': 'Who goes in the Easy Walker group', disabled: '' }, Object.entries(RESERVED_KINDS).map(([k, label]) => h('option', { value: k }, label)));
  easy.addEventListener('change', () => { easyMode.disabled = !easy.checked; preview(); });
  const previewBox = h('div', { class: 'swatch-row' });
  function groupsWanted() {
    const n = Number(countSelect.value);
    const size = sizeInput.value === '' ? null : Number(sizeInput.value);
    return Array.from({ length: n }, (_, i) => {
      const color = GROUP_COLORS[i % GROUP_COLORS.length];
      const kept = easy.checked && i === n - 1;
      return { name: kept ? `Easy Walkers (${color.name})` : color.name, color: color.key, capacity: size, ...(kept ? { reserved: easyMode.value } : {}) };
    });
  }
  function preview() {
    const booked = bookedOnActivity(trip, tourSelect.value).length;
    const n = Number(countSelect.value);
    if (!sizeInput.value && n > 1) sizeInput.placeholder = `For example ${Math.ceil(booked / n)}`;
    putIn(previewBox, ...groupsWanted().map((g) => h('span', { class: 'swatch-label' }, swatch(g), g.name)), h('span', { class: 'muted' }, ` · ${plural(booked, 'guest')} booked`));
  }
  for (const el of [tourSelect, countSelect, sizeInput]) el.addEventListener('input', preview);
  preview();
  const create = async () => {
    const activity = trip.activities.find((a) => a.id === tourSelect.value);
    const result = await save(ctx, trip, { type: 'add-split', name: activity.name, details: tourLabel(trip, activity), activityId: activity.id, groups: groupsWanted() });
    if (!result) return;
    const fresh = ctx.trip(trip.id); const split = fresh.splits.find((x) => x.id === result.splitId);
    const { plan, warnings } = tourSplitPlan(fresh, split, bookedOnActivity(fresh, activity.id).map((g) => g.id));
    if (plan.length) await save(ctx, fresh, { type: 'assign-guests', splitId: split.id, assignments: plan }, warnings[0] ?? 'Guests spread over the colours');
    ctx.go(`#/trip/${trip.id}/settings/groups/${result.splitId}`);
  };
  openSheet({
    eyebrow: 'Groups', title: 'Colour groups for a tour',
    subtitle: 'The guests booked on the tour are spread over the colours: families stay together, groups travelling together too when there is room. You can move people afterwards.',
    body: [
      field('Tour', tourSelect),
      field('How many groups', countSelect),
      field('Most people per group (optional)', sizeInput, 'Over the size is flagged in red, never refused.'),
      h('label', { class: 'tick-row' }, easy, h('span', {}, 'Keep the last group for the Easy Walkers')), easyMode,
      previewBox,
    ],
    footer: h('button', { class: 'btn', type: 'button', onclick: create }, 'Create and spread the guests'),
  });
}

// ---------- The list of splits ----------

function listPage(ctx, trip) {
  const rows = (trip.splits ?? []).map((split) => {
    const placed = activeGuests(trip).filter((g) => split.assignments[g.id] !== undefined).length;
    const tour = split.activityId ? tourOf(trip, split) : null;
    const state = tour ? tourSplitState(trip, split) : null;
    const sub = tour
      ? `${tourLabel(trip, tour)} · ${state.booked.length - state.unplaced.length} of ${state.booked.length} placed${state.stale.length ? ` · ${state.stale.length} changed tour` : ''}`
      : `${plural(split.groups.length, 'group')} · ${placed} of ${activeGuests(trip).length} guests placed`;
    return h('li', {},
      h('button', { class: 'row', type: 'button', onclick: () => ctx.go(`#/trip/${trip.id}/settings/groups/${split.id}`) },
        h('div', { class: 'row-main' },
          h('div', { class: 'row-title' }, split.name, ' ', ...split.groups.map((g) => swatch(g, 12))),
          h('div', { class: `row-sub${state && (state.unplaced.length || state.stale.length) ? ' row-sub--warn' : ''}` }, sub)),
        h('span', { class: 'row-chev', 'aria-hidden': 'true' }, '›')));
  });
  return h('div', {},
    pageHead({
      back: { href: `#/trip/${trip.id}/settings/guests`, label: 'Guests' },
      eyebrow: 'Groups', title: 'Groups', subtitle: 'Split the guests into named groups: buses, a boat, a guided tour.',
      action: undoButton(ctx, trip, { scope: GROUPS_UNDO_SCOPE }),
    }),
    guestsSwitch(trip, 'groups'),
    h('button', { class: 'btn', type: 'button', disabled: Boolean(trip.archivedAt), onclick: () => newTourSplitSheet(ctx, trip) }, '+ Colour groups for a tour'),
    h('button', { class: 'btn btn--plain', type: 'button', disabled: Boolean(trip.archivedAt), onclick: () => newSplitSheet(ctx, trip) }, '+ Other split (buses, a boat...)'),
    rows.length === 0 ? h('p', { class: 'empty' }, 'No split yet.') : h('ul', { class: 'list' }, rows));
}

function newSplitSheet(ctx, trip) {
  const name = h('input', { class: 'text-input', type: 'text', maxlength: '60', 'aria-label': 'Name of the split' });
  const details = h('input', { class: 'text-input', type: 'text', maxlength: '200', 'aria-label': 'Details' });
  // The group names sit one under the other (Bus 1, Bus 2, Bus 3 to start with); "+ Add a group" adds a line, the cross removes one (owner's request).
  const rows = h('div', { class: 'group-name-rows' });
  const names = () => [...rows.querySelectorAll('input')].map((i) => i.value.trim()).filter((n) => n !== '');
  const addRow = (value) => {
    const input = h('input', { class: 'text-input', type: 'text', maxlength: '60', value, 'aria-label': 'Group name' });
    const row = h('div', { class: 'group-edit-row' }, input,
      h('button', { class: 'btn btn--small btn--plain', type: 'button', 'aria-label': 'Remove this group', onclick: () => row.remove() }, '✕'));
    rows.append(row);
    return input;
  };
  ['Bus 1', 'Bus 2', 'Bus 3'].forEach(addRow);
  const create = async (spread) => {
    const list = names().map((n) => ({ name: n, capacity: null }));
    const result = await save(ctx, trip, { type: 'add-split', name: name.value, details: details.value, groups: list });
    if (!result) return;
    if (spread) {
      // "Auto-create": the guests are spread over the new groups straight away, as many as there are groups.
      const fresh = ctx.trip(trip.id); const split = fresh.splits.find((x) => x.id === result.splitId);
      const everyone = activeGuests(fresh).map((g) => g.id);
      await save(ctx, fresh, { type: 'assign-guests', splitId: split.id, assignments: autoSplitPlan(fresh, split, everyone) }, 'Guests spread over the groups');
    }
    ctx.go(`#/trip/${trip.id}/settings/groups/${result.splitId}`);
  };
  openSheet({
    eyebrow: 'Groups', title: 'New split',
    subtitle: 'You can rename, add and remove groups afterwards.',
    body: [
      field('Name', name, 'For example: Nile transfer'),
      field('Details printed on cards (optional)', details, 'For example: Depart 07:30, hotel lobby'),
      h('div', { class: 'form-label' }, 'Groups'), rows,
      h('button', { class: 'btn btn--plain', type: 'button', onclick: () => addRow(`Bus ${rows.children.length + 1}`).select() }, '+ Add a group'),
    ],
    footer: [
      h('button', { class: 'btn', type: 'button', onclick: () => create(true) }, 'Create and spread the guests over the groups'),
      h('button', { class: 'btn btn--plain', type: 'button', onclick: () => create(false) }, 'Create empty groups'),
    ],
  });
}

// ---------- One split ----------

function splitPage(ctx, trip, split) {
  const names = displayNames(trip.guests);
  const locked = Boolean(trip.archivedAt);
  const tour = split.activityId ? tourOf(trip, split) : null;
  const state = tour ? tourSplitState(trip, split) : null;
  // A tour's split only concerns the guests booked on that tour.
  const unplaced = state ? state.unplaced : activeGuests(trip).filter((g) => split.assignments[g.id] === undefined);

  const groupCards = split.groups.map((group) => {
    const members = membersOf(trip, split, group.id);
    const info = group.capacity === null ? null : capacityInfo(members.length, group.capacity);
    return h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('div', { class: 'act-name' }, swatch(group, 20), ' ', group.name, group.reserved ? h('span', { class: 'ew-tag' }, group.reserved === 'easy' ? 'Easy Walkers' : 'Easy Walkers + family') : null),
        h('div', { class: `count${info?.tone === 'bad' ? ' count--bad' : ''}` }, info ? info.text : String(members.length))),
      h('div', { class: 'chips' }, [...members].sort(alphabetical(names)).map((g) => h('button', {
        class: 'chip', type: 'button', disabled: locked, onclick: () => moveGuestSheet(ctx, trip, split, g),
      }, names.get(g.id)))),
      split.activityId ? guideLine(ctx, trip, split, group) : null,
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: locked, onclick: () => addPeopleSheet(ctx, trip, split, group) }, '+ Add people')));
  });

  const unplacedCard = unplaced.length === 0
    ? h('p', { class: 'muted count-line' }, 'Everybody is in a group.')
    : h('div', { class: 'card card--warn' },
        h('div', { class: 'card-row' }, h('div', { class: 'act-name' }, 'Not in a group yet'), h('div', { class: 'count count--bad' }, String(unplaced.length))),
        h('div', { class: 'chips' }, [...unplaced].sort(alphabetical(names)).map((g) => h('button', {
          class: 'chip', type: 'button', disabled: locked, onclick: () => moveGuestSheet(ctx, trip, split, g),
        }, names.get(g.id)))));
  // Guests who are in a colour but changed tour since: their ticket no longer shows this tour. Shown at the TOP of the page (owner's report of
  // 5 Nov 2026), with a way to free their places and re-split at once.
  const staleCard = state ? staleWarning(ctx, trip, split) : null;

  return h('div', {},
    pageHead({
      back: { href: `#/trip/${trip.id}/settings/groups`, label: 'Groups' },
      eyebrow: tour ? 'Colour groups' : 'Split', title: split.name, subtitle: tour ? `${tourLabel(trip, tour)} · ${plural(state.booked.length, 'guest')} booked` : (split.details || undefined),
      action: undoButton(ctx, trip, { scope: GROUPS_UNDO_SCOPE }),
    }),
    // A tour's colours: prepared as a draft, validated by the person in charge, shown to guests 30 minutes before departure (owner, 2 Nov 2026).
    tour ? h('div', { class: `card ${split.validatedAt ? 'card--soft' : 'card--warn'} state-card` },
      h('div', { class: 'act-name' }, split.validatedAt ? 'Validated' : 'Draft: guests do not see their colour yet'),
      h('div', { class: 'muted' }, split.validatedAt
        ? `By ${split.validatedBy ?? 'the team'}, ${new Date(split.validatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Guests see their colour 30 minutes before departure, with a notification. A change made now reaches their card at once.`
        : 'Check the colours, then validate: each guest sees their colour 30 minutes before departure, with a notification.'),
      h('div', { class: 'card-actions' },
        h('button', { class: `btn btn--small${split.validatedAt ? ' btn--plain' : ''}`, type: 'button', disabled: locked,
          onclick: () => save(ctx, trip, { type: 'set-split-state', splitId: split.id, validated: !split.validatedAt }, split.validatedAt ? 'Back to draft: guests no longer see their colour' : 'Validated: guests see their colour 30 minutes before departure') },
          split.validatedAt ? 'Back to draft' : (unplaced.length ? `Validate (${unplaced.length} without a colour)` : 'Validate the colours')),
        h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: locked, onclick: () => openColourChange(ctx, trip, split) }, 'Change a guest\'s colour'))) : null,
    staleCard,
    h('div', { class: 'card-actions' },
      h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: locked, onclick: () => editSplitSheet(ctx, trip, split) }, 'Edit'),
      h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: locked, onclick: () => autoSplitSheet(ctx, trip, split) }, 'Auto-split'),
      // The reception list, one tap away at the top (owner's report of 5 Nov 2026: it was hard to find at the bottom).
      tour ? h('button', { class: 'btn btn--small btn--plain', type: 'button', onclick: () => runExport(() => exportGroupsOverviewPdf(ctx, trip, split)) }, 'Reception list (PDF)') : null),
    ...groupCards, unplacedCard,
    h('h2', { class: 'section-title' }, 'Print or share'),
    exportButton(ctx, trip, split, tour ? 'Reception list: every colour on one page (PDF)' : 'Overview: all groups on one page (PDF)', exportGroupsOverviewPdf, true),
    exportButton(ctx, trip, split, 'Checklists: one page per group, with tick boxes (PDF)', exportGroupsPdf),
    exportButton(ctx, trip, split, 'Excel list, to edit', exportGroupsXlsx),
    exportButton(ctx, trip, split, 'Cards with each group\'s name (PDF)', exportGroupCards),
    h('button', { class: 'btn btn--plain btn--small', type: 'button', style: 'margin-top: 16px;', disabled: locked, onclick: () => deleteSplitSheet(ctx, trip, split) }, 'Delete this split'));
}

// Tick people to add to a group. Only guests not yet in any group of this split are offered.
function addPeopleSheet(ctx, trip, split, group) {
  const candidates = split.activityId ? tourSplitState(trip, split).unplaced : activeGuests(trip).filter((g) => split.assignments[g.id] === undefined);
  const used = membersOf(trip, split, group.id).length;
  pickGuests(trip, {
    candidates, mates: (guest) => candidates.filter((c) => c.partyId === guest.partyId && c.id !== guest.id),
    eyebrow: split.name, title: group.name, subtitle: 'Pick who goes in this group',
    ceiling: group.capacity, baseUsed: used, overText: 'Over the size of this group (allowed, just flagged).',
    emptyText: 'Everybody is already in a group.',
    onConfirm: (guestIds) => save(ctx, trip, { type: 'assign-guests', splitId: split.id, assignments: guestIds.map((guestId) => ({ guestId, groupId: group.id })) }, `${plural(guestIds.length, 'guest')} added to ${group.name}`),
  });
}

// One tap builds the file, keeps it in the Exports archive, and opens the share sheet. `busy` stops a
// second tap from starting a second file while the first is still being built.
let exporting = false;
async function runExport(build) {
  if (exporting) return;
  exporting = true;
  try { await build(); } finally { exporting = false; }
}
function exportButton(ctx, trip, split, label, run, primary = false) {
  return h('button', { class: `btn${primary ? '' : ' btn--plain'}`, type: 'button', onclick: () => runExport(() => run(ctx, trip, split)) }, label);
}


// Tap a guest: move them to another group, or take them out of the split. Their travel party comes along (owner's request,
// 1 Oct 2026), unless the owner unticks the box for this one move.
function moveGuestSheet(ctx, trip, split, guest) {
  const names = displayNames(trip.guests);
  const current = split.assignments[guest.id] ?? null;
  const mates = activeGuests(trip).filter((g) => g.partyId === guest.partyId && g.id !== guest.id);
  const together = h('input', { type: 'checkbox', checked: true, 'aria-label': 'Include their travel party' });
  const who = () => (together.checked ? [guest, ...mates] : [guest]);
  const whoText = () => (together.checked && mates.length > 0 ? `${names.get(guest.id)} and their travel party` : names.get(guest.id));
  const assign = (groupId, doneText) => save(ctx, trip, { type: 'assign-guests', splitId: split.id, assignments: who().map((g) => ({ guestId: g.id, groupId })) }, doneText);
  const rows = split.groups.map((group) => choiceRow({
    title: `${colorOf(group.color) && !group.name.includes(colorOf(group.color).name) ? `${colorOf(group.color).name} · ` : ''}${group.name}`, current: group.id === current,
    side: group.capacity === null ? String(membersOf(trip, split, group.id).length) : capacityInfo(membersOf(trip, split, group.id).length, group.capacity).text,
    onclick: () => assign(group.id, `${whoText()} moved to ${group.name}`),
  }));
  if (current !== null || mates.some((m) => split.assignments[m.id] !== undefined)) {
    rows.push(choiceRow({
      title: 'Take out of every group', detail: 'Listed as not in a group',
      onclick: () => assign(null, `${whoText()} taken out`),
    }));
  }
  const body = mates.length === 0 ? rows : [
    h('label', { class: 'tick-row' }, together, h('span', {}, `Include their travel party (${joinNames([...mates].sort(alphabetical(names)).map((m) => names.get(m.id)))})`)),
    ...rows,
  ];
  openSheet({ eyebrow: split.name, title: `Where does ${names.get(guest.id)} go?`, body, cancelLabel: 'Cancel' });
}

// Rename the split, change its details line, rename / resize / add / remove groups.
function editSplitSheet(ctx, trip, split) {
  const name = h('input', { class: 'text-input', type: 'text', maxlength: '60', value: split.name, 'aria-label': 'Name of the split' });
  const details = h('input', { class: 'text-input', type: 'text', maxlength: '200', value: split.details ?? '', 'aria-label': 'Details' });
  const rows = split.groups.map((g) => ({ id: g.id, name: g.name, capacity: g.capacity, color: g.color ?? null, reserved: g.reserved ?? null }));
  const list = h('div', {});
  const colourPicker = (row, i) => h('select', { class: 'text-input group-color-input', 'aria-label': `Group ${i + 1} colour`, onchange: (e) => { row.color = e.target.value || null; } },
    h('option', { value: '' }, 'No colour'), GROUP_COLORS.map((c) => h('option', { value: c.key, selected: c.key === row.color ? '' : null }, c.name)));
  const keptPicker = (row, i) => h('select', { class: 'text-input', 'aria-label': `Group ${i + 1}: who goes in it`, onchange: (e) => { row.reserved = e.target.value || null; } },
    h('option', { value: '' }, 'Everyone'), Object.entries(RESERVED_KINDS).map(([k, label]) => h('option', { value: k, selected: k === row.reserved ? '' : null }, label)));
  const draw = () => {
    putIn(list, ...rows.map((row, i) => h('div', { class: 'group-edit-block' }, h('div', { class: 'group-edit-row' },
      h('input', { class: 'text-input', type: 'text', maxlength: '40', value: row.name, placeholder: 'Name', 'aria-label': `Group ${i + 1} name`, oninput: (e) => { row.name = e.target.value; } }),
      h('input', { class: 'text-input group-size-input', type: 'number', min: '1', max: '500', inputmode: 'numeric', value: row.capacity ?? '', placeholder: 'Size', 'aria-label': `Group ${i + 1} size`, oninput: (e) => { row.capacity = e.target.value === '' ? null : Number(e.target.value); } }),
      h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: rows.length === 1, 'aria-label': `Remove group ${i + 1}`, onclick: () => { rows.splice(i, 1); draw(); } }, '×')),
      split.activityId ? h('div', { class: 'group-edit-row' }, colourPicker(row, i), keptPicker(row, i)) : null)));
  };
  draw();
  openSheet({
    eyebrow: 'Groups', title: 'Edit split',
    subtitle: 'Removing a group takes its people out of it. Size is optional (a bus\'s seats).',
    body: [
      field('Name', name),
      field('Details printed on cards (optional)', details, 'For example: Depart 07:30, hotel lobby'),
      h('div', { class: 'form-label' }, 'Groups'),
      h('div', { class: 'form-hint' }, 'Name of each group, and its size (optional: a bus\'s seats).'),
      list,
      h('button', { class: 'btn btn--plain btn--small', type: 'button', onclick: () => { rows.push({ id: null, name: '', capacity: null, color: split.activityId ? GROUP_COLORS[rows.length % GROUP_COLORS.length].key : null, reserved: null }); draw(); } }, '+ Add a group'),
    ],
    footer: h('button', {
      class: 'btn', type: 'button',
      onclick: () => save(ctx, trip, { type: 'edit-split', splitId: split.id, name: name.value, details: details.value, groups: rows }, 'Split updated'),
    }, 'Save'),
  });
}

// Spreads people over the groups, keeping travel parties together (rules.js's autoSplitPlan).
function autoSplitSheet(ctx, trip, split) {
  const state = split.activityId ? tourSplitState(trip, split) : null;
  const unplaced = state ? state.unplaced : activeGuests(trip).filter((g) => split.assignments[g.id] === undefined);
  const everyone = state ? state.booked : activeGuests(trip);
  const run = (guests, from) => {
    if (!state) return save(ctx, trip, { type: 'assign-guests', splitId: split.id, assignments: autoSplitPlan(trip, from, guests.map((g) => g.id)) }, 'Guests spread over the groups');
    // A tour: Easy Walkers to their group, travel-together groups whole when there is room; anyone who changed tour is taken out at the same time.
    const { plan, warnings } = tourSplitPlan(trip, from, guests.map((g) => g.id));
    const out = state.stale.map((g) => ({ guestId: g.id, groupId: null }));
    return save(ctx, trip, { type: 'assign-guests', splitId: split.id, assignments: [...plan, ...out] }, warnings[0] ?? 'Guests spread over the colours');
  };
  openSheet({
    eyebrow: split.name, title: 'Auto-split',
    subtitle: state
      ? `Spreads the ${plural(state.booked.length, 'guest')} booked over ${plural(split.groups.length, 'colour')}: families together, groups travelling together whole when there is room, Easy Walkers to their group. One Undo takes it all back.`
      : `Spreads people evenly over ${plural(split.groups.length, 'group')}, keeping each travel party together. One Undo takes it all back.`,
    body: [
      notice(unplaced.length === 0 ? 'Everybody is already in a group.' : `${plural(unplaced.length, 'guest')} not in a group yet.`),
      h('button', { class: 'btn', type: 'button', disabled: unplaced.length === 0, onclick: () => run(unplaced, split) }, 'Place the people not in a group'),
      h('button', { class: 'btn btn--plain', type: 'button', disabled: everyone.length === 0, onclick: () => run(everyone, { ...split, assignments: {} }) }, `Start over: re-split all ${everyone.length} guests`),
    ],
    cancelLabel: 'Cancel',
  });
}

function deleteSplitSheet(ctx, trip, split) {
  openSheet({
    eyebrow: split.name, title: 'Delete this split?',
    subtitle: 'The groups and who is in them are removed. Undo brings it all back.',
    body: [h('button', {
      class: 'btn btn--danger', type: 'button',
      onclick: async () => { if (await save(ctx, trip, { type: 'delete-split', splitId: split.id }, 'Split deleted')) ctx.go(`#/trip/${trip.id}/settings/groups`); },
    }, 'Delete')],
    cancelLabel: 'Keep it',
  });
}

// The guide (and driver) of one colour group (v0.164.0, owner's decision of 10 Dec 2026: the Adventure Guides give each colour its guide). Staff only:
// guests see only their colour and follow its sign. Lets the team answer "who was my guide?" at a glance, and is shown on each guest's page.
function guideLine(ctx, trip, split, group) {
  const people = contactsForTour(trip, split.activityId);
  const mine = people.filter((x) => x.assignment.groupId === group.id);
  const text = mine.length ? mine.map((x) => `${x.contact.job}: ${x.contact.name}`).join(' · ') : 'No guide yet';
  return h('div', { class: 'guide-line' },
    h('span', { class: mine.length ? '' : 'muted' }, text),
    h('button', { class: 'btn btn--small btn--plain', type: 'button', disabled: Boolean(trip.archivedAt), onclick: () => pickGuide(ctx, trip, split, group) }, mine.length ? 'Change' : 'Assign a guide'));
}
function pickGuide(ctx, trip, split, group) {
  const people = contactsForTour(trip, split.activityId);
  const groupName = (id) => split.groups.find((g) => g.id === id)?.name;
  const set = async (x, groupId) => {
    const result = await applyChange(ctx, trip.id, { type: 'confirm-contact', contactId: x.contact.id, activityId: split.activityId, groupId });
    if (result.ok) { closeSheet(); ctx.refresh(); showToast(groupId ? `${x.contact.name} goes with ${group.name}` : `${x.contact.name}: no colour group`); } else showToast(result.error, true);
  };
  openSheet({
    eyebrow: `${group.name} group`, title: 'Who goes with this group?', cancelLabel: 'Close',
    body: people.length === 0
      ? [notice('No guide or driver on this tour yet. Add them in Settings › Local team (or import the agency\'s file), then come back here.')]
      : people.map((x) => {
        const here = x.assignment.groupId === group.id;
        return choiceRow({ title: x.contact.name, detail: [x.contact.job, x.contact.languages].filter(Boolean).join(' · '),
          badge: here ? { text: '✓ This group' } : x.assignment.groupId ? { text: groupName(x.assignment.groupId) ?? '' } : null, current: here,
          onclick: () => set(x, here ? null : group.id) });
      }),
  });
}
