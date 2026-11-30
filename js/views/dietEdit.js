// Writing allergies and diets with buttons, and importing them from Excel (v0.158.0, owner's test of 30 Nov 2026: "something more intuitive:
// add one to the guest, pick if it is a requirement or a preference, pick the items"; "an Excel file with the names and the allergies, in one click").
// The text stays one field per guest (dietary.js readNeeds / writeNeeds). Saved with applyChange ('set-dietary'): owner only, never in the journal.

import { h } from '../dom.js';
import { applyChange } from '../changes.js';
import { openSheet, closeSheet, showToast } from '../ui.js';
import { displayNames, alphabetical, plural } from '../rules.js';
import { putIn } from '../put.js';
import { face } from './faceUi.js';
import { NEED_KINDS, NEED_ITEMS, readNeeds, writeNeeds, parseNeedsPaste } from '../dietary.js';

async function saveNeed(ctx, trip, guestId, text) {
  const result = await applyChange(ctx, trip.id, { type: 'set-dietary', guestId, dietary: text });
  if (!result.ok) showToast(result.error, true);
  return result.ok;
}

// The editor of one guest's needs (guestId null: a guest is chosen first).
export function openNeedsEditor(ctx, tripId, guestId = null) {
  const trip = ctx.trip(tripId);
  const names = displayNames(trip.guests);
  if (!guestId) {
    const pick = h('select', { class: 'text-input', 'aria-label': 'Guest' }, h('option', { value: '' }, 'Choose a guest…'),
      ...trip.guests.filter((g) => !g.leftAt).sort(alphabetical(names)).map((g) => h('option', { value: g.id }, `${g.first} ${g.last}${g.dietary ? ' ·' : ''}`)));
    pick.addEventListener('change', () => { if (pick.value) openNeedsEditor(ctx, tripId, pick.value); });
    openSheet({ eyebrow: 'Allergies & diets', title: 'For which guest?', body: [pick], cancelLabel: 'Cancel' });
    return;
  }
  const guest = trip.guests.find((g) => g.id === guestId);
  const needs = readNeeds(guest.dietary);
  let kind = needs.allergy.items.length || !(needs.requirement.items.length || needs.preference.items.length) ? 'allergy' : needs.requirement.items.length ? 'requirement' : 'preference';
  const area = h('div', {});
  const note = h('textarea', { class: 'text-input', rows: '2', maxlength: '200', placeholder: 'Anything else (optional)', 'aria-label': 'Note' }, needs.note);
  const summary = h('p', { class: 'need-summary' });
  const say = () => { needs.note = note.value; const t = writeNeeds(needs); summary.textContent = t ? t.replace(/\n/g, ' · ') : 'Nothing written yet.'; };
  note.addEventListener('input', say);

  function draw() {
    const items = [...new Set([...NEED_ITEMS[kind], ...needs[kind].items])];
    const other = h('input', { class: 'text-input', type: 'text', maxlength: '40', placeholder: 'Something else…', 'aria-label': 'Something else' });
    const addOther = () => { const v = other.value.trim(); if (v && !needs[kind].items.includes(v)) { needs[kind].items.push(v); draw(); } };
    other.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } });
    putIn(area,
      h('div', { class: 'switch', role: 'group', 'aria-label': 'Kind of need' }, NEED_KINDS.map(([k, label]) => h('button', { class: `switch-item${kind === k ? ' is-active' : ''}`, type: 'button', 'aria-pressed': String(kind === k), onclick: () => { kind = k; draw(); } },
        label, needs[k].items.length ? ` · ${needs[k].items.length}` : ''))),
      h('div', { class: 'need-chips' }, items.map((item) => h('button', { class: `need-chip${needs[kind].items.includes(item) ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(needs[kind].items.includes(item)),
        onclick: () => { const list = needs[kind].items; const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); else list.push(item); draw(); } }, item))),
      h('div', { class: 'row-two' }, other, h('button', { class: 'btn btn--plain', type: 'button', onclick: addOther }, 'Add')),
      kind === 'allergy' ? h('label', { class: 'tick-row' }, h('input', { type: 'checkbox', checked: needs.allergy.severe, onchange: (e) => { needs.allergy.severe = e.target.checked; say(); } }), h('span', {}, h('b', {}, 'Severe'), ' (anaphylaxis, EpiPen): shown first, in red')) : null);
    say();
  }
  draw();
  openSheet({
    eyebrow: 'Allergies & diets', title: `${guest.first} ${guest.last}`,
    body: [h('div', { class: 'need-who' }, face(guest, 44), h('span', { class: 'muted' }, 'Private: never in the journal or a list you send (except a restaurant sheet, when ticked). Erased when the trip is archived.')),
      area, note, summary],
    footer: h('button', { class: 'btn', type: 'button', onclick: async () => { needs.note = note.value; if (await saveNeed(ctx, trip, guest.id, writeNeeds(needs))) { closeSheet(); ctx.refresh(); showToast('Saved'); } } }, 'Save'),
  });
}

// "Import from Excel": copy the cells (name | need) in Excel or Google Sheets, paste here, check, save. Guests not in the list keep what they had.
export function openNeedsImport(ctx, tripId) {
  const trip = ctx.trip(tripId);
  const names = displayNames(trip.guests);
  const text = h('textarea', { class: 'text-input', rows: '7', 'aria-label': 'Cells copied from Excel', placeholder: 'In Excel: select the column of names and the column of needs, Copy, then paste here.\n\nAnna Alder      Nut allergy (severe)\nBen Alder       Vegetarian' });
  const preview = h('div', { class: 'paste-preview' });
  const save = h('button', { class: 'btn', type: 'button', disabled: true }, 'Save');
  let read = { found: [], notUnderstood: [] };
  text.addEventListener('input', () => {
    read = parseNeedsPaste(text.value, trip.guests);
    save.disabled = read.found.length === 0;
    save.textContent = read.found.length ? `Save for ${plural(read.found.length, 'guest')}` : 'Save';
    const replacing = read.found.filter((f) => trip.guests.find((g) => g.id === f.guestId)?.dietary).length;
    putIn(preview, ...(text.value.trim() ? [
      h('p', { class: 'muted' }, `Found: ${plural(read.found.length, 'guest')}.${replacing ? ` ${plural(replacing, 'guest')} already had something written: it is replaced.` : ''}${read.notUnderstood.length ? ` Not understood: ${plural(read.notUnderstood.length, 'line')} (below).` : ''}`),
      ...read.found.map((f) => h('div', { class: 'paste-line' }, h('b', {}, names.get(f.guestId)), h('span', {}, f.text))),
      ...read.notUnderstood.slice(0, 8).map((t) => h('div', { class: 'paste-line paste-line--bad' }, h('b', {}, '?'), h('span', {}, t))),
    ] : []));
  });
  save.addEventListener('click', async () => {
    save.disabled = true;
    let done = 0;
    for (const f of read.found) if (await saveNeed(ctx, trip, f.guestId, f.text)) done += 1;
    closeSheet(); ctx.refresh(); showToast(`Saved for ${plural(done, 'guest')}`);
  });
  openSheet({ eyebrow: 'Allergies & diets', title: 'Import from Excel', subtitle: 'Nothing is saved before you check the list below.', body: [text, preview], footer: save });
}
