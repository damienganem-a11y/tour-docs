// The roll call screen: #/trip/<id>/rollcall/<activityId>. One screen, two states:
//
//   1. THE ROLL CALL (check-in at departure)
//      - A search bar at the very top, then the vehicles (V1, V2...) and a + to add one. Tap a vehicle to choose it;
//        tap the chosen one again to see who is inside; long-press a vehicle to change its number.
//      - One tap on a guest puts them in the chosen vehicle and takes them off the list: no confirmation, speed
//        first. If their travel party is still expected, ONE question: "Also check in Susan S.?"
//        Undo (like Ctrl+Z) takes back the last tap.
//      - Long-press a guest: At leisure, or another tour of the same half-day.
//      - "Add guest": somebody from another tour joins this one and appears in the list (not put in a vehicle).
//      - "End roll call": lists everyone who did not show up; each name can be unticked; the rest go to At leisure.
//   2. THE ROLL CALL HAS ENDED: the vehicles and who was in them are kept (read only). "Re-open roll call" opens it
//      again, and puts back on the tour the guests End roll call had moved to At leisure. It can also be done from the
//      tour's card on the By destination screen (see reopenRollCall below).
// Every list is alphabetical by the name shown. Every tap goes through the one change function (changes.js).

import { h, pressable } from '../dom.js';
import { applyChange } from '../changes.js';
import { openSheet, closeSheet, showToast } from '../ui.js';
import { formatTime, formatMoment } from '../time.js';
import { alphabetical, displayNames, plain, plural, joinNames } from '../rules.js';
import { findRollCall, vehicleLabel, rollCallState } from '../rollcall.js';
import { openScanner } from './scanRollCall.js';
import { forcedPlacements } from '../journal.js';
import { pageHead } from './chrome.js';
import { undoButton } from './undo.js';
import { startMove, startAddGuest, choiceRow, notice } from './move.js';
import { putIn } from '../put.js';
import { icon } from './icons.js';
import { helpButton } from './help.js';
import { face } from './faceUi.js';

// What is remembered while the app is open, for each roll call and state: which vehicle the taps go into, and the search words.
const chosenVehicle = new Map();
const searchWords = new Map();

export function rollCallView(ctx, tripId, activityId) {
  const trip = ctx.trip(tripId);
  const activity = trip?.activities.find((a) => a.id === activityId);
  if (!trip || !activity) {
    return { node: h('div', { class: 'screen' }, pageHead({ back: { href: '#/', label: 'All trips' }, title: 'Roll call not found' })) };
  }

  const slot = trip.slots.find((s) => s.id === activity.slotId);
  const destination = trip.destinations.find((d) => d.id === slot.destinationId);
  const backTo = { href: `#/trip/${trip.id}/use/destination/${destination.id}/${slot.id}`, label: 'Touring' };
  const rollCall = findRollCall(trip, activity.id);

  if (!rollCall) {
    return {
      node: h('div', { class: 'screen' },
        pageHead({ back: backTo, eyebrow: 'Roll call', title: activity.name, subtitle: 'No roll call has been started for this tour.' })),
    };
  }

  const mode = rollCall.endedAt ? 'ended' : 'departure';
  // An archived trip has no roll call: this screen only looks, whatever state the roll call was left in.
  const archived = Boolean(trip.archivedAt);
  const key = `${rollCall.id}|${mode}`;
  const names = displayNames(trip.guests);
  const inOrder = alphabetical(names);
  const state = rollCallState(trip, rollCall);
  const label = (vehicle) => vehicleLabel(trip, vehicle);
  // In full words where there is room ("Vehicle 1" rather than "V1"), unless the trip has its own word for its vehicles ("Bus ", "Zodiac ").
  const fullLabel = (vehicle) => ((trip.vehicleLabel ?? 'V') === 'V' ? `Vehicle ${vehicle.number}` : label(vehicle));
  const selected = rollCall.vehicles.find((v) => v.id === chosenVehicle.get(key)) ?? rollCall.vehicles[0];
  chosenVehicle.set(key, selected.id);

  const pending = state.expected; // the guests still to come
  const inVehicle = (vehicle) => state.perVehicle.get(vehicle.id) ?? [];

  // Who runs this roll call: the person who started it, or the owner who took it over. Only that person (and the owner) can change it.
  const me = ctx.userFor ? ctx.userFor(trip.id) : ctx.owner;
  const runner = rollCall.runBy ?? rollCall.startedBy;
  // A colleague who is not the one running it only LOOKS (who is in which vehicle, how full they are): no tap checks anyone in, so there is no error to find out about later.
  // Anyone (but an Expert, who only looks) may take a roll call over; until a colleague does, they only look at the vehicles and who is inside.
  const readOnly = archived || me.role === 'viewer' || (me.role !== 'owner' && Boolean(runner) && runner.id !== me.id);
  const runnerNotice = archived || !runner || runner.id === me.id ? null : h('div', { class: 'card team-member' },
    h('div', { class: 'act-name' }, `${runner.name} started this roll call`),
    h('div', { class: 'muted' }, me.role === 'viewer' ? 'You can see the vehicles and who is inside.' : 'You can take it over: from then on only you can change it.'),
    me.role !== 'viewer' ? h('div', { class: 'card-actions' }, h('button', { class: 'btn btn--small', type: 'button', onclick: async () => { const result = await applyChange(ctx, trip.id, { type: 'rollcall-takeover', activityId: activity.id }); if (result.ok) { showToast('You are running this roll call now'); ctx.refresh(); } else showToast(result.error, true); } }, 'Take over')) : null);

  // Makes one change (or several together); if it works the screen is redrawn (keeping its place), if not a message says why.
  async function change(changes) {
    const result = await applyChange(ctx, trip.id, changes);
    if (result.ok) ctx.refresh(); else { showToast(result.error, true); ctx.refresh(); } // the redraw takes back the green tick shown at the tap (v0.161.0)
    return result;
  }
  const rollCallChange = (type, extra = {}) => ({ type, activityId: activity.id, ...extra });
  const countChange = (guest, vehicle) => rollCallChange('checkin', { guestId: guest.id, vehicleId: vehicle.id });

  // ---------- Vehicles ----------

  function chooseVehicle(vehicle) {
    chosenVehicle.set(key, vehicle.id);
    ctx.refresh();
  }

  // Who is inside a vehicle. During the roll call you can take somebody out or move them; after End roll call you only look.
  function showInside(vehicle) {
    const inside = [...inVehicle(vehicle)].sort(inOrder);
    const editable = mode !== 'ended' && !readOnly;

    openSheet({
      eyebrow: 'Roll call', title: `${label(vehicle)} · ${plural(inside.length, 'guest')} inside`, subtitle: activity.name,
      body: [
        inside.length === 0
          ? notice('Nobody is in this vehicle.')
          : inside.map((guest) => (editable
              ? choiceRow({ title: names.get(guest.id), detail: 'Tap to take out or move', onclick: () => guestInVehicle(guest, vehicle) })
              : h('div', { class: 'line' }, h('strong', {}, names.get(guest.id))))),
      ],
      cancelLabel: 'Close',
    });
  }

  function guestInVehicle(guest, vehicle) {
    const others = rollCall.vehicles.filter((v) => v.id !== vehicle.id);
    openSheet({
      eyebrow: label(vehicle), title: names.get(guest.id), subtitle: 'Where should they go?',
      body: [
        choiceRow({
          title: 'Back on the list', detail: 'Not checked in',
          onclick: async () => { closeSheet(); await change(rollCallChange('checkout', { guestId: guest.id })); },
        }),
        ...others.map((v) => choiceRow({ title: `Move to ${label(v)}`, onclick: async () => { closeSheet(); await change(countChange(guest, v)); } })),
      ],
    });
  }

  // Long-press a vehicle: change its number (for example V1 becomes V4 when the fleet is shared between tours).
  function renumber(vehicle) {
    const input = h('input', { class: 'text-input', type: 'number', inputmode: 'numeric', min: '1', max: '99', value: String(vehicle.number), 'aria-label': 'Vehicle number' });
    openSheet({
      eyebrow: 'Roll call', title: `Change the number of ${label(vehicle)}`, subtitle: 'A whole number. Two vehicles cannot have the same number.',
      body: [
        input,
        h('button', {
          class: 'btn', type: 'button',
          onclick: async () => {
            const result = await applyChange(ctx, trip.id, rollCallChange('vehicle-number', { vehicleId: vehicle.id, number: Number(input.value) }));
            if (result.ok) { closeSheet(); ctx.refresh(); } else showToast(result.error, true);
          },
        }, 'Save'),
      ],
    });
  }

  // The number under each vehicle: how many guests are inside.
  const countText = (vehicle) => String(inVehicle(vehicle).length);

  // Once the roll call has ended, an unused vehicle is just clutter: only show vehicles that carried
  // somebody. Re-opening brings the full fleet back (mode goes back to 'departure').
  const vehiclesShown = mode === 'ended' ? rollCall.vehicles.filter((v) => inVehicle(v).length > 0) : rollCall.vehicles;
  const vehicleButtons = vehiclesShown.map((vehicle) => {
    const button = h('button', {
      class: `vehicle${vehicle.id === selected.id && mode === 'departure' ? ' is-selected' : ''}`, type: 'button',
      'aria-label': `${label(vehicle)}, ${countText(vehicle)}.`,
    },
      h('span', { class: 'vehicle-label' }, label(vehicle)),
      h('span', { class: 'vehicle-count' }, `${countText(vehicle)} on board`));
    pressable(button, {
      tap: () => (mode === 'ended' || vehicle.id === selected.id ? showInside(vehicle) : chooseVehicle(vehicle)),
      long: () => { if (mode === 'departure' && !readOnly) renumber(vehicle); }, // only while the roll call is open
    });
    return button;
  });

  const addVehicle = readOnly ? null : h('button', {
    class: 'vehicle vehicle--add', type: 'button', 'aria-label': 'Add a vehicle',
    onclick: async () => {
      const result = await change(rollCallChange('vehicle-add'));
      if (result.ok) chosenVehicle.set(key, result.entries[0].vehicleId); // the new vehicle is ready for the next taps
    },
  }, '+');

  // ---------- The guests still expected ----------

  const forced = forcedPlacements(trip, ctx.journal(trip.id)); // guests who are on this tour by force show in orange
  const isForced = (guest) => forced.get(`${guest.id}|${slot.id}`)?.to.activityId === activity.id;

  // A tap on a name checks in THAT guest only, at once, no question (v0.158.0, owner's test of 30 Nov 2026). Their travel party has its own tile
  // next to the name ("+ Bruno"): one tap checks in the whole party together.
  const partnersOf = (guest) => pending.filter((g) => g.partyId && g.partyId === guest.partyId && g.id !== guest.id).sort(inOrder);
  function tapGuest(guest, withParty = false) {
    searchWords.delete(key); // the next guest is found with a fresh search
    const who = withParty ? [guest, ...partnersOf(guest)] : [guest];
    return change(who.map((g) => countChange(g, selected)));
  }

  // The list, alphabetical, filtered by what is typed in the search bar at the top.
  const list = h('div', {});
  function fillList() {
    const words = plain(searchWords.get(key) ?? '').split(/\s+/).filter(Boolean);
    const shown = [...pending].sort(inOrder).filter((g) => words.every((w) => plain(`${g.first} ${g.last}`).includes(w)));

    putIn(list, ...(shown.length === 0
      ? [h('p', { class: 'empty' }, pending.length === 0 ? 'Everybody is checked in.' : 'No guest matches that search.')]
      : shown.map((guest) => {
          if (readOnly) return h('div', { class: 'rc-guest' }, h('span', {}, names.get(guest.id)));
          // One line: the name (a tap checks that guest in: green, a buzz; a long press: not coming, or another tour), and, when their travel
          // party is still to come, a tile "+ Bruno" that checks in the whole party (v0.158.0; the three dots are gone, the long press stays).
          const row = h('button', { class: `rc-guest${isForced(guest) ? ' rc-guest--forced' : ''}`, type: 'button' },
            face(guest, 40), h('span', { class: 'rc-name' }, names.get(guest.id)), h('span', { class: 'rc-tick' }, icon('check')));
          pressable(row, {
            tap: () => { row.classList.add('is-done'); try { navigator.vibrate?.(25); } catch { /* no buzz on this phone */ } tapGuest(guest); },
            long: () => startMove(ctx, trip, guest, slot, { askParty: false }), // At leisure, or another tour: asks to confirm
          });
          const partners = partnersOf(guest);
          const party = partners.length === 0 ? null : h('button', { class: 'rc-party', type: 'button', 'aria-label': `Check in ${names.get(guest.id)} with ${joinNames(partners.map((g) => names.get(g.id)))}`,
            onclick: () => { row.classList.add('is-done'); try { navigator.vibrate?.(25); } catch { /* no buzz */ } tapGuest(guest, true); } },
            h('span', { class: 'rc-party-plus' }, '+'), h('span', {}, partners.length === 1 ? partners[0].first : `${partners.length} more`));
          return h('div', { class: 'rc-line' }, row, party);
        })));
  }

  const search = h('input', {
    class: 'text-input', type: 'search', placeholder: 'Search guests', value: searchWords.get(key) ?? '',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search guests',
    oninput: () => { searchWords.set(key, search.value); fillList(); },
  });
  fillList();

  // ---------- End roll call ----------

  // Lists everyone who did not show up. Each name has a tick: ticked = moved to At leisure, unticked = stays on
  // the tour (someone who joined on site). Then the roll call is closed; the vehicles and check-ins are kept.
  function endRollCall() {
    const absent = [...state.expected].sort(inOrder);
    const moving = new Set(absent.map((g) => g.id));
    const summary = h('div', { class: 'notice' });
    const say = () => {
      summary.textContent = absent.length === 0 ? 'Everybody is checked in.'
        : moving.size === 0 ? 'Nobody will be moved: everybody stays booked on this tour.'
        : `${plural(moving.size, 'guest')} will be moved to At leisure.`;
    };
    say();

    const rows = absent.map((guest) => {
      const box = h('input', { type: 'checkbox', checked: true, 'aria-label': names.get(guest.id) });
      box.addEventListener('change', () => { if (box.checked) moving.add(guest.id); else moving.delete(guest.id); say(); });
      return h('label', { class: 'tick-row' }, box, face(guest, 40), h('span', {}, names.get(guest.id)));
    });
    // Nobody is left behind without a word (v0.153.0): one message to every guest still missing, in their own guest app, before ending.
    const messageMissing = absent.length === 0 ? null : h('button', { class: 'btn btn--plain', type: 'button', onclick: () => messageMissingSheet(absent) },
      `Message the ${absent.length === 1 ? 'missing guest' : `${absent.length} missing guests`} first`);

    const confirm = h('button', {
      class: 'btn', type: 'button',
      onclick: async () => {
        const result = await applyChange(ctx, trip.id, rollCallChange('rollcall-end', { moveGuestIds: [...moving] }));
        if (result.ok) {
          closeSheet();
          ctx.refresh();
          showToast(moving.size > 0 ? `Roll call ended: ${plural(moving.size, 'guest')} moved to At leisure` : 'Roll call ended');
        } else showToast(result.error, true);
      },
    }, 'End roll call');

    openSheet({
      eyebrow: 'End roll call', title: `End the roll call for ${activity.name}?`,
      subtitle: `${state.checkedIn.length} checked in · ${absent.length === 0 ? 'nobody missing' : `${absent.length} did not show up`}. Untick anyone who joined on site.`,
      body: [summary, messageMissing, rows],
      footer: confirm, cancelDanger: true,
    });
  }

  // A message to the guests still missing, in their guest app (and by notification if they turned those on). Ready-written, can be changed.
  function messageMissingSheet(missing) {
    const where = activity.meeting ? ` at ${activity.meeting}` : '';
    const text = h('textarea', { class: 'text-input', rows: '4', maxlength: '1000', 'aria-label': 'Your message' },
      `We are about to leave for ${activity.name}${where}. We are waiting for you: please come now, or answer this message so we know.`);
    const send = h('button', { class: 'btn', type: 'button', onclick: async () => {
      send.disabled = true;
      const result = await ctx.messageGuests(trip.id, missing.map((g) => g.id), text.value);
      send.disabled = false;
      if (result.ok) { closeSheet(); showToast(`Sent to ${plural(result.count, 'guest')}. Their answers arrive in Messages.`); } else showToast(result.error, true);
    } }, `Send to ${plural(missing.length, 'guest')}`);
    openSheet({ eyebrow: 'Roll call', title: 'Message the missing guests', subtitle: joinNames(missing.map((g) => names.get(g.id))), body: [text], footer: send });
  }

  // ---------- The screen ----------

  const startTime = activity.startsAt ? formatTime(activity.startsAt, destination.timeZone) : '';
  const where = [destination.name, startTime];

  if (mode === 'ended') {
    const endedAt = `${formatMoment(rollCall.endedAt, destination.timeZone)} ${destination.name} time`;
    return {
      node: h('div', { class: 'screen' },
        pageHead({
          back: backTo, eyebrow: `Roll call ended · ${rollCall.endedBy?.name ?? ''}`, title: activity.name,
          subtitle: [...where, `${state.checkedIn.length} checked in`, endedAt].filter(Boolean).join(' · '),
        }),
        runnerNotice,
        h('div', { class: 'vehicles' }, vehicleButtons),
        readOnly ? null : undoButton(ctx, trip, { wide: true, scope: { rollCallId: rollCall.id } }),
        readOnly ? null : h('button', { class: 'btn', type: 'button', onclick: async () => { await reopenRollCall(ctx, trip.id, activity); } }, 'Re-open roll call'),
        h('p', { class: 'muted footer-note' }, archived
          ? 'This trip is archived: read-only. Tap a vehicle to see who was inside.'
          : 'The vehicles and who was in them are kept. Tap a vehicle to see who is inside. Re-open roll call puts back on the tour the guests End roll call moved to At leisure.')),
    };
  }

  const total = state.checkedIn.length + state.expected.length;
  return {
    node: h('div', { class: 'screen screen--rollcall' },
      h('div', { class: 'top-bar' }, h('a', { class: 'back-link', href: backTo.href }, '‹ Back to the tours'), h('span', { class: 'top-side' }, helpButton('rollcall'))),
      pageHead({
        eyebrow: `Roll call · started by ${rollCall.startedBy.name}`,
        title: activity.name,
        subtitle: where.filter(Boolean).join(' · '),
      }),
      // The one number that matters, large: how many are on board, out of how many.
      h('div', { class: 'rc-count', role: 'status' },
        h('span', { class: 'rc-count-big' }, String(state.checkedIn.length)), h('span', { class: 'rc-count-of' }, `of ${total} on board`),
        h('span', { class: 'rc-count-left' }, state.expected.length === 0 ? 'Everybody is here' : `${state.expected.length} still to come`)),
      // From five minutes before the departure, one tap writes to everyone still missing.
      !readOnly && pending.length > 0 && activity.startsAt && Date.now() > Date.parse(activity.startsAt) - 5 * 60000
        ? h('button', { class: 'btn btn--plain rc-late', type: 'button', onclick: () => messageMissingSheet([...pending].sort(inOrder)) }, `Message the ${pending.length === 1 ? 'missing guest' : `${pending.length} missing guests`}`) : null,
      runnerNotice,
      h('div', { class: 'vehicles' }, vehicleButtons, addVehicle),
      // Scan the guests' boarding passes (v0.146.0): the camera opens, each scan checks a whole family into the chosen vehicle.
      readOnly ? null : h('button', { class: 'btn btn--plain rc-scan', type: 'button', onclick: () => openScanner(ctx, trip.id, activity, { vehicleId: selected.id, onVehicle: (id) => chosenVehicle.set(key, id) }) }, icon('camera'), 'Scan boarding passes'),
      pending.length > 8 ? search : null,
      readOnly || pending.length === 0 ? null : h('p', { class: 'rc-hint' }, `Tap a name when the guest boards: they go into ${fullLabel(selected)}. "+" boards their travel party too. Hold a name: not coming, or another tour.`),
      list,
      readOnly ? null : h('button', { class: 'btn btn--plain', type: 'button', onclick: () => startAddGuest(ctx, trip, slot, activity) }, '+ Add a guest to this tour'),
      // Always in reach, at the bottom: take back the last tap, or finish.
      readOnly ? null : h('div', { class: 'rc-bar' },
        undoButton(ctx, trip, { scope: { rollCallId: rollCall.id } }),
        h('button', { class: 'btn', type: 'button', onclick: endRollCall }, 'End roll call'))),
  };
}

// Re-open roll call, from the roll call screen or from the tour's card: the roll call is open again and the guests
// End roll call moved to At leisure go back on the tour (as far as there are places). Returns the result of the change.
export async function reopenRollCall(ctx, tripId, activity) {
  const result = await applyChange(ctx, tripId, { type: 'rollcall-reopen', activityId: activity.id });
  if (!result.ok) { showToast(result.error, true); return result; }
  const reopened = result.entries[0];
  const words = ['Roll call re-opened'];
  if (reopened.putBackIds.length > 0) words.push(`${plural(reopened.putBackIds.length, 'guest')} put back on the tour`);
  if (reopened.leftOutNames.length > 0) words.push(`${joinNames(reopened.leftOutNames)} could not be put back: the tour is full`);
  // Straight into the roll call (if we are already on its screen, just redraw it: the same address does not redraw by itself).
  const address = `#/trip/${tripId}/rollcall/${activity.id}`;
  if (location.hash === address) ctx.refresh(); else ctx.go(address);
  showToast(words.join(' · '), reopened.leftOutNames.length > 0);
  return result;
}
