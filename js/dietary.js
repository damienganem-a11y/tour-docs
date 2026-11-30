// Reading what was written in a guest's "Allergies / dietary needs" (v0.153.0): the usual needs are recognised as short tags, so the allergy
// page can be filtered ("Gluten: 3 guests"). Pure: no screen. The full text written by the owner is always shown too: a tag only helps to find.
// Never used in an export, never in the journal (CLAUDE.md).

// [tag, words that mean it]. Order = the order of the filter chips. A severe allergy first, then intolerances, then diets.
import { plain } from './rules.js';

export const DIET_TAGS = [
  ['Nuts', /\b(nut|nuts|peanut|peanuts|almond|hazelnut|walnut|cashew|pistachio|pecan)\b/i],
  ['Shellfish', /\b(shellfish|crustacean|shrimp|prawn|lobster|crab|mussel|oyster|scallop|clam)s?\b/i],
  ['Fish', /\bfish\b|\bseafood\b/i],
  ['Gluten', /\b(gluten|coeliac|celiac|wheat)\b/i],
  ['Dairy', /\b(dairy|lactose|milk|cheese|butter|cream)\b/i],
  ['Egg', /\beggs?\b/i],
  ['Sesame', /\bsesame\b/i],
  ['Soy', /\b(soy|soya)\b/i],
  ['Vegan', /\bvegan\b/i],
  ['Vegetarian', /\b(vegetarian|veggie)\b/i],
  ['Pescatarian', /\bpesc[ae]tarian\b/i],
  ['Halal', /\bhalal\b/i],
  ['Kosher', /\bkosher\b/i],
  ['No pork', /\b(no pork|pork[- ]free|without pork)\b/i],
  ['No alcohol', /\b(no alcohol|alcohol[- ]free|teetotal|non[- ]?alcoholic)\b/i],
  ['Diabetic', /\b(diabetic|diabetes|sugar[- ]free|no sugar)\b/i],
];
const SEVERE = /\b(severe|anaphyla\w*|epipen|epi-pen|life[- ]threatening|deadly)\b/i;

// The tags of one text, in the order above. "Vegan" also counts as vegetarian? No: each tag is only what is written.
export function dietTags(text) {
  const t = String(text ?? '');
  if (!t.trim()) return [];
  // "No fish" or "fish allergy" are both "Fish"; "Shellfish" alone must not also count as "Fish".
  return DIET_TAGS.filter(([tag, pattern]) => (tag === 'Fish' ? pattern.test(t.replace(/shellfish/gi, '')) : pattern.test(t))).map(([tag]) => tag);
}

// A need written as dangerous (anaphylaxis, EpiPen, severe): shown first, in red.
export const isSevere = (text) => SEVERE.test(String(text ?? ''));

// The guests with a need, the severe ones first, then by name; and how many guests carry each tag.
// guests: the trip's guests; nameOf: (guest) => shown name.
export function dietaryList(guests, nameOf) {
  const withNeed = guests.filter((g) => !g.leftAt && String(g.dietary ?? '').trim());
  const rows = withNeed.map((g) => ({ guest: g, text: g.dietary.trim(), tags: dietTags(g.dietary), severe: isSevere(g.dietary) }))
    .sort((a, b) => Number(b.severe) - Number(a.severe) || nameOf(a.guest).localeCompare(nameOf(b.guest)));
  const counts = DIET_TAGS.map(([tag]) => [tag, rows.filter((r) => r.tags.includes(tag)).length]).filter(([, n]) => n > 0);
  const other = rows.filter((r) => r.tags.length === 0).length;
  return { rows, counts, other };
}

// ---------- Writing a need with buttons (v0.158.0, owner's test of 30 Nov 2026) ----------
// The text stays ONE field (guest.dietary: exports, the restaurant sheet and the archive erasing all read it), written in plain lines:
//   "Allergy (severe): Nuts, Shellfish"   "Requirement: Halal"   "Preference: Vegetarian"   "Note: no raw onion"
// The editor reads such lines back; any other text is kept as the note.
export const NEED_KINDS = [['allergy', 'Allergy'], ['requirement', 'Requirement'], ['preference', 'Preference']];
export const NEED_ITEMS = {
  allergy: ['Nuts', 'Peanuts', 'Shellfish', 'Fish', 'Gluten', 'Dairy', 'Egg', 'Sesame', 'Soy'],
  requirement: ['Coeliac (no gluten)', 'Lactose free', 'Halal', 'Kosher', 'Vegan', 'Diabetic', 'No pork', 'No alcohol'],
  preference: ['Vegetarian', 'Pescatarian', 'No red meat', 'Low salt', 'No spicy food'],
};
const LINE = /^(allergy|requirement|preference|note)(\s*\(severe\))?\s*:\s*(.*)$/i;

// Text -> { allergy: { items, severe }, requirement: { items }, preference: { items }, note }
export function readNeeds(text) {
  const out = { allergy: { items: [], severe: false }, requirement: { items: [] }, preference: { items: [] }, note: '' };
  const loose = [];
  for (const line of String(text ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = line.match(LINE);
    if (!m) { loose.push(line); continue; }
    const kind = m[1].toLowerCase();
    if (kind === 'note') { loose.push(m[3]); continue; }
    out[kind].items.push(...m[3].split(',').map((x) => x.trim()).filter(Boolean));
    if (kind === 'allergy' && m[2]) out.allergy.severe = true;
  }
  out.note = loose.join(' ').trim();
  if (!out.allergy.severe && isSevere(out.note)) out.allergy.severe = true;
  return out;
}

// { allergy, requirement, preference, note } -> the text saved on the guest ('' when nothing is left).
export function writeNeeds(needs) {
  const lines = [];
  if (needs.allergy.items.length) lines.push(`Allergy${needs.allergy.severe ? ' (severe)' : ''}: ${needs.allergy.items.join(', ')}`);
  if (needs.requirement.items.length) lines.push(`Requirement: ${needs.requirement.items.join(', ')}`);
  if (needs.preference.items.length) lines.push(`Preference: ${needs.preference.items.join(', ')}`);
  if (String(needs.note ?? '').trim()) lines.push(`Note: ${String(needs.note).trim()}`);
  return lines.join('\n').slice(0, 300);
}

// Only preferences (no allergy, no requirement): shown quieter on the allergy page.
export const isPreferenceOnly = (text) => { const n = readNeeds(text); return !n.allergy.items.length && !n.requirement.items.length && !n.note && n.preference.items.length > 0; };

// ---------- Importing needs from Excel (copied cells, pasted) ----------
// Each line: the guest's name and their need. With tabs (cells copied from Excel or Google Sheets): the first cell(s) holding a guest's names, the
// rest is the need. Without tabs: the guest's last name (and first name when two share it) is found in the line; what is left is the need.
// Returns { found: [{ guestId, text }], notUnderstood: [line] }.
export function parseNeedsPaste(text, guests) {
  const active = guests.filter((g) => !g.leftAt);
  const words = (s) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
  const found = []; const notUnderstood = [];
  for (const raw of String(text ?? '').split(/\r\n|[\r\n\u2028\u2029\u0085]/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells = line.split('\t').map((c) => c.trim());
    const said = new Set(words(cells.length > 1 ? cells.slice(0, 2).join(' ') : line));
    const byLast = active.filter((g) => words(g.last).every((w) => said.has(w)));
    const exact = byLast.filter((g) => words(g.first).every((w) => said.has(w)));
    const match = exact.length === 1 ? exact[0] : byLast.length === 1 ? byLast[0] : null;
    if (!match) { notUnderstood.push(line); continue; }
    let need;
    if (cells.length > 1) {
      // The name is in the first cell, or in the first two (first name | last name).
      const nameCells = words(cells[0]).every((w) => words(`${match.first} ${match.last}`).includes(w)) && cells.length > 2 && words(cells[1]).every((w) => words(`${match.first} ${match.last}`).includes(w)) ? 2 : 1;
      need = cells.slice(nameCells).filter(Boolean).join(', ');
    } else {
      const drop = new Set([...words(match.first), ...words(match.last)]);
      need = line.split(/\s+/).filter((w) => !drop.has(plain(w).replace(/[^a-z0-9]/g, ''))).join(' ').replace(/^[\s,;:–—-]+/, '').trim();
    }
    if (!need) { notUnderstood.push(line); continue; }
    found.push({ guestId: match.id, text: need.slice(0, 300) });
  }
  return { found, notUnderstood };
}
