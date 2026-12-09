// Reading the journal: turning the list of entries into "actions" a person can read, and finding
// what Undo would undo. Plain functions: they never change anything.
//
// The journal is a flat list of entries (see changes.js). Entries made by ONE action (a couple moved
// together, a cancelled tour with all its guests, an undo) share a `batchId`. Here they are grouped
// back together, so the screen shows one card per action.

import { joinNames, plural, countIn, whoIsWhere } from './rules.js';

// The kinds of journal lines that belong to a roll call (see changes.js).
const ROLLCALL_TYPES = new Set(['rollcall-start', 'rollcall-end', 'rollcall-reopen', 'rollcall-takeover', 'checkin', 'checkout', 'vehicle-add', 'vehicle-number']);
// The return count was taken out of the app (v0.7.1). A phone that used it (v0.7.0) still has its lines in the journal:
// they stay readable, but can no longer be undone.
const RETURN_COUNT_TYPES = new Set(['return-start', 'return-in', 'return-out']);

// Entries of one action, in the order they were written (`n`), and actions in the order they happened (`seq`).
const inBatchOrder = (a, b) => (a.n ?? 0) - (b.n ?? 0);
const inTimeOrder = (a, b) => a.seq - b.seq || a.at.localeCompare(b.at);

// All the actions of a trip, oldest first. An action looks like:
//   { batchId, seq, at, who, place, slotId, slotLabel, entries, kind: 'move' | 'cancel-tour' | 'book-dinner' | 'add-to-dinner-table' | 'move-dinner-table' | 'undo', undone: true/false }
// `undone` is true when a later Undo took this action back.
export function groupBatches(entries) {
  const byBatch = new Map();
  for (const entry of entries) {
    if (!byBatch.has(entry.batchId)) byBatch.set(entry.batchId, []);
    byBatch.get(entry.batchId).push(entry);
  }
  const undone = new Set(entries.filter((e) => e.type === 'undo').map((e) => e.undoesBatchId));

  return [...byBatch.entries()].map(([batchId, list]) => {
    const sorted = [...list].sort(inBatchOrder);
    const first = sorted[0];
    const types = new Set(sorted.map((e) => e.type));
    // End roll call and Re-open roll call also move guests, but they are still roll call actions.
    const onlyRollCall = types.has('rollcall-end') || types.has('rollcall-reopen') || (!types.has('move') && [...types].some((t) => ROLLCALL_TYPES.has(t)));
    return {
      batchId, entries: sorted,
      seq: Math.max(...sorted.map((e) => e.seq ?? 0)), at: first.at, who: first.who,
      place: first.place, slotId: first.slotId, slotLabel: first.slotLabel,
      kind: types.has('undo') ? 'undo'
        : [...types].some((t) => RETURN_COUNT_TYPES.has(t)) ? 'old-return-count'
        : types.has('replace-destination') ? 'replace-destination'
        : types.has('cancel-tour') ? 'cancel-tour'
        : onlyRollCall ? 'rollcall'
        : types.has('edit-destination') ? 'edit-destination'
        : types.has('add-activity') ? 'add-activity'
        : types.has('edit-activity') ? 'edit-activity'
        : types.has('add-restaurant') ? 'add-restaurant'
        : types.has('edit-restaurant') ? 'edit-restaurant'
        : types.has('restaurant-card') ? 'restaurant-card'
        : types.has('set-program') ? 'set-program'
        // A book-dinner, add-to-dinner-table or move-dinner-table batch also contains one 'move'
        // entry per guest — must classify by its own kind, not fall through to 'move' below.
        : types.has('book-dinner') ? 'book-dinner'
        : types.has('add-to-dinner-table') ? 'add-to-dinner-table'
        : types.has('move-dinner-table') ? 'move-dinner-table'
        : types.has('edit-guest') ? 'edit-guest'
        : types.has('set-easy-walker') ? 'set-easy-walker'
        : types.has('save-together') ? 'save-together'
        : types.has('service') ? 'service'
        : types.has('set-rooms') ? 'set-rooms'
        : types.has('set-explore') ? 'set-explore'
        : types.has('set-contacts') ? 'set-contacts'
        : types.has('confirm-contact') ? 'confirm-contact'
        : types.has('delete-together') ? 'delete-together'
        : types.has('guest-left') ? 'guest-left'
        : types.has('guest-return') ? 'guest-return'
        : types.has('make-solo') ? 'make-solo'
        : types.has('join-party') ? 'join-party'
        : types.has('create-party') ? 'create-party'
        : types.has('archive-trip') ? 'archive-trip'
        : types.has('unarchive-trip') ? 'unarchive-trip'
        : types.has('delete-trip') ? 'delete-trip'
        : types.has('reinstate-trip') ? 'reinstate-trip'
        : types.has('add-split') ? 'add-split'
        : types.has('edit-split') ? 'edit-split'
        : types.has('delete-split') ? 'delete-split'
        : types.has('assign-guests') ? 'assign-guests'
        : types.has('set-split-state') ? 'set-split-state'
        : types.has('set-branding') ? 'set-branding'
        : types.has('erase-dietary') ? 'erase-dietary'
        : types.has('set-dietary') ? 'set-dietary'
        : types.has('set-photo') ? 'set-photo'
        : types.has('guest-links') ? 'guest-links'
        : types.has('rename-trip') ? 'rename-trip'
        : 'move',
      rollCallId: sorted.find((e) => e.rollCallId)?.rollCallId ?? null, // set when the action belongs to a roll call
      undone: undone.has(batchId),
    };
  }).sort(inTimeOrder);
}

// What the Undo button would undo: the latest action that is not an undo and not already undone.
// Pressing Undo again then reaches the action before it, and so on (like Ctrl+Z). Returns null if none.
// Undo scopes (see lastUndoable below), one per "section" of the app, so each screen's Undo only ever
// offers to take back something that belongs there.
export const USE_UNDO_SCOPE = ['move', 'cancel-tour'];                // By destination, By guest
export const DESTINATION_UNDO_SCOPE = ['edit-destination', 'replace-destination', 'add-activity', 'edit-activity']; // Settings > Touring
export const PROGRAM_UNDO_SCOPE = ['set-program']; // the daily program editor
export const DINING_UNDO_SCOPE = ['add-restaurant', 'edit-restaurant', 'restaurant-card']; // Settings > Dining
// Use > Dining's own Undo (Phase 3 step 2a/2b). A guest later moved off a table through the ordinary
// Move sheet is a plain 'move' batch — undoable from Touring/By guest's own Undo, not this one; a
// known, minor, accepted edge (see the step's plan).
export const DINING_USE_UNDO_SCOPE = ['book-dinner', 'add-to-dinner-table', 'move-dinner-table'];
export const GROUPS_UNDO_SCOPE = ['add-split', 'edit-split', 'delete-split', 'assign-guests', 'set-split-state'];
export const SERVICE_UNDO_SCOPE = ['service'];                       // Special requests (v0.155.0)
export const ROOMING_UNDO_SCOPE = ['set-rooms'];                     // Guests > Rooming list (v0.154.0)
export const EXPLORE_UNDO_SCOPE = ['set-explore'];                   // Settings > Explore maps
export const CONTACTS_UNDO_SCOPE = ['set-contacts', 'confirm-contact']; // Settings > Local team // Settings > Groups
export const BRANDING_UNDO_SCOPE = ['set-branding'];                 // Settings > Brand
export const GUEST_UNDO_SCOPE = ['edit-guest', 'guest-left', 'guest-return', 'make-solo', 'join-party', 'create-party', 'set-easy-walker', 'save-together', 'delete-together']; // Settings > Guests, Travel parties
// (a roll call screen uses { rollCallId } instead, scoped to that one roll call — see rollcall.js)

// scope narrows which action counts as "the last one", so each screen's Undo only offers to take back
// something that belongs there — opening a guest's page should never offer to undo a change made on a
// destination's tour, and vice versa. Omit it for the true trip-wide last action (used by Undo itself,
// which must always resolve to exactly what the button that was tapped showed).
//   scope undefined        any action
//   scope ['kind', ...]    only batches of one of these kinds (see groupBatches)
//   scope { rollCallId }   only batches of that one roll call (its start, check-ins, End roll call...)
export function lastUndoable(entries, scope) {
  const matches = (batch) => {
    if (!scope) return true;
    if (Array.isArray(scope)) return scope.includes(batch.kind);
    return batch.rollCallId === scope.rollCallId;
  };
  const candidates = groupBatches(entries).filter((b) => b.kind !== 'undo' && b.kind !== 'old-return-count' && b.kind !== 'erase-dietary' && b.kind !== 'set-dietary' && b.kind !== 'set-photo' && b.kind !== 'guest-links' && !b.undone && matches(b)); // erased information never comes back
  return candidates.length > 0 ? candidates[candidates.length - 1] : null;
}

// Who is in a tour RIGHT NOW because a move was forced (the dispatcher's decision), AND the tour is
// still actually over capacity right now. Returns a Map: "guestId|slotId" -> the journal line of that
// forced move (who approved it, who made it, when). Only the latest action for a guest in a half-day
// counts: if they were moved again afterwards, or the forced move was undone, they are no longer in
// the list. Checked live against the tour's current capacity (never cached on the entry itself, same
// principle as countIn/capacityInfo elsewhere) — the owner's feedback, 25 Sep 2026: once enough other
// guests have since left that tour for it to no longer be over capacity, a guest who was forced in is
// not "in the way" any more and should stop being shown in orange.
export function forcedPlacements(trip, entries) {
  const latest = new Map();
  for (const batch of groupBatches(entries)) {          // oldest first
    if (batch.kind === 'undo' || batch.undone) continue; // an undone action no longer counts
    for (const entry of batch.entries) {
      if (entry.type === 'move') latest.set(`${entry.guestId}|${entry.slotId}`, entry);
    }
  }
  return new Map([...latest].filter(([, entry]) => {
    if (!entry.forced) return false;
    const activity = trip.activities.find((a) => a.id === entry.to.activityId);
    return Boolean(activity) && countIn(trip, activity) > activity.capacity;
  }));
}

// Who's waiting for a full tour, oldest join first (FIFO) — the owner's promotion proposal always
// offers the first name here. Derived fresh from the journal AND checked live against who is
// CURRENTLY on the waitlist (never trust a join entry alone: the guest may since have been promoted,
// left the waitlist, or the whole tour cancelled and its waitlist swept away) — the same "don't trust
// history alone" principle as forcedPlacements above, including its exact "skip an undo action and
// anything it undid" rule. One side effect of mirroring that rule exactly (rather than a bespoke
// waitlist-only version of it): if a promotion is undone, the guest's ORIGINAL join entry — untouched,
// never itself undone — is what resurfaces as their latest qualifying entry, so they land back at their
// ORIGINAL spot in the queue, not the back of it. This matches how Undo behaves for everything else in
// the app (an exact reversal, never a fresh action with new consequences), and needs no extra
// bookkeeping to track "where they used to be" — it falls out of the same rule forcedPlacements
// already relies on.
// Returns actual guest objects (not journal entries), oldest join first, ready to hand straight to
// startMove/proposePromotion like any other guest.
export function waitlistOrder(trip, entries, activity) {
  const slot = trip.slots.find((s) => s.id === activity.slotId);
  if (!slot) return [];
  const currentlyWaiting = new Set((whoIsWhere(trip, slot).waitlisted.get(activity.id) ?? []).map((g) => g.id));
  const latest = new Map(); // guestId -> their latest "joined this activity's waitlist" entry (for its seq)
  for (const batch of groupBatches(entries)) {          // oldest first
    if (batch.kind === 'undo' || batch.undone) continue; // an undone action no longer counts
    for (const entry of batch.entries) {
      if (entry.type === 'move' && entry.to.kind === 'waitlist' && entry.to.activityId === activity.id) {
        latest.set(entry.guestId, entry);
      }
    }
  }
  return [...latest.values()]
    .filter((entry) => currentlyWaiting.has(entry.guestId))
    .sort((a, b) => a.seq - b.seq)
    .map((entry) => trip.guests.find((g) => g.id === entry.guestId));
}

// One line saying what an action did, e.g. "Moved Richard S. and Priya S. from Sintra palaces to At leisure".
export function summarize(batch) {
  if (batch.kind === 'undo') return `Undid: ${batch.entries[0].undoesSummary}`;

  if (batch.kind === 'cancel-tour') {
    const tour = batch.entries.find((e) => e.type === 'cancel-tour');
    return `Cancelled ${tour.activityLabel}${tour.guestCount > 0 ? ` (${plural(tour.guestCount, 'guest')} moved to At leisure)` : ''}`;
  }

  if (batch.kind === 'old-return-count') return 'Return count (no longer part of the app)';
  if (batch.kind === 'replace-destination') return summarizeReplaceDestination(batch);
  if (batch.kind === 'edit-destination') return summarizeEditDestination(batch.entries[0]);
  if (batch.kind === 'add-activity') { const e = batch.entries[0]; return `Added "${e.activityLabel}" (${e.slotLabel})`; }
  if (batch.kind === 'edit-activity') return summarizeEditActivity(batch.entries[0]);
  if (batch.kind === 'add-restaurant') { const e = batch.entries[0]; return `Added "${e.restaurantLabel}" (${e.slotLabel})`; }
  if (batch.kind === 'edit-restaurant') return summarizeEditRestaurant(batch.entries[0]);
  if (batch.kind === 'set-program') {
    const e = batch.entries[0];
    const count = (days) => ({ days: days.length, items: days.reduce((n, d) => n + d.items.length, 0) });
    const c = count(e.to.days);
    return `Daily program of ${e.slotLabel} saved (${plural(c.days, 'day')}, ${plural(c.items, 'item')})`;
  }
  if (batch.kind === 'restaurant-card') {
    const e = batch.entries[0];
    const dishes = (card) => (card?.sections ?? []).reduce((n, s) => n + s.items.length, 0);
    if (!e.to.card) return `"${e.restaurantLabel}": presentation and menu removed`;
    return `"${e.restaurantLabel}": presentation and menu saved (${dishes(e.to.card)} dishes)`;
  }
  if (batch.kind === 'book-dinner') return summarizeBookDinner(batch);
  if (batch.kind === 'add-to-dinner-table') return summarizeAddToDinnerTable(batch);
  if (batch.kind === 'move-dinner-table') return summarizeMoveDinnerTable(batch);
  if (batch.kind === 'edit-guest') return summarizeEditGuest(batch.entries[0]);
  if (batch.kind === 'set-easy-walker') return batch.entries[0].easyWalker ? `${batch.entries[0].guestName} is an Easy Walker` : `${batch.entries[0].guestName} is no longer an Easy Walker`;
  if (batch.kind === 'set-contacts' || batch.kind === 'confirm-contact' || batch.kind === 'set-explore' || batch.kind === 'set-rooms' || batch.kind === 'service') return batch.entries[0].what;
  if (batch.kind === 'save-together') return `Travelling together: "${batch.entries[0].togetherName}" (${plural(batch.entries[0].count, 'guest')})`;
  if (batch.kind === 'delete-together') return `Removed the group travelling together "${batch.entries[0].togetherName}"`;
  if (batch.kind === 'guest-left') return `${batch.entries[0].guestName} left the trip`;
  if (batch.kind === 'guest-return') return `${batch.entries[0].guestName} is back on the trip`;
  if (batch.kind === 'make-solo') return `${batch.entries[0].guestName} now has their own travel party (solo)`;
  if (batch.kind === 'join-party') return summarizeJoinParty(batch.entries[0]);
  if (batch.kind === 'create-party') return `New travel party: ${joinNames(batch.entries[0].guestNames)}`;
  if (batch.kind === 'rollcall') return summarizeRollCall(batch);
  if (batch.kind === 'archive-trip') return 'Archived the trip';
  if (batch.kind === 'unarchive-trip') return 'Un-archived the trip';
  if (batch.kind === 'delete-trip') return 'Deleted the trip';
  if (batch.kind === 'reinstate-trip') return 'Reinstated the trip';
  if (batch.kind === 'add-split') { const e = batch.entries[0]; return `Created the split "${e.splitName}" (${plural(e.to.groups.length, 'group')})`; }
  if (batch.kind === 'edit-split') { const e = batch.entries[0]; return `Edited the split "${e.splitName}"`; }
  if (batch.kind === 'set-split-state') { const e = batch.entries[0]; return e.validated ? `Validated the colour groups of "${e.splitName}": guests see them 30 minutes before departure` : `Put the colour groups of "${e.splitName}" back to draft`; }
  if (batch.kind === 'set-split-state') { const e = batch.entries[0]; return e.validated ? `Validated the colour groups of "${e.splitName}": guests see them 30 minutes before departure` : `Put the colour groups of "${e.splitName}" back to draft`; }
  if (batch.kind === 'delete-split') { const e = batch.entries[0]; return `Deleted the split "${e.splitName}"`; }
  if (batch.kind === 'assign-guests') {
    const e = batch.entries[0];
    const placed = e.moves.filter((m) => m.toGroupId !== null);
    const cleared = e.moves.length - placed.length;
    const toGroups = [...new Set(placed.map((m) => m.toGroupName))];
    const parts = [];
    const who = placed.length <= 3 ? joinNames(placed.map((m) => m.guestName)) : plural(placed.length, 'guest'); // 80 names would not read as one line
    if (placed.length > 0) parts.push(`Put ${who} in ${joinNames(toGroups)}`);
    if (cleared > 0) parts.push(`took ${plural(cleared, 'guest')} out of their group`);
    return `${parts.join(', ')} (${e.splitName})`;
  }
  if (batch.kind === 'set-dietary') { const e = batch.entries[0]; return `${e.hasNeed ? 'Updated' : 'Cleared'} the allergy and dietary information of ${e.guestName}`; }
  if (batch.kind === 'set-photo') { const e = batch.entries[0]; return `${e.hasPhoto ? 'Added a photo of' : 'Removed the photo of'} ${e.guestName}`; }
  if (batch.kind === 'erase-dietary') {
    const { count } = batch.entries[0];
    return `Erased the allergy and dietary information of ${plural(count, 'guest')} (the trip was archived)`;
  }
  if (batch.kind === 'guest-links') {
    const { action, count, guestName } = batch.entries[0];
    if (action === 'notify-settings') return 'The kinds of notification guests receive were changed';
    if (action === 'auto-settings') return 'The automatic reminders and alerts were changed';
    if (action === 'team-jobs') return `The jobs of ${batch.entries[0].who ?? 'a colleague'} were changed`;
    if (action === 'quick-replies') return 'The quick replies of Messages were changed';
    if (action === 'message-settings') return 'The reminder for unanswered guest messages was changed';
    if (action === 'games-settings') return 'When the Passport games open was changed';
    if (action === 'album-settings') return 'The settings of Our Album were changed';
    if (action === 'farewell') return 'The message guests read after the trip was changed';
    if (action === 'options-on' || action === 'options-off') return action === 'options-on' ? 'Guests can now see the other options of their tours' : 'Guests can no longer see the other options of their tours';
    if (action === 'asks-on' || action === 'asks-off') return action === 'asks-on' ? 'Guests can ask to switch tours from their app' : 'Guests can no longer ask to switch from their app: they come to the desk';
    const who = guestName ?? plural(count, 'guest');
    return action === 'create' ? `Created guest links for ${who}`
      : action === 'renew' ? `Made a new guest link for ${who} (the old one stopped working)`
      : action === 'switch-off' ? `Switched off the guest link of ${who}` : `Switched on the guest link of ${who}`;
  }
  if (batch.kind === 'set-branding') {
    const { from, to } = batch.entries[0];
    const changed = [];
    if ((from?.companyName ?? '') !== to.companyName) changed.push('company name');
    if ((from?.logo?.data ?? null) !== (to.logo?.data ?? null)) changed.push('logo');
    if ((from?.accent ?? '') !== to.accent) changed.push('colour');
    if ((from?.cardNote ?? '') !== to.cardNote) changed.push('card note');
    return `Changed the card branding${changed.length ? `: ${changed.join(', ')}` : ''}`;
  }
  if (batch.kind === 'rename-trip') { const e = batch.entries[0]; return `Renamed "${e.from}" to "${e.to}"`; }

  // Guests who went from the same place to the same place are told together.
  const groups = new Map();
  for (const entry of batch.entries.filter((e) => e.type === 'move')) {
    const key = `${entry.from.label}|${entry.to.label}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const text = [...groups.values()]
    .map((list) => `Moved ${joinNames(alphaNames(list))}${list[0].from.kind === 'blank' ? '' : ` from ${list[0].from.label}`} to ${list[0].to.label}`)
    .join('; ');

  // A move into a full tour, decided by the dispatcher: say so, and who approved it if it was written down.
  const forced = batch.entries.filter((e) => e.forced);
  if (forced.length === 0) return text;
  const approvers = [...new Set(forced.map((e) => e.approvedBy).filter(Boolean))];
  return `${text} (forced${approvers.length > 0 ? `, approved by ${approvers.join(' and ')}` : ''})`;
}

// The guest names of some journal lines, alphabetical (the names are already the ones shown on screen).
const alphaNames = (entries) => entries.map((e) => e.guestName).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

// One line for one roll call action (a whole travel party checked in together is one action).
function summarizeRollCall(batch) {
  const entry = batch.entries[0];
  if (entry.type === 'rollcall-takeover') return `${entry.toName} took over the roll call from ${entry.fromName}: ${entry.activityLabel}`;
  if (entry.type === 'rollcall-start') return `Started the roll call: ${entry.activityLabel} (${entry.vehicles.join(', ')})`;
  if (entry.type === 'rollcall-end') {
    // The guests End roll call moved to At leisure are the "move" lines of the same action.
    const moved = alphaNames(batch.entries.filter((e) => e.type === 'move'));
    const parts = [`${entry.checkedInCount} checked in`];
    if (moved.length > 0) parts.push(`${moved.length} moved to At leisure by End roll call (${joinNames(moved)})`);
    if (entry.keptCount > 0) parts.push(`${entry.keptCount} stayed on the tour without a vehicle`);
    return `Ended the roll call: ${parts.join(', ')}`;
  }
  if (entry.type === 'rollcall-reopen') {
    // The guests put back on the tour are the "move" lines of the same action.
    const back = alphaNames(batch.entries.filter((e) => e.type === 'move'));
    const parts = [back.length > 0 ? `${plural(back.length, 'guest')} put back on the tour (${joinNames(back)})` : 'nobody had to be put back'];
    if (entry.leftOutNames.length > 0) parts.push(`${joinNames(entry.leftOutNames)} could not be put back: the tour is full`);
    return `Re-opened the roll call: ${parts.join(', ')}`;
  }
  if (entry.type === 'checkin') {
    if (batch.entries.length > 1) return `${joinNames(alphaNames(batch.entries))} checked in to ${entry.vehicleLabel}`;
    if (entry.fromVehicleLabel) return `${entry.guestName} moved from ${entry.fromVehicleLabel} to ${entry.vehicleLabel}`;
    return `${entry.guestName} checked in to ${entry.vehicleLabel}`;
  }
  if (entry.type === 'checkout') return `${entry.guestName} taken out of ${entry.fromVehicleLabel}`;
  if (entry.type === 'vehicle-add') return `Added ${entry.vehicleLabel}`;
  return `${entry.fromLabel} renumbered ${entry.toLabel}`; // vehicle-number
}

// What changed about a destination, in words ("Marrakech renamed to Fez, time zone set to Africa/Casablanca").
function summarizeEditDestination(entry) {
  const changed = [];
  if (entry.from.name !== entry.to.name) changed.push(`renamed to "${entry.to.name}"`);
  if (entry.from.country !== entry.to.country) changed.push(`country set to "${entry.to.country}"`);
  if (entry.from.timeZone !== entry.to.timeZone) changed.push(`time zone set to ${entry.to.timeZone}`);
  if (JSON.stringify(entry.from.facts ?? []) !== JSON.stringify(entry.to.facts ?? [])) changed.push(`fun facts changed (${(entry.to.facts ?? []).length})`);
  if ((entry.from.explorerStatus ?? null) !== (entry.to.explorerStatus ?? null)) changed.push(`Passport Explorer ${entry.to.explorerStatus === 'validated' ? 'switched on for guests' : 'switched off for guests'}`);
  return `${entry.from.name} ${changed.length > 0 ? changed.join(', ') : 'updated (nothing actually changed)'}`;
}

// A destination replaced by another: its tours cancelled and everybody moved to At leisure (their own lines
// are elsewhere in the same card), then the destination's own fields changed.
function summarizeReplaceDestination(batch) {
  const entry = batch.entries.find((e) => e.type === 'replace-destination');
  const parts = [];
  if (entry.cancelledCount > 0) parts.push(`${plural(entry.cancelledCount, 'tour')} cancelled`);
  if (entry.movedCount > 0) parts.push(`${plural(entry.movedCount, 'guest')} moved to At leisure`);
  return `Replaced ${entry.from.name} with ${entry.to.name}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}`;
}

// What changed about an activity, in words.
function summarizeEditActivity(entry) {
  const changed = [];
  if (entry.from.name !== entry.to.name) changed.push(`renamed to "${entry.to.name}"`);
  if (entry.from.meeting !== entry.to.meeting) changed.push('meeting point updated');
  if (entry.from.capacity !== entry.to.capacity) changed.push(`capacity set to ${entry.to.capacity === null ? 'no limit' : entry.to.capacity}`);
  if (entry.from.startsAt !== entry.to.startsAt) changed.push('time updated');
  if ((entry.from.short ?? '') !== (entry.to.short ?? '')) changed.push('short name updated');
  if (JSON.stringify(entry.from.info ?? null) !== JSON.stringify(entry.to.info ?? null)) changed.push('tour information updated');
  return `"${entry.from.name}": ${changed.length > 0 ? changed.join(', ') : 'updated (nothing actually changed)'}`;
}

// What changed about a restaurant, in words.
function summarizeEditRestaurant(entry) {
  const changed = [];
  if (entry.from.name !== entry.to.name) changed.push(`renamed to "${entry.to.name}"`);
  if (JSON.stringify(entry.from.seatings) !== JSON.stringify(entry.to.seatings)) changed.push('seating times updated');
  if (entry.from.mode !== entry.to.mode) changed.push(`mode set to ${entry.to.mode}`);
  else if (entry.to.mode === 'flexible' && (entry.from.seatsPerSeating !== entry.to.seatsPerSeating || entry.from.maxTableSize !== entry.to.maxTableSize)) changed.push('capacity updated');
  // Compare by size only (not id): reconcileTables (changes.js) may give an unchanged-size table a
  // fresh id incidentally; that alone must never read as "tables updated".
  else if (entry.to.mode === 'strict' && (JSON.stringify((entry.from.tables ?? []).map((t) => t.size)) !== JSON.stringify(entry.to.tables.map((t) => t.size)) || entry.from.joinable !== entry.to.joinable)) changed.push('tables updated');
  return `"${entry.from.name}": ${changed.length > 0 ? changed.join(', ') : 'updated (nothing actually changed)'}`;
}

// One table booked: who, where, when, and whether it needs the local team's attention.
function summarizeBookDinner(batch) {
  const entry = batch.entries.find((e) => e.type === 'book-dinner');
  const guestNames = alphaNames(batch.entries.filter((e) => e.type === 'move'));
  const tag = entry.status === 'special-request' ? ' — Special request' : '';
  return `Booked table for ${joinNames(guestNames)} at ${entry.restaurantLabel}, ${entry.seating}${tag}`;
}

// Guests added to an existing table (step 2b): who, where, and whether it now needs the local team's
// attention (only worth saying when the status actually changed — an add that stays Confirmed, or
// stays a Special request, is not a new development).
function summarizeAddToDinnerTable(batch) {
  const entry = batch.entries.find((e) => e.type === 'add-to-dinner-table');
  const guestNames = alphaNames(batch.entries.filter((e) => e.type === 'move'));
  const tag = entry.toStatus === 'special-request' && entry.fromStatus !== 'special-request' ? ' — now a Special request' : '';
  return `Added ${joinNames(guestNames)} to ${entry.restaurantLabel}, ${entry.seating}${tag}`;
}

// A whole table moved to another restaurant/seating: who, from where, to where, and whether it is
// now a Special request.
function summarizeMoveDinnerTable(batch) {
  const entry = batch.entries.find((e) => e.type === 'move-dinner-table');
  const guestNames = alphaNames(batch.entries.filter((e) => e.type === 'move'));
  const tag = entry.status === 'special-request' ? ' — Special request' : '';
  return `Moved table for ${joinNames(guestNames)} from ${entry.fromRestaurantLabel}, ${entry.fromSeating} to ${entry.restaurantLabel}, ${entry.seating}${tag}`;
}

// What changed about a guest's own name, in words.
function summarizeEditGuest(entry) {
  const changed = [];
  if (entry.from.first !== entry.to.first || entry.from.last !== entry.to.last) changed.push(`renamed to "${entry.to.first} ${entry.to.last}"`);
  if ((entry.from.seat ?? null) !== (entry.to.seat ?? null)) changed.push(entry.to.seat ? `seat set to ${entry.to.seat}` : 'seat cleared');
  return `${entry.guestName}${changed.length > 0 ? ` ${changed.join(', ')}` : ' updated (nothing actually changed)'}`;
}

// A guest joining another travel party, named by who is already in it (if anyone is left to name).
function summarizeJoinParty(entry) {
  const withWhom = entry.otherMemberNames.length > 0 ? ` with ${joinNames(entry.otherMemberNames)}` : '';
  const renamed = entry.fromType !== entry.toType ? `, now called "${entry.toType}"` : '';
  return `${entry.guestName} joined the travel party${withWhom}${renamed}`;
}

// Did this action force a move into a full tour?
export const wasForced = (batch) => batch.entries.some((e) => e.forced);

// The guests an action concerns (for searching by guest).
export const guestNamesOf = (batch) => [...new Set(batch.entries.filter((e) => e.guestName).map((e) => e.guestName))];

// What the Journal shows: one card per action, EXCEPT that everything that belongs to one roll call is folded
// into one card for that roll call (its check-ins are listed inside). Newest first.
//   { kind: 'batch', batch, batches: [batch], first, seq }
//   { kind: 'rollcall', rollCallId, batches: [oldest first], first, seq }
export function journalItems(batches) {
  const items = [];
  const byRollCall = new Map();
  for (const batch of batches) { // oldest first
    if (!batch.rollCallId) {
      items.push({ kind: 'batch', batch, batches: [batch], first: batch });
      continue;
    }
    if (!byRollCall.has(batch.rollCallId)) {
      const item = { kind: 'rollcall', rollCallId: batch.rollCallId, batches: [], first: batch };
      byRollCall.set(batch.rollCallId, item);
      items.push(item);
    }
    byRollCall.get(batch.rollCallId).batches.push(batch);
  }
  for (const item of items) item.seq = Math.max(...item.batches.map((b) => b.seq));
  return items.sort((a, b) => b.seq - a.seq);
}
