// A few small pieces used by several views:
//   - a bottom sheet (a panel that slides up to let you pick something)
//   - a toast (a short message at the top, e.g. "Moved Helen N. to Old City walk")
//   - handing a file to the phone's share sheet, or downloading it if there is none

import { h } from './dom.js';

// ---------- Bottom sheet ----------

let openBackdrop = null;   // the sheet currently on screen, if any
let removeKeyHandler = null;
let whenClosed = null;     // app.js asks to be told when a sheet closes (to draw what it held back meanwhile)

export function onSheetClosed(fn) { whenClosed = fn; }

// A full-screen page that must be answered (owner's request, 21 Oct 2026): no backdrop to tap, no swipe, no Escape. The caller's own buttons close it
// (closeSheet() closes it too, so the usual "close, then save" buttons just work; a redraw of the screen behind does not).
let fullScreen = null;
export function openFullScreen({ eyebrow, title, subtitle, body, keepSheet = false }) {
  if (!keepSheet) closeSheet(); else closeFullScreen();
  fullScreen = h('div', { class: 'fullscreen', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'fullscreen-inner' },
      eyebrow ? h('div', { class: 'eyebrow eyebrow--grey' }, eyebrow) : null,
      h('h2', {}, title),
      subtitle ? h('div', { class: 'muted' }, subtitle) : null,
      h('div', { class: 'fullscreen-body' }, body)));
  document.body.classList.add('sheet-open');
  document.body.append(fullScreen);
}
export function closeFullScreen() {
  if (!fullScreen) return false;
  fullScreen.remove(); fullScreen = null;
  if (!openBackdrop) document.body.classList.remove('sheet-open');
  return true;
}

// Closes the sheet on screen AND any full-screen page, unless keepFullScreen: a redraw of the screen behind (app.js render) must not close a preview or a
// question that is being read (the preview of a file used to vanish the instant it appeared).
export function closeSheet({ keepFullScreen = false } = {}) {
  if (!keepFullScreen) closeFullScreen();
  if (!openBackdrop) return;
  openBackdrop.remove();
  if (!fullScreen) document.body.classList.remove('sheet-open');
  document.removeEventListener('keydown', removeKeyHandler);
  openBackdrop = null;
  whenClosed?.();
}

// Dragging a sheet down closes it, like every iPhone sheet: the finger moves it, and letting go past a third of a swipe (or a quick flick) closes
// it, otherwise it springs back. Only starts when the list inside is scrolled to its top (so scrolling a long list never closes it by mistake).
function enableSwipeDown(sheet, backdrop) {
  const body = sheet.querySelector('.sheet-body');
  let startY = 0; let startAt = 0; let dy = 0; let dragging = false; let allowed = false;
  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startY = e.touches[0].clientY; startAt = Date.now(); dy = 0; dragging = false;
    allowed = !body || !body.contains(e.target) || body.scrollTop <= 0;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    const delta = e.touches[0].clientY - startY;
    if (!dragging) { if (allowed && delta > 8) dragging = true; else return; }
    dy = Math.max(0, delta);
    sheet.style.transition = 'none';
    sheet.style.animation = 'none';
    sheet.style.transform = `translateY(${dy}px)`;
    backdrop.style.background = `rgba(0, 0, 0, ${0.5 * (1 - Math.min(1, dy / 420))})`;
    e.preventDefault(); // the page behind must not scroll while the sheet is being dragged
  }, { passive: false });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    const flick = dy / Math.max(1, Date.now() - startAt) > 0.6;
    sheet.style.transition = 'transform 0.18s ease-out';
    if (dy > 110 || (flick && dy > 30)) {
      sheet.style.transform = 'translateY(100%)';
      setTimeout(closeSheet, 160);
    } else {
      sheet.style.transform = '';
      backdrop.style.background = '';
    }
  };
  sheet.addEventListener('touchend', release);
  sheet.addEventListener('touchcancel', release);
}

// eyebrow: small label above the title. title/subtitle: text at the top. body: elements to show inside.
// titleBadge: an element shown top-right, level with the title (e.g. a live "2 / 4" count) — same
// row layout as a card's own title+count (see guestCard, tableCard).
// footer: something that stays in view under the scrolling list (for example the Confirm button of a long list).
// cancelLabel: the words on the button that closes the sheet. cancelDanger: draw that button in red.
// Opening a sheet while another is open replaces it, so a flow can go from step to step.
// onCancel (optional): what happens after the bottom button closes the sheet. A sheet opened from another sheet uses it to go back
// to the first one (owner's report, 30 Nov 2026: closing a forced guest's details closed the whole tour, and he had to open it again).
export function openSheet({ eyebrow, title, subtitle, titleBadge, body, footer, cancelLabel = 'Cancel', cancelDanger = false, onCancel = null }) {
  closeSheet();

  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' },
      eyebrow ? h('div', { class: 'eyebrow eyebrow--grey' }, eyebrow) : null,
      titleBadge ? h('div', { class: 'sheet-title-row' }, h('h2', {}, title), titleBadge) : h('h2', {}, title),
      subtitle ? h('div', { class: 'muted' }, subtitle) : null
    ),
    h('div', { class: 'sheet-body' }, body),
    footer ? h('div', { class: 'sheet-footer' }, footer) : null,
    h('button', { class: `btn ${cancelDanger ? 'btn--danger' : 'btn--plain'}`, type: 'button', onclick: () => { closeSheet(); onCancel?.(); } }, cancelLabel)
  );

  // Tapping the dark area outside the sheet closes it.
  openBackdrop = h('div', { class: 'backdrop', onclick: (e) => { if (e.target === openBackdrop) closeSheet(); } }, sheet);
  removeKeyHandler = (e) => { if (e.key === 'Escape') closeSheet(); };
  document.addEventListener('keydown', removeKeyHandler);

  document.body.classList.add('sheet-open'); // stops the page behind from scrolling
  document.body.append(openBackdrop);
  enableSwipeDown(sheet, openBackdrop);
}

// ---------- Toast ----------

let toast = null;
let toastTimer = null;

// A technical message (from the browser or the server) said in plain words, with what to do (v0.152.0). A message the app wrote itself is
// already plain and comes back unchanged. One place, so every error on every screen goes through it.
export function plainError(text) {
  const t = String(text ?? '');
  if (/failed to fetch|load failed|networkerror|network request failed|err_internet|fetch failed/i.test(t)) return 'No connection right now. Nothing is lost: try again when you have signal.';
  if (/timed? ?out|timeout/i.test(t)) return 'This is taking too long. Check the signal, then try again.';
  if (/jwt|token (has |is )?expired|invalid.*token|not authenticated|refresh token|auth session missing/i.test(t)) return 'You are signed out. Open Menu, then "This phone and my account", and sign in again.';
  if (/row-level security|permission denied for|42501/i.test(t)) return 'You do not have the right to do this on this trip. Ask the owner of the trip.';
  if (/quota|storage.*full|out of (disk )?space/i.test(t)) return 'This phone is out of space. Free some space (old photos, unused apps), then try again.';
  if (/rate limit|too many requests/i.test(t)) return 'Too many tries in a short time. Wait a minute, then try again.';
  if (/internal server error|bad gateway|service unavailable/i.test(t)) return 'The server is having trouble. Nothing is lost: try again in a few minutes.';
  if (/^(typeerror|referenceerror|syntaxerror|error):|is undefined|null is not an object|is not a function|cannot read propert/i.test(t)) return 'Something went wrong on this page. Close the app, open it again, and try once more.';
  return t;
}

export function showToast(text, isError = false) {
  if (isError) text = plainError(text);
  toast?.remove();
  clearTimeout(toastTimer);
  toast = h('div', { class: `toast${isError ? ' toast--error' : ''}`, role: 'status' }, text);
  document.body.append(toast);
  toastTimer = setTimeout(() => toast?.remove(), isError ? 6000 : 3000);
}

// ---------- Sharing or downloading a file ----------

// Hands a file to the OS share sheet (the same mechanism WhatsApp itself sits behind, and — for a
// sensitive file like a backup — also "Save to Files"), or downloads it if the browser has none.
export async function shareOrDownloadFile(blob, filename, mimeType) {
  const file = new File([blob], filename, { type: mimeType });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return; // the owner backed out of the share sheet: nothing to say
      // any other error: fall through and offer a download instead
    }
  }
  downloadBlob(blob, filename);
  showToast('Your phone has no share sheet for files here, so the file was saved to your downloads instead.');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
