// Start-up and navigation.
//
// The app has a handful of screens ("views"). The address after the # in the URL says which one
// to show:
//     #/                              the Trips screen
//     #/trip/<id>/use/destination[/<destinationId>[/<slotId>]]   Use, Touring
//     #/trip/<id>/use/dining[/<destinationId>[/<slotId>[/<restaurantId>[/<seating>]]]]   Use, Dining
//       (restaurantId present: the "By table" grid for that restaurant, step 2b; absent: the overview)
//     #/trip/<id>/use/guest[/<guestId>]                          Use, By guest (a list, or one guest)
//     #/trip/<id>/settings                                       Settings
//     #/trip/<id>/rollcall/<activityId>                          the roll call of one activity
// Using the address means the iPhone's back gesture works as you would expect.
//
// Each view is a function that returns { node }: the screen content.

import { h } from './dom.js';
import {
  dbAll, dbDelete, dbGet, dbPut, saveTripAndJournal, withStores,
  getPushedChangeCount, bumpPushedChangeCount,
} from './db.js';
import { newId } from './ids.js';
import { guestSheetRows, slimSheet, contentKey, SLIM_SHEET_VERSION } from './guestSheet.js';
import { defaultBranding, tripAccent } from './loader.js';
import { makeOwner } from './users.js';
import { closeSheet, showToast, onSheetClosed } from './ui.js';
import { signOut as authSignOut, hasLiveSession, teamLinkFromAddress, existingSession } from './auth.js';
import {
  pushTrip, applyTripUpdate, pushJournalEntries, pushGuestSheets, pullTripList, pullTrip, pullJournalEntries, deleteTripRemote, decideSync,
  syncProbe, diagnoseSync, plainSyncError, watchServerChanges,
  createConfirmLink, pullContactAnswers, markContactAnswerApplied, listDisplayLinks, createDisplayLink, updateDisplayLink, uploadStreets, workerStatus,
  pushGuestShared, pullGuestRequests, answerGuestRequest, guestLinkStatus, pullGuestMessages, answerGuestMessage, sendGuestMessages, markGuestMessagesRead, pullGuestThreads, setGuestThreadFlag, saveMessageSettings, pullAlbum, saveAlbumSettings, albumLinks, albumUpload, albumAct, getPushPublicKey, saveOwnerPush, removeOwnerPush, notifyGuests, notifyMe, guestPushOverview, makeGuestCode, listScheduled, scheduleMessage, cancelScheduled, replaceAutoMessages, schedulerStatus,
  pullMyAccess, listMembers, teamSignInToken, roleOf, sendRequestRemote, pullRequests, claimRequest, finishRequest, reopenRequest, cancelRequestRemote, probeServerFeatures, listTeamMessages, sendTeamMessage, pullDocumentList, pullDocumentFile, pushDocument, deleteDocumentRemote, decideDocument, documentMeta, base64ToBlob,
} from './sync.js';
import { enqueue, applyChange, outsideScope, StaleTripError } from './changes.js';
import { inboxItems } from './inbox.js';
import { APP_VERSION } from './version.js';
import { resolveGuestRequest, guestRequestChange, guestAnswerText } from './guestRequests.js';
import { staffDisplayName } from './guestMessages.js';
import { inboxList, attentionCount, REMIND_DEFAULT } from './chat.js';
import { jobDotCount } from './teamJobs.js';
import { displaySheet, sheetKey } from './display.js';
import { myJobItems } from './views/today.js';
import { albumSettings } from './album.js';
import { notificationsFor, notifySettings } from './notifyRules.js';
import { plannedAutoMessages } from './scheduledMessages.js';
import { urlBase64ToUint8Array, subscriptionFields, pushCapability } from './pushUtil.js';
import { PASSCODE_CONFIG } from './passcode-config.js';
import { gateAvailable, checkPasscode, isUnlocked, rememberUnlock, forgetUnlock } from './gate.js';
import * as biometrics from './biometrics.js';
import { enablePullToRefresh } from './pullRefresh.js';
import { sameDocument } from './export.js';
import { dietaryErasureDue, teamLabel } from './rules.js';
import { applyTheme } from './theme.js';
import { passcodeView } from './views/passcode.js';
import { previewBar } from './views/preview.js';
import { welcomeView } from './views/welcome.js';
import { tripsView } from './views/trips.js';
import { tripView } from './views/trip.js';
import { rollCallView } from './views/rollcall.js';
import { putIn } from './put.js';

// What the app knows right now: who the owner is, every trip on this phone (by id), and the
// journal entries and saved export versions of each trip (by trip id; also stored on the phone,
// this is a copy in memory). `locked` is true while the access code has not been entered (see gate.js).
const state = { owner: undefined, trips: new Map(), journal: new Map(), exports: new Map(), locked: false };
// The person's role on each trip that is shared with them: 'owner', 'team' or 'viewer' (SPEC.md, Team). A trip that is not in
// this list is the person's own (a local trip, or one created here), so they are its owner. Kept on the device so it works offline.
const tripRoles = new Map();
const tripScopes = new Map(); // tripId -> the one destination an Advance is tied to (absent = the whole trip)
let roleNoticeSeen = {}; // tripId -> the role whose "what you can do" notice this person has read on this device
const tripModes = new Map(); // tripId -> 'full' when the owner unlocked this person (absent = simple version)
const tripApprovals = new Map(); // tripId -> 'review' when the owner wants to approve this person's changes first (absent = direct)
// Live editing: how far each trip is known to match the server on THIS device (the same number the database keeps in syncState, kept in memory so a
// screen can ask at once). A device whose copy is behind this number has changes the server has not seen: it must not write live.
const knownPushed = new Map();
// Trips whose two versions diverged (changes made here while offline, and somebody else changed the trip meanwhile): the owner chooses which to keep.
const conflictTrips = new Set();
async function markPushed(tripId, count) { await bumpPushedChangeCount(tripId, count); knownPushed.set(tripId, Math.max(knownPushed.get(tripId) ?? -1, count)); }

// Owner only: "Preview as View only / Team" (views/preview.js). While it is on, every screen is drawn as that role would see it, and nothing
// can be changed or sent. Kept per browser tab (sessionStorage), so closing the app always ends it.
let previewRole = (() => { try { const r = sessionStorage.getItem('tourdocs.preview'); return r === 'viewer' || r === 'team' ? r : null; } catch { return null; } })();
// Requests (SPEC.md, Team step B): what the server last said about them, and the ones made here that are not sent yet (kept on the device).
let requestRows = [];
// Requests from GUESTS (their app's "Ask to switch to this tour"): what the server last said. Never applied by themselves: the owner decides.
let guestRequestRows = [];
let guestThreadRows = [];  // the hand-made "unread" marks of the conversations
const guestMessageListeners = new Set(); // open chat windows, told when messages arrive
let guestMessageRows = []; // the guests' messages to the team (all trips this person owns), oldest first
let outbox = [];
// The team's conversation (Messages) and what the person has already seen in their inbox (kept on the device).
const teamMessageRows = new Map(); // tripId -> rows, oldest first
let inboxSeen = {}; // tripId -> ids of the inbox items already seen
// Does this browser hold a live online login? true / false, or null while unknown (not checked yet, or
// offline so it cannot be checked). Only `false` changes what the sync light says (see syncStatus).
let hasSession = null;
let biometricAsking = null;      // the Face ID request in progress, if any (see unlockWithBiometric)
let autoBiometricAsked = false;  // has the lock screen already popped Face ID up by itself this time?
// The company look every new trip starts with (Trips > My company), or null: kept on this device only.
let companyLooks = []; // the company looks saved on this device (owner's request, 18 Oct 2026: several companies, one chosen per trip)

// The small sync light shown on the Trips screen and inside a trip (see chrome.js's syncDot):
//   'offline'  no internet right now (navigator.onLine)
//   'pending'  online, but at least one push to Supabase has not finished/been confirmed yet
//   'synced'   online, nothing waiting
// pendingPushes counts pushes currently in flight; trackPush wraps every push call site (addTrip,
// duplicateTrip, commit, the boot-time backfill) so the light always reflects reality, and redraws
// the screen the moment it changes — the owner asked for it to update live, not just on navigation.
let pendingPushes = 0;
function trackPush(promise) {
  pendingPushes++;
  // Render right away so "pending" (orange) shows the instant a push starts, not only when the
  // owner happens to navigate while one is in flight — the light must update on its own, not just
  // as a side effect of some other redraw.
  if (state.owner) renderQuiet();
  // .finally() returns its OWN promise, separate from the one below that callers .catch() — and
  // .finally() re-throws after running its callback, so without this .catch() here too, a failed
  // push (e.g. offline) becomes an unhandled rejection even though the caller's .catch() runs fine.
  promise.finally(() => {
    pendingPushes--;
    if (state.owner) renderQuiet(); // reactive: clears back to "synced" without waiting for a navigation
  }).catch(() => {});
  return promise;
}
function syncStatus() {
  if (!navigator.onLine) return 'offline';
  if (hasSession === false) return 'nologin'; // online, but nothing can sync: must not read as "Online"
  return pendingPushes > 0 ? 'pending' : 'synced';
}

// Checks once whether this browser holds a live online login, then redraws the light. Never blocks.
let myEmail = null; // the signed-in address on this device (for "your jobs" on Today)
async function checkSession() {
  existingSession().then((me) => { if (me?.email && me.email !== myEmail) { myEmail = me.email; if (state.owner) renderQuiet(); } }).catch(() => {});
  const result = await hasLiveSession();
  if (result === null || result === hasSession) return;
  hasSession = result;
  if (state.owner) renderQuiet();
}

// Do this device and the server hold the SAME last action of a trip? (The lines of the journal with the trip's latest number, compared by id.)
async function sameHistory(tripId) {
  const n = state.trips.get(tripId)?.changeCount ?? 0;
  if (n === 0) return true;
  const mine = ctx.journal(tripId).filter((e) => e.seq === n).map((e) => e.id).sort();
  const theirs = (await pullJournalEntries(tripId, n - 1)).filter((e) => e.seq === n).map((e) => e.id).sort();
  return mine.length === theirs.length && mine.every((id, i) => id === theirs[i]);
}


// Pushes a trip (and, once accepted, its journal entries) and records how far this push actually
// got confirmed (Phase 2, step 2b) — the watermark pullSync uses to tell "server is just ahead, safe
// to auto-pull" apart from "this phone has its own unconfirmed changes, don't overwrite them". Only
// bumped on accepted:true: a rejected push means the server already had this changeCount or newer
// from elsewhere, so THIS push never actually landed and nothing here should be trusted as pushed.
// A push that never answers must not block the ones behind it for the whole session.
const withTimeoutMs = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('The server did not answer in time.')), ms))]);

// Pushes are made ONE AFTER THE OTHER (two quick changes, or a push and the 5-second check, must never write from the same starting version).
let pushChain = Promise.resolve();
function pushAndTrack(trip, entries = []) {
  const run = () => {
    const latest = state.trips.get(trip.id); // always the newest copy: it holds every earlier change too
    if (!latest) return Promise.resolve(); // the trip was erased meanwhile (Reset the demo): never send it back to the server
    return withTimeoutMs(pushOnce(latest, entries), 60000);
  };
  const result = pushChain.then(run, run);
  pushChain = result.catch(() => {});
  return result;
}

async function pushOnce(trip, entries) {
  if (ctx.roleFor(trip.id) !== 'owner') return; // a trip shared WITH this person is only ever read from the server
  try {
    // A trip already on the server is written ONLY from the version this device last saw there (so a colleague's live change can never be overwritten
    // by an older copy), together with every journal line the server has not got yet. A trip not on the server yet is simply sent.
    const base = knownPushed.get(trip.id) ?? -1;
    let accepted = false;
    if (base >= 0 && base < (trip.changeCount ?? 0)) {
      const unsent = ctx.journal(trip.id).filter((e) => (e.seq ?? 0) > base);
      const result = await applyTripUpdate(trip, base, unsent);
      if (result.stale) {
        // "Stale" is also what an earlier push of THIS device looks like if it landed first: then the server already has our last action.
        if (await sameHistory(trip.id)) accepted = true;
        else {
          syncInfo.lastError = 'Another device changed this trip while this one was offline: choose which version to keep (inbox).';
          if (!conflictTrips.has(trip.id)) { conflictTrips.add(trip.id); renderQuiet(); }
        }
      } else if (result.missing) accepted = (await pushTrip(trip)).accepted && (await pushJournalEntries(trip.id, ctx.journal(trip.id)), true);
      else accepted = result.accepted;
    } else if (base < 0) {
      accepted = (await pushTrip(trip)).accepted;
      if (accepted) await pushJournalEntries(trip.id, ctx.journal(trip.id)); // the whole journal, not only this call's lines: an earlier push may have failed
    }
    if (accepted) await markPushed(trip.id, trip.changeCount ?? 0);
    if (accepted || trip.guestLinks) sendGuestSheetsSoon(trip.id); // never throws: see below
    if (accepted) noteSyncOk();
  } catch (error) {
    noteSyncProblem(error);
    throw error;
  }
}

// The guests' personal sheets (Phase 5, the guest app): after a trip reaches the server, each guest who has a link gets their
// up-to-date sheet there. Only sheets that really changed are sent (compared with what this session last sent). A failure never
// breaks the trip's own sync: it is kept in guestSheetInfo, which Settings > Guest links shows.
const guestSheetInfo = { lastOkAt: null, error: null, sent: new Map(), heartbeatAt: new Map() };
const HEARTBEAT_MS = 6 * 3600000; // resend every sheet at least this often while the leader's phone is open, so guests can tell a fresh programme from a forgotten one
// After a change, the sheets are rebuilt once the taps stop (v0.163.0, owner's report of 10 Dec 2026: the app froze for seconds after each tap).
// A roll call or a run of moves makes one rebuild, 2.5 seconds after the last change, with the trip as it is then; never during a tap.
const sheetTimers = new Map();
function sendGuestSheetsSoon(tripId) {
  clearTimeout(sheetTimers.get(tripId));
  sheetTimers.set(tripId, setTimeout(() => {
    sheetTimers.delete(tripId);
    const trip = state.trips.get(tripId);
    if (trip) trackPush(sendGuestSheets(trip)).catch(() => {});
  }, 2500));
}
async function sendGuestSheets(trip, { force = false } = {}) {
  if (!trip.guestLinks) return;
  try {
    const now = new Date().toISOString();
    const rows = await slimRows(trip, guestSheetRows(trip, ''), force);
    const before = guestSheetInfo.sent.get(trip.id) ?? new Map();
    const signature = (row) => JSON.stringify(row);
    // Taken BEFORE updatedAt is written on the changed sheets below: otherwise the next round never matches and every sheet is sent again (v0.161.0).
    const sigOf = new Map(rows.map((r) => [r.token, signature(r)]));
    // Only the sheets that changed since this session last sent them (all of them after a forced send or on the first send).
    const beat = Date.now() - (guestSheetInfo.heartbeatAt.get(trip.id) ?? 0) > HEARTBEAT_MS; // time to refresh the "last updated" moment of all sheets
    const changed = rows.filter((row) => force || beat || before.get(row.token) !== signature(row));
    if (changed.length === 0 && before.size === rows.length) return; // nothing new, no link removed
    for (const row of changed) if (row.sheet) row.sheet.updatedAt = now;
    // what arrived is remembered group by group: after a failure in the middle, only the rest is sent again
    const arrived = new Map(before);
    guestSheetInfo.sent.set(trip.id, arrived);
    await pushGuestSheets(trip.id, changed, rows.map((r) => r.token), (group) => { for (const row of group) arrived.set(row.token, sigOf.get(row.token)); });
    guestSheetInfo.sent.set(trip.id, sigOf);
    if (beat || force) guestSheetInfo.heartbeatAt.set(trip.id, Date.now());
    guestSheetInfo.lastOkAt = now;
    guestSheetInfo.error = null;
  } catch (error) {
    guestSheetInfo.error = plainSyncError(error?.message);
  }
}

// Lighter programmes (v0.136.0): the part that is the same for every guest (tours, Passport games) goes once to the server, then each guest's own slim
// sheet (about 15 KB instead of 105). If the shared part cannot be saved (the database not updated yet), the full sheets are sent as before, so guests are
// never left with a programme that points to nothing.
const sharedSent = new Map(); // tripId -> the version of the shared part this session saved
async function slimRows(trip, rows, force) {
  const tours = {}; const ex = {};
  const slimmed = rows.map((row) => {
    if (!row.sheet || row.sheet.ended) return row;
    const { slim, shared } = slimSheet(row.sheet);
    Object.assign(tours, shared.tours); Object.assign(ex, shared.ex);
    return { ...row, sheet: slim };
  });
  if (!slimmed.some((r) => r.sheet?.v === SLIM_SHEET_VERSION)) return rows;
  const data = { tours, ex };
  const version = contentKey(JSON.stringify(data));
  try {
    if (force || sharedSent.get(trip.id) !== version) { await pushGuestShared(trip.id, version, data); sharedSent.set(trip.id, version); }
  } catch { return rows; } // the full sheets, as before
  return slimmed.map((r) => (r.sheet?.v === SLIM_SHEET_VERSION ? { ...r, sheet: { ...r.sheet, shared: version } } : r));
}

// What the "Sync details" sheet (behind the sync light) reports as the last success and last problem.
// Kept in memory only: it describes this session, and the sheet also asks the server live.
const syncInfo = { lastOkAt: null, lastError: null };
function noteSyncOk() { syncInfo.lastOkAt = new Date().toISOString(); syncInfo.lastError = null; }
function noteSyncProblem(error) { syncInfo.lastError = plainSyncError(error?.message); }

// The list of screens. The first one whose pattern matches the address is used.
const routes = [
  { pattern: /^#\/trip\/([^/]+)\/rollcall\/([^/]+)$/, view: rollCallView },
  { pattern: /^#\/trip\/([^/]+)\/(use|settings)(?:\/([a-z]+))?(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/, view: tripView },
  { pattern: /^#\/?$/, view: tripsView },
];

// Things every view is allowed to use.
const ctx = {
  get owner() { return state.owner; },
  get syncStatus() { return syncStatus(); },
  // Links this phone's existing owner (name and trips untouched) to a real online account, once a code
  // has been verified (views/onlineSignIn.js), then pushes what this phone has and pulls what it lacks.
  async linkOnlineAccount(id) {
    const owner = makeOwner(id, state.owner.name);
    await dbPut('settings', owner, 'owner');
    state.owner = owner;
    hasSession = true;
    render({ keepScroll: true });
    trackPush(backfillPush().then(() => pullSync())).catch(() => {});
  },
  // For the sheet behind the sync light: asks the server live and explains what is going on.
  async syncDetails() {
    let probe = null, probeError = null;
    if (navigator.onLine) {
      try { probe = await syncProbe(); } catch (error) { probeError = error?.message ?? 'unreachable'; }
    }
    const result = diagnoseSync({ online: navigator.onLine, probe, probeError, localCount: state.trips.size, ...syncInfo });
    return result;
  },
  get trips() { return [...state.trips.values()]; },
  get companyLooks() { return companyLooks; },
  // Saves a look in the device's list (a look with an id replaces the one with that id) and returns it.
  async saveCompanyLook(look) {
    const saved = { ...look, id: look.id ?? newId() };
    companyLooks = companyLooks.some((l) => l.id === saved.id) ? companyLooks.map((l) => (l.id === saved.id ? saved : l)) : [...companyLooks, saved];
    await dbPut('settings', companyLooks, 'companyLooks');
    return saved;
  },
  async deleteCompanyLook(id) {
    companyLooks = companyLooks.filter((l) => l.id !== id);
    await dbPut('settings', companyLooks, 'companyLooks');
    render({ keepScroll: true });
  },
  trip: (id) => state.trips.get(id),
  journal: (tripId) => state.journal.get(tripId) ?? [],
  documentsInfo: () => documentsInfo,
  // The role on this trip, and the person with that role: what the one change function checks (a viewer cannot change anything).
  roleFor: (tripId) => previewRole ?? tripRoles.get(tripId) ?? 'owner',
  scopeFor: (tripId) => (previewRole ? null : tripScopes.get(tripId) ?? null),
  // Live editing (SPEC.md, "Live editing"): may a change made on this device be written to the server at once, ahead of the other devices?
  // Needs: a live login, no preview, nothing unsent on this device, and, for a colleague, no "ask me first" from the owner. An Expert never writes.
  liveFor(tripId) {
    if (previewRole || !navigator.onLine || hasSession !== true) return false;
    const trip = state.trips.get(tripId);
    if (!trip || (knownPushed.get(tripId) ?? -1) < (trip.changeCount ?? 0)) return false;
    const role = ctx.roleFor(tripId);
    if (role === 'owner') return true;
    return (role === 'team' || role === 'advance') && tripApprovals.get(tripId) !== 'review';
  },
  // The notice about a colleague's role is shown once (a page that must be read), not at the top of every screen (owner's request, 21 Oct 2026).
  roleNoticeSeen: (tripId) => roleNoticeSeen[tripId] ?? null,
  async markRoleNoticeSeen(tripId, role) {
    roleNoticeSeen[tripId] = role;
    await dbPut('settings', roleNoticeSeen, 'roleNoticeSeen');
  },
  // The simple version of the app: for a colleague (Jet Staff or Advance) until the owner unlocks them (Settings > Team). The owner always has the full app.
  simpleFor(tripId) {
    const role = ctx.roleFor(tripId);
    return (role === 'team' || role === 'advance' || role === 'viewer') && tripModes.get(tripId) !== 'full';
  },
  get previewRole() { return previewRole; },
  setPreview(role) {
    previewRole = role === 'viewer' || role === 'team' ? role : null;
    try { if (previewRole) sessionStorage.setItem('tourdocs.preview', previewRole); else sessionStorage.removeItem('tourdocs.preview'); } catch { /* works without */ }
    render();
    if (!previewRole) backfillPush().catch(() => {}); // a change made in a Team preview is sent to the server now that this device is the owner again
  },
  // Settings > Guest links: how the last sending of the guests' sheets went, and a way to send them again right now.
  guestSheetStatus: () => ({ lastOkAt: guestSheetInfo.lastOkAt, error: guestSheetInfo.error }),
  checkGuestLinks: (tripId) => guestLinkStatus(tripId),
  async resendGuestSheets(tripId) {
    const trip = state.trips.get(tripId);
    if (trip) await sendGuestSheets(trip, { force: true });
    return ctx.guestSheetStatus();
  },
  userFor: (tripId) => ({ ...state.owner, role: ctx.roleFor(tripId), scope: ctx.scopeFor(tripId) }),
  // Requests: a Team colleague asks, the owner's device applies (sendRequest is called by the one change function).
  requestsFor: (tripId) => requestRows.filter((r) => r.trip_id === tripId),
  guestRequestsFor: (tripId) => guestRequestRows.filter((r) => r.trip_id === tripId),
  // Our Album (staff side): everything goes to the server's album function; the settings of the album are a trip setting (journaled, in the one change function).
  album: { pull: pullAlbum, links: albumLinks, upload: albumUpload, act: albumAct },
  // Explore maps (v0.145.0): saves a stop's offline street plan as a public file; returns its path in the bucket.
  uploadStreets: (tripId, destinationId, streets) => uploadStreets(tripId, destinationId, streets),
  // Reception links and lounge screens (v0.144.0): listed, made and changed on the server; what they show is kept up to date by syncDisplays.
  displays: {
    list: (tripId) => listDisplayLinks(tripId),
    async create(tripId, { kind, label, destinationId = null, showNames }) {
      const bytes = crypto.getRandomValues(new Uint8Array(18));
      const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const trip = state.trips.get(tripId);
      const sheet = displaySheet(trip, { destinationId, showNames });
      await createDisplayLink({ token, trip_id: tripId, kind, label: String(label ?? '').slice(0, 60), destination_id: destinationId, show_names: showNames, sheet, content_key: sheetKey(sheet), changed_by: state.owner?.name ?? null });
      displayChecked.delete(tripId);
      return token;
    },
    async update(tripId, token, fields) { await updateDisplayLink(token, fields); displayChecked.delete(tripId); syncDisplays(tripId); },
    address: (token, kind) => new URL(`display/${kind === 'screen' ? '?screen' : ''}#${token}`, new URL('./', location.href)).href,
  },
  // Reconfirm by link (v0.143.0): makes the guide's personal link on the server. Returns its address, or null when it could not be made (offline,
  // not signed in, database not updated): the message then goes without a link, and "They confirmed" is ticked by hand as before.
  async makeConfirmLink(tripId, { activityId, contactId, expiresAt, info }) {
    if (!state.owner || hasSession === false || !navigator.onLine) return null;
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { await createConfirmLink({ token, tripId, activityId, contactId, expiresAt, info }); } catch { return null; }
    return new URL(`confirm/#${token}`, new URL('./', location.href)).href;
  },
  guestMessagesFor: (tripId) => guestMessageRows.filter((r) => r.trip_id === tripId),
  // A staff member (owner or colleague) writes to a guest, as an answer or as the first word: saved on the server with their name and the exact time; the server
  // tells the guest by notification (if they turned those on). The message can never be edited or deleted afterwards.
  async answerGuestMessage(tripId, guestId, body) {
    const text = String(body ?? '').trim();
    if (!text) return { ok: false, error: 'Write your message first.' };
    const me = ctx.userFor(tripId);
    try { guestMessageRows = [...guestMessageRows, await answerGuestMessage(tripId, guestId, text, { id: state.owner.id, name: staffDisplayName(me.name, teamLabel(state.trips.get(tripId))) })]; }
    catch { return { ok: false, error: 'The message could not be sent. Check your connection and try again.' }; }
    render({ keepScroll: true });
    return { ok: true };
  },
  // One message to a whole group of guests (everyone, a tour, a colour group, a travelling-together group): it lands in each guest's own conversation.
  async messageGuests(tripId, guestIds, body) {
    const text = String(body ?? '').trim();
    if (!text) return { ok: false, error: 'Write your message first.' };
    if (guestIds.length === 0) return { ok: false, error: 'Nobody is in that group.' };
    const me = ctx.userFor(tripId);
    try { guestMessageRows = [...guestMessageRows, ...(await sendGuestMessages(tripId, guestIds, text, { id: state.owner.id, name: staffDisplayName(me.name, teamLabel(state.trips.get(tripId))) }))]; }
    catch { return { ok: false, error: 'The message could not be sent. Check your connection and try again.' }; }
    render({ keepScroll: true });
    return { ok: true, count: guestIds.length };
  },
  guestThreadsFor: (tripId) => guestThreadRows.filter((r) => r.trip_id === tripId),
  get myEmail() { return myEmail; },
  onGuestMessages(listener) { guestMessageListeners.add(listener); return () => guestMessageListeners.delete(listener); },
  // "Mark as unread" / "mark as read" by hand, for the whole staff of the trip. Shown at once, saved on the server.
  async flagGuestThread(tripId, guestId, flagged) {
    const others = guestThreadRows.filter((r) => !(r.trip_id === tripId && r.guest_id === guestId));
    guestThreadRows = [...others, { trip_id: tripId, guest_id: guestId, flagged }];
    updateAppBadge();
    try { await setGuestThreadFlag(tripId, guestId, flagged, state.owner.id); } catch { /* the next refresh brings the server's version */ }
    render({ keepScroll: true });
  },
  async openGuestConversation(tripId, guestId) {
    if (guestThreadRows.some((r) => r.trip_id === tripId && r.guest_id === guestId && r.flagged)) ctx.flagGuestThread(tripId, guestId, false);
    await markGuestMessagesRead(tripId, guestId).catch(() => {});
    guestMessageRows = guestMessageRows.map((m) => (m.trip_id === tripId && m.guest_id === guestId && m.direction === 'guest' && !m.read_at ? { ...m, read_at: new Date().toISOString() } : m));
    updateAppBadge();
  },
  async refreshGuestMessages() { await loadGuestMessages(); render({ keepScroll: true }); },
  // The owner says yes to a guest's request. mode: 'move' (needs a free place), 'waitlist' (joins the waiting list), 'force' (over capacity).
  // Returns { ok } or { ok: false, error, full? }: `full` tells the screen to offer the waiting list or going over capacity.
  async approveGuestRequest(id, mode = 'move') {
    await loadGuestRequests();
    const row = guestRequestRows.find((r) => r.id === id);
    const trip = row && state.trips.get(row.trip_id);
    if (!row || !trip || row.status !== 'pending') return { ok: false, error: 'This request is not waiting any more (the guest may have taken it back).' };
    const resolved = resolveGuestRequest(trip, row);
    if (!resolved.ok) return resolved;
    const result = await applyChange(ctx, trip.id, guestRequestChange(resolved, mode), { request: { id: row.id, at: row.created_at }, source: 'guest request' });
    if (!result.ok) return { ok: false, error: result.error, full: /full|over capacity|capacity/i.test(result.error ?? '') };
    await answerGuestRequest(row.id, 'approved', mode === 'waitlist' ? 'Waiting list' : mode === 'force' ? 'Over capacity' : null).catch(() => {});
    sendAnswer(row, row.note, mode === 'waitlist' ? 'waitlist' : 'approved');
    await loadGuestRequests();
    render({ keepScroll: true });
    return { ok: true };
  },
  async declineGuestRequest(id, note = '') {
    const row = guestRequestRows.find((r) => r.id === id);
    if (!row) return { ok: false, error: 'Unknown request.' };
    const reason = String(note ?? '').trim().slice(0, 200) || null;
    const recorded = await answerGuestRequest(id, 'declined', reason).catch(() => false);
    if (recorded) sendAnswer({ ...row, note: reason }, reason, 'declined');
    await loadGuestRequests();
    render({ keepScroll: true });
    return { ok: true };
  },
  async refreshGuestRequests() { await loadGuestRequests(); render({ keepScroll: true }); },
  // Notifications on THIS phone (owner): "a guest sent a request" arrives as a notification. Needs the app on the Home Screen (iPhone) and the
  // one-time setup of supabase/PUSH_SETUP.md. pushState() says what to show; enablePush() asks the phone and tells the server.
  async pushState() {
    const capability = pushCapability();
    if (!capability.supported) return { state: 'unsupported' };
    if (capability.needsInstall) return { state: 'install' };
    if (capability.denied) return { state: 'denied' };
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      return { state: existing && Notification.permission === 'granted' ? 'on' : 'off' };
    } catch { return { state: 'off' }; }
  },
  async enablePush() {
    const key = await getPushPublicKey();
    if (!key) return { ok: false, error: 'Notifications are not set up on the server yet (see supabase/PUSH_SETUP.md).' };
    if ((await Notification.requestPermission()) !== 'granted') return { ok: false, error: 'The phone did not allow notifications.' };
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    await saveOwnerPush(subscriptionFields(subscription));
    return { ok: true };
  },
  async disablePush() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) { await removeOwnerPush(subscription.endpoint).catch(() => {}); await subscription.unsubscribe(); }
    return { ok: true };
  },
  async testPush() { return notifyMe({ title: 'Tour Docs', body: 'Notifications work on this phone.' }); },
  // A short message to the guests of a trip who said "notify me" in their app (Settings > Guest links). Returns { sent }.
  async notifyGuestList(tripId, guestIds, title, body) { return notifyGuests(tripId, guestIds, { title, body, url: './', category: 'announcement', priority: 'info' }); },
  async notifyAllGuests(tripId, title, body, important = false) { return notifyGuests(tripId, undefined, { title, body, url: './', category: 'announcement', priority: important ? 'important' : 'info' }); },
  guestPushOverview: (tripId) => guestPushOverview(tripId),
  makeGuestCode: (tripId, guestId) => makeGuestCode(tripId, guestId),
  teamSignInToken: (tripId, email) => teamSignInToken(tripId, email),
  listScheduled: (tripId) => listScheduled(tripId),
  scheduleMessage: async (tripId, row) => { await scheduleMessage(tripId, row); },
  cancelScheduled: (id) => cancelScheduled(id),
  schedulerStatus: () => schedulerStatus(),
  refreshAutoMessages: (tripId) => syncAutoMessages(tripId),
  outboxFor: (tripId) => outbox.filter((r) => r.tripId === tripId),
  async sendRequest(tripId, changes) {
    outbox.push({ id: newId(), tripId, requesterName: state.owner.name, changes, requestedAt: new Date().toISOString() });
    await dbPut('settings', outbox, 'outbox');
    flushOutbox().catch(() => {});
  },
  async declineRequest(id, note = null) { await finishRequest(id, 'declined', note || null); await processRequests(); render({ keepScroll: true }); },
  askAgain: (tripId, changes) => applyChange(ctx, tripId, changes),
  approveForcedRequest: (id) => decideForcedRequest(id, 'approve'),
  waitlistForcedRequest: (id) => decideForcedRequest(id, 'waitlist'),
  declineForcedRequest: (id, note) => decideForcedRequest(id, 'decline', note),
  needsOwnerDecision: (row) => needsOwnerDecision(row),
  // Reset a demo trip (Trips > account > "Reset the demo"): the sample's own trips (by name) are erased here and on the server, ready to be loaded again fresh.
  async eraseTripsNamed(exactName) {
    // The EXACT name of the sample, never a part of it: a real trip with a similar name is never touched.
    for (const trip of [...state.trips.values()].filter((t) => t.name === exactName && ctx.roleFor(t.id) === 'owner')) await eraseTripEverywhere(trip);
    render();
  },
  // "Check this phone" (Settings > Control): what works and what does not, in plain words, for the person using this device.
  async checkPhone() {
    const rows = [];
    const add = (label, status, detail) => rows.push({ label, status, detail });
    // The version running, and the newest one on the web (asked without the phone's cache).
    add('App version', 'ok', APP_VERSION);
    if (navigator.onLine) {
      try {
        const text = await (await fetch(`./js/version.js?check=${Date.now()}`, { cache: 'no-store' })).text();
        const latest = text.match(/APP_VERSION = '([^']+)'/)?.[1];
        add('Newest version on the web', latest === APP_VERSION ? 'ok' : 'warn', latest === APP_VERSION ? 'This phone is up to date.' : `${latest}: close the app completely and open it again (twice if needed).`);
      } catch { add('Newest version on the web', 'warn', 'Could not be checked.'); }
    }
    const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    add('Opened as an app', standalone ? 'ok' : 'warn', standalone ? 'Yes (from the Home Screen).' : 'No: in a browser tab. Add it to the Home Screen so it keeps its memory and works offline.');
    add('Internet', navigator.onLine ? 'ok' : 'bad', navigator.onLine ? 'Online.' : 'Offline: changes are kept on this phone and sent later.');
    add('Signed in online', hasSession === true ? 'ok' : 'bad', hasSession === true ? `Yes (${state.owner?.name ?? ''}).` : 'No: open the sync light, then "Sign in online". Nothing is shared until you do.');
    if (navigator.onLine && hasSession !== true) add('Server', 'warn', 'Not checked: sign in online first (the sync light, top right). Live editing, control levels and the simple / full versions are checked after that.');
    if (navigator.onLine && hasSession === true) {
      try {
        const f = await probeServerFeatures([...state.trips.keys()][0] ?? null);
        add('Server: live editing', f.liveFunction ? 'ok' : 'bad', f.liveFunction ? 'Ready.' : 'Not working: the database updates 0016 to 0021 are not all applied.');
        add('Server: control levels and roles', f.controlLevels && f.requesterColumns ? 'ok' : 'bad', f.controlLevels && f.requesterColumns ? 'Ready.' : 'Missing: the database updates 0014 to 0018 are not all applied.');
        add('Server: simple and full versions', f.simpleFull ? 'ok' : 'warn', f.simpleFull ? 'Ready.' : 'Missing: the database update 0022 is not applied yet (everybody stays on the full version until then).');
        add('Server: team messages', f.teamMessages ? 'ok' : 'bad', f.teamMessages ? 'Ready.' : 'Missing: the database update 0017 is not applied.');
        // The server's own robot (v0.148.0): keeps programmes, reception pages, lounge screens and reminders fresh even when no phone is open.
        const robot = await workerStatus().catch(() => null);
        const ago = robot?.last_run ? Math.round((Date.now() - Date.parse(robot.last_run)) / 60000) : null;
        add('Server: keeps things fresh by itself', robot === null ? 'warn' : ago !== null && ago <= 15 ? (robot.problems ? 'warn' : 'ok') : 'bad',
          robot === null ? 'Could not be asked: the database update 0036 is not applied yet. Until then, this needs the owner\'s phone to be open.'
            : ago === null ? 'Installed, but it has not run yet. Check again in a few minutes.'
            : ago <= 15 ? `Yes: last ran ${ago <= 1 ? 'a minute ago' : `${ago} minutes ago`}.${robot.problems ? ` ${robot.problems} trip${robot.problems === 1 ? '' : 's'} could not be refreshed last time.` : ''}`
            : `Not running: last ran ${ago} minutes ago. Until it is back, programmes and screens only refresh while the owner's phone is open.`);
      } catch (error) { add('Server', 'bad', `Could not be asked (${error?.message ?? 'no answer'}).`); }
    }
    try { const { state: push } = await ctx.pushState(); add('Notifications on this phone', push === 'on' ? 'ok' : 'warn', { on: 'On.', off: 'Off: turn them on in More > This phone > Notifications.', denied: 'Blocked in the phone\'s settings.', install: 'Add the app to the Home Screen first.', unsupported: 'Not supported by this browser.' }[push] ?? push); } catch { /* not asked */ }
    try { const kept = await navigator.storage?.persisted?.(); if (kept !== undefined) add('Memory of the app', kept ? 'ok' : 'warn', kept ? 'Kept by the phone.' : 'The phone has not promised to keep it (usual on an iPhone). It is safe if you open the app now and then and keep a backup (More > Advanced > Backup).'); } catch { /* not supported */ }
    for (const trip of state.trips.values()) {
      const role = ctx.roleFor(trip.id);
      const scope = tripScopes.get(trip.id);
      const place = scope ? ` · ${trip.destinations.find((d) => d.id === scope)?.name ?? 'one destination'}` : '';
      const behind = (knownPushed.get(trip.id) ?? -1) < (trip.changeCount ?? 0);
      const detail = `${{ owner: 'Owner', team: teamLabel(trip), advance: 'Advance', viewer: 'Expert' }[role] ?? role}${place}${tripApprovals.get(trip.id) === 'review' ? ' · you ask before applying' : ''}. ${trip.changeCount ?? 0} changes. ${conflictTrips.has(trip.id) ? 'TWO VERSIONS: open the inbox.' : behind ? 'Changes not sent yet.' : 'In step with the server.'}`;
      add(`Trip ${trip.ref || trip.name}`, conflictTrips.has(trip.id) ? 'bad' : behind ? 'warn' : 'ok', detail);
      if (role !== 'viewer') add(`  Live editing on ${trip.ref || trip.name}`, ctx.liveFor(trip.id) ? 'ok' : 'warn', ctx.liveFor(trip.id) ? 'Your changes are applied at once.' : 'Not now (offline, not in step, or you ask before applying): your changes will go as requests or be sent later.');
      // What this phone received of the guests' messages for this trip (owner's report of 5 Nov 2026: no red number on one trip).
      if (role !== 'viewer') {
        const rows = guestMessageRows.filter((m) => m.trip_id === trip.id);
        const waiting = attentionCount(inboxList(rows, guestThreadRows.filter((r) => r.trip_id === trip.id), new Map()));
        const fromGuests = rows.filter((m) => m.direction === 'guest').length;
        add(`  Guest messages on ${trip.ref || trip.name}`, 'ok', rows.length === 0 ? 'None received by this phone.' : `${fromGuests} from guests, ${rows.length - fromGuests} from the staff. ${waiting} conversation${waiting === 1 ? '' : 's'} waiting (the red number).`);
      }
    }
    return rows;
  },
  // Two versions of a trip (this device offline vs somebody else): how many unsent changes this device holds, and the owner's choice.
  conflictFor: (tripId) => conflictTrips.has(tripId) && ctx.roleFor(tripId) === 'owner',
  unsentCount: (tripId) => new Set(ctx.journal(tripId).filter((e) => (e.seq ?? 0) > (knownPushed.get(tripId) ?? -1)).map((e) => e.batchId)).size,
  // 'theirs': take the server's version, and forget the changes made here (they were never sent). 'mine': keep this device's version and send it over the other.
  async resolveConflict(tripId, choice) {
    await enqueue(async () => {
      const unsent = ctx.journal(tripId).filter((e) => (e.seq ?? 0) > (knownPushed.get(tripId) ?? -1));
      if (choice === 'theirs') {
        for (const e of unsent) await dbDelete('journal', e.id);
        state.journal.set(tripId, ctx.journal(tripId).filter((e) => !unsent.includes(e)));
        await refreshTripNow(tripId, { announce: false });
      } else {
        const local = state.trips.get(tripId);
        const remote = await pullTrip(tripId);
        const serverCount = remote?.change_count ?? 0;
        const trip = structuredClone(local);
        trip.changeCount = Math.max(local.changeCount ?? 0, serverCount) + 1;
        const result = await applyTripUpdate(trip, serverCount, unsent);
        if (!result.accepted) throw new Error('The trip changed again in the meantime. Try once more.');
        await saveTripAndJournal(trip, []);
        state.trips.set(tripId, trip);
        await markPushed(tripId, trip.changeCount);
        trackPush(sendGuestSheets(trip)).catch(() => {});
      }
      conflictTrips.delete(tripId);
    });
    render({ keepScroll: true });
  },
  // The staff inbox and the team's messages (inbox.js, views/inbox.js, views/messages.js).
  teamMessagesFor: (tripId) => teamMessageRows.get(tripId) ?? [],
  async sendTeamMessage(tripId, body) {
    await sendTeamMessage(tripId, state.owner.name, body);
    await loadTeamMessages(tripId);
    render({ keepScroll: true });
  },
  inboxFor(tripId) {
    const trip = state.trips.get(tripId);
    if (!trip) return [];
    return inboxItems({
      trip, role: ctx.roleFor(tripId), userId: state.owner?.id,
      requests: requestRows.filter((r) => r.trip_id === tripId), guestRequests: guestRequestRows.filter((r) => r.trip_id === tripId), guestMessages: guestMessageRows.filter((r) => r.trip_id === tripId),
      messages: teamMessageRows.get(tripId) ?? [], holdsFor: (row) => canApprove(row), conflict: ctx.conflictFor(tripId), seen: new Set(inboxSeen[tripId] ?? []),
    });
  },
  async markInboxSeen(tripId, ids) {
    inboxSeen[tripId] = [...new Set([...(inboxSeen[tripId] ?? []), ...ids])].slice(-300);
    await dbPut('settings', inboxSeen, 'inboxSeen');
  },
  holdReason: (row) => holdReason(row),
  // Erases allergies, faces and "with dietary" documents of archived trips now (v0.161.0: called right after Archive, not up to a minute later).
  eraseArchivedNow: () => enforceDietaryExpiry(),
  canApprove: (row) => canApprove(row),
  // A colleague takes back a request that is still waiting: either not sent yet (still in the outbox) or waiting for the owner.
  async takeBackRequest(id) {
    if (outbox.some((r) => r.id === id)) { outbox = outbox.filter((r) => r.id !== id); await dbPut('settings', outbox, 'outbox'); render({ keepScroll: true }); return true; }
    const done = await cancelRequestRemote(id);
    await processRequests(); render({ keepScroll: true });
    return done;
  },
  async retryRequest(id) { await reopenRequest(id); await processRequests(); render({ keepScroll: true }); },
  exportsFor: (tripId) => (state.exports.get(tripId) ?? []).filter((r) => !r.deletedAt), // a document deleted here waits, hidden, until the server has been told
  go(hash) { location.hash = hash; },

  // Check the access code. If it is right, the phone remembers it for 30 days and the app opens.
  async tryUnlock(code) {
    if (!(await checkPasscode(code, PASSCODE_CONFIG))) return false;
    rememberUnlock();
    state.locked = false;
    render();
    return true;
  },

  // Face ID / Touch ID (biometrics.js): an optional, faster way past the same gate as tryUnlock above.
  get biometricAvailable() { return Boolean(window.PublicKeyCredential) && Boolean(PASSCODE_CONFIG) && gateAvailable(); },
  get biometricOn() { return biometrics.biometricRegistered(); },
  async enableBiometric() { await biometrics.enableBiometric(); render(); },
  disableBiometric() { biometrics.disableBiometric(); render(); },
  // Only ONE Face ID window at a time, and the automatic one only once per opening of the app: the lock screen is
  // redrawn whenever anything in the background updates (syncing, refreshing), and each redraw used to ask again
  // (owner saw four windows in a row, 1 Oct 2026). The button on the screen can always ask again by hand.
  unlockWithBiometric() {
    biometricAsking ??= biometrics.tryBiometricUnlock().then((ok) => {
      biometricAsking = null;
      if (!ok) return false;
      state.locked = false;
      render();
      return true;
    });
    return biometricAsking;
  },
  takeAutoBiometricTurn() { // true the first time only
    const first = !autoBiometricAsked;
    autoBiometricAsked = true;
    return first;
  },

  // Save the owner (asked once, on first launch — see welcome.js) and show the app. id is normally
  // the real Supabase account id, once signed in — but welcome.js also offers a "skip sign-in" local
  // path (a fresh, locally generated id, no Supabase account at all) for whenever sign-in itself is
  // the thing standing between the owner and using the app (26 Sep 2026: iPhone's Safari and an
  // installed Home Screen icon do not always share storage, so a magic link finished in Safari can
  // leave the icon stuck asking forever). Either way this saves the SAME local record; the only real
  // difference is that Phase 2's online backup push (sync.js) has nothing to authenticate as without
  // a real account, and silently does nothing — exactly like being offline already does.
  async saveOwner(name, id) {
    const owner = makeOwner(id, name);
    await dbPut('settings', owner, 'owner');
    state.owner = owner;
    location.hash = '#/';
    render();
  },

  // Used by trips.js: "Sign out" (mainly for testing sign-in again; also useful if the phone
  // changes hands). Clears the local sign-in, which is the real gate for offline use — the
  // Supabase call is best-effort and not awaited, so this never blocks on the network.
  async signOut() {
    await dbDelete('settings', 'owner');
    forgetUnlock(); // the next person on this phone types the PIN again (v0.161.0)
    biometrics.disableBiometric();
    authSignOut();
    location.hash = '#/';
    location.reload(); // also clears welcome.js's own leftover state from any earlier attempt
  },

  // Save a newly loaded trip on the phone. Also pushed to Supabase (Phase 2, step 2a: a safety-net
  // backup; pulling it onto another device is step 2b) — best-effort, not awaited: the local save
  // above is what matters, and already happened by the time this runs.
  async addTrip(trip) {
    await dbPut('trips', trip);
    state.trips.set(trip.id, trip);
    trackPush(pushAndTrack(trip)).catch(() => {});
  },

  // Used by trips.js: "Duplicate trip" (step 9). A brand new trip (its own id, not tied to the
  // original by anything but its content), keeping destinations, activities and settings, but with
  // guests, travel parties, bookings and roll calls all starting empty. Like addTrip, this is a fresh
  // trip being created, so it does not go through the single change function or the journal.
  async duplicateTrip(trip, name = `${trip.name} (copy)`) {
    const copy = {
      ...structuredClone(trip),
      id: newId(),
      name,
      loadedAt: new Date().toISOString(),
      changeCount: 0,
      archivedAt: null,
      deletedAt: null,
      parties: [],
      guests: [],
      bookings: {},
      dinnerBookings: [],
      rollCalls: [],
      guestLinks: {}, // a copy never inherits the originals' personal links (each link belongs to one trip's guest)
    };
    await dbPut('trips', copy);
    state.trips.set(copy.id, copy);
    trackPush(pushAndTrack(copy)).catch(() => {});
    return copy;
  },

  // Used by backup.js: restores a trip and its whole journal from a backup file (Settings >
  // Backup), replacing whatever this phone already has for that trip id (if anything).
  async restoreBackup(trip, journalEntries) {
    migrateTrip(trip); // a backup made before a later step shipped (see migrateTrip below)
    const staleKeys = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAllKeys(trip.id));
    await withStores(['trips', 'journal'], 'readwrite', (s) => {
      s.trips.put(trip);
      for (const key of staleKeys) s.journal.delete(key);
      for (const entry of journalEntries) s.journal.put(entry);
    });
    state.trips.set(trip.id, trip);
    state.journal.set(trip.id, journalEntries);
  },

  // Used by changes.js: save a changed trip together with its journal entries, then use the new trip.
  // Also pushed to Supabase (Phase 2, step 2a) — fire-and-forget: this promise resolves as soon as
  // the LOCAL save above completes, same as before this step, so a slow or absent connection never
  // makes changes.js's own change queue wait on the network (offline-first stays intact).
  async commit(trip, entries) {
    // Live path: the server is asked FIRST, with the version this change started from. If somebody else wrote in between, nothing is saved here:
    // this device refreshes its copy and doApply starts again on it. (An owner who cannot reach the server just saves here and sends it later.)
    const base = state.trips.get(trip.id)?.changeCount ?? 0;
    let sent = false;
    if (ctx.liveFor(trip.id)) {
      let result = null;
      // At most 15 seconds (v0.161.0): on a connection that hangs, the owner saves here and sends later; a colleague is told there is no connection.
      try { result = await Promise.race([applyTripUpdate(trip, base, entries), new Promise((_, no) => setTimeout(() => no(new Error('timeout: no answer from the server')), 15000))]); }
      catch (error) {
        if (ctx.roleFor(trip.id) !== 'owner') {
          // Said as it is: no right any more, or no connection (an owner just saves here and sends it later).
          const said = String(error?.message ?? '');
          if (/not allowed|permission|row-level/i.test(said)) throw new Error('You no longer have the right to change this trip. Ask the owner.');
          if (/fetch|network|timeout|offline|load failed/i.test(said)) throw new Error('No connection to the server, so nothing was changed. Try again when you are online.');
          throw new Error(`The server refused the change (${said.slice(0, 80)}). Nothing was changed.`);
        }
      }
      if (result && !result.accepted) { await refreshTripNow(trip.id); throw new StaleTripError(); }
      sent = Boolean(result?.accepted);
    }
    try {
      await saveTripAndJournal(trip, entries);
    } catch (error) {
      // The server already has the change: do not say "nothing was changed". The phone takes the server's copy back, so the screen and the server agree.
      if (sent) { await refreshTripNow(trip.id).catch(() => {}); notifyAfterChange(trip, entries); return; }
      throw error;
    }
    state.trips.set(trip.id, trip);
    state.journal.set(trip.id, [...ctx.journal(trip.id), ...entries]);
    if (sent) {
      await markPushed(trip.id, trip.changeCount ?? 0);
      if (ctx.roleFor(trip.id) === 'owner') sendGuestSheetsSoon(trip.id);
      noteSyncOk();
    } else trackPush(pushAndTrack(trip, entries)).catch(() => {});
    notifyAfterChange(trip, entries);
    syncAutoMessagesSoon(trip.id);
  },

  // Used by export.js: keep a PDF that was just built, so it can be found again in the Exports archive.
  // Making the same document again (same title, same kind of file) replaces the current one: the new copy becomes the
  // current document and the previous one moves to Archived, keeping its version number (owner's request, 1 Oct 2026).
  // Every change is stamped (updatedAt) and marked `dirty` until it has been sent to the server (see syncDocuments).
  async saveExport(tripId, record) {
    const now = new Date().toISOString();
    const replaced = sameDocument(ctx.exportsFor(tripId), record);
    const stamped = { ...record, updatedAt: now, dirty: true };
    for (const old of replaced) await putExport({ ...old, archivedAt: now, updatedAt: now, dirty: true });
    await putExport(stamped);
    syncDocumentsSoon();
  },

  // Archive housekeeping (Settings > Documents): rename a version, move it to Archived and back, delete it for good.
  async updateExport(tripId, recordId, changes) {
    const old = ctx.exportsFor(tripId).find((r) => r.id === recordId);
    if (!old) return;
    await putExport({ ...old, ...changes, updatedAt: new Date().toISOString(), dirty: true });
    syncDocumentsSoon();
  },
  async deleteExport(tripId, recordId) {
    const old = ctx.exportsFor(tripId).find((r) => r.id === recordId);
    if (!old) return;
    // Kept as a small hidden note (no file) until the server has been told, so another device never brings it back.
    await putExport({ id: old.id, tripId, title: old.title, format: old.format, deletedAt: new Date().toISOString(), dirty: true });
    syncDocumentsSoon();
  },

  // Redraw the current screen without jumping back to the top.
  refresh() { render({ keepScroll: true }); },
};

// A redraw that nobody asked for (the sync light changing, the connection coming back...) must never close a sheet the person is using: it waits
// until the sheet is closed. (Seen by the owner: a QR code appeared for half a second and vanished, because a background sync redrew the screen.)
let renderWaiting = false;
function renderQuiet() {
  if (document.body.classList.contains('sheet-open')) { renderWaiting = true; return; }
  render({ keepScroll: true });
}
onSheetClosed(() => { if (renderWaiting) { renderWaiting = false; render({ keepScroll: true }); } });

function render({ keepScroll = false } = {}) {
  const app = document.getElementById('app');
  renderWaiting = false;
  closeSheet({ keepFullScreen: true }); // a pick-list left open would be pointing at an old screen (a full-screen preview or question stays)
  updateAppBadge(); // the number on the app icon follows every change (a job done, a message answered)

  // Locked: nothing else is shown until the access code is entered.
  if (state.locked) {
    putIn(app, passcodeView(ctx).node);
    return;
  }

  // First launch: ask for the owner's name before anything else.
  if (!state.owner) {
    putIn(app, welcomeView(ctx).node);
    return;
  }

  const route = routes.find((r) => r.pattern.test(location.hash));
  if (!route) {
    location.replace('#/'); // unknown address: go home (this triggers render again)
    return;
  }

  // Inside a trip the app wears the company's colour; the Trips list and everything outside a trip stay neutral (neutral).
  applyLook(ctx.trip(location.hash.match(/^#\/trip\/([^/]+)/)?.[1]));

  const scrollY = window.scrollY; // remembered so refresh() can put the page back where it was
  const params = (location.hash.match(route.pattern) || []).slice(1).map((p) => p && decodeURIComponent(p));
  putIn(app, ...[previewBar(ctx), route.view(ctx, ...params).node].filter(Boolean));
  // A page that was just opened arrives with a short fade (v0.151.0); a page that is only redrawn after a change does not move at all.
  if (location.hash !== lastShownAddress) app.querySelector('.screen')?.classList.add('screen--arrive');
  lastShownAddress = location.hash;
  window.scrollTo(0, keepScroll ? scrollY : 0);
}
let lastShownAddress = null;

// The colour of the company, used where the neutral look uses yellow (buttons, the active tab, tags). The text on top of it is black or white,
// whichever reads better, so any company colour stays readable. A trip with no company name wears Tour Docs orange.
function applyLook(trip) {
  const root = document.documentElement.style;
  // Outside a trip (the Trips list): neutral, a warm taupe. Inside a trip: the trip's colour (company colour, else orange).
  const accent = trip ? tripAccent(trip.branding) : '#8a7a66'; // outside a trip: a neutral warm taupe (the Sand look makes soft tints of it)
  document.documentElement.removeAttribute('data-dark-company');
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
  root.setProperty('--yellow', accent);
  rememberSplash(trip);
  const light = (r * 299 + g * 587 + b * 114) / 1000;
  root.setProperty('--on-yellow', light > 150 ? '#000' : '#fff');
  if (light < 70) document.documentElement.setAttribute('data-dark-company', ''); // a very dark colour needs an outline on the black menu
}

// A trip saved before a later step shipped is missing whatever that step added. Applied to every
// trip loaded from IndexedDB or a backup file, before it is used.
//   Phase 3 step 1: `restaurants` may not exist yet.
//   Phase 3 step 2a: `dinnerBookings` may not exist yet; a Strict-mode restaurant saved before this
//     step stored `tableSizes` (plain numbers) instead of `tables` (each with a stable id, needed so
//     a booking can say exactly which table it occupies) — converted here, fresh ids all round since
//     nothing could reference a table before this step existed.
//   Phase 3 step 2b: `joinable` was removed (24 Sep 2026, the owner's call) — a stray leftover on a
//     restaurant saved before this step is simply dropped; nothing ever reads it again.
function migrateTrip(trip) {
  trip.splits ??= []; // groups (1 Oct 2026): a trip saved before then has none
  trip.branding ??= defaultBranding(); // confirmation cards (30 Sep 2026): a trip saved before then has none
  trip.restaurants ??= [];
  trip.dinnerBookings ??= [];
  trip.program ??= []; // daily program (17 Oct 2026): a trip saved before then has none
  for (const r of trip.restaurants) {
    if (r.mode === 'strict' && !r.tables && r.tableSizes) {
      r.tables = r.tableSizes.map((size) => ({ id: newId(), size }));
      delete r.tableSizes;
    }
    delete r.joinable;
  }
  return trip;
}

// index.html shows a boot splash (the app's name, with its own little animation) the instant the page
// opens, before this script has even run, so the phone never shows a blank screen while it starts.
// It is replaced by the real screen the moment start() below is ready — no artificial wait.

// The opening screen wears the company of the trip opened last (v0.152.0): its logo and name are kept on this phone (not the trip itself), so
// they can be shown before anything is loaded. A trip with no company look brings back the plain "Tour Docs".
const SPLASH_KEY = 'td-splash';
function rememberSplash(trip) {
  if (!trip) return; // outside a trip: keep what the last trip left
  try {
    const logo = trip.branding?.logo?.data ?? null; const name = trip.branding?.companyName ?? null;
    if (!logo && !name) { localStorage.removeItem(SPLASH_KEY); return; }
    const value = JSON.stringify({ logo: logo && logo.length < 400000 ? logo : null, name });
    if (localStorage.getItem(SPLASH_KEY) !== value) localStorage.setItem(SPLASH_KEY, value);
  } catch { /* no room or no storage: the plain opening screen */ }
}
function dressSplash() {
  try {
    const saved = JSON.parse(localStorage.getItem(SPLASH_KEY) ?? 'null');
    const nameBox = document.querySelector('.boot-splash .boot-name');
    if (!saved || !nameBox) return;
    if (saved.logo) { const img = document.createElement('img'); img.className = 'boot-logo-img'; img.alt = ''; img.src = saved.logo; nameBox.before(img); }
    if (saved.name) nameBox.textContent = saved.name;
  } catch { /* the plain opening screen */ }
}
dressSplash();

async function start() {
  applyTheme(); // light / dark look of this phone
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  try {
    state.owner = await dbGet('settings', 'owner');
    companyLooks = (await dbGet('settings', 'companyLooks')) ?? [];
    if (companyLooks.length === 0) { // the single look saved by an earlier version becomes the first of the list
      const single = await dbGet('settings', 'companyLook');
      if (single) { companyLooks = [{ ...single, id: newId() }]; await dbPut('settings', companyLooks, 'companyLooks'); }
    }
    for (const [id, role] of Object.entries((await dbGet('settings', 'tripRoles')) ?? {})) tripRoles.set(id, role);
    for (const [id, scope] of Object.entries((await dbGet('settings', 'tripScopes')) ?? {})) tripScopes.set(id, scope);
    for (const [id, approval] of Object.entries((await dbGet('settings', 'tripApprovals')) ?? {})) tripApprovals.set(id, approval);
    for (const [id, mode] of Object.entries((await dbGet('settings', 'tripModes')) ?? {})) tripModes.set(id, mode);
    roleNoticeSeen = (await dbGet('settings', 'roleNoticeSeen')) ?? {};
    outbox = (await dbGet('settings', 'outbox')) ?? [];
    inboxSeen = (await dbGet('settings', 'inboxSeen')) ?? {};
    for (const trip of await dbAll('trips')) { migrateTrip(trip); state.trips.set(trip.id, trip); knownPushed.set(trip.id, (await getPushedChangeCount(trip.id)) ?? -1); }
    for (const entry of await dbAll('journal')) {
      state.journal.set(entry.tripId, [...(state.journal.get(entry.tripId) ?? []), entry]);
    }
    for (const record of await dbAll('exports')) {
      state.exports.set(record.tripId, [...(state.exports.get(record.tripId) ?? []), record]);
    }
    await purgeExpiredTrips();
    // (the erasing of allergy information runs below, once the screen is up)
    // Ask the browser not to clear our saved data when the phone is short on space.
    navigator.storage?.persist?.();
  } catch (error) {
    // replaceChildren, not append: the boot splash above is full-height, so simply adding this
    // underneath it left the error invisible without scrolling — looking exactly like a hang.
    putIn(document.getElementById('app'), 
      h('div', { class: 'screen' }, h('div', { class: 'message' }, `This browser cannot save data on the device (${error.message}).`))
    );
    return;
  }
  // The access code is only asked for when one is set AND this page can check it (see gate.js).
  // With Face ID/Touch ID turned on (biometrics.js), the app locks itself on every reopen instead of
  // just remembering the code for 30 days — the biometric prompt makes that no burden.
  // A QR code made by the owner (a one-time sign-in token in the address) opens the sign-in screen without the PIN, but only on a phone where
  // nobody is signed in yet: the token is only proof once the server accepts it, and then welcome.js remembers the phone (rememberUnlock).
  // Before v0.161.0 the address alone unlocked any phone, a signed-in one included (found by a second review, 8 Dec 2026).
  const qrSignIn = Boolean(teamLinkFromAddress(location.search)) && !state.owner;
  state.locked = Boolean(PASSCODE_CONFIG) && gateAvailable() && !qrSignIn && (biometrics.biometricLockOn() || !isUnlocked());
  registerOffline(); // starts straight away, offline setup does not touch the screen

  window.addEventListener('hashchange', () => render());
  // The sync light (see syncStatus above) reacts to the phone's own connectivity changes, not just
  // to navigating: going through a tunnel or landing after a flight updates it right away. Coming
  // back online is also when this phone should catch up with any other phone on the same account
  // (Phase 2, step 2b) — not just re-render.
  window.addEventListener('online', () => {
    if (!state.owner) return;
    renderQuiet();
    trackPush(pullSync()).catch(() => {});
  });
  window.addEventListener('offline', () => { if (state.owner) renderQuiet(); });
  setInterval(() => refreshFromServer(), REFRESH_EVERY_MS);
  enablePullToRefresh(refreshByHand);
  setInterval(enforceDietaryExpiry, 60000); // erasing allergy information of archived trips works offline too
  document.addEventListener('visibilitychange', () => refreshFromServer({ force: true }));
  window.addEventListener('focus', () => refreshFromServer({ force: true }));
  render();
  enforceDietaryExpiry();

  // Phase 2: push this phone's own pending work first (step 2a's backfill), then pull whatever
  // changed on another phone signed into the same account (step 2b). Runs after render(), in the
  // background, so neither ever delays the offline boot paint.
  if (state.owner) {
    checkSession();
    trackPush(backfillPush().then(() => pullSync())).catch(() => {});
  }
}

// Catches this phone up with the server in both directions: pushes anything of its own the server
// doesn't have yet (a trip edited while offline, or a dropped pushJournalEntries call from an
// earlier, non-atomic push), then pulls anything another phone on the same account pushed that this
// phone doesn't have. Only push_trip/journal_entries reads/writes — no schema assumptions beyond
// what the owner's own Supabase project confirmed (26 Sep 2026).
async function backfillPush() {
  let remote;
  try { remote = await pullTripList(); } catch (error) { noteSyncProblem(error); return; } // offline, or not reachable yet: try again next boot
  const remoteById = new Map(remote.map((r) => [r.id, r.change_count]));
  for (const trip of state.trips.values()) {
    if (ctx.roleFor(trip.id) !== 'owner') continue; // shared with this person: nothing of theirs to send
    const serverCount = remoteById.get(trip.id);
    try {
      if (serverCount === undefined || serverCount < (trip.changeCount ?? 0)) {
        await pushAndTrack(trip, ctx.journal(trip.id));
      } else {
        // The trip row is already caught up server-side, but pushTrip and pushJournalEntries are not
        // atomic — a commit whose journal push was dropped (app closed, connection lost mid-way) is
        // never retried by anything else, so check for that gap here.
        const pushed = await getPushedChangeCount(trip.id);
        if ((pushed ?? -1) < (trip.changeCount ?? 0)) {
          // Same number of changes on both sides is NOT proof they are the same changes (two devices may each have made one): the last action's
          // journal lines must be the same on the server. If not, the two versions diverged: the owner chooses (inbox).
          if (serverCount === (trip.changeCount ?? 0) && !(await sameHistory(trip.id))) { if (!conflictTrips.has(trip.id)) { conflictTrips.add(trip.id); renderQuiet(); } continue; }
          await pushJournalEntries(trip.id, ctx.journal(trip.id));
          await markPushed(trip.id, trip.changeCount ?? 0);
        }
        await sendGuestSheets(trip); // once per boot, for the guests' links
      }
    } catch (error) { noteSyncProblem(error); /* try again next boot */ }
  }
}

// ---------- Requests from colleagues ----------
// A Team colleague's change waits in the outbox on their device until it has been sent (works offline), then the OWNER'S device claims it,
// applies it through the one change function (the journal says who asked, and when), and records the outcome.
let flushing = false;
async function flushOutbox() {
  if (flushing || outbox.length === 0 || hasSession === false || !navigator.onLine) return;
  flushing = true;
  try {
    for (const request of [...outbox]) {
      try {
        await sendRequestRemote(request);
        outbox = outbox.filter((r) => r.id !== request.id);
        await dbPut('settings', outbox, 'outbox');
      } catch { break; /* the next round tries again */ }
    }
  } finally { flushing = false; }
}

// The team's messages of every trip this person is on (a missing table, before the database update, or no internet simply leaves them as they were).
// A message from somebody else that was not there before is announced, unless the Messages page is open.
const loadingMessages = new Set(); // a trip whose messages are being fetched right now: a second call waits for the next round
async function loadTeamMessages(tripId) {
  if (loadingMessages.has(tripId)) return false;
  loadingMessages.add(tripId);
  try { return await loadTeamMessagesOnce(tripId); } finally { loadingMessages.delete(tripId); }
}
async function loadTeamMessagesOnce(tripId) {
  const before = teamMessageRows.get(tripId);
  // Only what is newer than the last message already known (the first time: the latest 100).
  const newer = await listTeamMessages(tripId, before?.at(-1)?.created_at);
  const known = new Set((before ?? []).map((r) => r.id));
  const added = newer.filter((r) => !known.has(r.id));
  const rows = [...(before ?? []), ...added];
  teamMessageRows.set(tripId, rows);
  if (!before) return rows.length > 0; // the first load only fills the list (and redraws the bell if there is something)
  const fresh = added.filter((r) => r.sender_id !== state.owner?.id);
  if (fresh.length > 0 && !location.hash.endsWith('/messages')) {
    const last = fresh.at(-1);
    showToast(`${last.sender_name}: ${last.body.slice(0, 70)}`);
  }
  return added.length > 0;
}
// The trip on screen is followed at every round; the others (there can be many on one phone) once a minute, so a long list of trips does not mean a long list of requests every 5 seconds.
let lastAllMessagesAt = 0;
async function loadAllTeamMessages() {
  if (!state.owner || hasSession !== true || !navigator.onLine) return;
  const openId = location.hash.match(/^#\/trip\/([^/]+)/)?.[1];
  const everyone = Date.now() - lastAllMessagesAt > 60000;
  if (everyone) lastAllMessagesAt = Date.now();
  let changed = false;
  for (const trip of state.trips.values()) {
    if (trip.archivedAt || trip.deletedAt) continue; // finished trips are not followed
    if (!everyone && trip.id !== openId) continue;
    try { changed = (await loadTeamMessages(trip.id)) || changed; } catch { /* the table may not exist yet: nothing to show */ }
  }
  if (changed && !document.body.classList.contains('sheet-open')) renderQuiet();
}

// Fetches the guests' requests (a missing table, before the database update, or no internet simply leaves the list as it was).
async function loadGuestRequests() {
  if (!state.owner || hasSession === false || !navigator.onLine) return;
  try {
    const before = JSON.stringify(guestRequestRows.map((r) => [r.id, r.status]));
    guestRequestRows = await pullGuestRequests();
    // a new request, or an answer given elsewhere: redraw the screens that show them (not while a sheet is open)
    if (before !== JSON.stringify(guestRequestRows.map((r) => [r.id, r.status])) && !document.body.classList.contains('sheet-open') && /\/settings/.test(location.hash)) renderQuiet();
  } catch { /* the next round tries again */ }
}

// Our Album: the owner's phone keeps the server's copy of the album's settings (on/off, last day to add, last day to download) in step with the trip.
// Only the owner, only when it changed (or every 10 minutes), best effort.
const albumSent = new Map();
async function syncAlbumSettings(tripId) {
  const trip = state.trips.get(tripId);
  if (!trip || !state.owner || ctx.roleFor(tripId) !== 'owner' || trip.archivedAt || !navigator.onLine || hasSession === false) return;
  const settings = albumSettings(trip);
  const key = JSON.stringify([settings.enabled, settings.uploadUntil, settings.downloadUntil]);
  const last = albumSent.get(tripId);
  if (last && last.key === key && Date.now() - last.at < 10 * 60000) return;
  try { await saveAlbumSettings(tripId, state.owner.id, settings); albumSent.set(tripId, { key, at: Date.now() }); } catch { /* the album tables are not there yet (database not updated), or no connection: the next round tries again */ }
}

// The red number on the app's icon (Home Screen): the conversations that need the staff (unopened, marked unread, or waiting for an answer), across the trips
// this person works on. Only on phones that allow it (an app on the Home Screen with notifications allowed).
function updateAppBadge() {
  try {
    if (!navigator.setAppBadge) return;
    let total = 0;
    for (const trip of state.trips.values()) {
      if (ctx.roleFor(trip.id) === 'viewer') continue;
      total += attentionCount(inboxList(guestMessageRows.filter((m) => m.trip_id === trip.id), guestThreadRows.filter((r) => r.trip_id === trip.id), new Map()));
      total += jobDotCount(myJobItems(ctx, trip)); // this person's team job items (colours to validate, guides to reconfirm)
    }
    if (total > 0) navigator.setAppBadge(total).catch(() => {}); else navigator.clearAppBadge?.().catch(() => {});
  } catch { /* no badge on this phone */ }
}

// The reminder for a guest's unanswered message: the owner's phone keeps the server's copy (its timer sends the reminder) in step with the trip.
const messageSettingsSent = new Map();
async function syncMessageSettings(tripId) {
  const trip = state.trips.get(tripId);
  if (!trip || !state.owner || ctx.roleFor(tripId) !== 'owner' || trip.archivedAt || !navigator.onLine || hasSession === false) return;
  const minutes = Number.isInteger(trip.messageRemindMinutes) ? trip.messageRemindMinutes : REMIND_DEFAULT;
  const last = messageSettingsSent.get(tripId);
  if (last && last.minutes === minutes && Date.now() - last.at < 10 * 60000) return;
  try { await saveMessageSettings(tripId, state.owner.id, minutes); messageSettingsSent.set(tripId, { minutes, at: Date.now() }); } catch { /* the table is not there yet, or no connection: the next round tries again */ }
}

// Fetches the guests' messages (a missing table, before the database update, or no internet simply leaves the list as it was).
async function loadGuestMessages() {
  if (!state.owner || hasSession === false || !navigator.onLine) return;
  try {
    const before = JSON.stringify(guestMessageRows.map((m) => [m.id, m.read_at]));
    guestMessageRows = await pullGuestMessages();
    guestThreadRows = await pullGuestThreads().catch(() => guestThreadRows);
    updateAppBadge();
    for (const listener of guestMessageListeners) { try { listener(); } catch { /* a closed window */ } }
    if (before !== JSON.stringify(guestMessageRows.map((m) => [m.id, m.read_at])) && !document.body.classList.contains('sheet-open') && /\/settings/.test(location.hash)) renderQuiet();
  } catch { /* the next round tries again */ }
}

// The guest is told their request was answered (if the owner left that kind of notification on).
function sendAnswer(row, note, outcome) {
  const trip = state.trips.get(row.trip_id);
  if (trip && notifySettings(trip).answer === false) return;
  notifyGuests(row.trip_id, [row.guest_id], { ...guestAnswerText({ ...row, note }, outcome), category: 'requests', priority: 'info' }).catch(() => {});
}

// After a change that matters to guests who turned notifications on, tell them (the owner chooses the kinds, Settings > Guest links; all on by default).
// Best effort: a problem here never blocks the change.
function notifyAfterChange(trip, entries) {
  if (ctx.roleFor(trip.id) !== 'owner') return;
  for (const n of notificationsFor(trip, entries)) {
    notifyGuests(trip.id, n.guestIds, { title: n.title, body: n.body, url: './', category: n.category, priority: 'info' }).catch(() => {});
  }
}

// The automatic reminders and the leader's alerts (scheduledMessages.js) are renewed on the server whenever the trip changes, when the app opens and
// when the phone is back online: the server then sends them at the right moment, even if this phone is shut. Best effort and quiet: a problem here
// never blocks anything (the next change or start tries again). Only the owner's phone does this, and only for a trip that is not archived.
const autoSent = new Map(); // tripId -> what was last sent, so nothing is sent twice for nothing
const autoTimers = new Map();
const autoChecked = new Map(); // tripId -> the last "trip version | 10 minutes" looked at
async function syncAutoMessages(tripId) {
  const trip = state.trips.get(tripId);
  if (!trip || !state.owner || hasSession === false || !navigator.onLine || ctx.roleFor(tripId) !== 'owner') return;
  // The plan only changes when the trip changes, or as time passes: look again for a changed trip, or every 10 minutes (it was recomputed for EVERY trip every 5 seconds).
  const stamp = `${trip.changeCount ?? 0}|${Math.floor(Date.now() / 600000)}`;
  if (autoChecked.get(tripId) === stamp) return;
  autoChecked.set(tripId, stamp);
  const rows = plannedAutoMessages(trip);
  const signature = JSON.stringify(rows);
  if (autoSent.get(tripId) === signature) return;
  try { await replaceAutoMessages(tripId, rows); autoSent.set(tripId, signature); } catch { autoChecked.delete(tripId); /* the next round tries again */ }
}
function syncAutoMessagesSoon(tripId) {
  clearTimeout(autoTimers.get(tripId));
  autoTimers.set(tripId, setTimeout(() => { syncAutoMessages(tripId); syncDisplays(tripId); }, 4000));
}

// What the owner decided for one colleague (Settings > Team): the destination they work in, and how much control the owner keeps ('direct': requests are
// applied as soon as they fit; 'review': every request waits for the owner's OK). Asked from the server's member list, once per round and trip. If the
// list cannot be read, the request is NOT applied this round (it stays waiting): it never falls back to "the whole trip, no control".
const memberRules = new Map(); // tripId -> Map(lower-case e-mail -> { scope, approval })
async function loadMemberRules(tripId) {
  const members = await listMembers(tripId);
  memberRules.set(tripId, new Map(members.map((m) => [String(m.email).toLowerCase(), { role: m.role, scope: m.role === 'advance' ? (m.destination_id ?? null) : null, approval: m.approval === 'review' ? 'review' : 'direct' }])));
}
// The owner's device reads the team list; an Advance's device cannot, so it relies on what the server wrote on the request itself (migration 0018).
const ruleOf = (row) => memberRules.get(row.trip_id)?.get(String(row.requester_email ?? '').toLowerCase())
  ?? { role: row.requester_role ?? 'team', scope: row.requester_role === 'advance' ? (row.requester_scope ?? null) : null, approval: row.requester_approval === 'review' ? 'review' : 'direct' };

// A request the owner's device never applies by itself: it asks to FORCE a move into a full tour; or this colleague is on "review" (every request waits
// for the owner's OK); or it changes something outside the colleague's own destination. Those wait in Settings > Requests for the owner's decision.
function holdReason(row) {
  if (!Array.isArray(row.changes)) return null;
  const rule = ruleOf(row);
  const trip = state.trips.get(row.trip_id);
  const elsewhere = (c) => Boolean(trip) && outsideScope(trip, rule.scope, c);
  // A forced move is a "special request": it waits for the owner. Except for an Advance IN their own destination: there they have the owner's authority.
  if (row.changes.some((c) => c?.force === true && !(rule.role === 'advance' && !elsewhere(c)))) return 'force';
  if (rule.approval === 'review') return 'review';
  if (rule.role === 'advance' && row.changes.some(elsewhere)) return 'elsewhere';
  return null;
}
const needsOwnerDecision = (row) => holdReason(row) !== null;
// May THIS person answer a request that waits for an OK? The owner: every one. An Advance: the ones that wait, whose every change is inside their own
// destination (a colleague's forced move there, a request from another destination for there...), never their own.
function canApprove(row) {
  if (row.status !== 'pending' || !needsOwnerDecision(row) || !Array.isArray(row.changes)) return false;
  const role = ctx.roleFor(row.trip_id);
  if (role === 'owner') return true;
  const trip = state.trips.get(row.trip_id);
  const scope = tripScopes.get(row.trip_id);
  return role === 'advance' && Boolean(trip && scope) && row.requested_by !== state.owner?.id && !row.changes.some((c) => outsideScope(trip, scope, c));
}
// An Advance forcing a move inside their own destination: it is applied at once, and the journal names them as the one who decided.
const isAdvanceForce = (row) => ruleOf(row).role === 'advance' && Array.isArray(row.changes) && row.changes.some((c) => c?.force === true);

// The owner's answers to such a request: approve (the move is made, with the colleague's reason and the owner's name if it was a forced one), put the guest
// on the tour's waiting list instead (a full tour only), or decline with a word for the colleague.
async function decideForcedRequest(id, how, note = null) {
  const row = requestRows.find((r) => r.id === id);
  const owner = ctx.roleFor(row?.trip_id) === 'owner';
  if (!row || !['pending', 'failed'].includes(row.status) || (!owner && !canApprove(row))) return;
  // An Advance writes the trip from their own device: it must be online and in step with the server, or the change would stay on this device only.
  if (!owner && how !== 'decline' && !ctx.liveFor(row.trip_id)) { showToast('Go online (and wait for the sync light to be green) to approve.', true); return; }
  if (how === 'decline') { await finishRequest(id, 'declined', note || null); await processRequests(); render({ keepScroll: true }); return; }
  if (row.status === 'failed') await reopenRequest(id); // a request that "no longer fits" (the tour filled up) can still be forced or put on the waiting list by the owner
  if (!(await claimRequest(id))) return;
  // The owner's OK covers the destination limit too, so the colleague's own destination does not block this one (scope: null).
  const as = { id: row.requested_by, name: row.requester_name || row.requester_email || 'A colleague', role: ruleOf(row).role, scope: null };
  const intoTour = (c) => c?.type === 'move' && c.to?.kind === 'activity';
  const asked = row.changes.some((c) => c?.force === true);
  const changes = how === 'waitlist'
    ? row.changes.map((c) => (intoTour(c) ? { type: 'move', guestId: c.guestId, slotId: c.slotId, to: { kind: 'waitlist', activityId: c.to.activityId } } : c))
    : row.changes.map((c) => (intoTour(c) && asked ? { ...c, force: true } : c));
  let result;
  try { result = await applyChange(ctx, row.trip_id, changes, { as, request: { id: row.id, at: row.requested_at }, approvedByName: state.owner.name, forceApproved: how === 'approve' && asked ? { by: state.owner.name } : undefined }); }
  catch { result = { ok: false, error: 'It could not be applied.' }; }
  await finishRequest(id, result.ok ? 'applied' : 'failed', result.ok ? null : result.error);
  await processRequests(); render({ keepScroll: true });
}

let processing = false;
// Reception links and lounge screens: the owner's phone writes what each one shows whenever the trip changes (and checks every 10 minutes). The
// server notes "changed at" only when the content really changed; the reception is then told after 10 quiet minutes (send-push).
const displayChecked = new Map(); // tripId -> 'changeCount|ten-minute block' last checked
async function syncDisplays(tripId) {
  const trip = state.trips.get(tripId);
  if (!trip || !state.owner || hasSession === false || !navigator.onLine || ctx.roleFor(tripId) !== 'owner' || trip.archivedAt) return;
  const stamp = `${trip.changeCount ?? 0}|${Math.floor(Date.now() / 600000)}`;
  if (displayChecked.get(tripId) === stamp) return;
  displayChecked.set(tripId, stamp);
  try {
    const links = (await listDisplayLinks(tripId)).filter((d) => d.active);
    for (const link of links) {
      const sheet = displaySheet(trip, { destinationId: link.destination_id, showNames: link.show_names });
      const key = sheetKey(sheet);
      if (key !== link.content_key) await updateDisplayLink(link.token, { sheet, content_key: key, changed_by: state.owner?.name ?? null });
    }
  } catch { displayChecked.delete(tripId); /* not updated yet, or offline: the next round tries again */ }
}

// Answers given by link by guides and drivers (migration 0032): the owner's phone records each one in its trip through the one change function
// (journaled, Undo), then marks it recorded on the server. Only the owner's phone does it, so an answer is never recorded twice.
let answering = false;
async function processContactAnswers() {
  if (answering || !state.owner || hasSession === false || !navigator.onLine) return;
  answering = true;
  try {
    const rows = await pullContactAnswers();
    for (const row of rows) {
      const trip = state.trips.get(row.trip_id);
      if (!trip || ctx.roleFor(trip.id) !== 'owner' || trip.archivedAt) continue;
      const contact = (trip.contacts ?? []).find((c) => c.id === row.contact_id);
      const assignment = contact?.assignments.find((a) => a.activityId === row.activity_id);
      if (assignment) {
        const already = row.answer === 'yes' ? assignment.confirmedAt && assignment.confirmedVia === 'link' && assignment.answeredAt === row.answered_at
          : assignment.declinedAt && assignment.answeredAt === row.answered_at;
        if (!already) {
          const result = await applyChange(ctx, trip.id, { type: 'confirm-contact', contactId: contact.id, activityId: row.activity_id, answer: row.answer, note: row.note ?? '', answeredAt: row.answered_at });
          if (!result.ok) continue; // tried again next round
        }
      }
      await markContactAnswerApplied(row.token, row.answered_at).catch(() => {});
    }
    if (rows.length) renderQuiet();
  } catch { /* the database update is not there yet, or no connection: the next round tries again */ }
  answering = false;
}

async function processRequests() {
  if (processing || !state.owner || hasSession === false || !navigator.onLine) return;
  processing = true;
  try {
    requestRows = await pullRequests();
    const known = new Set(); // trips whose member rules were read this round
    for (const row of requestRows) {
      // only the owner's own devices apply requests, and only for trips they have; oldest first, so the earlier request wins
      if (row.status !== 'pending' || ctx.roleFor(row.trip_id) !== 'owner' || !state.trips.has(row.trip_id)) continue;
      if (!known.has(row.trip_id)) { try { await loadMemberRules(row.trip_id); known.add(row.trip_id); } catch { continue; /* rules unknown: it waits */ } }
      if (needsOwnerDecision(row)) continue; // forced, on review, or elsewhere: only the owner decides (Settings > Requests)
      if (!(await claimRequest(row.id))) continue; // another of the owner's devices has it
      const as = { id: row.requested_by, name: row.requester_name || row.requester_email || 'A colleague', role: ruleOf(row).role, scope: ruleOf(row).scope };
      const advanceForce = isAdvanceForce(row);
      let result;
      try { result = await applyChange(ctx, row.trip_id, row.changes, { as, request: { id: row.id, at: row.requested_at }, forceApproved: advanceForce ? { by: as.name } : undefined }); }
      catch { result = { ok: false, error: 'It could not be applied.' }; }
      await finishRequest(row.id, result.ok ? 'applied' : 'failed', result.ok ? null : result.error);
    }
    requestRows = await pullRequests();
  } catch { /* the next round tries again */ }
  processing = false;
  if (/\/settings\/requests/.test(location.hash) && !document.body.classList.contains('sheet-open')) render({ keepScroll: true });
}

// ---------- Allergies and dietary needs are erased when the trip is archived (owner's rule) ----------
// Checked when the app opens, whenever it comes to the front, and after each pull from the server. Erases the text on every guest of
// the trip (through the one change function, so it syncs to the other devices), and deletes the "with dietary" documents of that trip
// (on every device, through the shared documents). Files already shared with, or backed up by, someone else are outside the app.
let erasing = false;
async function enforceDietaryExpiry() {
  if (erasing || !state.owner) return;
  erasing = true;
  try {
    for (const trip of [...state.trips.values()]) {
      if (!trip.archivedAt) continue;
      if (ctx.roleFor(trip.id) !== 'owner') {
        // A colleague's phone: the allergies come through the sync from the owner, but a "with dietary" document a colleague made stays on
        // their phone only, so it is removed here (v0.161.0).
        for (const record of state.exports.get(trip.id) ?? []) if (/, with dietary( flags)?$/.test(record.title)) await removeExport(record);
        continue;
      }
      if (dietaryErasureDue(trip)) await applyChange(ctx, trip.id, { type: 'erase-dietary' });
      for (const record of ctx.exportsFor(trip.id)) {
        if (/, with dietary( flags)?$/.test(record.title)) await ctx.deleteExport(trip.id, record.id);
      }
    }
  } catch { /* the next check tries again */ }
  erasing = false;
}

// ---------- Documents shared between devices (Settings > Documents) ----------
// Saves one document on this device (database and screen state).
async function putExport(record) {
  await dbPut('exports', record);
  const list = state.exports.get(record.tripId) ?? [];
  state.exports.set(record.tripId, list.some((r) => r.id === record.id) ? list.map((r) => (r.id === record.id ? record : r)) : [...list, record]);
}

// Brings this device and the server level for documents, both ways, files included, so every document can be opened without
// internet. One at a time. A problem on one document never stops the others; the next round tries again.
let documentsInFlight = null;
let documentsAgain = false;
let documentsTimer = null;
const documentsInfo = { lastOkAt: null, waiting: 0 }; // for the line on the Documents page
function syncDocumentsSoon() { // after a local change: a moment later, once, whatever the number of changes
  clearTimeout(documentsTimer);
  documentsTimer = setTimeout(() => { syncDocuments().catch(() => {}); }, 300);
}
async function syncDocuments() {
  if (!state.owner || hasSession === false || !navigator.onLine) return;
  if (documentsInFlight) { documentsAgain = true; return documentsInFlight; }
  documentsInFlight = doSyncDocuments().finally(() => {
    documentsInFlight = null;
    if (documentsAgain) { documentsAgain = false; syncDocumentsSoon(); }
  });
  return documentsInFlight;
}
async function doSyncDocuments() {
  let rows;
  try { rows = await pullDocumentList(); } catch { return; } // offline or not reachable: the next round tries again
  const serverById = new Map(rows.map((row) => [row.id, row]));
  const everyLocal = [...state.exports.values()].flat(); // includes documents deleted here and waiting to be deleted on the server
  const localById = new Map(everyLocal.map((r) => [r.id, r]));
  let problems = 0;
  let changedScreen = false;

  for (const local of everyLocal) {
    const server = serverById.get(local.id);
    try {
      const decision = decideDocument(local, server?.data);
      const mine = ctx.roleFor(local.tripId) === 'owner'; // on a shared trip a person's own documents stay on their device
      if (!mine && ['upload', 'push', 'delete-remote'].includes(decision)) { if (decision === 'delete-remote') await removeExport(local); continue; }
      if (decision === 'upload') { await pushDocument(local, { withFile: true }); await markDocumentSent(local); }
      else if (decision === 'push') { await pushDocument(local, { withFile: false }); await markDocumentSent(local); }
      else if (decision === 'adopt') { await putExport({ ...server.data, blob: local.blob, dirty: false, syncedAt: new Date().toISOString() }); changedScreen = true; }
      else if (decision === 'delete-remote') { await deleteDocumentRemote(local.id); await removeExport(local); }
      else if (decision === 'delete-local') { await removeExport(local); changedScreen = true; }
    } catch { problems += 1; }
  }
  for (const server of rows) {
    if (localById.has(server.id)) continue;
    try { // a document this device does not have yet: fetched now, so it is there when there is no internet
      const text = await pullDocumentFile(server.id);
      if (text === null) continue;
      const meta = server.data;
      await putExport({ ...meta, blob: base64ToBlob(text, meta.format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf'), dirty: false, syncedAt: new Date().toISOString() });
      changedScreen = true;
    } catch { problems += 1; }
  }
  if (problems === 0) documentsInfo.lastOkAt = new Date().toISOString();
  if (changedScreen && !document.body.classList.contains('sheet-open') && /\/settings\/exports/.test(location.hash)) render({ keepScroll: true });
}
// The server now has this version of the document. If it was changed again while it was being sent, it stays waiting to be sent.
async function markDocumentSent(sent) {
  const fresh = (state.exports.get(sent.tripId) ?? []).find((r) => r.id === sent.id) ?? sent;
  await putExport({ ...fresh, syncedAt: new Date().toISOString(), dirty: fresh.updatedAt !== sent.updatedAt });
}
async function removeExport(record) {
  await dbDelete('exports', record.id);
  state.exports.set(record.tripId, (state.exports.get(record.tripId) ?? []).filter((r) => r.id !== record.id));
}

let pullInFlight = null; // single-flight guard: a flapping connection must never run two pulls at once

// Phase 2, step 2b: pulls down whatever another phone signed into the same account has pushed that
// this phone doesn't have yet. Per-trip decision via decideSync (sync.js): only ever replaces a
// trip's local copy when this phone has nothing of its own still unconfirmed to lose; a genuine
// two-sided conflict is left alone (documented limitation, SPEC.md).
function pullSync() {
  if (!pullInFlight) pullInFlight = doPullSync().finally(() => { pullInFlight = null; });
  return pullInFlight;
}

// Works out, from the server's list, the role of the signed-in person on every trip they can see (their own, and those they were
// invited to), and remembers it on the device. Never blocks the pull: if it cannot be asked, the roles already known stay.
async function learnRoles(remote) {
  try {
    const { userId, invitations, scopes, approvals, modes } = await pullMyAccess();
    if (!userId) return;
    for (const row of remote) {
      tripRoles.set(row.id, roleOf(row.owner_id, userId, invitations.get(row.id)));
      if (scopes.has(row.id)) tripScopes.set(row.id, scopes.get(row.id)); else tripScopes.delete(row.id);
      if (approvals.get(row.id) === 'review') tripApprovals.set(row.id, 'review'); else tripApprovals.delete(row.id);
      if (modes?.get(row.id) === 'full') tripModes.set(row.id, 'full'); else tripModes.delete(row.id);
    }
    await dbPut('settings', Object.fromEntries(tripRoles), 'tripRoles');
    await dbPut('settings', Object.fromEntries(tripScopes), 'tripScopes');
    await dbPut('settings', Object.fromEntries(tripApprovals), 'tripApprovals');
    await dbPut('settings', Object.fromEntries(tripModes), 'tripModes');
  } catch { /* keep what is known */ }
}

async function doPullSync() {
  let remote;
  try { remote = await pullTripList(); } catch (error) { noteSyncProblem(error); return; } // offline, or not reachable yet: try again later
  await learnRoles(remote);
  let failed = false;
  for (const row of remote) {
    try { await pullOneTrip(row.id, row.change_count); } catch (error) { failed = true; noteSyncProblem(error); /* try again next time */ }
  }
  if (!failed) noteSyncOk();
  await syncDocuments().catch(() => {}); // documents too: the file lands on this phone as soon as it exists
}

async function pullOneTrip(tripId, serverChangeCount) {
  const local = state.trips.get(tripId);
  const shared = ctx.roleFor(tripId) !== 'owner'; // this person cannot change it, so it can never be ahead of the server
  const decision = shared && local
    ? ((local.changeCount ?? 0) < serverChangeCount ? 'pull' : 'in-sync')
    : local
    ? decideSync({ localChangeCount: local.changeCount ?? 0, pushedChangeCount: await getPushedChangeCount(tripId), serverChangeCount })
    : 'pull'; // no local copy at all: a genuinely new trip for this phone, nothing to lose

  if (decision === 'conflict') { if (!conflictTrips.has(tripId)) { conflictTrips.add(tripId); renderQuiet(); } return; } // both sides diverged: the owner chooses (inbox)
  conflictTrips.delete(tripId);
  if (decision === 'in-sync') {
    // This phone already matches the server. That equality is proof enough to record the watermark
    // right here, without waiting for this phone's own next push to confirm it independently.
    const pushed = await getPushedChangeCount(tripId);
    if ((local.changeCount ?? 0) === serverChangeCount && (pushed ?? -1) < (local.changeCount ?? 0)) {
      // (Only when the last action's journal lines are the same on the server: the same count alone could be two different changes.)
      if (shared || await sameHistory(tripId)) await markPushed(tripId, local.changeCount ?? 0);
      else if (!conflictTrips.has(tripId)) { conflictTrips.add(tripId); renderQuiet(); }
    }
    return;
  }

  // decision === 'pull': go through the SAME queue local changes use, so a boot-time pull and a tap
  // already in flight can never write this trip's IndexedDB record out of order.
  await enqueue(async () => {
    // Re-read fresh, right before writing: by the time this closure's turn in the queue comes up, a
    // local edit or an earlier pull tick may already have changed what "local" means.
    const freshLocal = state.trips.get(tripId);
    if (freshLocal) {
      const freshDecision = decideSync({
        localChangeCount: freshLocal.changeCount ?? 0,
        pushedChangeCount: await getPushedChangeCount(tripId),
        serverChangeCount,
      });
      if (freshDecision !== 'pull') return;
    }

    await refreshTripNow(tripId, { announce: true });
  });
}

// Replaces this device's copy of a trip with the server's (and fetches the journal lines it lacks). Used by the pull above, and by the live path when the
// server had moved on. It must run inside the change queue (the caller is already in it). Returns false if the trip no longer exists on the server.
async function refreshTripNow(tripId, { announce = false } = {}) {
  const freshLocal = state.trips.get(tripId);
  const remoteTrip = await pullTrip(tripId);
  if (!remoteTrip) return false; // deleted on the server since the list was fetched
  const trip = migrateTrip(remoteTrip.data);
  const afterSeq = freshLocal ? Math.max(0, ...ctx.journal(tripId).map((e) => e.seq ?? 0)) : 0;
  const newEntries = await pullJournalEntries(tripId, afterSeq);
  const priorEntries = freshLocal ? ctx.journal(tripId) : [];

  await saveTripAndJournal(trip, newEntries); // only the NEW entries need writing; earlier ones are already stored
  state.trips.set(tripId, trip);
  state.journal.set(tripId, [...priorEntries, ...newEntries]);
  await markPushed(tripId, trip.changeCount ?? 0);

  // The owner's device is the one that tells the guests: a colleague's live change (made on another device) reaches the guests' sheets and
  // notifications from here, as soon as this device sees it.
  if (freshLocal && newEntries.length > 0 && ctx.roleFor(tripId) === 'owner') {
    trackPush(sendGuestSheets(trip)).catch(() => {});
    // Only what was written on a COLLEAGUE's device (a live change, or an Advance's approval): an owner's device (this person's other phone included)
    // already told the guests when it wrote the line. (Lines from before this field existed are not told again.)
    const colleagues = newEntries.filter((e) => e.byOwnerDevice === false);
    if (colleagues.length > 0) notifyAfterChange(trip, colleagues);
  }
  if (announce && freshLocal && newEntries.length > 0 && location.hash.startsWith(`#/trip/${tripId}/`)) {
    const who = newEntries.find((e) => e.who?.id !== state.owner?.id)?.who?.name;
    showToast(who ? `Updated by ${who}` : 'Updated from your other phone');
  }
  // A refresh that happens on its own must never wipe a sheet the owner is filling in: if one is open,
  // the new data is already in place and simply shows at the next redraw.
  if (announce && !document.body.classList.contains('sheet-open')) render({ keepScroll: true });
  return true;
}

// Keeps this phone up to date with the owner's other devices without anyone asking (owner's request,
// 1 Oct 2026). Two ways, both quiet (no sync-light flicker, nothing redrawn unless a trip actually changed):
//   - Live: the server tells this phone the moment another device changes a trip (watchServerChanges).
//   - Checking: every 5 seconds while the app is on screen, and the moment it comes back to the front. Once the live
//     connection is up this only happens once a minute, as a safety net; if the live connection is not up (not set up
//     on the server yet, or a bad connection), the 5-second checks carry on, so nothing depends on it.
// One refresh at a time.
const REFRESH_EVERY_MS = 5000;
const SAFETY_REFRESH_MS = 60000;
let refreshing = false;
let liveUp = false;        // is the live connection to the server working right now?
let liveStarting = false;
let lastRefreshAt = 0;
async function refreshFromServer({ force = false } = {}) {
  if (refreshing || !state.owner || hasSession === false || !navigator.onLine || document.visibilityState !== 'visible') return;
  if (!force && liveUp && Date.now() - lastRefreshAt < SAFETY_REFRESH_MS) return; // the live connection is doing the work
  refreshing = true;
  lastRefreshAt = Date.now();
  try { await backfillPush(); await pullSync(); await flushOutbox(); await processRequests(); await processContactAnswers(); await loadGuestRequests(); await loadGuestMessages(); await loadAllTeamMessages(); for (const id of [...state.trips.keys()]) { await syncAlbumSettings(id); await syncMessageSettings(id); } for (const id of [...state.trips.keys()]) await syncAutoMessages(id); for (const id of [...state.trips.keys()]) await syncDisplays(id); } catch { /* the next refresh tries again */ }
  refreshing = false;
  startLive(); // (re)connects the live signal if it is not up yet; does nothing when it already is
}

// Pulling the screen down (pullRefresh.js): refresh right now, and always say what happened.
async function refreshByHand() {
  if (!state.owner) return;
  if (!navigator.onLine) { showToast('Offline: nothing to refresh.', true); return; }
  if (hasSession === false) { showToast('Not signed in online: open the sync light for details.', true); return; }
  await refreshFromServer({ force: true });
  showToast('Up to date');
}

let liveTimer = null;
async function startLive() {
  if (liveStarting || liveChannel || !state.owner || hasSession !== true) return;
  liveStarting = true;
  try {
    liveChannel = await watchServerChanges(
      () => { // many changes can arrive at once (a trip and its journal): wait a moment, then pull once
        liveUp = true; // proof that the live signal really works: the safety checks can now slow down
        clearTimeout(liveTimer);
        liveTimer = setTimeout(() => refreshFromServer({ force: true }), 400);
      },
      (up) => { if (!up) liveUp = false; }, // it counts as working only once a change has really arrived (below)
    );
  } catch { liveChannel = null; /* tried again at the next check */ }
  liveStarting = false;
}
let liveChannel = null;

// A deleted trip (Trips screen, step 9) is erased for good, together with its journal and exports,
// 30 days after it was deleted, automatically, the next time the app opens. Also erased on the
// Supabase backend (owner's decision, 26 Sep 2026) — otherwise another phone on the account would
// pull a "permanently deleted" trip right back from the dead the next time it syncs.
const PURGE_AFTER_DAYS = 30;

// Erases a trip from this device (and, for its owner, from the server) at once: used to reset a demo trip. The same erasure the 30-day purge does.
async function eraseTripEverywhere(trip) {
  const journalKeys = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAllKeys(trip.id));
  const exportKeys = await withStores(['exports'], 'readonly', (s) => s.exports.index('tripId').getAllKeys(trip.id));
  await withStores(['trips', 'journal', 'exports', 'syncState'], 'readwrite', (s) => {
    s.trips.delete(trip.id);
    for (const key of journalKeys) s.journal.delete(key);
    for (const key of exportKeys) s.exports.delete(key);
    s.syncState.delete(trip.id);
  });
  state.trips.delete(trip.id);
  state.journal.delete(trip.id);
  state.exports.delete(trip.id);
  knownPushed.delete(trip.id);
  if (ctx.roleFor(trip.id) === 'owner') await deleteTripRemote(trip.id).catch(() => {});
}

async function purgeExpiredTrips() {
  const cutoff = Date.now() - PURGE_AFTER_DAYS * 24 * 60 * 60 * 1000;
  const expired = [...state.trips.values()].filter((t) => t.deletedAt && new Date(t.deletedAt).getTime() < cutoff);

  for (const trip of expired) {
    const journalKeys = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAllKeys(trip.id));
    const exportKeys = await withStores(['exports'], 'readonly', (s) => s.exports.index('tripId').getAllKeys(trip.id));
    await withStores(['trips', 'journal', 'exports', 'syncState'], 'readwrite', (s) => {
      s.trips.delete(trip.id);
      for (const key of journalKeys) s.journal.delete(key);
      for (const key of exportKeys) s.exports.delete(key);
      s.syncState.delete(trip.id);
    });
    state.trips.delete(trip.id);
    state.journal.delete(trip.id);
    state.exports.delete(trip.id);
    // Best-effort, not awaited: the local erasure above is what matters and already happened. If
    // this fails (offline, no real account), the trip is already gone from state.trips so nothing
    // retries it — the same phone would need to see it appear again (e.g. via a pull) to purge it a
    // second time. Acceptable: the owner's own promise is "gone from this phone for good"; a stray
    // server-side row with no local trace left is a smaller loose end than the resurrection bug this
    // fixes.
    if (ctx.roleFor(trip.id) === 'owner') deleteTripRemote(trip.id).catch(() => {}); // only the owner may erase a trip on the server
  }
}

// Makes the app work without internet: the service worker (sw.js) keeps a copy of the app's files.
function registerOffline() {
  if (!('serviceWorker' in navigator)) return; // for example a plain http page: offline needs https
  navigator.serviceWorker.register('./sw.js').catch(() => {}); // if this fails the app still works online
}

start();
