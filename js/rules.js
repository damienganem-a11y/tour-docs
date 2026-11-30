import { localToInstant, addDays } from './time.js';
import { explorerProblems } from './explorer.js';
// The rules of the trip: who is where, what counts as full, how names are shown.
//
// These are plain functions: give them the trip data (see loader.js for its shape), they give
// back an answer. They never change anything and never touch the screen, so they are easy to
// test (see tests.html).

// ---------- Small text helpers ----------

// plural(2, 'seat') -> "2 seats"
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ["Simon B."] -> "Simon B."   ["Simon B.", "Anne B."] -> "Simon B. and Anne B."
export const joinNames = (list) => (list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// The parts of a day a programme can be built from. "Full day" is one booking that covers the whole day (a reef trip, a safari, a mountain hike):
// a day that has a Full day part has no Morning or Afternoon part (an Evening can still follow it).
export const PARTS_OF_DAY = ['Morning', 'Afternoon', 'Evening', 'Full day'];

// The usual order of a day (Full day, or Morning, Afternoon, Evening), not alphabetical (which would put Afternoon
// before Evening before Morning). Any other half-day name from the data is put after these.
const HALF_ORDER = ['Full day', 'Morning', 'Afternoon', 'Evening'];
export const halfRank = (half) => {
  const i = HALF_ORDER.indexOf(half);
  return i === -1 ? HALF_ORDER.length : i;
};
// Half-days in trip order: by day, then Full day / Morning / Afternoon / Evening.
export const bySlotOrder = (a, b) => a.day - b.day || halfRank(a.half) - halfRank(b.half);

// The short code of a part of the day, as used in compact lists: AM, PM, EV (evening), FD (full day).
export const PART_CODE = { Morning: 'AM', Afternoon: 'PM', Evening: 'EV', 'Full day': 'FD' };

// The one-word keyword of a tour for compact lists ("Angkor", "Cuisine"): the one written for it (activity.short), or, when none, the first words
// of its name without any "(...)" or "Dinner:" prefix, cut at about 14 letters.
export function tourShort(activity) {
  const written = String(activity.short ?? '').trim();
  if (written) return written;
  const plainName = String(activity.name ?? '').replace(/\(.*?\)/g, '').replace(/^dinner:\s*/i, '').trim();
  const words = plainName.split(/\s+/).filter(Boolean);
  let out = words[0] ?? '';
  if (words[1] && (out + ' ' + words[1]).length <= 14) out += ` ${words[1]}`;
  return out.length > 14 ? `${out.slice(0, 13)}…` : out;
}

// "2A" -> { row: 2, letter: 'A' }; anything else (blank, not set) -> null.
const seatParts = (seat) => {
  const m = /^(\d+)\s*([A-Za-z]*)$/.exec(String(seat ?? '').trim());
  return m ? { row: Number(m[1]), letter: m[2].toUpperCase() } : null;
};
// Guests by seat (row, then letter: "1A" before "1C" before "2A"), for reconfirming names on board.
// A guest with no seat set sorts after everybody who has one, alphabetical among themselves.
export const bySeat = (names) => (a, b) => {
  const sa = seatParts(a.seat);
  const sb = seatParts(b.seat);
  if (sa && sb) return sa.row - sb.row || sa.letter.localeCompare(sb.letter, 'en');
  if (sa) return -1;
  if (sb) return 1;
  return alphabetical(names)(a, b);
};

// ---------- Names ----------

// Sorting people by last name, then first name (used to break ties).
export const byName = (a, b) => a.last.localeCompare(b.last, 'en') || a.first.localeCompare(b.first, 'en');

// Every list of guests is alphabetical by the name SHOWN on screen ("Helen C." before "Linda D."): what you
// read is what is sorted. Accents and capitals do not matter. Use it like:  guests.sort(alphabetical(names)).
export const alphabetical = (names) => (a, b) =>
  names.get(a.id).localeCompare(names.get(b.id), 'en', { sensitivity: 'base' }) || byName(a, b);

// Lower-case and remove accents so "grunewald" finds "Grünewald" and "sorensen" finds "Sørensen".
export const plain = (text) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').toLowerCase();

// The name shown on screen for every guest: first name + last name initial ("John S.").
// Returns a Map: guest id -> name to show.
//
// If two guests would look the same, letters are added until they differ ("John Sm." / "John St.").
// If they still look the same (identical last names), the full name is shown. The owner can also
// choose any display name by hand in Settings (step 7).
export function displayNames(guests) {
  const names = new Map();

  // Guests who would look the same ("John S.") are put in one group.
  const groups = new Map();
  for (const guest of guests) {
    const key = `${guest.first} ${guest.last.slice(0, 1)}`.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), guest]);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      names.set(group[0].id, shortName(group[0], 1));
      continue;
    }

    // Try 2 letters, then 3, then 4... Whoever is alone with their letters is settled.
    let waiting = group;
    const longestLastName = Math.max(...group.map((g) => g.last.length));
    for (let letters = 2; letters <= longestLastName && waiting.length > 0; letters++) {
      const start = (guest) => guest.last.slice(0, letters).toLowerCase();
      const stillSame = [];
      for (const guest of waiting) {
        const shared = waiting.some((other) => other !== guest && start(other) === start(guest));
        if (shared) stillSame.push(guest);
        else names.set(guest.id, shortName(guest, letters));
      }
      waiting = stillSame;
    }
    for (const guest of waiting) names.set(guest.id, `${guest.first} ${guest.last}`); // still the same: full name
  }
  return names;
}

// "John" + "Smith" + 2 letters -> "John Sm."   (no dot when the whole last name is shown)
const shortName = (guest, letters) =>
  `${guest.first} ${guest.last.slice(0, letters)}${letters < guest.last.length ? '.' : ''}`;

// ---------- Travel parties ----------

// A readable line such as "Travels with Priya S." or "Travelling solo".
// We match on the party, never on names: two different couples can both be called Smith.
export function partyLabel(trip, guest, names) {
  const others = trip.guests.filter((g) => !g.leftAt && g.partyId === guest.partyId && g.id !== guest.id);
  if (others.length === 0) return 'Travelling solo';
  const who = others.map((o) => names.get(o.id)).join(', ');
  // A party made without being given a type (Settings > Travel parties: no type is ever asked) just says
  // who it is with, plainly, instead of showing a made-up word.
  // Always "Travels with …" (owner's request, 30 Nov 2026: "Couple with" read oddly); the party's type stays in the data for the exports.
  return `Travels with ${who}`;
}

// ---------- Who is where ----------

// Everybody's place in one half-day. Every guest lands in exactly one of four groups:
//   byActivity  Map: activity id -> guests booked on it
//   leisure     guests At leisure
//   waitlisted  Map: activity id -> guests waiting for a seat on it, in no particular order (see
//               journal.js's waitlistOrder for the FIFO order to actually show)
//   attention   guests with no Touring booking: [{ guest, reason }]  (nothing chosen yet, an activity
//               name that matched nothing, OR a dinner booking — Touring itself has nothing to show
//               for them, but they are NOT a problem, unlike the other two: tripWarnings below skips
//               them, and they stay in this array rather than a bucket of their own so nobody
//               reading `attention`'s length (Touring's own card, every export's headcount) silently
//               undercounts guests once dining exists. A waitlisted guest, unlike a dinner-booked one,
//               gets its OWN bucket rather than staying in `attention` — Touring needs to show them
//               per-activity (the waitlist card), which `attention`'s flat list can't do.
export function whoIsWhere(trip, slot) {
  const byActivity = new Map(trip.activities.filter((a) => a.slotId === slot.id).map((a) => [a.id, []]));
  const waitlisted = new Map(trip.activities.filter((a) => a.slotId === slot.id).map((a) => [a.id, []]));
  const leisure = [];
  const attention = [];

  // A guest who left the trip (Settings, step 7d) is not shown or counted anywhere day-to-day; their
  // history stays in the Journal, and "Guest left the trip" can always be brought back.
  for (const guest of trip.guests) {
    if (guest.leftAt) continue;
    const booking = trip.bookings[guest.id]?.[slot.id];
    if (booking?.kind === 'activity' && byActivity.has(booking.activityId)) byActivity.get(booking.activityId).push(guest);
    else if (booking?.kind === 'leisure') leisure.push(guest);
    else if (booking?.kind === 'waitlist' && waitlisted.has(booking.activityId)) waitlisted.get(booking.activityId).push(guest);
    else attention.push({ guest, reason: attentionReason(trip, booking) });
  }
  return { byActivity, leisure, waitlisted, attention };
}

function attentionReason(trip, booking) {
  if (booking?.kind === 'unknown') return `Unknown activity: "${booking.raw}"`;
  if (booking?.kind === 'dinner') {
    const dinnerBooking = trip.dinnerBookings.find((b) => b.id === booking.bookingId);
    const restaurant = dinnerBooking && trip.restaurants.find((r) => r.id === dinnerBooking.restaurantId);
    return restaurant ? `Dining: ${restaurant.name}, ${dinnerBooking.seating}` : 'Dining';
  }
  return 'Nothing chosen yet';
}

// One guest's place in one half-day, ready to show:
//   { kind: 'activity', activity } | { kind: 'leisure' } | { kind: 'dinner', booking, restaurant }
//   | { kind: 'waitlist', activity } | { kind: 'blank' } | { kind: 'unknown', raw }
export function guestPlace(trip, guest, slot) {
  const booking = trip.bookings[guest.id]?.[slot.id];
  if (booking?.kind === 'activity') {
    const activity = trip.activities.find((a) => a.id === booking.activityId);
    if (activity) return { kind: 'activity', activity };
  }
  if (booking?.kind === 'leisure') return { kind: 'leisure' };
  if (booking?.kind === 'dinner') {
    const dinnerBooking = trip.dinnerBookings.find((b) => b.id === booking.bookingId);
    const restaurant = dinnerBooking && trip.restaurants.find((r) => r.id === dinnerBooking.restaurantId);
    if (dinnerBooking && restaurant) return { kind: 'dinner', booking: dinnerBooking, restaurant };
  }
  if (booking?.kind === 'waitlist') {
    const activity = trip.activities.find((a) => a.id === booking.activityId);
    if (activity) return { kind: 'waitlist', activity };
  }
  if (booking?.kind === 'unknown') return { kind: 'unknown', raw: booking.raw };
  return { kind: 'blank' };
}

// A readable name for a half-day, e.g. "Day 6 · Afternoon · Istanbul".
export function slotLabel(trip, slot) {
  const destination = trip.destinations.find((d) => d.id === slot.destinationId);
  return `Day ${slot.day} · ${slot.half} · ${destination.name}`;
}

// Are two places (from guestPlace) the same? Two guests "At leisure" are in the same place.
export function samePlace(a, b) {
  return (a.kind === 'activity' && b.kind === 'activity' && a.activity.id === b.activity.id)
    || (a.kind === 'leisure' && b.kind === 'leisure')
    || (a.kind === 'dinner' && b.kind === 'dinner' && a.booking.id === b.booking.id)
    || (a.kind === 'waitlist' && b.kind === 'waitlist' && a.activity.id === b.activity.id);
}

// The other people of a guest's travel party who are in the SAME place as the guest in this half-day.
// These are the ones we offer to move together ("Also move their travel party?"). Someone who is
// already somewhere else is already split from the guest, so we do not ask about them.
export function partyMovers(trip, guest, slot) {
  const here = guestPlace(trip, guest, slot);
  return trip.guests.filter((other) =>
    !other.leftAt && other.partyId === guest.partyId && other.id !== guest.id && samePlace(here, guestPlace(trip, other, slot)));
}

// Splits a trip's half-days into "still to come" and "earlier in the trip" (a whole calendar day already
// over — not the half-day itself), each keeping the trip's own order. Compared day by day in EACH
// half-day's own destination time zone, since a trip spanning time zones has no single "today".
// `today(timeZone)` returns today's date ("2027-01-12") in that zone — pass localDateNow (time.js) for the
// real, current split; tests pass a fixed function so the result never depends on when they happen to run.
export function splitPastSlots(trip, today) {
  const upcoming = [];
  const earlier = [];
  for (const slot of trip.slots) {
    const destination = trip.destinations.find((d) => d.id === slot.destinationId);
    (slot.date < today(destination.timeZone) ? earlier : upcoming).push(slot);
  }
  return { upcoming, earlier };
}

// ---------- Age rules (v0.95.0) ----------

// A guest under this age is a "child": they cannot join an ordinary tour without an adult of their own travel party.
export const ADULT_AGE = 18;

// Who may not join `activity` without a decision (FORCE)? Pure. Looks at the guests who would JOIN it in one change (`joiningIds`), and at who
// would LEAVE it in the same change (`leavingIds`), so a family moved together is judged as a family.
//   activity.minAge     the youngest age allowed (e.g. 14 for a bike tour)
//   activity.audience   'adults' (18+ only), 'juniors' (under 18 only: the children's programme, run by a guide) or 'all' (default)
//   a child on an 'all' tour needs an adult of the SAME travel party on that tour (a parent or a grandparent)
// A guest whose age is not known is never questioned. Returns [{ guestId, text }].
export function eligibilityProblems(trip, activity, joiningIds, leavingIds = new Set()) {
  const names = displayNames(trip.guests);
  const joining = new Set(joiningIds);
  const found = [];
  for (const guest of trip.guests) {
    if (!joining.has(guest.id) || guest.leftAt || typeof guest.age !== 'number') continue;
    const who = `${names.get(guest.id)} (${guest.age})`;
    const audience = activity.audience ?? 'all';
    if (typeof activity.minAge === 'number' && guest.age < activity.minAge) found.push({ guestId: guest.id, text: `${who} is under the minimum age of ${activity.minAge} for "${activity.name}"` });
    else if (audience === 'adults' && guest.age < ADULT_AGE) found.push({ guestId: guest.id, text: `${who} is under ${ADULT_AGE}: "${activity.name}" is for adults only` });
    else if (audience === 'juniors' && guest.age >= ADULT_AGE) found.push({ guestId: guest.id, text: `${who} is an adult: "${activity.name}" is the children's programme` });
    else if (audience === 'all' && guest.age < ADULT_AGE) {
      const adultThere = trip.guests.some((o) => o.id !== guest.id && !o.leftAt && o.partyId === guest.partyId && typeof o.age === 'number' && o.age >= ADULT_AGE
        && (joining.has(o.id) || (!leavingIds.has(o.id) && trip.bookings[o.id]?.[activity.slotId]?.kind === 'activity' && trip.bookings[o.id][activity.slotId].activityId === activity.id)));
      if (!adultThere) found.push({ guestId: guest.id, kind: 'child-alone', text: `${who} is a child: no adult of their travel party is on "${activity.name}"` });
    }
  }
  return found;
}

// ---------- Capacity ----------

// How a guest (and the travel party who is with them) fit into a place they might be moved to.
//   movers        party members in the same place: the ones we offer to move together
//   room          free places in the target (Infinity for At leisure and for a tour with no capacity)
//   guestFits     the tapped guest alone fits without forcing
//   everyoneFits  the guest and all of the movers fit without forcing
export function partyPlan(trip, guest, slot, target) {
  const movers = partyMovers(trip, guest, slot);
  const room = target.kind === 'activity' && target.activity.capacity !== null
    ? target.activity.capacity - countIn(trip, target.activity) : Infinity;
  return { movers, room, guestFits: room >= 1, everyoneFits: room >= 1 + movers.length };
}

// How many guests are booked on an activity right now. A guest waitlisted for it does NOT count —
// their booking also carries an `activityId` (see the `waitlist` kind below), so the `kind` check
// here matters, not just a leftover safety habit.
export function countIn(trip, activity) {
  let count = 0;
  for (const guest of trip.guests) {
    const booking = trip.bookings[guest.id]?.[activity.slotId];
    if (!guest.leftAt && booking?.kind === 'activity' && booking.activityId === activity.id) count++;
  }
  return count;
}


// The count shown next to an activity: "6 / 8", "8 / 8 · Full", "10 / 8 · Over by 2",
// or just "6" when the activity has no capacity (it never fills up).
// tone 'bad' means "draw it in the warning colour".
export function capacityInfo(count, capacity) {
  if (capacity === null) return { text: `${count} / ∞`, tone: null };
  if (count > capacity) return { text: `${count} / ${capacity} · Over by ${count - capacity}`, tone: 'bad' };
  if (count === capacity) return { text: `${count} / ${capacity} · Full`, tone: 'bad' };
  return { text: `${count} / ${capacity}`, tone: null };
}

// The same, for the screens (v0.151.0): a tour with no limit says "36 guests" instead of "36 / ∞", which nobody should have to decode.
// (capacityInfo keeps its exact wording: the exports and the journal rely on it.)
export function capacityWords(count, capacity) {
  return capacity === null ? { text: `${count} guest${count === 1 ? '' : 's'}`, tone: null } : capacityInfo(count, capacity);
}

// ---------- Dining (Phase 3 step 2a/2b) ----------

// How many guests are currently on a dinner table, right now — derived the same way countIn works
// for an activity (never cached on the booking itself), so a table someone left later frees back up.
export function dinnerCountIn(trip, dinnerBooking) {
  let count = 0;
  for (const guest of trip.guests) {
    if (!guest.leftAt && trip.bookings[guest.id]?.[dinnerBooking.slotId]?.bookingId === dinnerBooking.id) count++;
  }
  return count;
}

// The guests currently on a dinner table (same live derivation as dinnerCountIn above).
export function dinnerGuests(trip, dinnerBooking) {
  return trip.guests.filter((guest) => !guest.leftAt && trip.bookings[guest.id]?.[dinnerBooking.slotId]?.bookingId === dinnerBooking.id);
}

// The table ids currently occupied by a live booking at this restaurant/slot/seating. Shared by
// dinnerFit, dinnerTableGrid, and book-dinner's own-table validation (changes.js), instead of three
// copies that could drift apart. excludeBookingId (Phase 3 step 2c, moving a whole table): leaves one
// specific booking's own table(s) out of the count — used when checking whether a table fits its
// destination, so a table being moved never counts as "occupied" against itself.
export function dinnerUsedTableIds(trip, restaurant, slot, seating, excludeBookingId = null) {
  return new Set(trip.dinnerBookings
    .filter((b) => b.id !== excludeBookingId && b.restaurantId === restaurant.id && b.slotId === slot.id && b.seating === seating && dinnerCountIn(trip, b) > 0)
    .flatMap((b) => b.tableIds));
}

// Would a group of `guestCount` guests fit at this restaurant, this evening, this seating? Returns
// { status: 'confirmed' | 'special-request', tableIds }. Never a refusal — a group that fits nowhere
// is still bookable, just flagged for the local team (the owner's choice, 24 Sep 2026: "flexible with
// a waitlist"). Deliberately simple rules (ROADMAP.md: "fixed rules, not AI"): Strict mode fits on
// exactly one free table, or becomes a Special request — no table-joining (removed 24 Sep 2026: not
// always clear in practice which restaurants allow it, or up to how many people, so it is simpler to
// drop it everywhere than to keep a rule nobody can rely on).
// excludeBookingId (Phase 3 step 2c): when checking a table being MOVED to this exact restaurant and
// seating, its own current occupants must not count as "already there" against its own destination.
export function dinnerFit(trip, restaurant, slot, seating, guestCount, excludeBookingId = null) {
  if (restaurant.mode === 'flexible') {
    const bookingsHere = trip.dinnerBookings.filter((b) =>
      b.id !== excludeBookingId && b.restaurantId === restaurant.id && b.slotId === slot.id && b.seating === seating && dinnerCountIn(trip, b) > 0);
    const used = bookingsHere.reduce((sum, b) => sum + dinnerCountIn(trip, b), 0);
    const fits = used + guestCount <= restaurant.seatsPerSeating && guestCount <= restaurant.maxTableSize;
    return { status: fits ? 'confirmed' : 'special-request', tableIds: [] };
  }

  const usedTableIds = dinnerUsedTableIds(trip, restaurant, slot, seating, excludeBookingId);
  const free = restaurant.tables.filter((t) => !usedTableIds.has(t.id)).sort((a, b) => a.size - b.size);
  const single = free.find((t) => t.size >= guestCount);
  return single ? { status: 'confirmed', tableIds: [single.id] } : { status: 'special-request', tableIds: [] };
}

// Would `addCount` more guests still fit on a table that ALREADY has a booking (Phase 3 step 2b's
// "add to an existing table") — not a fresh search, the table/group is already decided; this only
// asks whether it still fits once more guests join it. The status is always recomputed fresh from
// the new total (never "accumulated"), the same principle as dinnerCountIn itself never caching.
export function dinnerAddFit(trip, restaurant, booking, addCount) {
  const newTotal = dinnerCountIn(trip, booking) + addCount;
  if (restaurant.mode === 'flexible') {
    const usedByOthers = trip.dinnerBookings
      .filter((b) => b.id !== booking.id && b.restaurantId === restaurant.id && b.slotId === booking.slotId && b.seating === booking.seating && dinnerCountIn(trip, b) > 0)
      .reduce((sum, b) => sum + dinnerCountIn(trip, b), 0);
    const fits = usedByOthers + newTotal <= restaurant.seatsPerSeating && newTotal <= restaurant.maxTableSize;
    return { status: fits ? 'confirmed' : 'special-request' };
  }
  if (booking.tableIds.length === 0) return { status: 'special-request' }; // already an unfilled special request: stays one
  const table = restaurant.tables.find((t) => t.id === booking.tableIds[0]);
  if (!table) return { status: 'special-request' }; // the table was removed from the restaurant since: nothing says how many it seats
  const capacity = table.size;
  return { status: newTotal <= capacity ? 'confirmed' : 'special-request' };
}

// Everything to draw the "By table" grid (Phase 3 step 2b) for one restaurant + seating.
//   Strict: one row per physical table, even empty ones, so the owner can start a fresh table on a
//   specific one they pick, or add to one that already has a booking.
//   Flexible: one row per live booking (there are no fixed physical tables to enumerate), plus the
//   seating's running total — the UI always offers "start a new table" regardless of the total, never
//   gated on room (matches dinnerFit's own "never refuse, only flag" rule).
export function dinnerTableGrid(trip, restaurant, slot, seating) {
  if (restaurant.mode === 'flexible') {
    const bookings = trip.dinnerBookings.filter((b) =>
      b.restaurantId === restaurant.id && b.slotId === slot.id && b.seating === seating && dinnerCountIn(trip, b) > 0);
    const used = bookings.reduce((sum, b) => sum + dinnerCountIn(trip, b), 0);
    return { mode: 'flexible', used, seatsPerSeating: restaurant.seatsPerSeating, rows: bookings.map((b) => ({ booking: b, count: dinnerCountIn(trip, b) })) };
  }
  const rows = restaurant.tables.map((table) => {
    const booking = trip.dinnerBookings.find((b) =>
      b.restaurantId === restaurant.id && b.slotId === slot.id && b.seating === seating && b.tableIds.includes(table.id) && dinnerCountIn(trip, b) > 0);
    return { table, booking: booking ?? null, count: booking ? dinnerCountIn(trip, booking) : 0 };
  });
  return { mode: 'strict', rows };
}

// The guest's travel party members who are not yet booked for dinner this evening — offered as
// "also book their table?" candidates. Not partyMovers: that answers "who's already co-located",
// which makes no sense before the table exists; this answers "who else might join it".
export function dinnerPartyCandidates(trip, guest, slot) {
  return trip.guests.filter((other) =>
    !other.leftAt && other.partyId === guest.partyId && other.id !== guest.id
    && guestPlace(trip, other, slot).kind !== 'dinner');
}

// ---------- Groups (Settings > Groups) ----------

// Spreads guests over a split's groups, keeping every travel party together (a couple never lands on two
// different buses). Biggest parties first, each into the group with the fewest people so far, skipping a
// group a party would overfill when another has room. Fixed rules, no randomness: the same input always
// gives the same result, and ties go to the earlier group in the list. Returns [{ guestId, groupId }];
// the caller saves it as one assign-guests change (so one Undo takes the whole auto-split back).
export function autoSplitPlan(trip, split, guestIds) {
  const counts = new Map(split.groups.map((g) => [g.id, Object.values(split.assignments).filter((id) => id === g.id).length]));
  const wanted = new Set(guestIds);
  const parties = new Map();
  for (const guest of trip.guests) {
    if (!wanted.has(guest.id)) continue;
    const key = guest.partyId ?? guest.id; // a guest with no travel party is a party of one
    parties.set(key, [...(parties.get(key) ?? []), guest]);
  }
  const plan = [];
  for (const members of [...parties.values()].sort((a, b) => b.length - a.length)) {
    const roomy = split.groups.filter((g) => g.capacity === null || counts.get(g.id) + members.length <= g.capacity);
    const pool = roomy.length > 0 ? roomy : split.groups;
    const target = pool.reduce((best, group) => (counts.get(group.id) < counts.get(best.id) ? group : best), pool[0]);
    counts.set(target.id, counts.get(target.id) + members.length);
    for (const member of members) plan.push({ guestId: member.id, groupId: target.id });
  }
  return plan;
}

// ---------- Colour groups on a tour (v0.134.0, owner's request 30 Oct 2026) ----------
// A split can belong to ONE tour (split.activityId): its groups are then the tour's colour groups ("Red", "Blue"...). The guest's app shows their colour and how
// many tickets their family takes, so nobody takes a colour they are not booked on. A group may be kept for the Easy Walkers (group.reserved = 'easy': only
// the Easy Walkers; 'easy-family': the Easy Walkers and their travel party).

// The colours a group can wear. `ink` is the colour of writing on it. `emoji`: a square of that colour for a notification's text (a notification cannot
// colour its words or change the app's icon, but an emoji shows in colour everywhere, lock screen and Always On Display included; pink, teal and grey
// have no square: a heart of that colour, which an older phone may not show).
export const GROUP_COLORS = [
  { key: 'red', emoji: '🟥', name: 'Red', hex: '#d32f2f', ink: '#ffffff' },
  { key: 'blue', emoji: '🟦', name: 'Blue', hex: '#1565c0', ink: '#ffffff' },
  { key: 'green', emoji: '🟩', name: 'Green', hex: '#2e7d32', ink: '#ffffff' },
  { key: 'yellow', emoji: '🟨', name: 'Yellow', hex: '#fbc02d', ink: '#1b1b1b' },
  { key: 'orange', emoji: '🟧', name: 'Orange', hex: '#ef6c00', ink: '#ffffff' },
  { key: 'purple', emoji: '🟪', name: 'Purple', hex: '#6a1b9a', ink: '#ffffff' },
  { key: 'pink', emoji: '🩷', name: 'Pink', hex: '#d81b60', ink: '#ffffff' },
  { key: 'teal', emoji: '🩵', name: 'Teal', hex: '#00838f', ink: '#ffffff' },
  { key: 'brown', emoji: '🟫', name: 'Brown', hex: '#6d4c41', ink: '#ffffff' },
  { key: 'grey', emoji: '🩶', name: 'Grey', hex: '#607d8b', ink: '#ffffff' },
  { key: 'black', emoji: '⬛', name: 'Black', hex: '#212121', ink: '#ffffff' },
  { key: 'white', emoji: '⬜', name: 'White', hex: '#f5f5f5', ink: '#1b1b1b' },
];
export const colorOf = (key) => GROUP_COLORS.find((c) => c.key === key) ?? null;
export const RESERVED_KINDS = { easy: 'Easy Walkers only', 'easy-family': 'Easy Walkers and their travel party' };

// The guests booked on a tour (not cancelled, still on the trip).
export function bookedOnActivity(trip, activityId) {
  const activity = trip.activities.find((a) => a.id === activityId);
  if (!activity) return [];
  const slot = trip.slots.find((s) => s.id === activity.slotId);
  return trip.guests.filter((g) => !g.leftAt && guestPlace(trip, g, slot).kind === 'activity' && guestPlace(trip, g, slot).activity.id === activityId);
}

// For a tour's split: who still needs a group, and who is in a group but no longer on the tour (they changed tour): { unplaced, stale }.
export function tourSplitState(trip, split) {
  const booked = bookedOnActivity(trip, split.activityId);
  const bookedIds = new Set(booked.map((g) => g.id));
  return {
    booked,
    unplaced: booked.filter((g) => split.assignments[g.id] === undefined),
    stale: trip.guests.filter((g) => split.assignments[g.id] !== undefined && !bookedIds.has(g.id)),
  };
}

// The "travel together" group of a guest (trip.together = [{ id, name, guestIds }]), or null.
export const togetherOf = (trip, guestId) => (trip.together ?? []).find((t) => t.guestIds.includes(guestId)) ?? null;

// Spreads the guests of a tour over its colour groups. Like autoSplitPlan (fewest people first, never over a size when another group has room, the same
// input always gives the same result), and also:
//   - a group kept for the Easy Walkers takes the Easy Walkers (and, for 'easy-family', their travel party); nobody else goes there;
//   - a "travel together" group is kept whole when one group has room for all of it; otherwise it is split by travel party, and the warning says so.
// A travel party is never split. Returns { plan: [{ guestId, groupId }], warnings: [sentences] }.
export function tourSplitPlan(trip, split, guestIds) {
  const counts = new Map(split.groups.map((g) => [g.id, Object.entries(split.assignments).filter(([id, gid]) => gid === g.id && !guestIds.includes(id)).length]));
  const guests = trip.guests.filter((g) => guestIds.includes(g.id));
  const partyKey = (g) => g.partyId ?? g.id;
  const reserved = split.groups.filter((g) => g.reserved);
  const open = split.groups.filter((g) => !g.reserved);
  const plan = []; const warnings = [];
  const fits = (group, n) => group.capacity === null || counts.get(group.id) + n <= group.capacity;
  const place = (members, pool) => {
    const roomy = pool.filter((g) => fits(g, members.length));
    const choice = (roomy.length ? roomy : pool).reduce((best, g) => (counts.get(g.id) < counts.get(best.id) ? g : best), (roomy.length ? roomy : pool)[0]);
    counts.set(choice.id, counts.get(choice.id) + members.length);
    for (const m of members) plan.push({ guestId: m.id, groupId: choice.id });
    return choice;
  };

  // 1. The Easy Walkers (and their family when the group says so) into the kept group(s).
  let rest = guests;
  if (reserved.length > 0) {
    const withFamily = reserved.some((g) => g.reserved === 'easy-family');
    const easyParties = new Set(guests.filter((g) => g.easyWalker).map(partyKey));
    const going = guests.filter((g) => (withFamily ? easyParties.has(partyKey(g)) : g.easyWalker));
    const byParty = new Map();
    for (const g of going) byParty.set(withFamily ? partyKey(g) : g.id, [...(byParty.get(withFamily ? partyKey(g) : g.id) ?? []), g]);
    for (const members of [...byParty.values()].sort((a, b) => b.length - a.length)) place(members, reserved);
    const goingIds = new Set(going.map((g) => g.id));
    rest = guests.filter((g) => !goingIds.has(g.id));
  }
  const pool = open.length > 0 ? open : split.groups;

  // 2. Everyone else: travel parties joined by their "travel together" group.
  const parties = new Map();
  for (const g of rest) parties.set(partyKey(g), [...(parties.get(partyKey(g)) ?? []), g]);
  const units = new Map(); // key -> [parties]
  for (const [key, members] of parties) {
    const together = members.map((m) => togetherOf(trip, m.id)).find(Boolean);
    const unitKey = together ? `t:${together.id}` : `p:${key}`;
    units.set(unitKey, [...(units.get(unitKey) ?? []), members]);
  }
  const ordered = [...units.entries()].sort((a, b) => b[1].flat().length - a[1].flat().length || a[0].localeCompare(b[0]));
  for (const [key, partyList] of ordered) {
    const all = partyList.flat();
    if (partyList.length === 1 || pool.some((g) => fits(g, all.length))) { place(all, pool); continue; }
    const name = key.startsWith('t:') ? (trip.together ?? []).find((t) => `t:${t.id}` === key)?.name : null;
    warnings.push(`"${name ?? 'Travel together'}" (${all.length} people) did not fit in one group: its families were placed separately.`);
    for (const members of [...partyList].sort((a, b) => b.length - a.length)) place(members, pool);
  }
  return { plan, warnings };
}

// What a guest's app shows for one tour: their colour and the tickets their family takes, or null when they have no colour on that tour.
// { color, colorName, ink, groupName, count, names: [first names], easy }  (count = their travel party in the same group of that tour)
export function ticketFor(trip, guest, activityId) {
  const activity = trip.activities.find((a) => a.id === activityId);
  const slot = activity && trip.slots.find((x) => x.id === activity.slotId);
  if (!slot || activity.cancelled) return null;
  const onIt = (g) => { const place = guestPlace(trip, g, slot); return place.kind === 'activity' && place.activity.id === activityId; };
  if (!onIt(guest)) return null; // moved to another tour: the colour of this one is not theirs any more
  const split = (trip.splits ?? []).find((s) => s.activityId === activityId && s.assignments[guest.id] !== undefined);
  if (!split || !split.validatedAt) return null; // a draft: guests do not see their colour until the person in charge validates it
  const group = split.groups.find((g) => g.id === split.assignments[guest.id]);
  if (!group) return null;
  const color = colorOf(group.color);
  const family = trip.guests.filter((g) => !g.leftAt && (g.partyId ?? g.id) === (guest.partyId ?? guest.id) && split.assignments[g.id] === group.id && onIt(g));
  return { color: color?.hex ?? '#455a64', ink: color?.ink ?? '#ffffff', colorName: color?.name ?? '', emoji: color?.emoji ?? '', groupName: group.name, count: family.length,
    names: family.map((g) => g.first), easy: Boolean(group.reserved) };
}

// ---------- Warnings (SPEC.md, "7. Warnings screen") ----------

// Everything across the whole trip that needs a human to look at it:
//   overbooked  an activity with more guests than its own capacity (a forced move allowed it)
//   blank       a guest with nothing chosen yet for a half-day (an empty sign-up in the file)
//   unknown     a guest whose sign-up named an activity that matches nothing (a typo in the file)
// A guest can only ever hold ONE booking for a given half-day (that is what `trip.bookings` stores),
// so "a guest in two places at once" — also named in SPEC.md — cannot happen in this data shape; it
// is not listed here for that reason, not because it was overlooked.
export function tripWarnings(trip) {
  const overbooked = [];
  const blank = [];
  const unknown = [];

  for (const slot of trip.slots) {
    const destination = trip.destinations.find((d) => d.id === slot.destinationId);
    const { attention } = whoIsWhere(trip, slot);
    for (const { guest, reason } of attention) {
      const booking = trip.bookings[guest.id]?.[slot.id];
      if (booking?.kind === 'dinner') continue; // booked for dinner: not a problem, nothing to warn about
      (booking?.kind === 'unknown' ? unknown : blank).push({ guest, slot, destination, reason });
    }
  }

  for (const activity of trip.activities) {
    if (activity.cancelled || activity.capacity === null) continue;
    const count = countIn(trip, activity);
    if (count > activity.capacity) {
      const slot = trip.slots.find((s) => s.id === activity.slotId);
      const destination = trip.destinations.find((d) => d.id === slot.destinationId);
      overbooked.push({ activity, slot, destination, count });
    }
  }

  // A seat is free on a tour that has guests waiting for it: said in Warnings so it is not missed (the owner decides who gets the seat).
  const waitlistRoom = [];
  for (const slot of trip.slots) {
    const destination = trip.destinations.find((d) => d.id === slot.destinationId);
    const { waitlisted } = whoIsWhere(trip, slot);
    for (const activity of trip.activities.filter((a) => a.slotId === slot.id && !a.cancelled)) {
      const waiting = waitlisted.get(activity.id)?.length ?? 0;
      if (waiting > 0 && (activity.capacity === null || countIn(trip, activity) < activity.capacity)) waitlistRoom.push({ activity, slot, destination, waiting, free: activity.capacity === null ? null : activity.capacity - countIn(trip, activity) });
    }
  }

  // Passport Explorer content that is not good enough (missing answers, metric units...): said in plain words, one line per destination.
  const explorer = [];
  for (const destination of trip.destinations) {
    const problems = explorerProblems(destination.explorer);
    if (problems.length > 0) explorer.push({ destination, problems });
  }

  return { overbooked, blank, unknown, explorer, waitlistRoom };
}

// ---------- Allergies and dietary needs: when they are erased (owner's rule, 17 Oct 2026) ----------
// They are deleted when the trip is archived (this replaces the earlier "after the last dinner" rule). True when this trip is
// archived and some guest still has dietary text to erase.
export function dietaryErasureDue(trip) {
  return Boolean(trip.archivedAt) && trip.guests.some((g) => g.dietary || g.photo); // the faces go too (v0.153.0)
}

// What this trip calls its team of colleagues (owner's request, 21 Oct 2026): "Jet Staff" on a jet trip, "Adventure Guides" on a river cruise. A setting of the trip's
// company look (branding.teamLabel); "Jet Staff" when nothing is written.
export const teamLabel = (trip) => String(trip?.branding?.teamLabel ?? '').trim() || 'Jet Staff';
