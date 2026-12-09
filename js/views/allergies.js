// Guests > "Allergies & diets" (v0.153.0, owner's request of 11 Nov 2026: "we handle a lot"; rebuilt in v0.160.0, 6 Dec 2026). Every guest with an
// allergy or a preference, with their face, so they can be found in a restaurant or at a buffet. Three ways to look at the same guests:
//   Summary     each need (Nuts, Gluten, Vegetarian...) with how many guests; a tap shows their faces, each marked Allergy or Preference
//   List        everybody with a need, allergies first
//   One by one  one guest per screen, big face and every need, Previous / Next (or a swipe): to go through them with a chef or a maître d'
// Two levels only (owner's decision, 6 Dec 2026): ALLERGY (medical, must be respected, red) and PREFERENCE. "Where today" filters all three.
// This page only READS (the owner's buttons open the editor of dietEdit.js). Nothing here goes into an export or the journal.

import { dateFormat } from '../time.js';
import { h } from '../dom.js';
import { openSheet, closeSheet } from '../ui.js';
import { displayNames, guestPlace, plain, partyLabel } from '../rules.js';
import { pageHead } from './chrome.js';
import { dietaryList, dietSummary, readNeeds, needLevel } from '../dietary.js';
import { openNeedsEditor, openNeedsImport } from './dietEdit.js';
import { face } from './faceUi.js';
import { putIn } from '../put.js';

let view = 'summary';   // kept while the app is open
let whereFilter = 'all';
let oneIndex = 0;        // which guest the "One by one" view shows

// Today's half-days (each in its own place's time zone); with none today, none (the "where" filter is then hidden).
function slotsOfToday(trip, now = new Date()) {
  return trip.slots.filter((s) => {
    const zone = trip.destinations.find((d) => d.id === s.destinationId)?.timeZone ?? 'UTC';
    return s.date && s.date === dateFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  });
}

// Where each guest is today: [{ key, label, ids:Set }], one per tour and per restaurant of today.
function placesOfToday(trip) {
  const places = new Map();
  for (const slot of slotsOfToday(trip)) {
    for (const g of trip.guests.filter((x) => !x.leftAt)) {
      const p = guestPlace(trip, g, slot);
      const key = p.kind === 'activity' ? `a:${p.activity.id}` : p.kind === 'dinner' ? `d:${p.booking.id}` : null;
      if (!key) continue;
      const label = p.kind === 'activity' ? `${slot.half}: ${p.activity.name}` : `Dinner: ${p.restaurant.name}${p.booking.seating ? `, ${p.booking.seating}` : ''}`;
      if (!places.has(key)) places.set(key, { key, label, ids: new Set() });
      places.get(key).ids.add(g.id);
    }
  }
  return [...places.values()];
}

const LEVEL_WORD = { allergy: 'Allergy', preference: 'Preference' };
const levelTag = (level) => h('span', { class: `need-level need-level--${level}` }, LEVEL_WORD[level]);

export function allergiesPage(ctx, trip) {
  const owner = ctx.roleFor(trip.id) === 'owner'; // writing needs is the owner's (set-dietary); colleagues read
  const editable = owner && !trip.archivedAt;
  const names = displayNames(trip.guests);
  const allRows = dietaryList(trip.guests, (g) => names.get(g.id));
  const places = placesOfToday(trip);
  if (!places.some((p) => p.key === whereFilter)) whereFilter = 'all';
  const here = places.find((p) => p.key === whereFilter);
  const rows = here ? allRows.filter((r) => here.ids.has(r.guest.id)) : allRows;
  const allergyCount = rows.filter((r) => r.level === 'allergy').length;

  // Opening a guest: the owner gets the editor, a colleague the guest's page.
  const openGuest = (r) => (editable ? openNeedsEditor(ctx, trip.id, r.guest.id) : ctx.go(`#/trip/${trip.id}/use/guest/${r.guest.id}`));
  const party = (r) => partyLabel(trip, r.guest, names);

  // One guest as a row: face, name, Allergy/Preference, what is written.
  const guestRow = (r, onOpen = () => openGuest(r)) => h('button', { class: `diet-row diet-row--${r.level}`, type: 'button', onclick: onOpen },
    face(r.guest, 64),
    h('span', { class: 'diet-main' },
      h('span', { class: 'diet-name' }, names.get(r.guest.id), r.guest.seat ? h('small', {}, ` · Seat ${r.guest.seat}`) : null),
      levelTag(r.level),
      h('span', { class: 'diet-text' }, r.text.replace(/\n/g, ' · ')),
      party(r) ? h('span', { class: 'diet-party' }, party(r)) : null));

  // ---------- Summary ----------
  // The faces of everyone with one need, each marked Allergy or Preference (the same need can be both: one guest allergic to fish, another not eating it).
  function openNeed(key, level) {
    const list = rows.filter((r) => r.items.some((i) => i.key === key)).sort((a, b) => Number(b.level === 'allergy') - Number(a.level === 'allergy'));
    openSheet({
      eyebrow: level === 'allergy' ? 'Allergy' : 'Preference', title: key, subtitle: `${list.length} guest${list.length === 1 ? '' : 's'}`, cancelLabel: 'Close',
      body: h('div', { class: 'diet-list' }, list.map((r) => {
        const mine = r.items.filter((i) => i.key === key);
        const lv = mine.some((i) => i.level === 'allergy') ? 'allergy' : 'preference';
        return h('button', { class: `diet-row diet-row--${lv}`, type: 'button', onclick: () => { closeSheet(); openGuest(r); } },
          face(r.guest, 64),
          h('span', { class: 'diet-main' },
            h('span', { class: 'diet-name' }, names.get(r.guest.id)),
            levelTag(lv),
            h('span', { class: 'diet-text' }, r.text.replace(/\n/g, ' · '))));
      })),
    });
  }
  function summaryView() {
    const sum = dietSummary(rows);
    const section = (level, title, hint) => sum[level].length === 0 ? null : h('section', { class: `need-sum need-sum--${level}` },
      h('div', { class: 'need-sum-head' }, h('span', {}, title), h('span', { class: 'need-sum-hint' }, hint)),
      ...sum[level].map(({ key, rows: who }) => h('button', { class: 'need-sum-row', type: 'button', onclick: () => openNeed(key, level) },
        h('span', { class: 'need-sum-name' }, key),
        h('span', { class: 'face-stack' }, who.slice(0, 4).map((r) => face(r.guest, 32))),
        h('span', { class: 'need-sum-count' }, String(who.length)),
        h('span', { class: 'row-chev' }, '›'))));
    return [
      section('allergy', 'Allergies', 'Medical: must be respected'),
      section('preference', 'Preferences', 'What guests would rather have'),
    ];
  }

  // ---------- List ----------
  const listBox = h('div', { class: 'diet-list' });
  const search = h('input', { class: 'text-input', type: 'search', placeholder: 'Search a name or a word (e.g. sesame)', 'aria-label': 'Search', autocomplete: 'off' });
  function drawList() {
    const words = plain(search.value).split(/\s+/).filter(Boolean);
    const shown = rows.filter((r) => words.every((w) => plain(`${r.guest.first} ${r.guest.last} ${r.text}`).includes(w)));
    putIn(listBox, ...(shown.length ? shown.map((r) => guestRow(r)) : [h('p', { class: 'empty' }, 'Nobody matches.')]));
  }
  search.addEventListener('input', drawList);

  // ---------- One by one ----------
  function oneView() {
    oneIndex = Math.min(Math.max(oneIndex, 0), rows.length - 1);
    const r = rows[oneIndex];
    const n = readParts(r.text);
    const go = (step) => { oneIndex = (oneIndex + step + rows.length) % rows.length; ctx.refresh(); };
    const card = h('div', { class: `one-card one-card--${r.level}` },
      face(r.guest, 128),
      h('div', { class: 'one-name' }, names.get(r.guest.id)),
      party(r) ? h('div', { class: 'diet-party' }, party(r)) : null,
      n.allergy.length ? h('div', { class: 'one-block one-block--allergy' }, h('div', { class: 'one-block-head' }, 'Allergy'), h('div', { class: 'one-block-items' }, n.allergy.join(', '))) : null,
      n.preference.length ? h('div', { class: 'one-block one-block--preference' }, h('div', { class: 'one-block-head' }, 'Preference'), h('div', { class: 'one-block-items' }, n.preference.join(', '))) : null,
      n.note ? h('div', { class: `one-block one-block--${n.noteLevel}` }, h('div', { class: 'one-block-head' }, n.noteLevel === 'allergy' ? 'Allergy' : (n.allergy.length || n.preference.length ? 'Note' : 'Preference')), h('div', { class: 'one-block-items' }, n.note)) : null,
      editable ? h('button', { class: 'btn btn--small btn--plain', type: 'button', onclick: () => openNeedsEditor(ctx, trip.id, r.guest.id) }, 'Change') : null);
    // A swipe left or right goes to the next or previous guest.
    let startX = null;
    card.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
    card.addEventListener('touchend', (e) => { if (startX === null) return; const dx = e.changedTouches[0].clientX - startX; startX = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
    return [
      card,
      h('div', { class: 'one-nav' },
        h('button', { class: 'btn btn--plain', type: 'button', disabled: rows.length < 2, onclick: () => go(-1) }, '‹ Previous'),
        h('span', { class: 'one-pos' }, `${oneIndex + 1} / ${rows.length}`),
        h('button', { class: 'btn', type: 'button', disabled: rows.length < 2, onclick: () => go(1) }, 'Next ›')),
    ];
  }

  const tabs = h('div', { class: 'switch', role: 'group', 'aria-label': 'How to look' },
    [['summary', 'Summary'], ['list', 'List'], ['one', 'One by one']].map(([k, label]) => h('button', { class: `switch-item${view === k ? ' is-active' : ''}`, type: 'button', 'aria-pressed': String(view === k),
      onclick: () => { view = k; ctx.refresh(); } }, label)));

  let content;
  if (allRows.length === 0) content = [h('p', { class: 'empty' }, editable ? 'No guest has an allergy or a preference written down yet. "+ Add a need", or "Import from Excel".' : 'No guest has an allergy or a preference written down yet.')];
  else if (rows.length === 0) content = [h('p', { class: 'empty' }, 'Nobody here has an allergy or a preference.')];
  else if (view === 'list') { drawList(); content = [rows.length > 6 ? search : null, listBox]; }
  else if (view === 'one') content = oneView();
  else content = summaryView();

  return h('div', {},
    editable ? h('div', { class: 'card-actions' },
      h('button', { class: 'btn btn--small', type: 'button', onclick: () => openNeedsEditor(ctx, trip.id) }, '+ Add a need'),
      h('button', { class: 'btn btn--small btn--plain', type: 'button', onclick: () => openNeedsImport(ctx, trip.id) }, 'Import from Excel')) : null,
    pageHead({ back: { href: `#/trip/${trip.id}/use/guest`, label: 'Guests' }, title: 'Allergies & diets',
      subtitle: rows.length ? `${allergyCount} with an allergy · ${rows.length - allergyCount} with a preference${here ? ` · ${here.label}` : ''}` : null }),
    allRows.length ? tabs : null,
    places.length && allRows.length ? h('select', { class: 'text-input', 'aria-label': 'Where today', onchange: (e) => { whereFilter = e.target.value; oneIndex = 0; ctx.refresh(); } },
      h('option', { value: 'all', selected: whereFilter === 'all' ? '' : null }, 'Everyone on the trip'),
      places.map((p) => h('option', { value: p.key, selected: whereFilter === p.key ? '' : null }, `Today · ${p.label}`))) : null,
    ...content,
    h('p', { class: 'muted footer-note' }, 'Private: never in the journal, never in a list you send (except a restaurant sheet, when you tick it). Erased when the trip is archived.'));
}

// What the "One by one" card shows: the allergy items, the preference items, and the note with its own level.
function readParts(text) {
  const n = readNeeds(text);
  return { allergy: n.allergy.items, preference: n.preference.items, note: n.note, noteLevel: n.note && needLevel(`Note: ${n.note}`) === 'allergy' ? 'allergy' : 'preference' };
}
