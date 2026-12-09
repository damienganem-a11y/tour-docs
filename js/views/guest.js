// Use > "By guest": the searchable list of guests, and one guest's whole trip, half-day after half-day.
// Typical use: sitting with a guest and going through their whole trip; reconfirming names on board
// (the sort switch next to Undo can list everybody by seat instead of alphabetically).
//
// On a guest's own page, a half-day already over is moved down under "Earlier in the trip" (compared
// day by day, in that half-day's OWN destination time zone, so a trip in several time zones is still
// right): the top of the list is always where you would look next.

import { contactsForTour } from '../contacts.js';
import { h } from '../dom.js';
import { formatTime, formatWeekdayDate, localDateNow } from '../time.js';
import { alphabetical, bySeat, plain, displayNames, partyLabel, guestPlace, splitPastSlots, bySlotOrder, PART_CODE, tourShort } from '../rules.js';
import { pageHead, destinationMenu, destinationSub } from './chrome.js';
import { startMove } from './move.js';
import { undoButton } from './undo.js';
import { USE_UNDO_SCOPE } from '../journal.js';
import { partiesOf } from './party.js';
import { putIn } from '../put.js';
import { face, faceBlock, photoSession } from './faceUi.js';
import { isAllergy } from '../dietary.js';
import { roomingStop } from './rooming.js';
import { servicesWaitingCount, guestServicesBlock, openServiceForm } from './services.js';
import { openGuestPreviewFor } from './preview.js';
import { openNeedsEditor } from './dietEdit.js';
import { openSheet } from '../ui.js';
import { icon } from './icons.js';
import { roomCount, roomOf } from '../rooming.js';

export function guestPage(ctx, trip, guestId) {
  const guest = trip.guests.find((g) => g.id === guestId);
  return guest ? guestDetail(ctx, trip, guest) : guestList(ctx, trip);
}

// ---------- The list of guests ----------

// Kept while the app stays open (like other screen toggles, e.g. a folded list elsewhere in Settings).
let sortMode = 'alpha'; // 'alpha' | 'seat' | 'party'
let seatDestination = 'all'; // in seat order: 'all', or the id of the one destination whose plans are shown for each guest

function sortToggle(ctx) {
  return h('button', {
    class: 'btn btn--plain btn--small', type: 'button',
    'aria-label': 'Switch how the guest list is sorted',
    onclick: () => { sortMode = sortMode === 'alpha' ? 'seat' : sortMode === 'seat' ? 'party' : 'alpha'; ctx.refresh(); },
  }, sortMode === 'alpha' ? 'Sort: A–Z' : sortMode === 'seat' ? 'Sort: Seat' : 'Sort: Party');
}

function guestList(ctx, trip) {
  const names = displayNames(trip.guests);
  // A guest who left the trip (Settings > Guests) is not shown here; bring them back there if needed.
  const comparator = sortMode === 'seat' ? bySeat(names) : alphabetical(names);
  const guests = trip.guests.filter((g) => !g.leftAt).sort(comparator);
  const count = h('p', { class: 'muted count-line' });
  const list = h('ul', { class: 'list' });

  // In seat order, a row reads "2C - Priya S." (the seat first, since that is what you are matching
  // against a boarding list); alphabetically it is just the name, as before.
  const rowTitle = (g) => (sortMode === 'seat' && g.seat ? `${g.seat} – ${names.get(g.id)}` : names.get(g.id));

  // In seat order, you can look at ONE destination (owner's request, 3 Oct 2026: reconfirming a destination from the front of the jet to the back):
  // each row then also lists what that guest has planned there, one short line per half-day ("D12 AM · Angkor"). Tap a line to change that half-day.
  const seatMode = sortMode === 'seat';
  const destination = seatMode && seatDestination !== 'all' ? trip.destinations.find((d) => d.id === seatDestination) : null;
  const slotsHere = destination ? trip.slots.filter((s) => s.destinationId === destination.id).sort(bySlotOrder) : [];
  const linesOf = (g) => slotsHere.map((slot) => {
    const place = guestPlace(trip, g, slot);
    const what = place.kind === 'activity' ? tourShort(place.activity)
      : place.kind === 'leisure' ? 'Leisure'
      : place.kind === 'dinner' ? `Dinner ${place.booking.seating}`
      : place.kind === 'waitlist' ? `Wait: ${tourShort(place.activity)}`
      : '⚠ ?';
    const bad = place.kind === 'blank' || place.kind === 'unknown';
    return h('button', { class: `seat-line${bad ? ' seat-line--bad' : ''}${place.kind === 'leisure' ? ' seat-line--leisure' : ''}`, type: 'button', disabled: Boolean(trip.archivedAt), onclick: () => startMove(ctx, trip, g, slot) },
      h('span', { class: 'seat-when' }, `D${slot.day} ${PART_CODE[slot.half] ?? slot.half}`), h('span', { class: 'seat-what' }, what));
  });

  // "Sort: Party": one row per travel party (every member's name is searched); a tap opens the party's whole trip (party.js).
  function fillParties(words) {
    const shown = partiesOf(trip).filter((party) => words.every((w) => party.members.some((g) => plain(`${g.first} ${g.last}`).includes(w))));
    count.textContent = `${shown.length} travel parties`;
    putIn(list, ...(shown.length === 0 ? [h('li', { class: 'empty' }, 'No party matches that search.')]
      : shown.map((party) => h('li', {}, h('a', { class: 'row', href: `#/trip/${trip.id}/use/party/${party.members[0].id}` },
          h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, party.members.map((g) => names.get(g.id)).join(', ')), h('div', { class: 'row-sub' }, party.members.length === 1 ? 'Travelling solo' : `${party.members.length} people`)),
          h('span', { class: 'row-chev', 'aria-hidden': 'true' }, '›'))))));
  }

  // Redraws the rows that match what was typed in the search box (the full name is searched too).
  function fill() {
    const words = seatMode ? [] : plain(search.value).split(/\s+/).filter(Boolean);
    if (sortMode === 'party') { fillParties(words); return; }
    const shown = guests.filter((g) => {
      const text = plain(`${g.first} ${g.last}`);
      return words.every((w) => text.includes(w));
    });

    count.textContent = shown.length === guests.length ? `${guests.length} guests` : `${shown.length} of ${guests.length} guests`;
    putIn(list, 
      ...(shown.length === 0
        ? [h('li', { class: 'empty' }, 'No guest matches that search.')]
        : shown.map((g) => (destination
            ? h('li', { class: 'seat-card' },
                h('a', { class: 'seat-head', href: `#/trip/${trip.id}/use/guest/${g.id}` }, h('span', { class: 'seat-title' }, rowTitle(g)), h('span', { class: 'row-chev', 'aria-hidden': 'true' }, '›')),
                h('div', { class: 'seat-lines' }, linesOf(g)))
            : h('li', {},
                h('a', { class: 'row row--face', href: `#/trip/${trip.id}/use/guest/${g.id}` },
                  face(g, 46),
                  h('div', { class: 'row-main' },
                    h('div', { class: 'row-title' }, rowTitle(g)),
                    h('div', { class: 'row-sub' }, partyLabel(trip, g, names)),
                    // A need is flagged on the list (the word only, so it can be read over a shoulder without detail): the page says the rest.
                    null),
                  // A need is a small coloured mark, never words: the list may be read with guests around (owner, 30 Nov 2026). Red = severe.
                  g.dietary ? h('span', { class: `diet-dot${isAllergy(g.dietary) ? ' diet-dot--severe' : ''}`, role: 'img', 'aria-label': isAllergy(g.dietary) ? 'Allergy' : 'Preference' }, '!') : null,
                  h('span', { class: 'row-chev', 'aria-hidden': 'true' }, '›'))))))
    );
  }

  // In seat order the search box is not needed (a guest is found by seat); a destination chooser takes its place.
  const chooser = destinationMenu([
    { label: 'All destinations', sub: 'One row per guest', active: !destination, onPick: () => { seatDestination = 'all'; ctx.refresh(); } },
    ...trip.destinations.map((d) => ({ label: d.name, sub: `${destinationSub(trip, d)} · each guest's plans there`, active: destination?.id === d.id, onPick: () => { seatDestination = d.id; ctx.refresh(); } })),
  ], { eyebrow: 'By seat', title: 'Which destination?' });

  const search = h('input', {
    class: 'text-input', type: 'search', placeholder: 'Search guests',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search guests',
    oninput: fill,
  });
  fill();

  // Two doors above the list (v0.153.0): the allergies with faces, and the photos still to take.
  const active = trip.guests.filter((g) => !g.leftAt);
  const needs = active.filter((g) => String(g.dietary ?? '').trim()).length;
  const withPhoto = active.filter((g) => g.photo).length;
  const canPhoto = ctx.roleFor(trip.id) !== 'viewer' && !trip.archivedAt;
  const doors = h('div', { class: 'menu guest-doors' },
    (() => { const waiting = servicesWaitingCount(trip, ctx.userFor?.(trip.id) ?? { role: 'owner' }); const open = (trip.services ?? []).filter((x) => x.status === 'requested' || x.status === 'proposed').length;
      return h('a', { class: 'menu-row', href: `#/trip/${trip.id}/use/services` },
        h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, 'Special requests'), h('span', { class: 'menu-hint' }, open ? `${open} being arranged${waiting ? `, ${waiting} for you to answer` : ''}` : 'Spa, hair, private guides and drivers')),
        h('span', { class: 'menu-side' }, waiting ? h('span', { class: 'tile-badge tile-badge--row' }, String(waiting)) : null, h('span', { class: 'row-chev' }, '›'))); })(),
    (() => { const stop = roomingStop(trip); const { withRoom, total } = roomCount(trip, stop);
      return h('a', { class: 'menu-row', href: `#/trip/${trip.id}/use/rooming` },
        h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, 'Rooming list'), h('span', { class: 'menu-hint' }, `${stop.name}: ${withRoom === total ? 'everybody has a room' : `${withRoom} of ${total} guests have a room`}`)),
        h('span', { class: 'menu-side' }, h('span', { class: 'row-chev' }, '›'))); })(),
    h('a', { class: 'menu-row', href: `#/trip/${trip.id}/use/dietary` },
      h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, 'Allergies & diets'), h('span', { class: 'menu-hint' }, needs ? `${needs} guest${needs === 1 ? '' : 's'}, with their photo` : 'Nobody has one written down')),
      h('span', { class: 'menu-side' }, needs ? h('span', { class: 'count' }, String(needs)) : null, h('span', { class: 'row-chev' }, '›'))),
    canPhoto && withPhoto < active.length ? h('button', { class: 'menu-row', type: 'button', onclick: () => photoSession(ctx, trip.id) },
      h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, 'Take the missing photos'), h('span', { class: 'menu-hint' }, `${withPhoto} of ${active.length} guests have a photo. One after the other, with Skip.`)),
      h('span', { class: 'menu-side' }, h('span', { class: 'row-chev' }, '›'))) : null);

  return h('div', {},
    pageHead({
      eyebrow: 'By guest',
      action: h('div', { class: 'head-actions' }, sortToggle(ctx), undoButton(ctx, trip, { scope: USE_UNDO_SCOPE })),
    }),
    sortMode === 'alpha' ? doors : null,
    seatMode ? chooser : search, count, list);
}

// ---------- One guest's trip ----------

const partyPeople = (trip, guest) => trip.guests.filter((g) => !g.leftAt && g.partyId === guest.partyId).length;

function guestDetail(ctx, trip, guest) {
  const names = displayNames(trip.guests);
  const { upcoming, earlier } = splitPastSlots(trip, localDateNow);

  return h('div', {},
    pageHead({ back: { href: `#/trip/${trip.id}/use/guest`, label: 'Guests' }, action: undoButton(ctx, trip, { scope: USE_UNDO_SCOPE }) }),
    // The guest's card (v0.153.0): the face, the name, the seat and party, then what must not be missed (an allergy, a note).
    h('div', { class: 'guest-card' },
      faceBlock(ctx, trip, guest),
      h('div', { class: 'guest-card-text' },
        h('h1', { class: 'title guest-name' }, names.get(guest.id),
          // The allergy is behind a red mark, read on a tap only (owner, 30 Nov 2026: "severe allergy" must never show with guests around).
          guest.dietary ? h('button', { class: `diet-dot diet-dot--big${isAllergy(guest.dietary) ? ' diet-dot--severe' : ''}`, type: 'button', 'aria-label': 'See the allergy or dietary need',
            onclick: () => openSheet({ eyebrow: names.get(guest.id), title: isAllergy(guest.dietary) ? 'Allergy' : 'Preference', cancelLabel: 'Close',
              body: [h('div', { class: `diet-card${isAllergy(guest.dietary) ? ' diet-card--severe' : ''}` }, guest.dietary),
                ctx.roleFor(trip.id) === 'owner' && !trip.archivedAt ? h('button', { class: 'btn btn--plain', type: 'button', onclick: () => openNeedsEditor(ctx, trip.id, guest.id) }, 'Change') : null] }) }, '!') : null),
        h('div', { class: 'subtitle' }, [guest.seat ? `Seat ${guest.seat}` : null, partyLabel(trip, guest, names), (() => { const stop = roomingStop(trip); const room = roomOf(stop, guest.id); return room ? `Room ${room} in ${stop.name}` : null; })(), guest.age ? `${guest.age} years` : null, guest.easyWalker ? 'Easy Walker' : null].filter(Boolean).join(' · ')))),
    guest.notes ? h('div', { class: 'note-card' }, h('div', { class: 'diet-card-head' }, 'Note'), h('div', {}, guest.notes)) : null,
    // What can be done for this guest, as clear tiles (owner, 30 Nov 2026: the small grey buttons were hard to see).
    h('div', { class: 'guest-actions' },
      ctx.roleFor(trip.id) !== 'viewer' && !trip.archivedAt && !guest.leftAt ? h('button', { class: 'guest-action', type: 'button', onclick: () => openServiceForm(ctx, trip.id, { guestIds: [guest.id] }) }, h('b', {}, '+'), h('span', {}, 'New request')) : null,
      partyPeople(trip, guest) > 1 ? h('a', { class: 'guest-action', href: `#/trip/${trip.id}/use/party/${guest.id}` }, h('b', {}, String(partyPeople(trip, guest))), h('span', {}, 'Whole party')) : null,
      ctx.roleFor(trip.id) === 'owner' ? h('button', { class: 'guest-action', type: 'button', onclick: () => openGuestPreviewFor(ctx, trip, guest.id) }, h('b', {}, icon('eye')), h('span', {}, 'See as this guest')) : null),
    guestServicesBlock(ctx, trip, guest),
    // Reached by an old link: this guest left the trip (Settings > Guests brings them back).
    guest.leftAt ? h('p', { class: 'notice' }, 'This guest left the trip. Bring them back in Settings › Guests.') : null,
    upcoming.map((slot) => slotRow(ctx, trip, guest, slot)),
    earlier.length > 0
      ? h('div', {}, h('h3', { class: 'section-title' }, 'Earlier in the trip'), earlier.map((slot) => slotRow(ctx, trip, guest, slot)))
      : null
  );
}

// One half-day row: when, what, where. What it says depends on the guest's place in that half-day.
// Tapping it opens the picker to change it.
function slotRow(ctx, trip, guest, slot) {
  const destination = trip.destinations.find((d) => d.id === slot.destinationId);
  const place = guestPlace(trip, guest, slot);
  let title, detail, kind;

  if (place.kind === 'activity') {
    kind = 'activity';
    title = place.activity.name;
    // The start time is shown in the local time of the destination.
    // v0.164.0: the guest's colour group on this tour and its guide (staff only), and the leader's note on a forced place.
    const split = (trip.splits ?? []).find((x) => x.activityId === place.activity.id && x.assignments[guest.id] !== undefined);
    const group = split?.groups.find((g) => g.id === split.assignments[guest.id]);
    const guides = group ? contactsForTour(trip, place.activity.id).filter((x) => x.assignment.groupId === group.id && x.contact.job === 'Guide').map((x) => x.contact.name) : [];
    detail = [destination.name, place.activity.startsAt ? formatTime(place.activity.startsAt, destination.timeZone) : '', place.activity.meeting,
      group ? `${group.name} group${guides.length ? `, guide ${guides.join(' & ')}` : ''}` : null, trip.bookings[guest.id]?.[slot.id]?.note ?? null]
      .filter(Boolean).join(' · ');
  } else if (place.kind === 'leisure') {
    kind = 'leisure';
    title = 'At leisure';
    detail = destination.name;
  } else if (place.kind === 'dinner') {
    kind = 'dinner';
    title = place.restaurant.name;
    detail = [destination.name, place.booking.seating, place.booking.status === 'special-request' ? 'Special request' : null]
      .filter(Boolean).join(' · ');
  } else if (place.kind === 'waitlist') {
    kind = 'waitlist';
    title = `Waitlist: ${place.activity.name}`;
    detail = destination.name;
  } else if (place.kind === 'unknown') {
    kind = 'unknown';
    title = '⚠ Unknown activity';
    detail = `"${place.raw}" is not one of the options`;
  } else {
    kind = 'blank';
    title = '⚠ Nothing chosen yet';
    detail = destination.name;
  }

  return h('button', {
    class: `slot slot--${kind}`, type: 'button', disabled: Boolean(trip.archivedAt),
    'aria-label': `Day ${slot.day} ${slot.half}: ${title}.${trip.archivedAt ? '' : ' Tap to change.'}`,
    onclick: () => startMove(ctx, trip, guest, slot),
  },
    h('div', { class: 'slot-when' }, h('div', {}, `Day ${slot.day}`), h('div', {}, slot.half), h('div', { class: 'slot-date' }, formatWeekdayDate(slot.date))),
    h('div', { class: 'slot-what' },
      h('div', { class: 'slot-title' }, title),
      detail ? h('div', { class: 'slot-detail' }, detail) : null),
    h('span', { class: 'row-chev', 'aria-hidden': 'true' }, '›'));
}
