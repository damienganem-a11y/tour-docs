// The service worker: what makes Tour Docs work without internet.
//
// It keeps a copy of every file of the app on the phone. Later, with no network at all (a plane,
// a bus in the desert), the phone opens the app from that copy. The trips you work on are stored
// separately, by the app itself (see js/db.js).
//
// How it behaves:
//   - First visit with internet: all the files below are copied (the "install" step).
//   - Later, WITH internet: it asks the network first, so a new version you uploaded arrives
//     straight away, and it refreshes its copy. If the network is very slow (over 3 seconds), it
//     uses its copy instead of making you wait.
//   - Later, WITHOUT internet: it uses its copy. Once the network has failed, it does not try it again
//     for 30 seconds, so the app opens fast instead of waiting for a timeout on every single file.
//
// When you add a file to the app, add it to FILES below. The tests page checks that the list is
// complete (a file missing from the list is the classic reason an app fails offline).

const VERSION = '0.161.0'; // keep equal to js/version.js
const CACHE = `tour-docs-${VERSION}`;
const SLOW = 3000;        // milliseconds to wait for the network before using the copy
const PAUSE = 30000;      // after the network failed once, do not try it again for this long (milliseconds)
let networkDownUntil = 0; // until when we skip the network (see answer() below)

const FILES = [
  'index.html',
  'styles.css',
  'staff-galerie.css',
  'manifest.webmanifest',
  'icons/apple-touch-icon.png',
  'icons/apple-touch-icon-2.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'fonts/outfit-latin-wght-normal.woff2',
  'fonts/jost-latin-wght-normal.woff2',
  'fonts/inter-latin-wght-normal.woff2',
  'fonts/fraunces-latin-wght-italic.woff2',
  'data/tour_docs_sample_trip_ZX-01.json',
  'data/tour_docs_sample_trip_JET-01.json',
  'data/tour_docs_sample_trip_RN-01.json',
  'js/app.js',
  'js/auth.js',
  'js/backup.js',
  'js/biometrics.js',
  'js/changes.js',
  'js/db.js',
  'js/dom.js',
  'js/put.js',
  'js/export.js',
  'js/guestSheet.js',
  'js/inbox.js',
  'js/explorer.js',
  'js/qr.js',
  'js/tourInfo.js',
  'js/menuCard.js',
  'js/program.js',
  'js/guestRequests.js',
  'js/guestMessages.js',
  'js/album.js',
  'js/albumImage.js',
  'js/albumViewer.js',
  'js/chat.js',
  'js/sheetSlim.js',
  'js/chatUi.js',
  'js/views/settingsAlbum.js',
  'js/views/settingsGuestMessages.js',
  'js/views/settingsTogether.js',
  'js/views/colourQuick.js',
  'js/views/staleColours.js',
  'js/views/settingsDisplays.js',
  'js/views/settingsExplore.js',
  'js/explore.js',
  'js/exploreExamples.js',
  'js/boardingPass.js',
  'js/views/scanRollCall.js',
  'js/views/rfidTest.js',
  'vendor/jsqr/jsQR.js',
  'js/display.js',
  'display/days.js',
  'js/views/contactLine.js',
  'js/views/settingsContacts.js',
  'js/contacts.js',
  'js/teamJobs.js',
  'js/pushUtil.js',
  'js/notifyRules.js',
  'js/sampleMenus.js',
  'js/gate.js',
  'js/ids.js',
  'js/journal.js',
  'js/loader.js',
  'js/passcode-config.js',
  'js/pullRefresh.js',
  'js/pdf.js',
  'js/pdfPreview.js',
  'js/rollcall.js',
  'js/rules.js',
  'js/supabase-config.js',
  'js/sync.js',
  'js/theme.js',
  'js/views/today.js',
  'js/views/settingsProgram.js',
  'js/views/settingsPhone.js',
  'js/views/accountSheet.js',
  'js/views/party.js',
  'js/time.js',
  'js/ui.js',
  'js/users.js',
  'js/version.js',
  'js/xlsx.js',
  'js/xlsxImport.js',
  'js/views/brandForm.js',
  'js/views/chrome.js',
  'js/views/companyLook.js',
  'js/views/destination.js',
  'js/views/dining.js',
  'js/views/guest.js',
  'js/views/icons.js',
  'js/views/help.js',
  'js/views/practice.js',
  'js/views/faceUi.js',
  'js/views/allergies.js',
  'js/faces.js',
  'js/dietary.js',
  'js/search.js',
  'js/sinceLast.js',
  'js/rooming.js',
  'js/views/rooming.js',
  'js/services.js',
  'js/views/services.js',
  'js/views/dietEdit.js',
  'js/views/searchUi.js',
  'js/views/guestPicker.js',
  'js/views/journal.js',
  'js/views/move.js',
  'js/views/onlineSignIn.js',
  'js/views/passcode.js',
  'js/views/preview.js',
  'js/views/rollcall.js',
  'js/views/settingsBackup.js',
  'js/views/settingsBrand.js',
  'js/views/settingsDining.js',
  'js/views/settingsExports.js',
  'js/views/settingsGroups.js',
  'js/views/settingsGuests.js',
  'js/views/settingsParties.js',
  'js/views/settingsRequests.js',
  'js/views/settingsTeam.js',
  'js/views/settingsGuestLinks.js',
  'js/views/settingsGuestApp.js',
  'js/views/settingsScheduled.js',
  'js/scheduledMessages.js',
  'js/rehearsal.js',
  'js/views/settingsTouring.js',
  'js/views/settingsWarnings.js',
  'js/views/sendSheet.js',
  'js/views/inbox.js',
  'js/views/settingsCheck.js',
  'js/views/messages.js',
  'js/views/trip.js',
  'js/views/trips.js',
  'js/views/undo.js',
  'js/views/welcome.js',
];

// Install: copy every file (fresh from the network, never from the browser's own short-term memory).
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()) // start using this version straight away
  );
});

// Activate: throw away the copies of older versions, and take charge of the open pages.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('tour-docs-') && !name.startsWith('tour-docs-guest-') && name !== CACHE) /* the guest app keeps its own copy */.map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

// Every request for a file of the app: network first, copy if the network fails or is slow.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // "Check this phone" asks for the newest version.js with ?check=: straight to the network, never answered from the copy, never kept.
  if (new URL(request.url).pathname.endsWith('/js/version.js') && new URL(request.url).searchParams.has('check')) { event.respondWith(fetch(request.url, { cache: 'no-store' })); return; }
  event.respondWith(answer(request));
});

async function answer(request) {
  const cache = await caches.open(CACHE);
  // The page itself is asked for as "./" or as "index.html": both are the same file.
  const copy = () => cache.match(request, { ignoreSearch: true }).then((found) => found ?? (request.mode === 'navigate' ? cache.match('index.html') : undefined));

  // Airplane mode, or the network failed a moment ago: go straight to the copy. Without this, every file
  // of the app would wait for its own timeout, one after the other, and the app would take ages to open.
  const networkLooksDown = navigator.onLine === false || Date.now() < networkDownUntil;

  if (!networkLooksDown) {
    try {
      const fromNetwork = await withTimeout(fetch(request.url, { cache: 'no-cache' }), SLOW);
      if (fromNetwork.ok) cache.put(request, fromNetwork.clone()); // keep our copy fresh
      return fromNetwork;
    } catch {
      networkDownUntil = Date.now() + PAUSE; // no network, or too slow: use the copy, and stop waiting for a while
    }
  }

  const found = await copy();
  if (found) return found;
  return new Response('Offline, and this file was not saved yet.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}

// Gives up on a request that takes too long, so a bad connection never blocks the app.
function withTimeout(promise, milliseconds) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('too slow')), milliseconds);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

// Notifications (Web Push). The sending service (supabase/functions/send-push) sends { title, body, url }; we show it, and a tap opens (or
// brings forward) the app at that address.
self.addEventListener('push', (event) => {
  let message = { title: 'Tour Docs', body: '', url: './' };
  try { message = { ...message, ...event.data.json() }; } catch { /* a push with no readable content: show the default */ }
  if (typeof message.badge === 'number') { try { if (message.badge > 0) self.navigator.setAppBadge?.(message.badge); else self.navigator.clearAppBadge?.(); } catch { /* a phone without app badges */ } } // the red number on the app's icon
  event.waitUntil(self.registration.showNotification(message.title, { body: message.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: message.url }, silent: message.silent === true }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    for (const client of windows) { if ('focus' in client) { client.navigate?.(target).catch(() => {}); return client.focus(); } }
    return self.clients.openWindow(target);
  }));
});
