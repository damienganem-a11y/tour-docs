// The guest app ("My programme"): shows ONE guest's own programme, read from a personal link (Phase 5, SPEC.md "Guest links").
//
// How it works, in plain words:
//   1. The link is  <address>/guest/#<secret>. The secret is remembered on this phone, so the app opens without the link once it is
//      installed on the Home Screen.
//   2. The app asks the server one question: get_guest_sheet(secret). It gets back that guest's sheet (see js/guestSheet.js) or nothing.
//   3. The last sheet received is kept on the phone: with no internet the programme is still there (a plane, a hotel with no wifi).
//   4. If the server says the link is switched off or wrong, the kept copy is erased too.
// The sheet also holds the trip's tours (name, time, duration, difficulty, description, photos, how full): the "Tours" tab and each tour's own page.
// The app can read nothing else: no trip, no other guest. Read only.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../js/supabase-config.js';
import { APP_VERSION } from '../js/version.js';
import { qrSvg } from '../js/qr.js';
import { passportState, stampSvg, dayIn, wallToInstant, hashOf } from './passport.js';
import { sceneSvg, patternCss } from './explorer/themes.js';
import { ENGINES, SKINS, hasGame } from './explorer/games.js';
import { setSoundCheck } from './explorer/common.js';
import { entryOf, totals, stepOpen, finishStep, finishQuiz, drawQuiz, QUIZ_LENGTH, STAMP_NEEDED } from './explorer/state.js';
import { urlBase64ToUint8Array, subscriptionFields, pushCapability } from '../js/pushUtil.js';
import { greetingFor } from './greetings.js';
import { openChat } from '../js/chatUi.js';
import { SLIM_SHEET_VERSION, hydrateSheet } from '../js/sheetSlim.js';
import { installPlatform, shouldOffer, readOffer, openInstallSheet } from './install.js';
import { initExplore, exploreView, exploreTodayCard, keepUpcomingStreets, exploreMapsBlock } from './explore.js';
import { initAlbum, albumView, albumAvailable, albumNewCount, loadAlbum, sendQueue } from './album.js';
import { putIn } from '../js/put.js';
// Date formatters are slow to make (v0.163.0: making one per time shown froze the app for seconds): one per set of options, then reused.
const FMT = new Map();
const dateFormat = (locale, options) => { const key = `${locale}|${JSON.stringify(options ?? {})}`; let f = FMT.get(key); if (!f) { f = new Intl.DateTimeFormat(locale, options); FMT.set(key, f); } return f; };

const TOKEN_KEY = 'tourdocs.guest.token';
const SHEET_KEY = 'tourdocs.guest.sheet';
const SUPPORTED_SHEET = 1;      // the sheet format this app understands (js/guestSheet.js SHEET_VERSION)
const REFRESH_EVERY = 60000;    // while the app is open and visible, look for news every minute

const app = document.getElementById('app');
// Puts a page on the screen. An empty spot (null) is left out: replaceChildren would write it as the word "null" on the page.
function put(nodes) { putIn(app, ...[nodes].flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false)); }

// ---------- small helpers ----------
// A picture that can fail to load (an old sheet pointing at a picture that has since moved, no connection and never cached): instead of the
// browser's broken-picture symbol, a soft empty block of the same size.
function picture(url, className, alt) {
  const img = document.createElement('img');
  if (className) img.className = className;
  img.alt = alt ?? '';
  img.loading = 'lazy';
  img.addEventListener('error', () => { const block = document.createElement('div'); block.className = `${className ?? ''} picture-missing`.trim(); img.replaceWith(block); });
  img.src = url;
  return img;
}

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); // onclick -> "click"
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode: works without */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* nothing to do */ } },
};

// iPhone/iPad: an app put on the Home Screen has its own memory, empty at first, and it opens the manifest's start address (without the secret).
// Without a manifest, iOS puts the CURRENT address (with the secret after the #) on the Home Screen, so the app opens straight on the programme: the
// guest types the code once, in the browser, THEN adds the app to the Home Screen and it opens already unlocked (owner's request, 16 Oct 2026).
// So the manifest is never in the page for iOS (it is added by this script only on the other phones; removing it afterwards was not enough on some iOS versions).
// Android keeps one shared memory between browser and app, so it keeps the manifest.
if (!(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))) {
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.append(link);
}

// The secret: from the link if there is one, else the one remembered. A link replaces what was remembered.
function currentToken() {
  const fromLink = window.location.hash.replace(/^#/, '').trim();
  if (/^[A-Za-z0-9_-]{16,64}$/.test(fromLink)) {
    if (fromLink !== store.get(TOKEN_KEY)) { store.set(TOKEN_KEY, fromLink); store.remove(SHEET_KEY); }
    return fromLink;
  }
  return store.get(TOKEN_KEY);
}

// ---------- asking the server ----------
// The trip's shared part of the programme (tours, Passport games): from the phone's memory when it is the version the sheet names, else from the server.
const SHARED_KEY = 'tourdocs.guest.shared';
async function sharedPart(token, version) {
  let kept = null;
  try { kept = JSON.parse(store.get(SHARED_KEY)); } catch { kept = null; }
  if (kept?.version && kept.version === version) return kept.data;
  try {
    const answer = await callRpc('get_guest_shared', { p_token: token, p_version: kept?.version ?? '' });
    if (answer?.ok && answer.same && kept) return kept.data;
    if (answer?.ok && answer.data) { store.set(SHARED_KEY, JSON.stringify({ version: answer.version, data: answer.data })); return answer.data; }
  } catch { /* no connection */ }
  return kept?.data ?? null; // an older shared part is better than nothing; none at all: the caller keeps the programme it has
}
// Returns { sheet } (a sheet), { off: true } (the server says: no such active link) or { offline: true } (could not reach it).
async function fetchSheet(token) {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_guest_sheet`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token }),
    });
    if (!response.ok) return { offline: true };
    let data = await response.json();
    // A slim programme (v0.136.0): the part that is the same for every guest comes once per trip, and is kept on the phone until it changes.
    if (data && typeof data === 'object' && data.v === SLIM_SHEET_VERSION && Array.isArray(data.days)) {
      const shared = await sharedPart(token, data.shared);
      if (!shared) return { offline: true }; // could not get it: show the programme kept on the phone
      data = hydrateSheet(data, shared);
    }
    if (data && typeof data === 'object' && data.v === SUPPORTED_SHEET && Array.isArray(data.days)) return { sheet: data };
    return data && data.v !== undefined && data.v !== SUPPORTED_SHEET ? { tooNew: true } : { off: true };
  } catch { return { offline: true }; }
}

// ---------- showing ----------
const MONTHS_DAY = dateFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayDate = (iso) => MONTHS_DAY.format(new Date(`${iso}T00:00:00Z`));
let simulatedDate = null; // owner's preview only: "pretend today is..." (set from the sheet's previewDate)
const localToday = () => { if (simulatedDate) return simulatedDate; const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// "Today" in a given destination, in THAT place's own time zone (not the phone's clock): the same rule as the passport. A guest who has just crossed
// the date line, or lands late at night, then sees the same day everywhere in the app.
const zoneOf = (sheet, destinationName) => sheet.destinations?.find((d) => d.name === destinationName)?.tz || null;
const todayAt = (sheet, destinationName) => (simulatedDate ? simulatedDate : (zoneOf(sheet, destinationName) ? dayIn(zoneOf(sheet, destinationName), new Date()) : localToday()));
const updatedText = (iso) => dateFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

// "Next up": the first thing still to come (an activity or a dinner), so the guest sees at once where to be next. The clock time of a
// part is its start time, or a usual hour for its half-day; it is read in the phone's own clock (a guest on the trip is in the place).
const USUAL_HOUR = { 'Full day': '08:00', Morning: '09:00', Afternoon: '14:00', Evening: '19:00' };
function nextUp(sheet, now = simulatedDate ? new Date(`${simulatedDate}T07:00:00`) : new Date()) {
  for (const day of sheet.days) {
    for (const part of day.parts) {
      if (part.kind !== 'activity' && part.kind !== 'dinner') continue;
      if (part.kind === 'activity' && part.cancelled) continue;
      const clock = part.time || (part.kind === 'dinner' ? part.seating : null) || USUAL_HOUR[part.half] || '12:00';
      const wall = /^\d\d:\d\d$/.test(clock) ? clock : '12:00';
      // The part's start is read in its destination's own time zone, and compared with the real moment (when pretending, in plain wall time).
      const zone = zoneOf(sheet, day.destination);
      const start = !simulatedDate && zone ? wallToInstant(day.date, wall, zone) : new Date(`${day.date}T${wall}:00`);
      if (start.getTime() >= now.getTime() - 60 * 60000) return { day, part, clock };
    }
  }
  return null;
}

// ---------- add the app to the Home Screen (owner's request, 27 Oct 2026; the pieces are in install.js) ----------
// Android's browser may hand us its own "install" question: kept here, so a button can open it. iPhones never do (Apple gives websites no way to start it).
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; maybeOfferInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; document.querySelector('.install-sheet')?.remove(); });
const phone = () => installPlatform({
  ua: navigator.userAgent, canPrompt: Boolean(installPrompt),
  standalone: window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
  touchMac: navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1,
});
let installOffered = false;
// Once per opening of the page, a moment after the programme shows: the sheet explains and offers (not in a preview, not once the app is on the Home Screen).
function maybeOfferInstall() {
  if (installOffered || PREVIEW || !currentSheet || currentSheet.ended || boardAsked) return; // opened from a boarding-card notification: the card comes first
  const platform = phone();
  if (!shouldOffer(platform, readOffer(store))) return;
  installOffered = true;
  setTimeout(() => openInstallSheet({ store, tripName: currentSheet?.trip ?? '', platform: phone(), prompt: installPrompt }), 1200);
}
// A small row on Today, always there until the app is on the Home Screen, to open the same sheet by hand.
function installHint() {
  const platform = phone();
  if (PREVIEW || platform === 'installed' || platform === 'desktop') return null;
  return h('div', { class: 'banner' }, 'Keep this on your phone: add it to your Home Screen. ',
    h('button', { class: 'link', type: 'button', onclick: () => openInstallSheet({ store, tripName: currentSheet?.trip ?? '', platform: phone(), prompt: installPrompt, manual: true }) }, 'Show me how'));
}

// ---------- tours: words and small pieces ----------
const DIFFICULTY = {
  easy: { label: 'Easy', help: 'Suitable for most people: little walking, no steep parts.' },
  moderate: { label: 'Moderate', help: 'Some walking, stairs or uneven ground. A normal level of fitness is enough.' },
  demanding: { label: 'Demanding', help: 'A real effort: long distance, steep climbs or demanding conditions. Good fitness is needed.' },
};

const chip = (text, cls = '') => h('span', { class: `chip ${cls}`.trim() }, text);

// The difficulty chip with its small "i" button: tapping it opens a short text (what the level means, then the leader's own details).

// ---------- the programme ----------
function partView(part, sheet) {
  const lines = [];
  let cls = 'part';
  if (part.kind === 'activity') {
    lines.push(h('div', { class: 'what' }, part.name));
    const when = [part.time ? `Starts ${part.time}` : null, part.meeting ? `Meet: ${part.meeting}` : null].filter(Boolean);
    if (when.length) lines.push(h('div', { class: 'line' }, when.join(' · ')));
    const tour = part.tour >= 0 ? sheet.tours?.[part.tour] : null;
    if (tour?.info?.duration) lines.push(h('div', { class: 'line' }, tour.info.duration));
    if (part.note) lines.push(h('div', { class: 'line part-note' }, part.note)); // the leader's note on this place (v0.162.0)
    if (part.cancelled) lines.push(h('span', { class: 'tag warn' }, 'Cancelled: your leader will tell you what happens instead'));
    // The colour stays on the tour's line once it is given, even after the tour (v0.162.0, owner: "they keep the card forever, so they always know
    // what group they were in"); only the big card on Today goes away.
    else if (part.ticket) lines.push(ticketChip(part));
    if (tour) { cls += ' part--tap'; lines.push(h('div', { class: 'more' }, 'Details ›')); }
    if (part.alt?.length) {
      const other = h('button', { class: 'other-btn', type: 'button' }, `Other options (${part.alt.length})`);
      other.addEventListener('click', (event) => { event.stopPropagation(); openOptions(part.tour); });
      lines.push(other);
    }
  } else if (part.kind === 'leisure') {
    cls += ' leisure';
    lines.push(h('div', { class: 'what' }, 'At leisure'));
  } else if (part.kind === 'dinner') {
    lines.push(h('div', { class: 'what' }, `Dinner at ${part.restaurant}`));
    lines.push(h('div', { class: 'line' }, `Table for ${part.seating}${part.with?.length ? ` · with ${part.with.join(', ')}` : ''}`));
    lines.push(h('span', { class: part.confirmed ? 'tag' : 'tag warn' }, part.confirmed ? 'Confirmed' : 'Being confirmed'));
    if (part.rest >= 0) { cls += ' part--tap'; lines.push(h('div', { class: 'more' }, 'Restaurant and menu ›')); }
  } else if (part.kind === 'waitlist') {
    lines.push(h('div', { class: 'what' }, part.name));
    lines.push(h('span', { class: 'tag warn' }, 'On the waiting list'));
    lines.push(h('div', { class: 'line' }, 'No place yet, so nothing else is planned for you this half-day. You will be told if a place opens.'));
  } else {
    cls += ' leisure';
    lines.push(h('div', { class: 'what' }, 'To be confirmed'));
  }
  const node = h('div', { class: cls }, h('div', { class: 'half' }, part.half), lines);
  if (cls.includes('part--tap')) { node.setAttribute('role', 'button'); node.tabIndex = 0; node.addEventListener('click', () => (part.kind === 'dinner' ? openRestaurant(part.rest) : openTour(part.tour))); }
  return node;
}

// ---------- the Today tab (Atlas look): a big photo of the place that fades into the page, the "Next up" bar, and today's cards ----------
// Which day the Today tab shows: today (each day is judged in its own destination's time zone); before the trip, its first day; after it, its last.
function dayShown(sheet) {
  const days = sheet.days;
  const isToday = (d) => d.date === todayAt(sheet, d.destination);
  const here = days.find(isToday);
  if (here) return { day: here, label: 'Today' };
  const first = days[0]; const last = days[days.length - 1];
  if (todayAt(sheet, first.destination) < first.date) return { day: first, label: `Starts ${dayDate(first.date)}` };
  if (todayAt(sheet, last.destination) > last.date) return { day: last, label: 'Trip complete' };
  const passed = days.filter((d) => d.date < todayAt(sheet, d.destination)).pop() ?? first; // a travel day with no programme line
  return { day: passed, label: 'In between' };
}

// The "Next up" bar: what is coming and when. Tap it to open the tour or the restaurant.
function nextBar(sheet) {
  const next = nextUp(sheet);
  if (!next) return null;
  const part = next.part;
  const what = part.kind === 'dinner' ? `Dinner at ${part.restaurant}` : part.name;
  const detail = [dayDate(next.day.date), part.half].join(' · ');
  const bar = h('div', { class: 'atl-next' },
    h('div', { class: 'atl-next-text' }, h('small', {}, `Next up · ${detail}`), h('b', {}, what)),
    next.clock ? h('div', { class: 'atl-next-time' }, next.clock) : null);
  const target = part.kind === 'dinner' ? part.rest : part.tour;
  if (target !== undefined && target >= 0) { bar.setAttribute('role', 'button'); bar.tabIndex = 0; bar.addEventListener('click', () => (part.kind === 'dinner' ? openRestaurant(part.rest) : openTour(part.tour))); }
  return bar;
}

// ---------- messages received (the inbox) ----------
// The service worker keeps every notification it receives (sw.js), so the guest can read them again here. Stored on the phone only.
const INBOX_SEEN_KEY = 'tourdocs.guest.inboxSeen';
let inbox = [];
function readInbox() {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('tourdocs-guest', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('inbox', { keyPath: 'id', autoIncrement: true });
      open.onerror = () => resolve([]);
      open.onsuccess = () => {
        const request = open.result.transaction('inbox', 'readonly').objectStore('inbox').getAll();
        request.onsuccess = () => resolve((request.result ?? []).sort((x, y) => y.at - x.at));
        request.onerror = () => resolve([]);
      };
    } catch { resolve([]); }
  });
}
const unreadCount = () => { const seen = Number(store.get(INBOX_SEEN_KEY)) || 0; return inbox.filter((m) => m.at > seen).length; };
async function refreshInbox() { inbox = await readInbox(); if (currentSheet && !view.inbox && (view.tab ?? 'today') === 'today' && view.tour === undefined && view.rest === undefined && !view.options && !view.eat && !view.credits) paint(); }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (event) => { if (event.data?.type === 'inbox') refreshInbox(); });
const messageTime = (at) => dateFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));

const bellIcon = () => { const span = h('span', { class: 'atl-icon' }); span.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>'; return span; };

function inboxView(sheet, offline) {
  store.set(INBOX_SEEN_KEY, String(Date.now()));
  if (!PREVIEW && currentToken() && unreadFromTeam()) callRpc('read_guest_messages', { p_token: currentToken() }).then(() => loadMyMessages()).catch(() => {}); // opening Messages = the answers are read
  const capability = pushCapability();
  const on = store.get(PUSH_KEY) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  const prompt = !PREVIEW && capability.supported && !on && !capability.needsInstall && !capability.denied
    ? h('div', { class: 'atl-note' }, h('small', {}, 'Notifications are off'), h('span', {}, 'Turn them on to hear about changes to your programme as they happen.'),
      h('button', { class: 'atl-pill-btn', type: 'button', onclick: async (e) => { e.target.disabled = true; try { await enablePush(); paint(); } catch (error) { e.target.textContent = String(error.message).slice(0, 60); } } }, 'Turn on notifications'))
    : null;
  const list = inbox.length === 0
    ? h('p', { class: 'muted atl-empty' }, 'No updates yet. Changes to your programme will appear here.')
    : inbox.map((m) => h('div', { class: 'atl-msg' }, h('b', {}, m.title), h('p', {}, m.body), h('small', {}, messageTime(m.at))));
  // v0.149.1: one warm empty state instead of two; "Updates" only when there are some.
  return [plainHead('', 'Messages'), h('div', { class: 'atl-body' }, offline, prompt,
    myMessages.length ? h('div', { class: 'block-title' }, `Your conversation with the ${staffWord()}`) : null, conversationBlock(),
    h('button', { class: 'atl-pill-btn', type: 'button', onclick: openMessages }, `Message the ${staffWord()}`),
    inbox.length ? h('div', { class: 'block-title gal-gap' }, 'Updates') : null, inbox.length ? h('div', { class: 'atl-cards' }, list) : null)];
}

// ---------- the guest's own panel (tap the initials): name, notifications, refresh ----------
function profileModal(sheet) {
  const full = [sheet.first, sheet.last].filter(Boolean).join(' ');
  const capability = pushCapability();
  const on = store.get(PUSH_KEY) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  const rows = [];
  if (!PREVIEW && capability.supported) {
    const text = capability.needsInstall ? 'To get notifications, first add this app to your Home Screen (Share button, then Add to Home Screen).'
      : capability.denied ? 'Notifications are blocked: allow them in your phone\'s Settings.'
      : on ? 'You will be told about changes to your programme.' : 'Be told when your programme changes or your request is answered.';
    const buttons = capability.needsInstall || capability.denied ? [] : [
      on ? h('button', { class: 'atl-pill-btn atl-pill-btn--plain', type: 'button', onclick: () => { overlay.remove(); prefsModal(); } }, 'Choose') : null,
      h('button', { class: `atl-pill-btn${on ? ' atl-pill-btn--plain' : ''}`, type: 'button', onclick: async (e) => {
        const button = e.target; button.disabled = true;
        try { if (on) await disablePush(); else await enablePush(); } catch (error) { button.textContent = String(error.message).slice(0, 60); return; }
        overlay.remove(); profileModal(sheet); paint();
      } }, on ? 'Turn off' : 'Turn on')];
    rows.push(h('div', { class: 'atl-row' }, h('div', {}, h('b', {}, `Notifications: ${on ? 'on' : 'off'}`), h('small', {}, text)), h('div', { class: 'atl-row-actions' }, ...buttons)));
  }
  rows.push(h('div', { class: 'atl-row' }, h('div', {}, h('b', {}, 'Programme'), h('small', {}, sheet.updatedAt ? `Updated ${updatedText(sheet.updatedAt)}` : '')), h('div', { class: 'atl-row-actions' },
    h('button', { class: 'atl-pill-btn atl-pill-btn--plain', type: 'button', onclick: () => { overlay.remove(); manualRefresh(); } }, 'Refresh'))));
  const overlay = modal(full || 'My programme', [h('p', { class: 'muted' }, sheet.trip), ...rows],
    [h('button', { class: 'atl-pill-btn', type: 'button', onclick: () => overlay.remove() }, 'Close')]);
}

// ---------- the boarding card (v0.135.0, owner's request 30 Oct 2026) ----------
// A tour with colour groups gives the guest a "boarding card": the colour, how many guests of the family are in it, their first names, the tour and
// the time. It shows on Today from 30 minutes before the start until 1 hour after (all day when the tour has no time), and in the programme on the tour's
// line during that same time. Nothing shows before the team validates the colours (the sheet carries no colour until then).
// Tapped, it fills the screen to be shown at reception, with today's date and a clock that moves: a screenshot of another day or another guest is seen at once.
const TICKET_BEFORE_MS = 30 * 60000; // owner, 2 Nov 2026: the colours are shared half an hour before departure (and only once the team validated them)
const TICKET_AFTER_MS = 30 * 60000; // v0.162.0 (owner, 9 Dec 2026): off the Today screen 30 minutes after departure (it was 1 hour); the colour stays on the tour's line
// Is a colour card to be shown on Today now? From 30 minutes before the start to 30 minutes after; a tour with no time: on its day.
function ticketShowing(t, now = Date.now()) {
  const at = t.at ? Date.parse(t.at) : null;
  return at ? now >= at - TICKET_BEFORE_MS && now <= at + TICKET_AFTER_MS : t.date === localToday();
}
function ticketsNow(sheet, now = Date.now()) {
  const list = [];
  for (const day of sheet.days ?? []) for (const part of day.parts) {
    const t = part.kind === 'activity' && !part.cancelled ? part.ticket : null;
    if (!t) continue;
    const at = t.at ? Date.parse(t.at) : null;
    const showing = at ? now >= at - TICKET_BEFORE_MS && now <= at + TICKET_AFTER_MS : todayAt(sheet, day.destination) === day.date;
    if (showing) list.push({ part, day });
  }
  return list;
}
// The card replaces the paper tickets (owner, 30 Oct 2026): it says how many guests the family is in that colour, and who.
const guestsWord = (n) => `${n} guest${n === 1 ? '' : 's'}`;
function familyLine(t) { return t.names.length <= 1 ? (t.names[0] ?? '') : `${t.names.slice(0, -1).join(', ')} and ${t.names.at(-1)}`; }
function boardingCards(sheet) {
  return ticketsNow(sheet).map(({ part }) => ticketCard(part));
}
function ticketCard(part) {
  const t = part.ticket;
  return h('button', { class: 'ticket-card', type: 'button', style: `background:${t.color};color:${t.ink}`, onclick: () => openBoarding(part), 'aria-label': `${t.colorName} group, ${guestsWord(t.count)}: ${familyLine(t)}. Tap to show it at reception.` },
    h('small', {}, `${part.name}${part.time ? ` · ${part.time}` : ''}`),
    h('b', { class: 'ticket-color' }, (t.colorName || t.group).toUpperCase(), t.colorName ? h('span', {}, ' GROUP') : null),
    h('span', { class: 'ticket-count' }, guestsWord(t.count)),
    h('span', { class: 'ticket-names' }, familyLine(t)),
    part.note ? h('span', { class: 'ticket-names' }, part.note) : null,
    h('span', { class: 'ticket-tap' }, 'Tap to show at reception ›'));
}
// The small line under a tour in the programme: the colour square and the tickets, always there once the colours are given.
function ticketChip(part) {
  const t = part.ticket;
  return h('button', { class: 'ticket-chip', type: 'button', onclick: (e) => { e.stopPropagation(); openBoarding(part); } },
    h('i', { style: `background:${t.color}` }), `${t.colorName || t.group} group · ${guestsWord(t.count)}`);
}
// Opened from the notification (address ?board=1): the card showing now, else the next one of today, opens full screen straight away.
let boardAsked = new URLSearchParams(window.location.search).has('board');
function openAskedBoarding(sheet) {
  if (!boardAsked || !sheet || sheet.ended) return;
  boardAsked = false;
  try { history.replaceState(history.state, '', `${window.location.pathname}${window.location.hash}`); } catch { /* the address keeps ?board */ }
  const now = ticketsNow(sheet)[0]
    ?? (sheet.days ?? []).flatMap((day) => day.parts.filter((p) => p.ticket && !p.cancelled && todayAt(sheet, day.destination) === day.date).map((part) => ({ part })))[0];
  if (now) openBoarding(now.part);
}

// Full screen, for the reception desk. The clock moves every second.
function openBoarding(part) {
  document.querySelector('.board')?.remove();
  const t = part.ticket;
  const clock = h('b', { class: 'board-clock' });
  const tick = () => { const n = new Date(); clock.textContent = n.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  tick();
  const timer = setInterval(tick, 1000);
  const close = () => { clearInterval(timer); leave(overlay); };
  const overlay = h('div', { class: 'board', style: `background:${t.color};color:${t.ink}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': `${t.colorName} group` },
    h('button', { class: 'board-close', type: 'button', 'aria-label': 'Close', style: `color:${t.ink}`, onclick: close }, '✕'),
    h('small', { class: 'board-tour' }, part.name),
    h('span', { class: 'board-when' }, [t.date ? dayDate(t.date) : null, part.time ? `departs ${part.time}` : null, part.meeting ? `meet: ${part.meeting}` : null].filter(Boolean).join(' · ')),
    h('b', { class: 'board-color' }, (t.colorName || t.group).toUpperCase(), t.colorName ? h('small', {}, 'GROUP') : null),
    t.easy ? h('span', { class: 'board-easy' }, 'Easy Walker group') : null,
    part.note ? h('span', { class: 'board-easy' }, part.note) : null, // the leader's note on this place (v0.162.0)
    h('span', { class: 'board-count' }, guestsWord(t.count)),
    h('span', { class: 'board-names' }, familyLine(t)),
    t.count > 1 ? h('span', { class: 'board-note' }, 'One phone is enough for the whole family.') : null,
    part.pass ? passQr(part.pass) : null,
    h('div', { class: 'board-foot' }, h('span', {}, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })), clock));
  document.body.append(overlay);
  rise(overlay);
}

// The boarding pass QR code (v0.146.0): the staff's roll call scans it and the whole family is checked in. Drawn on the phone (works offline).
function passQr(code) {
  const box = h('div', { class: 'pass-qr', role: 'img', 'aria-label': 'Boarding pass QR code' });
  box.innerHTML = qrSvg(code, { pixels: 200 }); // made by qr.js from the pass code, nothing typed by anyone
  return box;
}
// "Show my boarding pass" on a tour: the colour card when the colours are given, else a plain pass with the same QR code.
function openPass(part, sheet) {
  if (part.ticket) { openBoarding(part); return; }
  document.querySelector('.board')?.remove();
  const count = part.pass.split('.').pop().split(',').length;
  const close = () => leave(overlay);
  const overlay = h('div', { class: 'board board--plain', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Boarding pass' },
    h('button', { class: 'board-close', type: 'button', 'aria-label': 'Close', onclick: close }, '✕'),
    h('small', { class: 'board-tour' }, 'Boarding pass'),
    h('b', { class: 'board-pass-name' }, part.name),
    h('span', { class: 'board-when' }, [part.date ? dayDate(part.date) : null, part.time ? `departs ${part.time}` : null, part.meeting ? `meet: ${part.meeting}` : null].filter(Boolean).join(' · ')),
    h('span', { class: 'board-count' }, `${sheet.first ?? ''}${count > 1 ? ` + ${count - 1}` : ''}`.trim() || guestsWord(count)),
    passQr(part.pass),
    h('span', { class: 'board-note' }, count > 1 ? 'One scan checks in the whole family.' : 'Show it to the staff when you board.'));
  document.body.append(overlay);
  rise(overlay);
}

function todayView(sheet, offline) {
  const { day, label } = dayShown(sheet);
  const last = sheet.days[sheet.days.length - 1];
  const place = sheet.destinations?.find((d) => d.name === day.destination);
  const next = nextUp(sheet);
  // The picture: the place where the guest is; failing that, the next tour's picture, then the first destination's.
  const art = (place?.photo ? { url: place.photo } : null)
    ?? (next && next.part.kind === 'activity' && next.part.tour >= 0 ? sheet.tours?.[next.part.tour]?.info?.photos?.[0] : null)
    ?? (sheet.destinations?.[0]?.photo ? { url: sheet.destinations[0].photo } : null);
  const initials = `${(sheet.first || '?').trim().charAt(0)}${(sheet.last || '').trim().charAt(0)}`.toUpperCase();
  const unread = unreadCount();
  const bell = h('button', { class: 'atl-bell', type: 'button', 'aria-label': unread ? `Messages, ${unread} new` : 'Messages', onclick: () => go({ inbox: true }) }, bellIcon(), unread ? h('i', { class: 'atl-badge' }, String(Math.min(unread, 9))) : null);
  const hero = h('header', { class: `atl-hero${art ? '' : ' atl-hero--plain'}` },
    art ? picture(art.url, 'atl-hero-art', '') : null,
    h('div', { class: 'atl-bar' }, h('span', { class: 'atl-bar-left' }, bell),
      h('button', { class: 'atl-dot', type: 'button', 'aria-label': 'My profile', onclick: () => profileModal(sheet) }, initials)));
  // "Hello" in the language of the place, for the time of day there.
  const hour = simulatedDate ? 9 : (() => { try { return Number(dateFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: zoneOf(sheet, day.destination) || undefined }).format(new Date())); } catch { return 12; } })();
  const hello = greetingFor(place?.country ?? day.country, hour);
  const title = h('div', { class: 'atl-title' },
    h('span', { class: 'atl-pill' }, label),
    h('p', { class: 'atl-hello' }, `${hello.text}, ${sheet.first}`, hello.language === 'English' ? null : h('small', {}, `${hello.english}, in ${hello.language}`)),
    h('h1', {}, day.destination),
    h('p', {}, `Day ${day.day} of ${last.day} · ${dayDate(day.date)}`));
  const parts = day.parts.map((p) => partView(p, sheet));
  // A fun fact about the place, a new one each day of the stay.
  const facts = place?.facts ?? [];
  const fact = facts.length ? facts[Math.max(0, Math.round((Date.parse(`${day.date}T00:00:00Z`) - Date.parse(`${place.firstDate ?? day.date}T00:00:00Z`)) / 86400000)) % facts.length] : null;
  const factCard = fact ? h('div', { class: 'atl-funfact' }, h('small', {}, `Did you know? · ${day.destination}`), h('p', {}, fact)) : null;
  // v0.149.0 (the "Galerie" look, owner's choice of 10 Nov 2026): the place name sits ON the photo; the page below is a sheet with rounded corners that
  // rises over it. Order: what is next, the day, then the quiet rows (map, messages, games), the fact, and one small line at the bottom.
  hero.append(title);
  return [hero, h('div', { class: 'atl-body gal-sheet' }, offline, ...boardingCards(sheet), nextBar(sheet), h('div', { class: 'atl-day' }, parts),
    servicesBlock(sheet, todayAt(sheet, day.destination)),
    h('div', { class: 'gal-rows' }, exploreTodayCard(sheet, go, simulatedDate ? new Date(`${simulatedDate}T12:00:00Z`) : new Date()), messageCard(), explorerCard(sheet)),
    factCard, myRequestsBlock(), installHint(), staleNotice(sheet), updatedRow(sheet), creditsLink(sheet))];
}

// The arrangements of one day, inside that day of the Trip tab (v0.158.0: a request is never lost once its day is behind "today").
function servicesOfDay(sheet, date) {
  const list = (sheet.services ?? []).filter((x) => x.date === date);
  return list.map((x) => h('div', { class: `gal-service gal-service--day${x.status === 'pending' ? ' is-pending' : ''}` },
    h('small', {}, x.status === 'pending' ? 'Being arranged' : 'Arranged for you'),
    h('b', {}, x.title),
    h('span', {}, [x.when, x.place, x.provider ? `with ${x.provider}` : null, x.price || null].filter(Boolean).join(' · '))));
}

// "Your arrangements" (v0.155.0): the guest's special requests from today on (a massage, a private guide, a driver), as the staff chose to show them:
// "Being arranged" while the Advance works on it, then the time, the place and who, once confirmed. A price only when the leader allows it.
function servicesBlock(sheet, today) {
  const list = (sheet.services ?? []).filter((x) => x.date >= today);
  if (list.length === 0) return null;
  return h('section', { class: 'gal-services' },
    h('h2', { class: 'block-title' }, 'Your arrangements'),
    ...list.map((x) => h('div', { class: `gal-service${x.status === 'pending' ? ' is-pending' : ''}` },
      h('small', {}, x.status === 'pending' ? 'Being arranged' : 'Confirmed'),
      h('b', {}, [x.title, x.minutes ? (x.minutes >= 60 ? `${Math.floor(x.minutes / 60)} h${x.minutes % 60 ? ` ${x.minutes % 60}` : ''}` : `${x.minutes} min`) : null].filter(Boolean).join(' · ')),
      h('span', {}, [x.when, x.place, x.provider ? `with ${x.provider}` : null].filter(Boolean).join(' · ')),
      x.price ? h('span', { class: 'gal-service-price' }, x.price) : null,
      x.status === 'pending' ? h('span', { class: 'gal-service-note' }, 'We are working on it. You will be told as soon as it is confirmed.') : null)));
}

// The Trip tab: the whole programme, folded by destination.
function tripView(sheet, offline) {
  return [h('div', { class: 'atl-head' }, h('small', {}, sheet.trip), h('h1', {}, 'Your journey'), h('p', {}, `${sheet.days.length} days · ${destinationGroups(sheet).length} stops`)),
    h('div', { class: 'atl-body' }, offline, staleNotice(sheet), exploreMapsBlock(sheet, go), ...programmeView(sheet), updatedRow(sheet), creditsLink(sheet))];
}

// ---------- the daily program (owner's request, 17 Oct 2026): step after step, with the guest's own tours and dinner in it ----------
let programDate = null; // the day chosen in the Program tab (null: today, or the nearest day with a program)
const KIND_NAME = { event: '', meal: 'Meal', lecture: 'Lecture', transfer: 'Transfer', flight: 'Flight', note: 'Note' };
function programDayShown(sheet) {
  const days = sheet.program ?? [];
  if (programDate && days.some((d) => d.date === programDate)) return days.find((d) => d.date === programDate);
  const today = (d) => todayAt(sheet, d.destination);
  return days.find((d) => d.date === today(d)) ?? days.find((d) => d.date > today(d)) ?? days[days.length - 1];
}
// What the guest has chosen or been given that day (their tours and their dinner), as rows to merge into the program by time.
function myRowsFor(sheet, programDay) {
  const rows = [];
  for (const day of sheet.days.filter((d) => d.date === programDay.date && d.destination === programDay.destination)) {
    for (const part of day.parts) {
      if (part.kind === 'activity' && !part.cancelled) rows.push({ mine: true, time: part.time, title: part.name, text: part.meeting ? `Meet: ${part.meeting}` : null, tag: 'Your tour', open: part.tour >= 0 ? () => openTour(part.tour) : null });
      if (part.kind === 'waitlist') rows.push({ mine: true, time: null, title: part.name, text: 'No place yet. You will be told if a place opens.', tag: 'On the waiting list', warn: true, open: null });
      if (part.kind === 'dinner') rows.push({ mine: true, time: part.seating, title: `Dinner at ${part.restaurant}`, text: part.confirmed ? null : 'Being confirmed', tag: 'Your table', open: part.rest >= 0 ? () => openRestaurant(part.rest) : null });
    }
  }
  return rows;
}
function programView(sheet, offline) {
  const day = programDayShown(sheet);
  const rows = [...day.items.map((i) => ({ ...i, clock: [i.time, i.endTime].filter(Boolean).join(' – ') }))];
  for (const mine of myRowsFor(sheet, day)) {
    const at = mine.time ? rows.findIndex((r) => r.time && r.time > mine.time) : -1;
    rows.splice(at === -1 ? rows.length : at, 0, { ...mine, clock: mine.time ?? '' });
  }
  const pills = h('div', { class: 'prog-days', role: 'tablist', 'aria-label': 'Days' }, sheet.program.map((d) => h('button', {
    class: `prog-day${d.date === day.date ? ' on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(d.date === day.date),
    onclick: () => { programDate = d.date; paint(); },
  }, h('small', {}, dateFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d.date}T00:00:00Z`))), String(Number(d.date.slice(8))))));
  const line = (r) => {
    const node = h('div', { class: `prog-row${r.mine ? ' mine' : ''}${r.kind === 'note' ? ' note' : ''}` },
      h('div', { class: 'prog-time' }, r.clock || ''),
      h('div', { class: 'prog-what' },
        r.tag ? h('span', { class: r.warn ? 'tag warn' : 'tag' }, r.tag) : (KIND_NAME[r.kind] ? h('span', { class: 'prog-kind' }, KIND_NAME[r.kind]) : null),
        h('div', { class: 'what' }, r.title),
        r.place ? h('div', { class: 'line' }, r.place) : null,
        r.text ? h('div', { class: 'line prog-text' }, r.text) : null,
        ...(r.lines ?? []).map((l) => h('div', { class: 'line' }, l)),
        r.open ? h('div', { class: 'more' }, 'Details ›') : null));
    if (r.open) { node.setAttribute('role', 'button'); node.tabIndex = 0; node.addEventListener('click', r.open); }
    return node;
  };
  return [h('div', { class: 'atl-head' }, h('h1', {}, 'Program'), h('p', {}, `${day.destination} · ${dayDate(day.date)}`)),
    h('div', { class: 'atl-body' }, offline, staleNotice(sheet), pills,
      day.title ? h('h2', { class: 'prog-title' }, day.title) : null,
      h('div', { class: 'prog-list' }, rows.length ? rows.map(line) : h('p', { class: 'line' }, 'No program for this day yet.')),
      day.notes.length ? h('div', { class: 'prog-notes' }, h('div', { class: 'block-title' }, 'Notes'), ...day.notes.map((n) => h('p', {}, n))) : null,
      updatedRow(sheet))];
}

// The bottom menu: Today, Trip, Passport. A small dot on Passport when a new stamp has arrived.
function tabBar(sheet) {
  const fresh = passportOf(sheet).some((d) => d.given && !isSeen(seenStamps(), d));
  const tab = (key, text) => h('button', { class: `atl-tab${view.tab === key ? ' on' : ''}`, type: 'button', 'aria-current': view.tab === key ? 'page' : null, onclick: () => { if (view.tab !== key) go({ tab: key }); else window.scrollTo({ top: 0, behavior: 'smooth' }); } },
    text, key === 'passport' && fresh ? h('i', { class: 'atl-new', 'aria-label': 'New stamp' }) : null);
  return h('nav', { class: 'atl-tabs', 'aria-label': 'Main menu' }, tab('today', 'Today'), sheet.program?.length ? tab('program', 'Program') : null, tab('trip', 'Trip'), tab('passport', 'Passport'), albumAvailable(sheet) ? tab('album', 'Album') : null);
}

// The programme is folded by destination: tap Lisbon to open its days. Consecutive days in the same place form one group. Everything starts
// closed (the "Next up" card at the top already says what is coming); each group opens and closes freely, and what the guest opens stays open.
const openGroups = new Set();
function destinationGroups(sheet) {
  const groups = [];
  for (const day of sheet.days) {
    const last = groups[groups.length - 1];
    if (last && last.destination === day.destination) last.days.push(day);
    else groups.push({ destination: day.destination, days: [day], key: `${groups.length}|${day.destination}` });
  }
  return groups;
}
function dayRange(group) {
  const first = group.days[0]; const last = group.days[group.days.length - 1];
  return first.day === last.day ? `Day ${first.day}` : `Day ${first.day}–${last.day}`;
}

function programmeView(sheet) {
  const groups = destinationGroups(sheet);
  return groups.map((group) => {
    const open = openGroups.has(group.key);
    const photo = sheet.destinations?.find((d) => d.name === group.destination)?.photo;
    const here = group.days.some((d) => d.date === localToday()); // v0.149.1: "here now" on the stop of the day
    const head = h('button', { class: `dest-head${here ? ' is-here' : ''}`, type: 'button', 'aria-expanded': String(open) },
      photo ? picture(photo, 'dest-photo', '') : null,
      h('div', { class: 'dest-label' }, h('div', { class: 'dest-name' }, group.destination), h('div', { class: 'dest-sub' }, `${dayRange(group)} · ${dayDate(group.days[0].date)}${group.days.length > 1 ? ` – ${dayDate(group.days[group.days.length - 1].date)}` : ''}`)),
      h('span', { class: 'dest-chev', 'aria-hidden': 'true' }, '›'));
    head.addEventListener('click', () => { if (openGroups.has(group.key)) openGroups.delete(group.key); else openGroups.add(group.key); paint(); });
    const dining = (sheet.restaurants ?? []).filter((r) => r.destination === group.destination);
    const eat = open && dining.length ? h('button', { class: 'eat-row', type: 'button', onclick: () => go({ eat: group.destination }) }, h('span', {}, `Where to dine in ${group.destination}`), h('span', { class: 'eat-count' }, `${dining.length} restaurants ›`)) : null;
    return h('section', { class: `dest${open ? ' is-open' : ''}` }, head, eat,
      open ? group.days.map((day) => h('div', { class: `pass${day.date === todayAt(sheet, day.destination) ? ' today' : ''}`, id: `d-${day.date}` },
        h('div', { class: 'stub' }, h('i', {}, 'DAY'), String(day.day), day.date === todayAt(sheet, day.destination) ? h('span', { class: 'today-tag' }, 'TODAY') : null),
        h('div', { class: 'pass-body' }, h('div', { class: 'pass-date' }, dayDate(day.date)), day.parts.map((p) => partView(p, sheet)), servicesOfDay(sheet, day.date)))) : null);
  });
}

// ---------- the passport ----------
const STAMPS_SEEN_KEY = 'tourdocs.guest.stamps';
const stampDate = (iso) => dateFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)).toUpperCase();
// A stamp is remembered by name AND first date, so two places with the same name (or a changed date) never share a stamp. (Older copies kept the name only: still honoured.)
const stampKey = (d) => `${d.name}|${d.firstDate}`;
const isSeen = (seen, d) => seen.includes(stampKey(d)) || seen.includes(d.name);
const seenStamps = () => { try { return JSON.parse(store.get(STAMPS_SEEN_KEY)) ?? []; } catch { return []; } };
// The stamps of the trip: given when the first day in a place begins THERE (its own time zone), whatever the phone's clock zone says.
// The guest's Passport Explorer progress lives on THIS phone only (never sent anywhere), under a key made from the link (a short number, not the secret itself).
const progressKey = () => `tourdocs.guest.explorer.${hashOf(store.get(TOKEN_KEY) ?? '')}`;
const readProgress = () => { try { return JSON.parse(store.get(progressKey())) ?? {}; } catch { return {}; } };
const destKey = (d) => `${d.name}|${d.firstDate}`;
const saveEntry = (d, entry) => { const all = readProgress(); all[destKey(d)] = entry; store.set(progressKey(), JSON.stringify(all)); };
const QUIZ_CATEGORIES = ['landmark', 'history', 'tradition', 'nature', 'food'];
// The CSS variables that give a destination page the colors and title typeface of the place (from the trip file; a color that is not a plain hex was already dropped).
const exStyle = (theme = {}) => [['--ex-pattern', patternCss(theme.pattern).url || null], ['--ex-psize', patternCss(theme.pattern).size || null], ['--ex-page', theme.page], ['--ex-card', theme.card], ['--ex-surface', theme.surface], ['--ex-accent', theme.accent], ['--ex-on', theme.onAccent], ['--ex-title', theme.titleFont ? `'${theme.titleFont}', Outfit, sans-serif` : null]]
  .filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';');
// Sound is OFF unless the guest turns it on (guests play next to each other on the plane). Two tiny tones, made by the phone itself.
const SOUND_KEY = 'tourdocs.guest.sound';
const soundOn = () => store.get(SOUND_KEY) === '1';
setSoundCheck(() => soundOn()); // the games' own blips follow the same switch
let audio = null;
function tone(kind) {
  if (!soundOn()) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'right' ? [[660, 0], [880, 0.12]] : [[220, 0]];
    for (const [hz, at] of notes) {
      const osc = audio.createOscillator(); const gain = audio.createGain();
      osc.frequency.value = hz; osc.connect(gain); gain.connect(audio.destination);
      const t = audio.currentTime + at; gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.start(t); osc.stop(t + 0.25);
    }
  } catch { /* no sound: nothing else changes */ }
}
const passportOf = (sheet) => passportState(sheet.destinations, simulatedDate ?? new Date(), readProgress());

function passportView(sheet, offline) {
  const state = passportOf(sheet);
  const seen = seenStamps();
  const tiles = state.map((d, i) => {
    const fresh = d.given && !isSeen(seen, d);
    const tile = h('div', { class: `stamp-tile${d.given ? '' : ' is-locked'}${fresh ? ' is-new' : ''}` });
    const shownDate = d.ex ? (d.stampDay ?? d.firstDate) : d.firstDate;
    if (d.given) { tile.innerHTML = stampSvg(d, stampDate(shownDate), `p${i}`); } // drawn by passport.js from the destination's own name, not typed text
    else if (d.ex) tile.append(h('div', { class: 'stamp-ghost stamp-ghost--ex' }, h('span', {}, d.unlocked ? '' : '\u{1F512}'), h('i', { class: 'ex-dots' }, ...progressDots(entryOf(readProgress(), destKey(d))))));
    else tile.append(h('div', { class: 'stamp-ghost' }, h('span', {}, '?')));
    const opens = d.ex ? (d.unlocked ? 'Open' : `Opens ${stampDate(d.ex.unlockOn).slice(0, -5)}`) : `Opens ${stampDate(d.firstDate).slice(0, -5)}`;
    const cell = h('div', { class: `stamp-cell${d.ex ? ' stamp-cell--ex' : ''}` }, tile, h('div', { class: 'stamp-name' }, d.given ? d.name : (d.ex ? `${d.name} · ${opens}` : opens)), d.given ? h('div', { class: 'stamp-date' }, stampDate(shownDate)) : null);
    if (d.ex) { cell.setAttribute('role', 'button'); cell.tabIndex = 0; cell.onclick = () => go({ dest: i }); cell.onkeydown = (e) => { if (e.key === 'Enter') go({ dest: i }); }; }
    return cell;
  });
  if (!simulatedDate) { const all = state.filter((d) => d.given).map(stampKey); store.set(STAMPS_SEEN_KEY, JSON.stringify([...new Set([...seen, ...all])])); }
  return [
    h('div', { class: 'atl-head' }, h('h1', {}, 'Passport'), h('p', {}, counterText(sheet, state))),
    h('div', { class: 'atl-body' }, offline, h('div', { class: 'stamp-grid' }, tiles),
      h('p', { class: 'foot' }, state.some((d) => d.ex) ? 'In some places you earn the stamp by playing: tap a place to start. Elsewhere it arrives on the first day, at the local time there.' : 'A stamp arrives on the first day in each place, at the local time there.'), creditsLink(sheet)),
  ];
}

// "3 of 12 stamps" (and, when some places have games, the stars won: "★ 4 of 30").
function counterText(sheet, state) {
  const base = `${state.filter((d) => d.given).length} of ${state.length} stamps`;
  const withGames = sheet.destinations.filter((d) => d.ex);
  if (withGames.length === 0) return base;
  const { stars } = totals(readProgress(), withGames.map(destKey));
  return `${base} · \u2605 ${stars} of ${withGames.length * 3} stars from the games`;
}

// Three small dots: the two games and the quiz, filled when done (a stamp not earned yet).
function progressDots(entry) {
  return [entry.steps[0], entry.steps[1], Boolean(entry.stamp)].map((done) => h('b', { class: done ? 'is-done' : '' }));
}

// On the day a destination's games open (and only that day, no notification): a card on Today that leads to them, until the stamp is earned.
function explorerCard(sheet) {
  const state = passportOf(sheet);
  const index = state.findIndex((d) => d.ex && !d.given && d.unlocked && dayIn(d.ex.unlockTz || 'UTC', simulatedDate ?? new Date()) === (d.ex.travelDay ?? d.ex.unlockOn));
  if (index < 0) return null;
  const d = state[index];
  return h('button', { class: 'ex-today', type: 'button', onclick: () => go({ dest: index }) },
    h('small', {}, 'Passport'), h('b', {}, `Your ${d.name} challenge is open`), h('span', {}, 'Two games and a short quiz earn your stamp. Play now, even on the plane.'));
}

// ---------- one destination of the Passport Explorer ----------
// The page takes on the look of the place: its colors and title typeface (the drawn patterns and scenes come with the themes step). Nothing here is
// typed by the guest. The three steps open in order once the destination itself is open; the games and the quiz themselves are built in later steps.
function destinationView(sheet, index, offline) {
  const d = passportOf(sheet)[index];
  const ex = d?.ex;
  if (!ex) return null;
  const entry = entryOf(readProgress(), destKey(d));
  const theme = ex.theme ?? {};
  const style = exStyle(theme);
  const zone = d.tz || 'UTC';
  const clock = (() => { try { return dateFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date()); } catch { return ''; } })();
  const open = d.unlocked;
  const stepButton = (label, onclick) => h('button', { class: 'ex-btn', type: 'button', onclick }, label);
  const star = (i) => (entry.stars[i] ? ' \u2605' : '');
  // Steps 1 and 2 are the two games. A game that is not built yet (the step names a game or skin missing from explorer/games.js) can be skipped, so the quiz
  // and the stamp can still be tried from start to end.
  const gameRow = (i) => {
    const s = ex.steps[i];
    const done = entry.steps[i];
    const playable = hasGame(s?.engine, s?.skin);
    const action = !open || !stepOpen(entry, i) ? h('div', { class: 'ex-step-state' }, 'Locked')
      : playable ? stepButton(done ? `Play again${star(i)}` : 'Play', () => go({ game: index, step: i }))
      : done ? h('div', { class: 'ex-step-state' }, `Done${star(i)}`)
      : stepButton('Skip for now', () => { saveEntry(d, finishStep(entry, i, false)); paint(); });
    return h('div', { class: `ex-step${open && stepOpen(entry, i) ? '' : ' is-locked'}` },
      h('div', { class: 'ex-step-no' }, String(i + 1)),
      h('div', { class: 'ex-step-text' }, h('small', {}, `Step ${i + 1}`), h('b', {}, s?.title), h('span', {}, s?.blurb)), action);
  };
  const quizOpen = open && stepOpen(entry, 2);
  const quizRow = h('div', { class: `ex-step${quizOpen ? '' : ' is-locked'}` },
    h('div', { class: 'ex-step-no' }, '3'),
    h('div', { class: 'ex-step-text' }, h('small', {}, 'Quiz'), h('b', {}, 'Local quiz'), h('span', {}, entry.best > 0 ? `Five questions about ${d.name}. Best so far: ${entry.best} of ${QUIZ_LENGTH}${star(2)}.` : `Five questions about ${d.name}. ${STAMP_NEEDED} right earns your stamp.`)),
    quizOpen ? stepButton(entry.stamp ? 'Play again' : entry.best > 0 ? 'Try again' : 'Start', () => startQuiz(index)) : h('div', { class: 'ex-step-state' }, 'Locked'));
  return [h('div', { class: 'ex-page', style },
    h('button', { class: 'atl-back ex-back', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '\u2039'),
    heroZone(d, ex),
    h('div', { class: 'ex-band' }),
    h('header', { class: 'ex-hero' },
      h('small', {}, d.country),
      h('h1', {}, d.name),
      h('p', { class: 'ex-greet' }, h('b', {}, ex.greeting.word), ` · ${ex.greeting.language}`),
      h('p', { class: 'ex-meaning' }, ex.greeting.meaning),
      ex.greeting.alt ? h('p', { class: 'ex-meaning' }, h('b', {}, ex.greeting.alt), ` · ${ex.greeting.altLanguage}${ex.greeting.altMeaning ? `: ${ex.greeting.altMeaning}` : ''}`) : null,
      h('p', { class: 'ex-facts' }, [clock ? `Local time ${clock}` : null, ...ex.facts].filter(Boolean).join(' · '))),
    h('div', { class: 'ex-body' },
      offline,
      d.given ? stampZone(d, stampDate(d.stampDay ?? d.firstDate), 'dest') : null,
      d.given ? h('p', { class: 'ex-stamp-line' }, `Stamp earned ${stampDate(d.stampDay ?? d.firstDate)}`) : h('p', { class: 'ex-stamp-line' }, d.unlocked ? 'Finish the three steps to earn your stamp.' : `Opens ${stampDate(ex.unlockOn)}`),
      gameRow(0), gameRow(1), quizRow,
      d.given && ex.etiquette?.length ? h('section', { class: 'ex-tips' }, h('div', { class: 'atl-label' }, 'Local etiquette'), ...ex.etiquette.map((t) => h('p', {}, t))) : null))];
}

// The top picture of a destination page: the real photograph of the place when the trip has one, else the drawn scene. The pattern is only a band under it.
function heroZone(d, ex) {
  if (d.photo) { const zone = h('div', { class: 'ex-art ex-art--photo' }); zone.append(picture(d.photo, 'ex-photo', '')); return zone; }
  return sceneZone(ex.scene);
}

// The illustrated scene of the place (drawn in explorer/themes.js from the name in the trip file; nothing when the name is unknown).
function sceneZone(name) {
  const svg = sceneSvg(name);
  if (!svg) return null;
  const zone = h('div', { class: 'ex-art' });
  zone.innerHTML = svg;
  return zone;
}

// The stamp picture in a round frame (drawn from the destination's own name), pressed onto the page when it has just been earned.
function stampZone(d, dateText, id, fresh = false) {
  const zone = h('div', { class: `ex-stamp${fresh ? ' is-new' : ''}` });
  zone.innerHTML = stampSvg(d, dateText, `ex${id}`);
  return zone;
}

// ---------- a game of a destination ----------
// A page with the game's title, its scores bar (hud) and the stage the game draws on. The start sheet explains the game; when it ends, the step is done
// (won or lost: nobody gets stuck), a star is added only if it was played well, and the sheet shows the fact and what comes next.
let gameRun = null;      // { stop, running } of the game on screen
let pendingMount = null; // starts the game once its page is on the screen (a game needs its real width)
function gamePage(sheet, index, stepIndex) {
  const d = passportOf(sheet)[index];
  const step = d?.ex?.steps?.[stepIndex];
  if (!step || !hasGame(step.engine, step.skin)) return null;
  const hud = h('div', { class: 'ex-hud' });
  const overlay = h('div', { class: 'ex-overlay' });
  const stage = h('div', { class: 'ex-stage' }, overlay);
  const back = h('button', { class: 'atl-back ex-back', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '\u2039');
  const sheetBox = (...kids) => h('div', { class: 'ex-sheet' }, ...kids);
  const other = d.ex.steps[stepIndex + 1];
  function showEnd(result) {
    const before = entryOf(readProgress(), destKey(d));
    saveEntry(d, finishStep(before, stepIndex, result.star));
    gameRun.running = false;
    const nextIsGame = stepIndex === 0 && other && hasGame(other.engine, other.skin);
    overlay.hidden = false;
    putIn(overlay, sheetBox(
      h('h3', {}, result.title), h('p', {}, result.text),
      h('p', { class: 'ex-star-line' }, result.star ? '\u2605 Star earned for this step' : 'No star this time. Play again any time to earn it.'),
      h('p', { class: 'ex-fact' }, step.fact),
      h('button', { class: 'ex-wide', type: 'button', onclick: () => { if (nextIsGame) go({ game: index, step: 1 }); else if (stepIndex === 1 && entryOf(readProgress(), destKey(d)).steps[0]) startQuiz(index); else history.back(); } },
        nextIsGame ? `Next: ${other.title}` : stepIndex === 1 ? 'On to the questions' : `Back to ${d.name}`),
      h('button', { class: 'ex-wide ex-wide--plain', type: 'button', onclick: () => { gameRun = null; paint(); } }, 'Play again')));
  }
  // The maze is steered with an arrow pad under the stage (directions: 0 up, 1 right, 2 down, 3 left, as the game expects).
  const pad = step.engine !== 'maze' ? null : h('div', { class: 'ex-dpad', 'aria-label': 'Move' }, ...[['up', 0, '\u2191', 'Up'], ['left', 3, '\u2190', 'Left'], ['down', 2, '\u2193', 'Down'], ['right', 1, '\u2192', 'Right']].map(([cls, dir, label, name]) => h('button', { class: cls, type: 'button', 'data-dir': String(dir), 'aria-label': name }, label)));
  const nodes = [h('div', { class: 'ex-page ex-gamepage', style: exStyle(d.ex.theme) }, h('div', { class: 'ex-band ex-band--top' }), back, soundButton(),
    h('div', { class: 'ex-gamehead' }, h('small', {}, `Step ${stepIndex + 1} of 3 \u00b7 ${d.name}`), h('h1', {}, step.title), hud), stage, pad)];
  overlay.append(sheetBox(h('h3', {}, step.title), h('p', {}, step.intro), h('button', { class: 'ex-wide', type: 'button', id: 'ex-go' }, 'Start')));
  const mount = () => {
    const game = ENGINES[step.engine](stage, hud, showEnd, SKINS[step.engine][step.skin]);
    gameRun = { running: false, stop: () => { game.stop(); } };
    overlay.querySelector('#ex-go').onclick = () => { overlay.hidden = true; gameRun.running = true; game.start(); };
    pad?.querySelectorAll('button').forEach((b) => {
      let timer = null;
      const down = (e) => { e.preventDefault(); game.move(Number(b.dataset.dir)); clearInterval(timer); timer = setInterval(() => game.move(Number(b.dataset.dir)), 170); };
      const up = () => { clearInterval(timer); timer = null; };
      b.addEventListener('pointerdown', down); ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, up));
    });
  };
  return { nodes, mount };
}

// ---------- the quiz of a destination ----------
// Five questions, one per category, one screen each with no scrolling: after an answer the other choices disappear and the explanation, with a full-width
// "Next question" button, appears right below. 3 right out of 5 earns the stamp. Nothing is kept until the quiz is finished; leaving it starts a fresh set.
let quizRun = null;
const lastQuizIds = {};
function startQuiz(index, silent = false) {
  const d = passportOf(currentSheet)[index];
  const key = destKey(d);
  const quiz = drawQuiz(d.ex.questions, QUIZ_CATEGORIES, Math.random, lastQuizIds[key] ?? []);
  lastQuizIds[key] = quiz.map((x) => x.id);
  quizRun = { index, quiz, i: 0, score: 0, picked: null, result: null };
  if (!silent) go({ quiz: index }); else paintQuiz();
}

function paintQuiz() { put(quizPage(currentSheet, quizRun.index)); }

function soundButton() {
  const button = h('button', { class: 'ex-sound', type: 'button', 'aria-label': soundOn() ? 'Sound on' : 'Sound off', 'aria-pressed': String(soundOn()) }, soundOn() ? '\u{1F50A}' : '\u{1F507}');
  button.onclick = () => { store.set(SOUND_KEY, soundOn() ? '0' : '1'); button.textContent = soundOn() ? '\u{1F50A}' : '\u{1F507}'; button.setAttribute('aria-pressed', String(soundOn())); button.setAttribute('aria-label', soundOn() ? 'Sound on' : 'Sound off'); tone('right'); };
  return button;
}

function answerQuiz(optionIndex) {
  const run = quizRun;
  if (run.picked !== null) return;
  const question = run.quiz[run.i];
  run.picked = optionIndex;
  if (question.options[optionIndex].right) run.score++;
  tone(question.options[optionIndex].right ? 'right' : 'wrong');
  paintQuiz();
}

function nextQuestion() {
  const run = quizRun;
  if (run.i + 1 < run.quiz.length) { run.i++; run.picked = null; paintQuiz(); return; }
  // Finished: the stamp is earned from 3 right answers and a retry never takes it away; stars and the best score only go up.
  const d = passportOf(currentSheet)[run.index];
  const before = entryOf(readProgress(), destKey(d));
  const today = dayIn(d.tz || 'UTC', simulatedDate ?? new Date());
  const after = finishQuiz(before, run.score, today);
  saveEntry(d, after);
  run.result = { newStamp: !before.stamp && Boolean(after.stamp), star: after.stars[2] > before.stars[2] || (run.score === QUIZ_LENGTH) };
  paintQuiz();
}

function quizPage(sheet, index) {
  const d = passportOf(sheet)[index];
  if (!d?.ex) return [h('p', {}, 'Nothing here.')];
  if (!quizRun || quizRun.index !== index) { quizRun = null; startQuiz(index, true); return []; }
  const run = quizRun;
  const style = exStyle(d.ex.theme);
  const back = h('button', { class: 'atl-back ex-back', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '‹');
  const band = h('div', { class: 'ex-band ex-band--top' });

  if (run.result) {
    const earned = Boolean(passportOf(sheet)[index].given);
    const entry = entryOf(readProgress(), destKey(d));
    return [h('div', { class: 'ex-page ex-quiz', style }, band, back, soundButton(),
      h('div', { class: 'ex-result' },
        h('small', {}, `${d.name} quiz`),
        h('h1', {}, `${run.score} of ${QUIZ_LENGTH}`),
        earned ? stampZone(d, stampDate(entry.stamp ?? d.firstDate), 'res', run.result.newStamp) : null,
        h('p', { class: 'ex-result-line' }, run.score === QUIZ_LENGTH ? '★ Perfect score!' : earned ? (run.result.newStamp ? 'Your stamp is earned.' : 'You already have this stamp.') : `Not quite: ${STAMP_NEEDED} right answers earn the stamp. Try again with a fresh set.`),
        earned && d.ex.etiquette?.length && run.result.newStamp ? h('section', { class: 'ex-tips ex-tips--light' }, h('div', { class: 'atl-label' }, 'Local etiquette'), ...d.ex.etiquette.map((t) => h('p', {}, t))) : null,
        h('button', { class: 'ex-wide', type: 'button', onclick: () => { quizRun = null; history.back(); } }, earned ? `Back to ${d.name}` : 'Back'),
        earned ? null : h('button', { class: 'ex-wide ex-wide--plain', type: 'button', onclick: () => startQuiz(index, true) }, 'Try again')))];
  }

  const q = run.quiz[run.i];
  const answered = run.picked !== null;
  const shown = q.options.map((option, i) => ({ option, i })).filter(({ option, i }) => !answered || i === run.picked || option.right);
  return [h('div', { class: 'ex-page ex-quiz', style }, band, back, soundButton(),
    h('div', { class: 'ex-q' },
      h('small', {}, `Question ${run.i + 1} of ${run.quiz.length} · ${q.category === 'food' ? 'Food & daily life' : q.category.replace(/^./, (c) => c.toUpperCase())}`),
      h('h2', {}, q.q),
      h('div', { class: 'ex-options' }, shown.map(({ option, i }) => h('button', {
        class: `ex-option${answered ? (option.right ? ' is-right' : ' is-wrong') : ''}`, type: 'button', disabled: answered, onclick: () => answerQuiz(i),
      }, option.text))),
      answered ? h('div', { class: 'ex-explain' }, h('b', {}, q.options[run.picked].right ? 'Right!' : 'Not this time.'), h('p', {}, q.explain),
        h('button', { class: 'ex-wide', type: 'button', onclick: nextQuestion }, run.i + 1 < run.quiz.length ? 'Next question' : 'See my result')) : null))];
}

// ---------- asking for a change, and notifications ----------
// A guest can ask to switch to another tour of the same half-day. The request goes to the leader (who approves or declines it); the guest sees its
// state in "My requests". The request says what is wanted in words (day, half-day, place, tour names): no internal id.
async function callRpc(name, args) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const REQUESTS_KEY = 'tourdocs.guest.requests';
let myRequests = (() => { try { return JSON.parse(store.get(REQUESTS_KEY)) ?? []; } catch { return []; } })();
async function loadMyRequests() {
  const token = currentToken();
  if (!token || PREVIEW) return;
  try {
    const list = await callRpc('list_guest_requests', { p_token: token });
    if (!Array.isArray(list)) return;
    const changed = JSON.stringify(list.map((r) => [r.id, r.status])) !== JSON.stringify(myRequests.map((r) => [r.id, r.status]));
    myRequests = list; store.set(REQUESTS_KEY, JSON.stringify(list));
    if (changed && currentSheet && !currentSheet.ended && !view.rest && view.tour === undefined && !view.options) paint();
  } catch { /* offline: the kept list stays */ }
}

const REQUEST_ERRORS = { link: 'This link is no longer active.', request: 'This request could not be sent.', too_many: 'You already have 5 requests waiting. Please wait for an answer.' };
async function sendSwitchRequest(sheet, mineIndex, toIndex, note) {
  const mine = sheet.tours[mineIndex]; const to = sheet.tours[toIndex];
  const result = await callRpc('submit_guest_request', { p_token: currentToken(), p_payload: { day: mine.day, date: mine.date, half: mine.half, destination: mine.destination, from: mine.name, to: to.name, note } });
  if (!result.ok) throw new Error(REQUEST_ERRORS[result.error] ?? 'The request could not be sent.');
  await loadMyRequests();
}

// A small window over the page: the question, an optional word for the leader, Send / Cancel.
function modal(title, lines, buttons) {
  const overlay = h('div', { class: 'modal' }, h('div', { class: 'modal-box' }, h('h3', {}, title), ...lines, h('div', { class: 'modal-actions' }, ...buttons)));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  arrive(overlay.firstChild, 'translateY(24px)', 260);
  return overlay;
}
function askSwitch(sheet, mineIndex, toIndex) {
  const mine = sheet.tours[mineIndex]; const to = sheet.tours[toIndex];
  if (PREVIEW) { modal('Preview', [h('p', {}, 'In the real app, the guest can send this request to the leader. Nothing is sent from a preview.')], [h('button', { class: 'btn-link', type: 'button', onclick: (e) => e.target.closest('.modal').remove() }, 'OK')]); return; }
  const note = h('textarea', { class: 'note-input', rows: '2', maxlength: '200', placeholder: 'A word for your leader (optional)', 'aria-label': 'A word for your leader' });
  const message = h('p', { class: 'modal-error', hidden: '' });
  const send = h('button', { class: 'btn-link', type: 'button' }, 'Send the request');
  const overlay = modal('Ask to switch?', [
    h('p', {}, h('b', {}, 'Now: '), mine.name), h('p', {}, h('b', {}, 'Wanted: '), to.name),
    h('p', { class: 'muted' }, 'Your leader decides. You will be told here, and by notification if you turned them on.'), note, message,
  ], [send, h('button', { class: 'plain-link', type: 'button', onclick: () => overlay.remove() }, 'Cancel')]);
  send.addEventListener('click', async () => {
    send.disabled = true; send.textContent = 'Sending…';
    try { await sendSwitchRequest(sheet, mineIndex, toIndex, note.value.trim()); overlay.remove(); paint(); }
    catch (error) { message.hidden = false; message.textContent = /Failed to fetch|HTTP|NetworkError/i.test(String(error.message)) ? 'No connection. Please try again when you are online.' : error.message; send.disabled = false; send.textContent = 'Send the request'; }
  });
}

// When a request was sent, and when it was answered, in the phone's own time (e.g. "Sent Tue, Oct 14, 6:42 PM · answered Wed, Oct 15, 8:05 AM").
function requestTimes(r) {
  const at = (iso) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return [r.created_at ? `Sent ${at(r.created_at)}` : null, r.decided_at ? `answered ${at(r.decided_at)}` : null].filter(Boolean).join(' · ');
}
const REQUEST_STATUS = { pending: 'Waiting for your leader', approved: 'Approved', declined: 'Not possible', cancelled: 'Taken back', failed: 'Not possible' };
function myRequestsBlock() {
  const recent = myRequests.filter((r) => r.status === 'pending' || Date.now() - Date.parse(r.decided_at || r.created_at) < 3 * 86400000).slice(0, 5);
  if (recent.length === 0) return null;
  return h('div', { class: 'requests' }, h('div', { class: 'block-title' }, 'My requests'),
    recent.map((r) => h('div', { class: `request request--${r.status}` },
      h('div', { class: 'request-what' }, `Day ${r.payload.day} ${String(r.payload.half).toLowerCase()}: ${r.payload.to}`),
      h('div', { class: 'request-state' }, REQUEST_STATUS[r.status] ?? r.status, r.note ? ` · ${r.note}` : ''),
      h('div', { class: 'request-when' }, requestTimes(r)),
      r.status === 'pending' ? h('button', { class: 'link-btn', type: 'button', onclick: async () => { try { await callRpc('cancel_guest_request', { p_token: currentToken(), p_id: r.id }); await loadMyRequests(); paint(); } catch { /* offline */ } } }, 'Take it back') : null)));
}

// ---------- messages to the team (owner's request, 26 Oct 2026) ----------
// A guest can write to the staff team; the owner answers from Settings > Requests and the answer shows here. Free text, so the screen says
// plainly: no allergies or medical details here (they have their own field, which the team can read).
const MESSAGES_KEY = 'tourdocs.guest.messages';
const MESSAGE_ERRORS = { link: 'This link is no longer active.', message: 'Please write a message first.', too_many: 'You have sent many messages today. Please wait for an answer.' };
let myMessages = (() => { try { return JSON.parse(store.get(MESSAGES_KEY)) ?? []; } catch { return []; } })();
async function loadMyMessages() {
  const token = currentToken();
  if (!token || PREVIEW) return;
  try {
    const list = await callRpc('list_guest_messages', { p_token: token });
    if (!Array.isArray(list)) return;
    const changed = JSON.stringify(list.map((m) => [m.id, m.read_at])) !== JSON.stringify(myMessages.map((m) => [m.id, m.read_at]));
    myMessages = list; store.set(MESSAGES_KEY, JSON.stringify(list));
    if (changed && currentSheet && !currentSheet.ended && !view.rest && view.tour === undefined && !view.options) paint();
  } catch { /* offline: the kept conversation stays */ }
}
const unreadFromTeam = () => myMessages.filter((m) => m.direction === 'staff' && !m.read_at).length;

function messageTimes(iso) { return new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

// What the guest calls the people who answer: "Jet Staff", "Adventure Guides"... (the trip's own word, from the sheet).
const staffWord = () => currentSheet?.staffLabel || 'the staff';
// The card on the Today page, and its twin at the top of Messages: the way to write to the staff, with a count of answers not read yet.
function messageCard() {
  const unread = unreadFromTeam();
  return h('button', { class: 'gal-row', type: 'button', onclick: openMessages },
    h('span', { class: 'gal-row-text' }, h('b', {}, `Message the ${staffWord()}`), h('small', { class: unread ? 'is-new' : '' }, unread ? `${unread} new answer${unread === 1 ? '' : 's'}` : 'A question, or a problem on the spot')),
    h('span', { class: 'gal-chev', 'aria-hidden': 'true' }, '›'));
}
// The conversation so far, newest at the bottom (shown in Messages, above the notifications).
function conversationBlock() {
  if (myMessages.length === 0) return h('div', { class: 'gal-empty' }, h('b', {}, `Your ${staffWord()} is one message away`), h('span', {}, 'A question, a wish, a problem on the spot: write, and the answer comes here.'));
  return h('div', { class: 'msg-thread' }, myMessages.slice(-8).map((m) => h('div', { class: `msg msg--${m.direction}` },
    h('div', { class: 'msg-who' }, m.direction === 'staff' ? `${m.sender || staffWord()} (${staffWord()})` : 'You'), h('div', {}, m.body), h('div', { class: 'request-when' }, messageTimes(m.created_at)))));
}

// The conversation with the staff: a full-screen chat like WhatsApp (js/chatUi.js). Opening it marks the staff's answers as read and clears the red number
// on the app's icon.
function openMessages() {
  if (PREVIEW) { modal('Preview', [h('p', {}, 'In the real app, a guest can write to the staff here. Nothing is sent from a preview.')], [h('button', { class: 'btn-link', type: 'button', onclick: (e) => e.target.closest('.modal').remove() }, 'OK')]); return; }
  const markRead = () => { if (unreadFromTeam()) callRpc('read_guest_messages', { p_token: currentToken() }).then(() => loadMyMessages()).catch(() => {}); try { navigator.clearAppBadge?.(); } catch { /* no badge */ } };
  markRead();
  const word = staffWord();
  openChat({
    title: word.charAt(0).toUpperCase() + word.slice(1), name: word, subtitle: 'A record of this conversation is kept',
    getMessages: () => myMessages, isMine: (m) => m.direction === 'guest',
    labelOf: (m) => (m.direction === 'staff' ? (m.sender || word) : ''),
    note: 'Please do not write allergies or medical details here: they have their own place in your profile.',
    placeholder: `Message the ${word}`, emptyText: `Write to the ${word} here: a question, or a problem on the spot. They will answer in this conversation.`,
    onSend: async (text) => {
      const result = await callRpc('send_guest_message', { p_token: currentToken(), p_topic: 'other', p_body: text });
      if (!result.ok) return { ok: false, error: MESSAGE_ERRORS[result.error] ?? 'The message could not be sent.' };
      await loadMyMessages();
      return { ok: true };
    },
    refresh: async () => { await loadMyMessages(); markRead(); },
    onClose: () => paint(),
  });
}

// Notifications: turned on and off from the guest's own panel (tap the initials) or from the Messages page. On an iPhone the app must be on the Home Screen first.
const PUSH_KEY = 'tourdocs.guest.push';
// What the guest wants to hear about (kept on the phone and sent to the server with the phone's time zone, so quiet hours follow the guest around the world).
const PREFS_KEY = 'tourdocs.guest.pushprefs';
const DEFAULT_PREFS = { changes: true, requests: true, reminders: true, announcements: true, quiet: true };
const loadPrefs = () => { try { return { ...DEFAULT_PREFS, ...JSON.parse(store.get(PREFS_KEY)) }; } catch { return { ...DEFAULT_PREFS }; } };
const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
async function savePrefs(prefs) {
  store.set(PREFS_KEY, JSON.stringify(prefs));
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await callRpc('set_guest_push_prefs', { p_token: currentToken(), p_endpoint: subscription.endpoint, p_prefs: prefs, p_tz: phoneZone() });
    store.set('tourdocs.guest.pushtz', phoneZone());
  }
}
// The guest has travelled to another time zone: tell the server, so "quiet at night" means THEIR night.
async function syncPushZone() {
  if (store.get(PUSH_KEY) !== '1' || store.get('tourdocs.guest.pushtz') === phoneZone()) return;
  try { await savePrefs(loadPrefs()); } catch { /* the next refresh tries again */ }
}
function prefsModal() {
  const prefs = loadPrefs();
  const rows = [
    ['changes', 'Changes to my programme', 'a tour cancelled or moved, a new time or meeting point, my dinner'],
    ['requests', 'Answers to my requests', 'when my leader answers a request to switch tours'],
    ['reminders', 'Reminders', 'for example the evening before a tour'],
    ['announcements', 'Messages from my leader', 'general news for the whole group'],
  ].map(([key, label, hint]) => {
    const box = h('input', { type: 'checkbox', 'aria-label': label }); box.checked = prefs[key] !== false;
    box.addEventListener('change', () => { prefs[key] = box.checked; savePrefs(prefs).catch(() => {}); });
    return h('label', { class: 'pref-row' }, box, h('span', {}, h('b', {}, label), h('small', {}, hint)));
  });
  const quiet = h('input', { type: 'checkbox', 'aria-label': 'Quiet at night' }); quiet.checked = prefs.quiet !== false;
  quiet.addEventListener('change', () => { prefs.quiet = quiet.checked; savePrefs(prefs).catch(() => {}); });
  const overlay = modal('What to be told about', [...rows,
    h('label', { class: 'pref-row' }, quiet, h('span', {}, h('b', {}, 'Quiet at night'), h('small', {}, 'Between 10 pm and 7 am where you are, notifications arrive without sound. Important messages from your leader always arrive with sound.')))],
  [h('button', { class: 'btn-link', type: 'button', onclick: () => overlay.remove() }, 'Done')]);
}

async function enablePush() {
  const key = await callRpc('get_push_public_key', {});
  if (!key) throw new Error('Notifications are not available yet.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications were not allowed.');
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
  const fields = subscriptionFields(subscription);
  const result = await callRpc('save_guest_push', { p_token: currentToken(), p_endpoint: fields.endpoint, p_p256dh: fields.p256dh, p_auth: fields.auth });
  if (!result.ok) throw new Error('Could not save the notification.');
  store.set(PUSH_KEY, '1');
  await savePrefs(loadPrefs()).catch(() => {}); // sends the choices and the time zone
}
async function disablePush() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) { await callRpc('delete_guest_push', { p_token: currentToken(), p_endpoint: subscription.endpoint }).catch(() => {}); await subscription.unsubscribe(); }
  store.remove(PUSH_KEY);
}

// ---------- the other options of one half-day ----------
// Shown from the "Other options" button under a tour the guest is booked on: the other tours offered at the same time, read only. Asking for a
// change comes later (it needs the team's answer); until then the guest is told to speak to their guide.
// A page with no big photo (other options, where to dine, credits): a round back button, a small label and a big title.
function plainHead(label, title) {
  return h('div', { class: 'atl-head atl-head--sub' },
    h('button', { class: 'atl-back atl-back--inline', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '‹'),
    label ? h('small', {}, label) : null, h('h1', {}, title));
}

function optionsView(sheet, tourIndex, offline) {
  const mine = sheet.tours[tourIndex];
  const part = sheet.days.flatMap((d) => d.parts).find((p) => p.tour === tourIndex);
  const cards = (part?.alt ?? []).map((index) => {
    const tour = sheet.tours[index];
    const photo = tour.info?.photos?.[0];
    const card = h('div', { class: 'option-card atl-option', role: 'button', tabindex: '0' },
      photo ? picture(photo.url, 'thumb', '') : null,
      h('div', { class: 'option-text' },
        h('div', { class: 'what' }, tour.name),
        h('div', { class: 'line' }, [tour.time ? `Starts ${tour.time}` : null, tour.info?.duration].filter(Boolean).join(' · ')),
        h('div', { class: 'chips' }, tour.info?.difficulty ? chip(DIFFICULTY[tour.info.difficulty].label, `chip--${tour.info.difficulty}`) : null),
        sheet.ask === false ? null : h('button', { class: 'other-btn', type: 'button', onclick: (event) => { event.stopPropagation(); askSwitch(sheet, tourIndex, index); } }, 'Ask to switch')));
    card.addEventListener('click', () => openTour(index));
    return card;
  });
  return [
    plainHead(`${dayDate(mine.date)} · ${mine.half} · ${mine.destination}`, 'Other options'),
    h('div', { class: 'atl-body' },
      offline,
      h('div', { class: 'atl-note' }, h('small', {}, 'You are booked on'), h('b', {}, mine.name)),
      h('div', { class: 'atl-cards' }, ...cards),
      // v0.164.0: on a trip where guests do not ask from the app (a river cruise), they are sent to the desk instead.
      h('div', { class: 'atl-note' }, h('small', {}, 'Want to change?'), h('span', {}, sheet.ask === false ? `Come and see the ${sheet.staffLabel || 'team'} at the desk.` : 'Tap "Ask to switch" on the tour you prefer. Your leader decides and you are told here.')),
      myRequestsBlock()),
  ];
}

// ---------- restaurants (the dine-around) ----------
// Every restaurant is shown in the same order and the same style, whatever its own menu looks like: guests choose for the food.
function restaurantView(sheet, index, offline) {
  const r = sheet.restaurants[index];
  const card = r.card;
  const photos = card.photos ?? [];
  const gallery = photos.length
    ? h('div', { class: 'atl-gallery' }, photos.map((p) => h('figure', { class: 'atl-shot' }, picture(p.url, '', p.caption || r.name))))
    : null;
  const block = (title, body) => (body ? h('section', { class: 'atl-section' }, h('div', { class: 'atl-label' }, title), h('p', { class: 'atl-text' }, body)) : null);
  const money = (price) => (price ? `${card.currency ? `${card.currency} ` : ''}${price}` : null);
  const menu = card.sections.map((section) => h('div', { class: 'menu-section' },
    h('div', { class: 'menu-title' }, section.name),
    section.items.map((item) => h('div', { class: 'dish' },
      h('div', { class: 'dish-row' }, h('div', { class: 'dish-name' }, item.name), item.price ? h('div', { class: 'dish-price' }, money(item.price)) : null),
      item.description ? h('div', { class: 'dish-desc' }, item.description) : null,
      item.tags?.length ? h('div', { class: 'chips' }, item.tags.map((t) => chip(t, 'chip--tag'))) : null))));
  const others = sheet.restaurants.map((x, i) => ({ x, i })).filter(({ x, i }) => i !== index && x.destination === r.destination);
  return [
    h('div', { class: `atl-tourtop${gallery ? '' : ' atl-tourtop--plain'}` }, gallery, h('button', { class: 'atl-back', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '‹')),
    h('div', { class: 'atl-tourhead' },
      h('span', { class: 'atl-pill' }, r.destination),
      h('h1', {}, r.name),
      h('div', { class: 'chips atl-chips' }, card.cuisine ? chip(card.cuisine, 'chip--time') : null, card.vibe ? chip(card.vibe, 'chip--place') : null)),
    h('div', { class: 'atl-body atl-body--tour' },
      offline,
      block('About', card.about), block('Inside', card.interior), block('Outside', card.outdoor),
      card.sections.length ? h('section', { class: 'atl-section atl-menu' }, h('div', { class: 'atl-label' }, 'Menu'), ...menu, h('p', { class: 'foot' }, 'Please tell your waiter about any allergy or dietary requirement before ordering. Dish tags are a guide, not a guarantee.')) : null,
      others.length ? h('section', { class: 'atl-section' }, h('div', { class: 'atl-label' }, 'Other restaurants here'),
        others.map(({ x, i }) => h('button', { class: 'eat-row', type: 'button', onclick: () => openRestaurant(i) }, h('span', {}, x.name), h('span', { class: 'eat-count' }, `${x.card.cuisine ?? ''} ›`)))) : null),
  ].filter(Boolean);
}

function eatView(sheet, destination, offline) {
  const list = sheet.restaurants.map((r, i) => ({ r, i })).filter(({ r }) => r.destination === destination);
  return [
    plainHead(destination, 'Where to dine'),
    h('div', { class: 'atl-body' }, offline, h('div', { class: 'atl-cards' },
      list.map(({ r, i }) => {
        const photo = r.card.photos?.[0];
        const card = h('div', { class: 'option-card atl-option', role: 'button', tabindex: '0' },
          photo ? picture(photo.url, 'thumb', '') : null,
          h('div', { class: 'option-text' }, h('div', { class: 'what' }, r.name), h('div', { class: 'line' }, [r.card.cuisine, r.card.vibe].filter(Boolean).join(' · '))));
        card.addEventListener('click', () => openRestaurant(i));
        return card;
      }))),
  ];
}

// ---------- photo credits ----------
// The photographs come from Wikimedia Commons under free licences that ask for the photographer to be named: this page does that.
function creditsLink(sheet) {
  const used = [...new Set([...(sheet.destinations ?? []).map((d) => d.photo), ...(sheet.tours ?? []).flatMap((t) => (t.info?.photos ?? []).map((p) => p.url)), ...(sheet.restaurants ?? []).flatMap((r) => (r.card.photos ?? []).map((p) => p.url))])].filter((u) => /^photos\//.test(u));
  if (!used.length) return null;
  return h('p', { class: 'foot' }, h('button', { class: 'link-btn', type: 'button', onclick: () => go({ credits: true }) }, 'Photo credits'));
}
function creditsView(sheet, offline) {
  const list = h('div', { class: 'atl-body' }, offline, h('p', { class: 'foot' }, 'Loading…'));
  fetch('photos/credits.json').then((r) => r.json()).then((all) => {
    const used = new Set([...(sheet.destinations ?? []).map((d) => d.photo), ...(sheet.tours ?? []).flatMap((t) => (t.info?.photos ?? []).map((p) => p.url)), ...(sheet.restaurants ?? []).flatMap((r) => (r.card.photos ?? []).map((p) => p.url))]);
    const rows = Object.entries(all).filter(([key]) => used.has(`photos/${key}.jpg`)).map(([key, c]) => h('div', { class: 'info-block' }, h('div', { class: 'block-title' }, key.replace(/^tours\//, '').replace(/-/g, ' ')), h('div', { class: 'block-text' }, `${c.author}, ${c.license}`, h('br'), h('a', { href: c.source, target: '_blank', rel: 'noopener' }, 'Wikimedia Commons'))));
    putIn(list, offline ?? '', ...rows);
  }).catch(() => { putIn(list, h('p', { class: 'foot' }, 'The credits could not be loaded right now.')); });
  return [plainHead('', 'Photo credits'), list];
}

// The activity level, written out in the body of the tour page (owner's request): the level in words, what it means, then the leader's own details
// (distance, climb, steps, heat, tight spaces...). Not hidden behind a bubble or an "i".
// One block at the end of a tour page: how demanding it is AND what a guest with reduced mobility needs to know (owner's request, 4 Oct 2026).
// The level in words, then the leader's own factual details (distance, steps, lifts, floors), so the guest can decide or come and talk to the leader.
// Two texts that say nearly the same thing (the short note and the accessibility text often repeat "More than 200 steps... gentle group") are shown once:
// the longer one. Compared by the words they share.
function distinctTexts(texts) {
  const words = (t) => new Set(t.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const kept = [];
  for (const text of texts.filter(Boolean)) {
    const mine = words(text);
    const twin = kept.findIndex((k) => { const other = words(k); const shared = [...mine].filter((w) => other.has(w)).length; return shared / new Set([...mine, ...other]).size >= 0.6; });
    if (twin === -1) kept.push(text); else if (text.length > kept[twin].length) kept[twin] = text;
  }
  return kept;
}

// A small walking-stick sign so a guest sees at a glance that a gentle group is offered (the leader writes it in the tour's notes).
function offersGentleGroup(info) { return /gentle (walk|group|pace)/i.test(`${info?.difficultyNote ?? ''} ${info?.accessibility ?? ''}`); }
function gentleChip() {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('width', '15'); icon.setAttribute('height', '15'); icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<circle cx="13" cy="4.5" r="2" fill="currentColor"/><path d="M12 8l-2 5 2 3v5M12 8l3 3 3 1M10 13l-2 7M19 9v12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
  return h('span', { class: 'chip chip--gentle' }, icon, 'Gentle walking group');
}

function levelBlock(info) {
  const level = info?.difficulty ? DIFFICULTY[info.difficulty] : null;
  if (!level && !info?.accessibility && !info?.difficultyNote) return null;
  // The green "Gentle walking group" chip at the top already says it: the same sentence is not repeated in the grey box.
  const withoutGentle = (text) => (offersGentleGroup(info) ? String(text ?? '').replace(/[,;.]?\s*(and )?(a |the )?gentle (walking )?(group|walk|pace)[^.;]*[.;]?/i, '.').replace(/\s*\.\s*\./g, '.').replace(/^[\s.,;]+|[\s,;]+$/g, '').trim() : text);
  const facts = distinctTexts([info.difficultyNote, info.accessibility].map(withoutGentle).filter((t) => t && !/^[\W_]*$/.test(t)));
  return h('section', { class: `atl-section atl-level${level ? ` level--${info.difficulty}` : ''}` },
    h('div', { class: 'atl-label' }, level ? 'Activity level and accessibility' : 'Accessibility'),
    level ? h('div', { class: 'atl-level-name' }, h('i', { class: 'atl-level-dot' }), level.label) : null,
    level ? h('p', { class: 'atl-text' }, level.help) : null,
    ...facts.map((text) => h('p', { class: 'atl-text atl-fact' }, text)),
    h('p', { class: 'atl-ask' }, 'Not sure this is right for you? Talk to your tour leader before you choose.'));
}

// ---------- one tour ----------
// The page reads in this order: the photos, what happens (the story), good to know, then the level and accessibility together at the end.
// The guest's next booking of this tour that has a boarding pass (with its date, for the pass screen).
function passButton(sheet, tour) {
  const index = sheet.tours.indexOf(tour);
  const today = localToday();
  const parts = sheet.days.flatMap((d) => d.parts.map((p) => ({ ...p, date: d.date }))).filter((p) => p.kind === 'activity' && p.tour === index && p.pass);
  const part = parts.find((p) => p.date >= today) ?? parts.at(-1);
  return part ? h('button', { class: 'pass-btn', type: 'button', onclick: () => openPass(part, sheet) }, 'Show my boarding pass') : null;
}

function tourView(sheet, tour, offline) {
  const info = tour.info ?? {};
  const photos = info.photos ?? [];
  const gallery = photos.length
    ? h('div', { class: 'atl-gallery' }, photos.map((p) => h('figure', { class: 'atl-shot' }, picture(p.url, '', p.caption || tour.name))))
    : null;
  const section = (title, text, cls = '') => (text ? h('section', { class: `atl-section ${cls}`.trim() }, h('div', { class: 'atl-label' }, title), h('p', { class: `atl-text ${cls ? `${cls}-text` : ''}`.trim() }, text)) : null);
  return [
    h('div', { class: `atl-tourtop${gallery ? '' : ' atl-tourtop--plain'}` }, gallery, h('button', { class: 'atl-back', type: 'button', 'aria-label': 'Back', onclick: () => history.back() }, '‹')),
    h('div', { class: 'atl-tourhead' },
      h('span', { class: 'atl-pill' }, `${dayDate(tour.date)} · ${tour.half}`),
      h('h1', {}, tour.name),
      h('p', {}, tour.destination),
      // At a glance: when we leave, where we meet, how long.
      h('div', { class: 'chips atl-chips' },
        tour.time ? chip(`Leaves ${tour.time}`, 'chip--time') : null,
        tour.meeting ? chip(tour.meeting, 'chip--place') : null,
        info.duration ? chip(info.duration) : null,
        offersGentleGroup(info) ? gentleChip() : null),
      passButton(sheet, tour)),
    h('div', { class: 'atl-body atl-body--tour' },
      offline,
      section('What happens', info.description, 'atl-story'),
      section('Good to know', info.bring),
      levelBlock(info),
      tour.who ? section('Who can join', tour.who) : null), // last, and only when there is a real restriction
  ].filter(Boolean);
}

// ---------- which screen is shown ----------
// The tour page is a step in the phone's history, so the back gesture returns to the programme.
let view = { tab: 'today' }; // a tab (today, trip, passport), or { tour: index } etc. for one page inside
let currentSheet = null;
let currentOffline = false;

// Movement (v0.149.2, the Galerie look): three moves, no more, and none when the guest's phone is set to reduce motion.
//   1. a page arrives with a short fade and a small rise;  2. the boarding pass slides up from the bottom (and back down);  3. a new stamp is pressed (CSS).
const calm = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };
function arrive(node, from = 'translateY(10px)', ms = 240) {
  if (calm() || !node?.animate) return;
  try { node.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2, .8, .2, 1)' }); } catch { /* an old phone: no movement */ }
}
function rise(node) { arrive(node, 'translateY(100%)', 320); }
function leave(node) {
  if (calm() || !node.animate) { node.remove(); return; }
  try { const a = node.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 240, easing: 'cubic-bezier(.4, 0, .8, .4)' }); a.onfinish = () => node.remove(); } catch { node.remove(); }
}
function go(next) { history.pushState({ view: next }, ''); view = next; paint(); window.scrollTo(0, 0); arrive(app); }
function openTour(index) { go({ tour: index }); }
function openOptions(index) { go({ options: index }); }
function openRestaurant(index) { if (index >= 0) go({ rest: index }); }
window.addEventListener('popstate', (event) => { view = event.state?.view ?? { tab: 'today' }; if (currentSheet) { paint(); arrive(app, 'translateY(-6px)', 200); } });

// The company colour is kept for small touches only (a stripe at the top): the rest of the look is fixed, so a light or unusual company colour
// can never make the app hard to read. Falls back to a calm green when the colour is missing or odd.
function applyAccent(accent, theme) {
  const hex = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#1d5c57';
  document.documentElement.style.setProperty('--company', hex);
  // A trip with a company name wears the company colour where the neutral look uses yellow; the text on top is black or white, whichever reads better.
  const root = document.documentElement.style;
  const wear = '#8f7437'; // brass, the same for every trip (owner's choice, 10 Nov 2026); `theme` (the company's colour) is no longer worn by the guest app
  {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(wear.slice(i, i + 2), 16));
    root.setProperty('--yellow', wear);
    const light = (r * 299 + g * 587 + b * 114) / 1000;
    root.setProperty('--on-yellow', light > 150 ? '#000' : '#fff');
    if (light < 70) document.documentElement.setAttribute('data-dark-company', ''); else document.documentElement.removeAttribute('data-dark-company');
  }
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', '#ffffff');
}

// ---------- keeping the programme fresh ----------
// The app looks for news by itself every minute while it is open. The guest can also ask at once: the "Refresh" button, or pulling the page down.
// The "Updated" line says when the leader's phone last sent this programme, and when this phone last asked the server.
let lastChecked = null;
let refreshNote = null; // a short word shown for a moment after a manual refresh
let refreshing = false;
async function manualRefresh() {
  if (refreshing) return;
  refreshing = true; refreshNote = 'Refreshing…'; if (currentSheet) paint();
  const status = await refresh();
  refreshing = false;
  refreshNote = status === 'ok' || status === 'preview' ? 'Up to date' : 'No connection: showing the last programme received';
  if (currentSheet && !currentSheet.ended) paint();
  setTimeout(() => { refreshNote = null; if (currentSheet && !currentSheet.ended) paint(); }, 3000);
}
const clockOf = (d) => dateFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
function updatedRow(sheet) {
  const when = sheet.updatedAt ? `Updated ${updatedText(sheet.updatedAt)}` : '';
  const checked = lastChecked ? ` · checked ${clockOf(lastChecked)}` : '';
  return h('div', { class: 'updated-row' },
    h('span', { class: 'updated-text' }, refreshNote ?? `${when}${checked}`),
    h('button', { class: 'link-btn', type: 'button', onclick: manualRefresh, disabled: refreshing ? '' : null }, '↻ Refresh'));
}

// Pull the page down from the very top to refresh, like in any phone app: a small label follows the finger; letting go past the line refreshes.
(() => {
  const pull = h('div', { class: 'pull', 'aria-hidden': 'true' }, 'Pull to refresh');
  document.body.append(pull);
  let startY = null; let distance = 0;
  const THRESHOLD = 80;
  addEventListener('touchstart', (e) => { startY = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null; distance = 0; }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (startY === null) return;
    distance = Math.max(0, e.touches[0].clientY - startY);
    pull.style.transform = `translate(-50%, ${Math.min(distance, 110) - 44}px)`;
    pull.style.opacity = String(Math.min(1, distance / 50));
    pull.textContent = distance > THRESHOLD ? 'Release to refresh' : 'Pull to refresh';
    pull.classList.toggle('is-ready', distance > THRESHOLD);
  }, { passive: true });
  const end = () => {
    if (startY !== null && distance > THRESHOLD) manualRefresh();
    startY = null; distance = 0; pull.style.opacity = '0'; pull.style.transform = 'translate(-50%, -44px)';
  };
  addEventListener('touchend', end, { passive: true });
  addEventListener('touchcancel', end, { passive: true });
})();

function paint() {
  // The map is never redrawn by the app's background refreshes (it would jump back to the start and lose the blue dot); leaving the page redraws.
  if (view.map !== undefined && app.dataset.mapFor === String(view.map) && app.querySelector('.leaflet-container')) return;
  delete app.dataset.mapFor;
  // A game in progress is never redrawn by the app's background refreshes (the minute check, messages arriving...); leaving the page stops it.
  if (gameRun && view.game !== undefined && gameRun.running) return;
  if (gameRun) { gameRun.stop(); gameRun = null; }
  paintPage();
  if (pendingMount) { const mount = pendingMount; pendingMount = null; mount(); } // a game, or the map: they need their box on the screen first
  // The wide-screen layout (iPad) puts the big photo of a tour or restaurant beside its text: say which kind of page this is.
  app.dataset.page = (view.tour !== undefined || view.rest !== undefined) && !view.options && !view.credits && !view.eat ? 'photo' : 'plain';
}
function paintPage() {
  const sheet = currentSheet;
  if (!sheet) return;
  applyAccent(sheet.accent, sheet.theme);
  document.title = sheet.trip;
  const tour = view.tour !== undefined ? sheet.tours?.[view.tour] : null;
  if ((view.tour !== undefined && !tour) || (view.options !== undefined && !sheet.tours?.[view.options])) { view = { tab: 'today' }; }
  const offline = currentOffline ? h('div', { class: 'banner' }, `No internet right now. Showing what was last received (${updatedText(sheet.updatedAt)}).`) : null;
  if (view.map !== undefined && sheet.destinations?.[view.map]?.map) { const page = exploreView(sheet, view.map, offline); put(page.nodes); app.dataset.mapFor = String(view.map); pendingMount = page.mount; return; }
  if (view.map !== undefined) view = { tab: 'today' };
  if (view.inbox) { put(inboxView(sheet, offline)); return; }
  if (view.credits) { put(creditsView(sheet, offline)); return; }
  if (view.album) { put(albumView(sheet, offline, { backButton: true })); return; }
  if (view.rest !== undefined && !sheet.restaurants?.[view.rest]) view = { tab: 'today' };
  if (view.rest !== undefined) { put(restaurantView(sheet, view.rest, offline)); return; }
  if (view.eat !== undefined) { put(eatView(sheet, view.eat, offline)); return; }
  if (view.options !== undefined) {
    put(optionsView(sheet, view.options, offline));
    return;
  }
  if (tour) {
    put(tourView(sheet, tour, offline));
    return;
  }
  if (view.game !== undefined) {
    const page = gamePage(sheet, view.game, view.step);
    if (page) { put(page.nodes); pendingMount = page.mount; return; }
    view = { tab: 'passport' };
  }
  if (view.quiz !== undefined) {
    const page = quizPage(sheet, view.quiz);
    if (page.length > 0) { put(page); return; }
    return; // quizPage drew a fresh quiz by itself
  }
  if (view.dest !== undefined) {
    const page = destinationView(sheet, view.dest, offline);
    if (page) { put(page); return; }
    view = { tab: 'passport' };
  }
  const tabs = { album: () => albumView(sheet, offline), today: () => todayView(sheet, offline), program: () => programView(sheet, offline), trip: () => tripView(sheet, offline), passport: () => passportView(sheet, offline) };
  if (!tabs[view.tab] || (view.tab === 'program' && !sheet.program?.length)) view = { tab: 'today' };
  put([tabs[view.tab](), tabBar(sheet)]);
}

// The goodbye shown once the link has expired: the trip owner's own message (or the default one) and, if given, a link to the next trips.
const FAREWELL_DEFAULT = 'Thank you so much for traveling with us. We hope you got home with memories of a lifetime and cannot wait to be traveling with you again.';
function farewellView(sheet) {
  const f = sheet.farewell ?? {};
  const site = String(f.website ?? '').trim();
  const href = /^https?:\/\//i.test(site) ? site : `https://${site}`;
  const shown = site.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  document.title = sheet.trip;
  return [
    h('header', { class: 'hero' }, h('div', { class: 'hero-text' },
      h('p', { class: 'sub' }, sheet.trip),
      h('h1', {}, 'Thank you'))),
    h('div', { class: 'content farewell' },
      h('p', { class: 'farewell-text' }, f.text || FAREWELL_DEFAULT),
      site ? h('p', { class: 'farewell-text' }, 'Find your next trip at') : null,
      site ? h('a', { class: 'btn-link', href, target: '_blank', rel: 'noopener' }, shown) : null,
      albumAvailable(sheet) && !PREVIEW ? h('button', { class: 'btn-link', type: 'button', onclick: () => { farewellAlbum = true; repaintEnded(); } }, 'Our Album: download your photos') : null),
  ];
}
// After the trip the guest can still open Our Album from the farewell page, to save the photos until the download period ends.
let farewellAlbum = false;
function repaintEnded() {
  if (!currentSheet?.ended) { paint(); return; }
  put((farewellAlbum ? [h('div', { class: 'atl-head atl-head--sub' }, h('button', { class: 'atl-back atl-back--inline', type: 'button', 'aria-label': 'Back', onclick: () => { farewellAlbum = false; repaintEnded(); } }, '‹'), h('small', {}, currentSheet.trip), h('h1', {}, 'Our Album')), ...albumView(currentSheet, null).slice(1)] : farewellView(currentSheet)));
  window.scrollTo(0, 0);
}
initExplore({ h, plainHead });
initAlbum({ h, callRpc, currentToken, store, SUPABASE_URL, SUPABASE_ANON_KEY, modal, plainHead, isPreview: () => PREVIEW, repaint: () => repaintEnded(), fullName: () => store.get('tourdocs.guest.fullname') || store.get('tourdocs.guest.first') || '' });

// After the link's last day the programme is no longer shown and the kept copy is erased (the server has already forgotten it).
function expired(sheet) { return !simulatedDate && /^\d{4}-\d{2}-\d{2}$/.test(sheet.expiresOn ?? '') && localToday() > sheet.expiresOn; }

// While the trip is on, a sheet nobody has refreshed for two days may be out of date (the leader's phone sends the programme, and it has been quiet).
function staleNotice(sheet) {
  if (simulatedDate || !sheet.updatedAt) return null;
  const first = sheet.days[0]; const last = sheet.days[sheet.days.length - 1];
  if (!first || todayAt(sheet, first.destination) < first.date || todayAt(sheet, last.destination) > last.date) return null;
  if (Date.now() - Date.parse(sheet.updatedAt) < 48 * 3600000) return null;
  return h('div', { class: 'banner' }, 'This programme may be out of date. If something has changed, please ask your tour leader.');
}

function render(sheet, { offline = false } = {}) {
  if (sheet.ended || expired(sheet)) {
    // The programme is erased from this phone; only the farewell stays (small, no names, no days).
    const keep = { v: SUPPORTED_SHEET, trip: sheet.trip, company: sheet.company, accent: sheet.accent, first: '', updatedAt: sheet.updatedAt, days: [], destinations: [], tours: [], restaurants: [], options: false, expiresOn: sheet.expiresOn, ended: true, farewell: sheet.farewell, album: sheet.album };
    if (!simulatedDate) store.set(SHEET_KEY, JSON.stringify(keep));
    currentSheet = keep; currentOffline = false;
    repaintEnded();
    if (keep.album !== false && !PREVIEW) loadAlbum();
    return;
  }
  if (currentSheet && offline === currentOffline && JSON.stringify(sheet) === JSON.stringify(currentSheet) && app.children.length > 0 && !app.querySelector('.problem')) return; // nothing new: do not redraw (it would close an open panel)
  currentSheet = sheet;
  currentOffline = offline;
  if (sheet.first) store.set('tourdocs.guest.first', sheet.first);
  maybeOfferInstall();
  openAskedBoarding(sheet);
  if (sheet.first) store.set('tourdocs.guest.fullname', `${sheet.first} ${sheet.last ?? ''}`.trim());
  paint();
  showNet();
  // Keep the pictures for offline use: asking for them once lets the service worker keep them. The tours the guest is booked on get all their
  // photos, their other options only the first one.
  const wanted = new Set();
  for (const part of sheet.days.flatMap((d) => d.parts)) {
    if (part.tour === undefined || part.tour < 0) continue;
    for (const p of sheet.tours?.[part.tour]?.info?.photos ?? []) wanted.add(p.url);
    // (the other options are NOT fetched ahead: their pictures are kept the first time the guest looks at them, so the phone's data is spared)
  }
  for (const r of sheet.restaurants ?? []) for (const p of r.card.photos ?? []) wanted.add(p.url);
  for (const d of sheet.destinations ?? []) if (d.photo) wanted.add(d.photo);
  fetch('photos/credits.json').catch(() => {});
  for (const url of [...wanted].slice(0, 120)) fetch(url).catch(() => {});
}

function showProblem(title, text) {
  currentSheet = null;
  putIn(app, h('div', { class: 'problem' }, h('h1', {}, title), h('p', { class: 'muted' }, text),
    h('button', { class: 'btn-link', type: 'button', onclick: () => { refresh(); } }, 'Try again')));
}

// No link on this phone yet (for instance an app just put on the Home Screen, which starts empty): the guest types the 4-digit one-time code the leader makes for this device, or pastes the link they were sent. The code is swapped for the long secret by the server (claim_guest_code).
function showNoLink() {
  currentSheet = null;
  const field = h('input', { class: 'paste-field', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Code, 4 digits', 'aria-label': 'Your code or link', autocapitalize: 'none', autocorrect: 'off' });
  const message = h('p', { class: 'muted' }, '');
  const keep = (token) => { store.set(TOKEN_KEY, token); store.remove(SHEET_KEY); window.location.hash = token; window.location.reload(); };
  const go = async () => {
    const typed = field.value.trim();
    const asLink = typed.split('#').pop().trim();
    if (/^[A-Za-z0-9_-]{16,64}$/.test(asLink)) { keep(asLink); return; }
    const digits = typed.replace(/\D/g, '');
    if (digits.length !== 4) { message.textContent = 'The code has 4 digits. Check the number your tour leader showed you.'; return; }
    message.textContent = 'Checking…';
    try {
      const token = await callRpc('claim_guest_code', { p_code: digits });
      if (token) keep(token); else message.textContent = 'This code does not work: it may have been used already or be older than 30 minutes. Ask your tour leader for a new one.';
    } catch { message.textContent = 'Could not check the code. Are you online? If it keeps failing, wait a few minutes.'; }
  };
  field.addEventListener('keydown', (event) => { if (event.key === 'Enter') go(); });
  putIn(app, h('div', { class: 'problem' }, h('h1', {}, 'Your code'),
    h('p', { class: 'muted' }, 'Type the 4-digit code your tour leader gives you. You only do this once: after that, this app opens straight on your programme.'),
    field, h('button', { class: 'btn-link paste-go', type: 'button', onclick: go }, 'Open my programme'), message));
}

// ---------- running ----------
let scrolledToToday = false;
// Preview (owner, from the leader's app: Preview as Guest): the sheet was put on this phone by the leader's app, nothing is asked of the server and
// nothing is kept. A bar at the top leads back to the leader's app.
const PREVIEW = new URLSearchParams(window.location.search).has('preview');
let previewMapShown = false;
function showPreview() {
  let sheet = null;
  try { sheet = JSON.parse(store.get('tourdocs.guest.preview')); } catch { sheet = null; }
  if (!sheet || sheet.v !== SUPPORTED_SHEET) { showProblem('No preview', 'Open the preview again from the leader\'s app: Settings, Preview as Guest.'); return; }
  simulatedDate = /^\d{4}-\d{2}-\d{2}$/.test(sheet.previewDate ?? '') ? sheet.previewDate : null;
  // Opened from a stop's "See it as a guest": straight to that map (once; Back then goes to Today).
  const mapAsked = Number(new URLSearchParams(window.location.search).get('map'));
  if (!previewMapShown && Number.isInteger(mapAsked) && new URLSearchParams(window.location.search).has('map') && sheet.destinations?.[mapAsked]?.map) {
    previewMapShown = true;
    history.replaceState({ view: { tab: 'today' } }, '');
    history.pushState({ view: { map: mapAsked } }, '');
    view = { map: mapAsked };
  }
  render(sheet);
  if (!document.querySelector('.preview-strip')) {
    const strip = h('a', { class: 'preview-strip', href: '../' }, `Preview as ${sheet.first}${simulatedDate ? ` · pretending it is ${simulatedDate}` : ''} · v${APP_VERSION} · back to Tour Docs`);
    document.body.prepend(strip);
  }
}

async function refresh() {
  let status = 'none';
  readInbox().then((list) => { const changed = list.length !== inbox.length; inbox = list; if (changed && currentSheet) paint(); });
  if (PREVIEW) { showPreview(); return 'preview'; }
  const token = currentToken();
  if (!token) { showNoLink(); return 'none'; }
  // The address always carries the secret (also when it came from a typed code or from memory), so adding the app to the Home Screen keeps it.
  if (window.location.hash.replace(/^#/, '') !== token) { try { history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}#${token}`); } catch { /* the address stays as it is */ } }
  const kept = (() => { try { return JSON.parse(store.get(SHEET_KEY)); } catch { return null; } })();
  if (kept && kept.v === SUPPORTED_SHEET && !app.querySelector('.pass, .dest')) render(kept, { offline: !navigator.onLine });
  const result = await fetchSheet(token);
  if (result.sheet) {
    lastChecked = new Date();
    status = 'ok';
    loadMyRequests();
    loadMyMessages();
    if (currentSheet?.album !== false && !PREVIEW) { loadAlbum(); sendQueue().catch(() => {}); }
    syncPushZone();
    const label = document.querySelector('.updated-text'); // the "checked" time moves on without redrawing the page
    if (label && !refreshNote && currentSheet?.updatedAt) label.textContent = `Updated ${updatedText(currentSheet.updatedAt)} · checked ${clockOf(lastChecked)}`;
    store.set(SHEET_KEY, JSON.stringify(result.sheet));
    render(result.sheet);
    keepUpcomingStreets(result.sheet, new Date().toISOString().slice(0, 10)); // the maps of the next stops, kept for when there is no signal
  } else if (result.off) {
    status = 'off';
    store.remove(SHEET_KEY);
    showProblem('This link is not active', 'Your programme may not have reached the server yet, or this link was switched off. Try again in a minute; if it still says this, ask your tour leader.');
  } else if (result.tooNew) {
    status = 'tooNew';
    showProblem('Please update', 'Close this app and open it again with internet to get the latest version.');
  } else if (kept && kept.v === SUPPORTED_SHEET) {
    status = 'offline';
    render(kept, { offline: true });
  } else {
    status = 'offline';
    showProblem('No connection', 'Your phone could not reach the server (a weak signal is enough). Connect to the internet once to receive your programme. After that it works without.');
  }
  if (!scrolledToToday) {
    const todayDay = currentSheet?.days.find((d) => d.date === todayAt(currentSheet, d.destination));
    const today = todayDay ? document.getElementById(`d-${todayDay.date}`) : null;
    const group = today?.closest('.dest');
    if (group && group !== document.querySelector('.dest')) { group.scrollIntoView(); scrolledToToday = true; } // the first group is already at the top
  }
  return status;
}

// Offline, always visible (owner's report of 5 Nov 2026: "nothing shows I'm offline"): a small pill stays at the top of the screen while the phone
// has no internet, on every page, and appears the moment the connection drops (not only at the next refresh). Everything keeps working from memory.
const netPill = h('div', { class: 'net-pill', role: 'status', hidden: true }, 'Offline · showing what is saved on this phone');
document.body.append(netPill);
function showNet() { netPill.hidden = navigator.onLine && !currentOffline; }
window.addEventListener('offline', () => {
  if (currentSheet && !currentSheet.ended && !currentOffline) { currentOffline = true; paint(); }
  showNet();
});
window.addEventListener('online', () => { showNet(); refresh().then(showNet); });

refresh();
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, REFRESH_EVERY);
// The boarding card appears 2 hours before a tour and goes 1 hour after: Today is redrawn when that changes (checked every minute).
let ticketKey = '';
setInterval(() => {
  if (!currentSheet || currentSheet.ended) return;
  const key = ticketsNow(currentSheet).map(({ part }) => `${part.name}|${part.ticket.at}`).join(',');
  if (key !== ticketKey) { ticketKey = key; if ((view.tab ?? 'today') === 'today' && view.tour === undefined && !view.inbox) paint(); }
}, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

window.addEventListener('hashchange', () => { scrolledToToday = false; refresh(); });

// Offline: the service worker keeps the app's own files on the phone.
// A new version of the guest app takes over at once: the page reloads ONE time when that happens (only if an older version was running), so a guest
// never keeps looking at old colours or old screens until they close the app twice.
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; window.location.reload(); } });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
