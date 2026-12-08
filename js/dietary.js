// Reading what was written in a guest's "Allergies / dietary needs" (v0.153.0): the usual needs are recognised as short tags, so the allergy
// page can be filtered ("Gluten: 3 guests"). Pure: no screen. The full text written by the owner is always shown too: a tag only helps to find.
// Never used in an export, never in the journal (CLAUDE.md).

// [tag, words that mean it]: used to group the same need written in different words ("Peanuts" and "Nuts").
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

// The tags of one text, in the order above. "Vegan" also counts as vegetarian? No: each tag is only what is written.
export function dietTags(text) {
  const t = String(text ?? '');
  if (!t.trim()) return [];
  // "No fish" or "fish allergy" are both "Fish"; "Shellfish" alone must not also count as "Fish".
  return DIET_TAGS.filter(([tag, pattern]) => (tag === 'Fish' ? pattern.test(t.replace(/shellfish/gi, '')) : pattern.test(t))).map(([tag]) => tag);
}

// ---------- Two levels only (owner's decision, 6 Dec 2026) ----------
// "Allergies, which are mandatory because they are a medical problem and must be respected, and preferences. Two alert levels, that's all."
// So: ALLERGY (red, medical, must be respected; intolerances such as lactose or coeliac count here) and PREFERENCE (everything else: vegetarian,
// halal, no pork...). No "severe" level and no "requirement" level any more: texts written before with "Allergy (severe):" or "Requirement:"
// are still read (a severe allergy is an allergy; a medical requirement such as coeliac is an allergy, the rest a preference).

export const NEED_KINDS = [['allergy', 'Allergy'], ['preference', 'Preference']];
export const NEED_ITEMS = {
  allergy: ['Nuts', 'Peanuts', 'Shellfish', 'Fish', 'Gluten', 'Coeliac', 'Dairy', 'Lactose', 'Egg', 'Sesame', 'Soy', 'Diabetic'],
  preference: ['Vegetarian', 'Vegan', 'Pescatarian', 'Halal', 'Kosher', 'No pork', 'No alcohol', 'No red meat', 'Low salt', 'No spicy food'],
};
// A medical item written under the old "Requirement:" line becomes an allergy.
const MEDICAL = /coeliac|celiac|lactose|diabet|gluten|intoleran/i;
// Free text (typed or imported from Excel) is an allergy when it says so, or names something medical. When in doubt, allergy: safer.
const ALLERGY_WORDS = /allerg|anaphyla|epi-?pen|intoleran|coeliac|celiac|diabet|lactose|gluten|\b(pea)?nuts?\b|shellfish|sesame|\bsevere\b/i;
const LINE = /^(allergy|requirement|preference|note)(\s*\(severe\))?\s*:\s*(.*)$/i;

// Text -> { allergy: { items }, preference: { items }, note }
export function readNeeds(text) {
  const out = { allergy: { items: [] }, preference: { items: [] }, note: '' };
  const loose = [];
  for (const line of String(text ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = line.match(LINE);
    if (!m) { loose.push(line); continue; }
    const kind = m[1].toLowerCase();
    if (kind === 'note') { loose.push(m[3]); continue; }
    for (const item of m[3].split(',').map((x) => x.trim()).filter(Boolean)) {
      const goesTo = kind === 'requirement' ? (MEDICAL.test(item) ? 'allergy' : 'preference') : kind;
      if (!out[goesTo].items.includes(item)) out[goesTo].items.push(item);
    }
  }
  out.note = loose.join(' ').trim();
  return out;
}

// { allergy, preference, note } -> the text saved on the guest ('' when nothing is left).
export function writeNeeds(needs) {
  const lines = [];
  if (needs.allergy.items.length) lines.push(`Allergy: ${needs.allergy.items.join(', ')}`);
  if (needs.preference.items.length) lines.push(`Preference: ${needs.preference.items.join(', ')}`);
  if (String(needs.note ?? '').trim()) lines.push(`Note: ${String(needs.note).trim()}`);
  return lines.join('\n').slice(0, 300);
}

// The guest's level: 'allergy', 'preference', or null (nothing written). An allergy anywhere makes the guest red.
export function needLevel(text) {
  if (!String(text ?? '').trim()) return null;
  const n = readNeeds(text);
  if (n.allergy.items.length || ALLERGY_WORDS.test(n.note)) return 'allergy';
  return 'preference';
}
export const isAllergy = (text) => needLevel(text) === 'allergy';
export const isPreferenceOnly = (text) => needLevel(text) === 'preference';

// The heading an item is counted under in the summary: its tag when it has one ("Peanuts" and "Nuts" together, "Coeliac" under Gluten,
// "Lactose" under Dairy), else the item itself.
const groupOf = (item) => dietTags(item)[0] ?? (item.charAt(0).toUpperCase() + item.slice(1));

// One guest's needs as separate items: [{ key, label, level }]. Items written with buttons keep their own level; a free-text note is cut into
// the tags it names, at the note's own level; a note naming nothing known is one item "Other".
export function needItems(text) {
  const n = readNeeds(text);
  const items = [
    ...n.allergy.items.map((label) => ({ key: groupOf(label), label, level: 'allergy' })),
    ...n.preference.items.map((label) => ({ key: groupOf(label), label, level: 'preference' })),
  ];
  if (n.note) {
    const level = ALLERGY_WORDS.test(n.note) ? 'allergy' : 'preference';
    const tags = dietTags(n.note).filter((t) => !items.some((i) => i.key === t && i.level === level));
    if (tags.length) items.push(...tags.map((t) => ({ key: t, label: t, level })));
    else if (!items.length) items.push({ key: 'Other', label: n.note, level });
  }
  return items;
}

// The guests with a need: allergies first, then preferences; by name inside each.
// guests: the trip's guests; nameOf: (guest) => shown name.
export function dietaryList(guests, nameOf) {
  return guests.filter((g) => !g.leftAt && String(g.dietary ?? '').trim())
    .map((g) => ({ guest: g, text: g.dietary.trim(), level: needLevel(g.dietary), items: needItems(g.dietary) }))
    .sort((a, b) => Number(b.level === 'allergy') - Number(a.level === 'allergy') || nameOf(a.guest).localeCompare(nameOf(b.guest)));
}

// The summary: for each level, each item with the guests who have it, the most common first.
// rows: from dietaryList. -> { allergy: [{ key, rows }], preference: [{ key, rows }] }
export function dietSummary(rows) {
  const out = { allergy: new Map(), preference: new Map() };
  for (const r of rows) {
    for (const item of r.items) {
      const map = out[item.level];
      if (!map.has(item.key)) map.set(item.key, []);
      if (!map.get(item.key).includes(r)) map.get(item.key).push(r);
    }
  }
  const sorted = (map) => [...map.entries()].map(([key, list]) => ({ key, rows: list })).sort((a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key));
  return { allergy: sorted(out.allergy), preference: sorted(out.preference) };
}

// ---------- Importing needs from Excel (copied cells, pasted) ----------
// Each line: the guest's name and their need. With tabs (cells copied from Excel or Google Sheets): the first cell(s) holding a guest's names, the
// rest is the need. Without tabs: the guest's last name (and first name when two share it) is found in the line; what is left is the need.
// Returns { found: [{ guestId, text }], notUnderstood: [line] }.
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'mx', 'dr', 'sir', 'lady']);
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
    // The last name alone is enough only when NOTHING else is written in the name cell(s) ("Brightwell", "Mrs Brightwell"): a different first
    // name ("Jane Smith" when the trip only has John Smith) or a plain line is never guessed (v0.161.0; an allergy on the wrong guest is dangerous).
    const nameCells = cells.length > 2 ? cells.slice(0, 2) : cells.slice(0, 1);
    const onlyLast = (g) => cells.length > 1 && nameCells.every((c) => words(c).every((w) => words(g.last).includes(w) || TITLES.has(w)));
    const match = exact.length === 1 ? exact[0] : byLast.length === 1 && onlyLast(byLast[0]) ? byLast[0] : null;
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
