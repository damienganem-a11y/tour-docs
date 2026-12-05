// Use > Dining (Phase 3 step 2a/2b): pick a destination, then an evening, see who already has a table
// and who doesn't yet, and book one. Separate from Touring (the owner's call, 24 Sep 2026) — most
// destinations have no dine-around, so this only lists destinations that actually have a restaurant.
//
// Two linked views onto the same evening (the owner's call, this session — kept both rather than
// replacing one with the other):
//   Overview   guest-first: tap a guest with no dinner yet -> (travel party prompt) -> pick a
//              restaurant -> pick a seating time -> confirmation screen -> saved. The fastest path
//              for the common case, one travel party wants a table. Its table cards are also
//              tappable, to add more guests to an existing one.
//   By table   restaurant-first (step 2b): pick a restaurant, then a seating, and see every table for
//              it at once — free seats, taken seats, by whom — so guests who want to share a table
//              with people they don't know yet (a solo, a pair) can be registered and progressively
//              combined by watching each table fill up. A specific empty table can be booked
//              directly, even deliberately oversized (becomes a Special request on that table).
//
// Removing a guest from a table (step 2b's last piece) needed no new change type: the ordinary Move
// sheet (move.js's startMove) already understood a dinner-booked guest correctly (step 2a) — "At
// leisure" or another activity both leave the table, correctly free its seat, and correctly offer to
// bring the rest of their travel party along if they're on the same table. Each guest's chip on a
// booked table is now that same Move sheet's entry point, here as everywhere else in the app.
//
// Moving a WHOLE table (step 2c, 26 Sep 2026): every table card's own "Move table" button — pick a
// new restaurant, then a seating, confirm, same simple flow as booking one fresh. A new change type
// (move-dinner-table, changes.js) since this needs to move a table's guests as a group even though
// they are already, individually, "booked for dinner this evening" (the ordinary book-dinner change
// refuses that on purpose, to avoid silently stealing someone from an unrelated table).

import { h, pressable } from '../dom.js';
import { applyChange } from '../changes.js';
import { openSheet, closeSheet, showToast, openFullScreen, closeFullScreen } from '../ui.js';
import {
  alphabetical, plain, displayNames, guestPlace, dinnerFit, dinnerCountIn, dinnerTableGrid, dinnerPartyCandidates,
  capacityInfo, bySlotOrder, joinNames, plural,
} from '../rules.js';
import { pageHead, accentTitle, destinationMenu, destinationSub } from './chrome.js';
import { notice, choiceRow, startMove } from './move.js';
import { undoButton } from './undo.js';
import { DINING_USE_UNDO_SCOPE } from '../journal.js';
import { putIn } from '../put.js';

// destinationId and slotId come from the address; if missing or wrong we start at the first ones —
// same pattern as destinationPage. restaurantId (and seating) select the "By table" view instead of
// the Overview; both come from the address too, so the phone's back gesture works on this screen
// like every other one.
export function diningPage(ctx, trip, destinationId, slotId, restaurantId, seating) {
  const withDining = trip.destinations.filter((d) => trip.restaurants.some((r) => r.destinationId === d.id));
  if (withDining.length === 0) {
    return h('div', {},
      pageHead({ eyebrow: 'Dining' }),
      h('p', { class: 'empty' }, 'No restaurants set up yet. Add one in Settings > Dining.'));
  }

  const destination = withDining.find((d) => d.id === destinationId) ?? withDining[0];
  const evenings = trip.slots.filter((s) => s.destinationId === destination.id && s.half === 'Evening').sort(bySlotOrder);
  const base = `#/trip/${trip.id}/use/dining`;

  const destinationStrip = destinationMenu(withDining.map((d) => ({
    label: d.name, sub: destinationSub(trip, d), href: `${base}/${d.id}`, active: d.id === destination.id,
  })));

  if (evenings.length === 0) {
    return h('div', {}, destinationStrip,
      pageHead({ eyebrow: 'Dining', title: accentTitle(destination.name) }),
      h('p', { class: 'empty' }, 'This destination has no evenings yet.'));
  }

  const slot = evenings.find((s) => s.id === slotId) ?? evenings[0];
  const eveningStrip = strip(evenings.map((s) => ({
    label: `Day ${s.day}`, href: `${base}/${destination.id}/${s.id}`, active: s === slot,
  })), true);

  const restaurants = trip.restaurants.filter((r) => r.destinationId === destination.id);
  const restaurant = restaurants.find((r) => r.id === restaurantId);

  const modeSwitch = h('nav', { class: 'switch switch--compact', 'aria-label': 'Dining view' },
    h('a', { class: `switch-item${!restaurant ? ' is-active' : ''}`, href: `${base}/${destination.id}/${slot.id}` }, 'Overview'),
    h('a', { class: `switch-item${restaurant ? ' is-active' : ''}`, href: `${base}/${destination.id}/${slot.id}/${restaurants[0].id}` }, 'By table'));

  const head = pageHead({
    eyebrow: 'Dining', title: accentTitle(destination.name),
    action: undoButton(ctx, trip, { scope: DINING_USE_UNDO_SCOPE }),
  });

  if (restaurant) {
    return h('div', {}, destinationStrip, eveningStrip, modeSwitch, head,
      byTablePage(ctx, trip, base, destination, slot, restaurants, restaurant, seating));
  }

  const names = displayNames(trip.guests);
  // A table that lost every guest via the ordinary Move sheet lingers as a "ghost" entity (nothing
  // deletes a dinnerBooking) — filtered out here so this list and the "By table" grid (which already
  // treats a 0-occupant table as free) never visibly disagree about the same table.
  const tables = trip.dinnerBookings.filter((b) => b.slotId === slot.id && dinnerCountIn(trip, b) > 0);
  const noDinnerYet = trip.guests.filter((g) => !g.leftAt && guestPlace(trip, g, slot).kind !== 'dinner');

  return h('div', {}, destinationStrip, eveningStrip, modeSwitch, head,
    h('button', { class: 'btn btn--plain', type: 'button', disabled: Boolean(trip.archivedAt), onclick: () => newTable(ctx, trip, slot) }, '+ New table'),
    tables.map((booking) => tableCard(ctx, trip, names, slot, booking)),
    noDinnerYetCard(ctx, trip, slot, noDinnerYet, names));
}

// A row of tappable pills that scrolls sideways — same behavior as destination.js's own strip
// (kept local: small, and each screen's pills mean something slightly different).
function strip(items, small = false) {
  const node = h('nav', { class: `strip${small ? ' strip--small' : ''}` },
    items.map((i) => h('a', { class: `strip-item${i.active ? ' is-active' : ''}`, href: i.href }, i.label)));
  requestAnimationFrame(() => {
    const pill = node.querySelector('.is-active');
    if (pill) node.scrollLeft = pill.offsetLeft - 20;
  });
  return node;
}

// A short label for a guest's current place, for the "No dinner yet" list (so it reads like
// destination.js's attention reasons: what they'd be leaving behind by getting a table).
function placeLabel(place) {
  if (place.kind === 'activity') return place.activity.name;
  if (place.kind === 'leisure') return 'At leisure';
  if (place.kind === 'waitlist') return `Waitlist: ${place.activity.name}`;
  if (place.kind === 'unknown') return `"${place.raw}"`;
  return 'Nothing chosen yet';
}

// A table's own capacity, for the "X / Y" badge: Strict is the size of its assigned table (null if
// it's a Special request with none assigned — nothing to show a ratio against); Flexible is that
// restaurant's own max table size. Shared with pickForExistingBooking's own ceiling below, so the
// two never drift apart.
function dinnerBookingCapacity(restaurant, booking) {
  if (restaurant.mode === 'flexible') return restaurant.maxTableSize;
  return booking.tableIds.length > 0 ? restaurant.tables.find((t) => t.id === booking.tableIds[0]).size : null;
}

// An existing table: tap the head to add more guests (step 2b); tap a guest's own chip to move them
// off it — the ordinary Move sheet (see the file's top comment). title overrides the head's own
// label: the Overview shows the restaurant's name (several restaurants may be on screen at once);
// the "By table" grid already shows the restaurant via its own strip, so it shows the table instead
// ("Table for 4", "Table (3 guests)"). The head's own count shows seats filled / seats available
// ("2 / 4"), not the word "Confirmed" — the owner's feedback, 25 Sep 2026: a big table (e.g. 8) needs
// the actual headcount at a glance, not a status word that says nothing about how full it is. Only a
// Special request with no table assigned has no ratio to show, so it falls back to saying so.
function tableCard(ctx, trip, names, slot, booking, title) {
  const restaurant = trip.restaurants.find((r) => r.id === booking.restaurantId);
  const guests = trip.guests.filter((g) => !g.leftAt && trip.bookings[g.id]?.[booking.slotId]?.bookingId === booking.id);
  const isSpecial = booking.status === 'special-request';
  const capacity = dinnerBookingCapacity(restaurant, booking);
  const info = capacity !== null ? capacityInfo(guests.length, capacity) : null;
  const countText = info ? info.text : 'Special request';
  const countBad = info ? info.tone === 'bad' : isSpecial;

  const head = h('button', {
    class: 'card-head', type: 'button', disabled: Boolean(trip.archivedAt),
    onclick: () => pickForExistingBooking(ctx, trip, slot, restaurant, booking.seating, booking),
  },
    h('div', { class: 'card-row' },
      h('div', { class: 'act-name' }, title ?? restaurant?.name ?? 'Restaurant'),
      h('div', { class: `count${countBad ? ' count--bad' : ''}` }, countText)),
    h('div', { class: 'muted' }, booking.seating));

  return h('div', { class: `card${isSpecial ? ' card--warn card--special' : ''}` },
    head,
    h('div', { class: 'chips' },
      // A tap or a long press moves the guest (the same gesture as in the roll call, 5 Dec 2026).
      [...guests].sort(alphabetical(names)).map((g) => {
        const chip = h('button', { class: 'chip', type: 'button', disabled: Boolean(trip.archivedAt) }, names.get(g.id));
        pressable(chip, { tap: () => startMove(ctx, trip, g, slot), long: () => startMove(ctx, trip, g, slot) });
        return chip;
      })),
    h('div', { class: 'card-actions' },
      h('button', {
        class: 'btn btn--small btn--plain', type: 'button', disabled: Boolean(trip.archivedAt),
        onclick: () => startMoveTable(ctx, trip, slot, booking),
      }, 'Move table')));
}

function noDinnerYetCard(ctx, trip, slot, guests, names) {
  return h('div', { class: 'card card--soft' },
    h('div', { class: 'act-name' }, `No dinner yet (${guests.length})`),
    guests.length === 0
      ? h('p', { class: 'muted nobody' }, 'Everybody has a table.')
      : [...guests].sort(alphabetical(names)).map((guest) =>
          h('button', {
            class: 'line line--button', type: 'button', disabled: Boolean(trip.archivedAt),
            onclick: () => startBookDinner(ctx, trip, guest, slot),
          }, h('span', {}, names.get(guest.id)), h('span', {}, placeLabel(guestPlace(trip, guest, slot))))));
}

// ---------- Guest-first booking flow (step 2a; unchanged) ----------

function blockedIfArchived(trip) {
  if (!trip.archivedAt) return false;
  showToast('This trip is archived: read-only. Un-archive it on the Trips screen to make changes.', true);
  return true;
}

function startBookDinner(ctx, trip, guest, slot) {
  if (blockedIfArchived(trip)) return;
  const names = displayNames(trip.guests);
  const candidates = dinnerPartyCandidates(trip, guest, slot);

  if (candidates.length === 0) return pickRestaurant(ctx, trip, slot, [guest]);

  const moverNames = joinNames([...candidates].sort(alphabetical(names)).map((g) => names.get(g.id)));
  openSheet({
    eyebrow: 'Travel party', title: 'Also book their travel party?',
    subtitle: `${names.get(guest.id)} · ${slot.half}, Day ${slot.day}`,
    body: [
      h('button', { class: 'btn', type: 'button', onclick: () => { closeSheet(); pickRestaurant(ctx, trip, slot, [guest, ...candidates]); } }, `Yes, book ${moverNames} too`),
      h('button', { class: 'btn btn--plain', type: 'button', onclick: () => { closeSheet(); pickRestaurant(ctx, trip, slot, [guest]); } }, `No, only ${names.get(guest.id)}`),
    ],
    cancelDanger: true,
  });
}

function pickRestaurant(ctx, trip, slot, group) {
  const restaurants = trip.restaurants.filter((r) => r.destinationId === slot.destinationId);
  const names = displayNames(trip.guests);

  openSheet({
    eyebrow: 'Book a table', title: joinNames(group.map((g) => names.get(g.id))),
    subtitle: `${slot.half}, Day ${slot.day} · pick a restaurant`,
    body: restaurants.map((r) => choiceRow({
      title: r.name, detail: r.mode === 'flexible' ? 'Flexible' : 'Strict',
      onclick: () => pickSeating(ctx, trip, slot, group, r),
    })),
  });
}

function pickSeating(ctx, trip, slot, group, restaurant) {
  const names = displayNames(trip.guests);
  openSheet({
    eyebrow: restaurant.name, title: 'Pick a seating time',
    subtitle: joinNames(group.map((g) => names.get(g.id))),
    body: [...restaurant.seatings].sort().map((seatingTime) => choiceRow({
      title: seatingTime, onclick: () => confirmBooking(ctx, trip, slot, group, restaurant, seatingTime),
    })),
  });
}

// Strict restaurant: the table the guests would get is BIGGER than they need (the table of their own size is taken). The leader is asked: take the
// bigger table (confirmed), or keep a table of their own size on top of the restaurant's list, as a Special request (owner's request, 15 Oct 2026).
// Returns that bigger table's size, or null when there is nothing to ask.
function biggerTableOffer(restaurant, preview, count) {
  if (restaurant.mode !== 'strict' || preview.status !== 'confirmed' || preview.tableIds.length !== 1) return null;
  const table = restaurant.tables.find((t) => t.id === preview.tableIds[0]);
  return table && table.size > count ? table.size : null;
}

function confirmBooking(ctx, trip, slot, group, restaurant, seatingTime) {
  const names = displayNames(trip.guests);
  const who = joinNames(group.map((g) => names.get(g.id)));
  const preview = dinnerFit(trip, restaurant, slot, seatingTime, group.length);
  const fits = preview.status === 'confirmed';

  const confirm = h('button', {
    class: `btn${fits ? '' : ' btn--danger'}`, type: 'button',
    onclick: () => saveBookDinner(ctx, trip, slot, restaurant, seatingTime, group.map((g) => g.id), null, who),
  }, fits ? 'Confirm' : 'Save as special request');

  const bigger = biggerTableOffer(restaurant, preview, group.length);
  const asExtra = bigger ? h('button', {
    class: 'btn btn--plain', type: 'button',
    onclick: () => saveBookDinner(ctx, trip, slot, restaurant, seatingTime, group.map((g) => g.id), null, who, true),
  }, `A table for ${group.length} as a Special request`) : null;
  if (bigger) confirm.textContent = `Put them on the free table for ${bigger}`;

  openSheet({
    eyebrow: fits ? 'Confirm booking' : 'No table free right now', title: `${restaurant.name}, ${seatingTime}`,
    subtitle: `${who} · table for ${plural(group.length, 'guest')}`,
    body: [
      fits ? null : notice(`This does not fit right now — it will be saved as a Special request for the local team to sort out.`),
      bigger ? notice(`The table for ${group.length} is taken at ${seatingTime}. A table for ${bigger} is free.`) : null,
      confirm,
      asExtra,
    ],
    cancelLabel: 'Cancel',
  });
}

// ---------- "By table" grid (step 2b) ----------

function byTablePage(ctx, trip, base, destination, slot, restaurants, restaurant, seatingParam) {
  const seatings = [...restaurant.seatings].sort();
  const seating = seatings.includes(seatingParam) ? seatingParam : seatings[0];

  // Changing restaurant keeps the seating time being looked at (owner's request, 1 Oct 2026), so
  // someone who wants the second service can just tap through the restaurants. A restaurant that does
  // not offer that time opens on its own first seating instead.
  const restaurantStrip = strip(restaurants.map((r) => ({
    label: r.name, href: `${base}/${destination.id}/${slot.id}/${r.id}${r.seatings.includes(seating) ? `/${seating}` : ''}`, active: r.id === restaurant.id,
  })), true);
  const seatingStrip = strip(seatings.map((s) => ({
    label: s, href: `${base}/${destination.id}/${slot.id}/${restaurant.id}/${s}`, active: s === seating,
  })), true);

  const names = displayNames(trip.guests);
  const grid = dinnerTableGrid(trip, restaurant, slot, seating);

  // An occupied table (Strict or Flexible) renders as the same tappable card the Overview uses —
  // its head adds more guests, each chip moves that one guest off it. An empty Strict table has no
  // guests to show, so it stays a plain row (tap it to book it fresh).
  // A Special request table with no physical table (an extra table, or a group that did not fit) is not one of the restaurant's own tables: it is listed after them, in red.
  const extras = grid.mode === 'strict'
    ? trip.dinnerBookings.filter((b) => b.restaurantId === restaurant.id && b.slotId === slot.id && b.seating === seating && b.tableIds.length === 0 && dinnerCountIn(trip, b) > 0)
    : [];
  const rows = grid.mode === 'strict'
    ? [...grid.rows.map(({ table, booking, count }) => (booking
        ? tableCard(ctx, trip, names, slot, booking, `Table for ${table.size}`)
        : choiceRow({
            title: `Table for ${table.size}`, detail: 'Empty', side: capacityInfo(count, table.size).text,
            disabled: Boolean(trip.archivedAt),
            onclick: () => pickForEmptyTable(ctx, trip, slot, restaurant, seating, table),
          }))),
        ...extras.map((booking) => tableCard(ctx, trip, names, slot, booking, `Special request table (${plural(dinnerCountIn(trip, booking), 'guest')})`))]
    : [
        ...grid.rows.map(({ booking, count }) => tableCard(ctx, trip, names, slot, booking, `Table (${plural(count, 'guest')})`)),
        h('p', { class: 'muted' }, `${capacityInfo(grid.used, grid.seatsPerSeating).text} seated this seating`),
        h('button', {
          class: 'btn btn--plain', type: 'button', disabled: Boolean(trip.archivedAt),
          onclick: () => pickForNewFlexibleTable(ctx, trip, slot, restaurant, seating),
        }, '+ Start a new table'),
      ];

  return h('div', {}, restaurantStrip, seatingStrip, h('div', {}, rows));
}

// ---------- Moving a whole table (step 2c) ----------
//
// Every current guest of one table, moved together to a different restaurant and/or seating — the
// same simple pick-restaurant-then-seating-then-confirm flow the guest-first booking uses above
// (confirmBooking), not the "By table" grid's specific-table picker: the common case is "wrong
// restaurant/time entirely", and dinnerFit auto-picks the best fit at the destination either way,
// excluding the table's own current occupants from its own destination count (rules.js) so moving to
// a different table at the SAME restaurant/seating works too, not just a genuinely different one.

function startMoveTable(ctx, trip, slot, booking) {
  if (blockedIfArchived(trip)) return;
  const fromRestaurant = trip.restaurants.find((r) => r.id === booking.restaurantId);
  const names = displayNames(trip.guests);
  const guests = trip.guests.filter((g) => !g.leftAt && trip.bookings[g.id]?.[booking.slotId]?.bookingId === booking.id);
  const who = joinNames([...guests].sort(alphabetical(names)).map((g) => names.get(g.id)));
  pickMoveRestaurant(ctx, trip, slot, booking, fromRestaurant, who, guests.length);
}

function pickMoveRestaurant(ctx, trip, slot, booking, fromRestaurant, who, guestCount) {
  const restaurants = trip.restaurants.filter((r) => r.destinationId === slot.destinationId);
  openSheet({
    eyebrow: 'Move table', title: who,
    subtitle: `Currently ${fromRestaurant.name}, ${booking.seating} · pick a new restaurant`,
    body: restaurants.map((r) => choiceRow({
      title: r.name, detail: r.mode === 'flexible' ? 'Flexible' : 'Strict', current: r.id === fromRestaurant.id,
      onclick: () => pickMoveSeating(ctx, trip, slot, booking, fromRestaurant, r, who, guestCount),
    })),
  });
}

function pickMoveSeating(ctx, trip, slot, booking, fromRestaurant, toRestaurant, who, guestCount) {
  openSheet({
    eyebrow: toRestaurant.name, title: 'Pick a seating time', subtitle: who,
    body: [...toRestaurant.seatings].sort().map((seatingTime) => choiceRow({
      title: seatingTime, current: toRestaurant.id === fromRestaurant.id && seatingTime === booking.seating,
      onclick: () => confirmMoveTable(ctx, trip, slot, booking, fromRestaurant, toRestaurant, seatingTime, who, guestCount),
    })),
  });
}

function confirmMoveTable(ctx, trip, slot, booking, fromRestaurant, toRestaurant, seatingTime, who, guestCount) {
  const preview = dinnerFit(trip, toRestaurant, slot, seatingTime, guestCount, booking.id);
  const fits = preview.status === 'confirmed';

  const confirm = h('button', {
    class: `btn${fits ? '' : ' btn--danger'}`, type: 'button',
    onclick: () => saveMoveDinnerTable(ctx, trip, booking, toRestaurant, seatingTime, who),
  }, fits ? 'Confirm' : 'Save as special request');
  const bigger = biggerTableOffer(toRestaurant, preview, guestCount);
  const asExtra = bigger ? h('button', { class: 'btn btn--plain', type: 'button', onclick: () => saveMoveDinnerTable(ctx, trip, booking, toRestaurant, seatingTime, who, true) }, `A table for ${guestCount} as a Special request`) : null;
  if (bigger) confirm.textContent = `Put them on the free table for ${bigger}`;

  openSheet({
    eyebrow: fits ? 'Confirm move' : 'No table free right now', title: `${toRestaurant.name}, ${seatingTime}`,
    subtitle: `${who} · moving from ${fromRestaurant.name}, ${booking.seating}`,
    body: [
      fits ? null : notice('This does not fit right now — it will be saved as a Special request for the local team to sort out.'),
      bigger ? notice(`The table for ${guestCount} is taken at ${seatingTime}. A table for ${bigger} is free.`) : null,
      confirm,
      asExtra,
    ],
    cancelLabel: 'Cancel',
  });
}

// ---------- Shared multi-select guest picker ----------
//
// Every guest with no dinner yet this evening, ticked individually — unlike the guest-first flow
// above, this lets unrelated solos and pairs who don't know each other yet be combined onto one
// table in a single action (the owner's call, this session). Mirrors rollcall.js's own tick-row
// checkbox list. Flat and alphabetical, not grouped by travel party (the owner's call, 25 Sep
// 2026 — offerParty below still offers to add a ticked guest's party, just not as a standing label).

// ceiling: the capacity to check the running total against (null when there is none to show, e.g. a
// Strict special-request table with no table assigned — any number just becomes a Special request).
// baseUsed: how many are already seated there before this pick (0 for a fresh table).
function guestPicker(trip, slot, { eyebrow, title, subtitle, ceiling, baseUsed, confirmLabel = 'Confirm', onConfirm }) {
  const names = displayNames(trip.guests);
  const guests = trip.guests.filter((g) => !g.leftAt && guestPlace(trip, g, slot).kind !== 'dinner');

  if (guests.length === 0) {
    openSheet({ eyebrow, title, subtitle, body: [h('p', { class: 'empty' }, 'Everybody already has a table this evening.')], cancelLabel: 'Close' });
    return;
  }

  const checked = new Set();
  const status = h('div', { class: 'notice', hidden: true });
  // Live "0 / 2" (or "2" with no ceiling to show, e.g. a Special request with no table assigned),
  // top-right of the sheet, level with the title — the same running-count-as-you-go the owner asked
  // for (26 Sep 2026), so a table's fill state is visible at a glance while ticking guests, not just
  // read afterwards from a line of text. Red once over, exactly like an activity card's own count.
  const titleBadge = h('div', { class: 'count' }, ceiling === null ? '0' : capacityInfo(baseUsed, ceiling).text);
  const confirmBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => onConfirm([...checked]) }, confirmLabel);
  const list = h('div', {});

  const say = () => {
    confirmBtn.disabled = checked.size === 0;
    const total = baseUsed + checked.size;
    if (ceiling === null) {
      titleBadge.textContent = String(total);
      titleBadge.className = 'count';
    } else {
      const info = capacityInfo(total, ceiling);
      titleBadge.textContent = info.text;
      titleBadge.className = `count${info.tone === 'bad' ? ' count--bad' : ''}`;
    }
    if (checked.size === 0) { status.hidden = false; status.textContent = 'Pick at least one guest.'; return; }
    if (ceiling === null) { status.hidden = false; status.textContent = 'Will be saved as a Special request.'; return; }
    if (total > ceiling) { status.hidden = false; status.textContent = 'Over capacity — will be saved as a Special request.'; return; }
    status.hidden = true; // fits fine: the title badge already says so, nothing more to add here
  };

  // Ticking someone with unchecked travel-party members offers to tick them too — the same question
  // the guest-first flow asks up front, brought here since this picker is built for combining several
  // people at once (the owner's feedback, this session). One guest's prompt at a time; replaced or
  // cleared by the next tick, so it never piles up.
  const offerParty = (guest) => {
    const candidates = dinnerPartyCandidates(trip, guest, slot).filter((c) => !checked.has(c.id));
    if (candidates.length === 0) return;
    const moverNames = joinNames([...candidates].sort(alphabetical(names)).map((c) => names.get(c.id)));
    // The question must be answered, so it takes the whole screen (owner's request, 21 Oct 2026), over the list (kept underneath).
    openFullScreen({
      keepSheet: true, eyebrow: 'Travel party', title: `${names.get(guest.id)} travels with ${moverNames}`,
      body: [
        h('button', { class: 'btn', type: 'button', onclick: () => { for (const c of candidates) checked.add(c.id); closeFullScreen(); fill(); say(); } }, `Add ${moverNames} too`),
        h('button', { class: 'btn btn--plain', type: 'button', onclick: () => closeFullScreen() }, 'No, just them'),
      ],
    });
  };

  // The search matches by name only, exactly like the ordinary "Add guest" search elsewhere in the
  // app (move.js's startAddGuest) — never "also show their travel party" (the owner's call: searching
  // "Robert" must not surface Suzanne just because they travel together — offerParty above is the
  // deliberate, opt-in version of that). Ticks are kept in `checked` across searches (not just what's
  // currently on screen), so picking Robert, then searching "Suzanne" and picking her too, adds both
  // when confirmed.
  const fill = () => {
    const words = plain(search.value).split(/\s+/).filter(Boolean);
    const shown = guests.filter((g) => words.every((w) => plain(`${g.first} ${g.last}`).includes(w))).sort(alphabetical(names));
    putIn(list, ...(shown.length === 0
      ? [h('p', { class: 'empty' }, 'No guest matches that search.')]
      : shown.map((guest) => {
          const box = h('input', { type: 'checkbox', checked: checked.has(guest.id), 'aria-label': names.get(guest.id) });
          box.addEventListener('change', () => {
            if (box.checked) { checked.add(guest.id); offerParty(guest); } else { checked.delete(guest.id); }
            say();
          });
          return h('label', { class: 'tick-row' }, box, h('span', {}, names.get(guest.id)));
        })));
  };

  const search = h('input', {
    class: 'text-input', type: 'search', placeholder: 'Search guests',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search guests', oninput: fill,
  });

  say();
  fill();
  // status + Confirm sit in the sheet's footer (stays in view under the scrolling list, see ui.js),
  // not the scrollable body, so confirming a long guest list never needs a scroll to the bottom first
  // (the owner's feedback, 25 Sep 2026).
  openSheet({
    eyebrow, title, subtitle, titleBadge, body: [search, list], cancelLabel: 'Cancel',
    footer: [status, confirmBtn],
  });
}

function pickForEmptyTable(ctx, trip, slot, restaurant, seatingTime, table) {
  if (blockedIfArchived(trip)) return;
  guestPicker(trip, slot, {
    eyebrow: restaurant.name, title: `Table for ${table.size}`, subtitle: `${seatingTime} · pick who's sitting here`,
    ceiling: table.size, baseUsed: 0,
    onConfirm: (guestIds) => saveBookDinner(ctx, trip, slot, restaurant, seatingTime, guestIds, table.id, null),
  });
}

function pickForExistingBooking(ctx, trip, slot, restaurant, seatingTime, booking) {
  if (blockedIfArchived(trip)) return;
  const used = dinnerCountIn(trip, booking);
  const ceiling = dinnerBookingCapacity(restaurant, booking);
  guestPicker(trip, slot, {
    eyebrow: restaurant.name, title: 'Add to this table', subtitle: `${seatingTime} · ${plural(used, 'guest')} already here`,
    ceiling, baseUsed: used,
    onConfirm: (guestIds) => saveAddToDinnerTable(ctx, trip, booking, guestIds),
  });
}

// ---------- "+ New table" (Dining overview) ----------
// A table the restaurants give you as you go: pick the restaurant, the time (one of its seating times, or any other time), then tick who sits there.
// In a Strict restaurant it is an EXTRA table on top of the ones it listed: no table assigned, so it is saved as a Special request until sorted out.
function newTable(ctx, trip, slot) {
  if (blockedIfArchived(trip)) return;
  const restaurants = trip.restaurants.filter((r) => r.destinationId === slot.destinationId);
  openSheet({
    eyebrow: 'New table', title: 'Which restaurant?', subtitle: `${slot.half}, Day ${slot.day}`,
    body: restaurants.map((r) => choiceRow({ title: r.name, detail: r.mode === 'flexible' ? 'Flexible' : 'Strict: an extra table', onclick: () => newTableTime(ctx, trip, slot, r) })),
  });
}

function newTableTime(ctx, trip, slot, restaurant) {
  const timeInput = h('input', { class: 'text-input', type: 'time', 'aria-label': 'Other time', value: '19:00' });
  const go = (time, custom) => newTableGuests(ctx, trip, slot, restaurant, time, custom);
  openSheet({
    eyebrow: restaurant.name, title: 'What time?',
    body: [
      ...[...restaurant.seatings].sort().map((time) => choiceRow({ title: time, onclick: () => go(time, false) })),
      h('div', { class: 'form-label' }, 'Another time'),
      timeInput,
      h('button', { class: 'btn btn--plain', type: 'button', onclick: () => (timeInput.value ? go(timeInput.value, true) : showToast('Pick a time.', true)) }, 'Use this time'),
    ],
  });
}

function newTableGuests(ctx, trip, slot, restaurant, time, custom) {
  // Extra table: Strict (no table to assign) or a time the restaurant does not list. A listed time in a Flexible restaurant is an ordinary table.
  const extra = custom || restaurant.mode === 'strict';
  guestPicker(trip, slot, {
    eyebrow: restaurant.name, title: 'New table', subtitle: `${time} · pick who is sitting together`,
    ceiling: extra ? null : restaurant.maxTableSize, baseUsed: 0, confirmLabel: 'Book the table',
    onConfirm: (guestIds) => saveBookDinner(ctx, trip, slot, restaurant, time, guestIds, null, null, extra),
  });
}

function pickForNewFlexibleTable(ctx, trip, slot, restaurant, seatingTime) {
  if (blockedIfArchived(trip)) return;
  guestPicker(trip, slot, {
    eyebrow: restaurant.name, title: 'Start a new table', subtitle: `${seatingTime} · pick who's sitting together`,
    ceiling: restaurant.maxTableSize, baseUsed: 0, confirmLabel: 'Next',
    onConfirm: (guestIds) => confirmBooking(ctx, trip, slot, guestIds.map((id) => trip.guests.find((g) => g.id === id)), restaurant, seatingTime),
  });
}

// ---------- Saving ----------

let saving = false;
async function saveBookDinner(ctx, trip, slot, restaurant, seatingTime, guestIds, tableId, who, extra = false) {
  if (saving) return;
  saving = true;
  const result = await applyChange(ctx, trip.id, { type: 'book-dinner', slotId: slot.id, restaurantId: restaurant.id, seating: seatingTime, guestIds, tableId, ...(extra ? { extra: true } : {}) });
  saving = false;
  if (result.ok) {
    closeSheet();
    ctx.refresh();
    const tag = result.status === 'special-request' ? ' (Special request)' : '';
    showToast(who ? `${who} booked at ${restaurant.name}, ${seatingTime}${tag}` : `Table booked at ${restaurant.name}, ${seatingTime}${tag}`);
  } else {
    showToast(result.error, true);
  }
}

async function saveAddToDinnerTable(ctx, trip, booking, guestIds) {
  if (saving) return;
  saving = true;
  const result = await applyChange(ctx, trip.id, { type: 'add-to-dinner-table', bookingId: booking.id, guestIds });
  saving = false;
  if (result.ok) {
    closeSheet();
    ctx.refresh();
    showToast(`Added to the table${result.status === 'special-request' ? ' (now a Special request)' : ''}`);
  } else {
    showToast(result.error, true);
  }
}

async function saveMoveDinnerTable(ctx, trip, booking, restaurant, seatingTime, who, extra = false) {
  if (saving) return;
  saving = true;
  const result = await applyChange(ctx, trip.id, { type: 'move-dinner-table', bookingId: booking.id, restaurantId: restaurant.id, seating: seatingTime, ...(extra ? { extra: true } : {}) });
  saving = false;
  if (result.ok) {
    closeSheet();
    ctx.refresh();
    const tag = result.status === 'special-request' ? ' (Special request)' : '';
    showToast(`${who} moved to ${restaurant.name}, ${seatingTime}${tag}`);
  } else {
    showToast(result.error, true);
  }
}
