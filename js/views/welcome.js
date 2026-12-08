// First launch: sign in with a magic link (Phase 2, step 1 — see ROADMAP.md and SPEC.md).
// No trip data syncs yet; this only replaces "type your name" with a real, owner-controlled
// account. Once signed in, the name is written in the journal ("who") and on exports ("Updated
// 14 Jan 14:32, by Damien"), exactly as before.
//
// Flow:
//   1. Enter name + email, "Send me a sign-in link" -> an email arrives with a magic link. The
//      name travels inside that link (see auth.js's sendMagicLink), not in local storage: the
//      phone's mail app often opens the link in a browsing context that does not share storage
//      with the installed app, so anything only saved locally while sending the link can be gone
//      by the time it is clicked.
//   2. Tapping the link brings the phone back here, signed in. A short "Confirm your name" step
//      always follows — pre-filled with the name from step 1 when it made it through the link,
//      blank on the rare occasion it did not (an email service that rewrites/strips links) — so
//      there is always a chance to fix a typo, and never a silent "was that even me?" moment.
//   Fixed 26 Sep 2026 (owner's report): the link opening in Safari, not the installed Home Screen
//   icon, is normal iPhone behavior for any emailed link — but Safari and the icon can ALSO fail to
//   share storage, so completing sign-in in Safari left the icon stuck asking again, forever. On
//   every boot that would otherwise show this screen, trySilentRecovery below checks whether THIS
//   browsing context already has a session anyway (see auth.js's existingSession) and, if so, skips
//   straight to "Confirm your name" instead of asking to send another link.
//   Escape hatch added 26 Sep 2026 (owner's report: that fix still did not get them in, on their
//   phone — Safari and the icon can fail to share ANY storage at all, not just the Supabase session,
//   and no code running on one side can read the other's data if the browser itself never exposes
//   it): "Skip this for now" on the form screen below saves a purely local owner, exactly like every
//   screen before v0.19.0 did — no email, no Supabase account, so nothing to hand off between
//   Safari and the icon in the first place. The only real cost is Phase 2's online backup push
//   (sync.js), which has nothing to authenticate as without a real account and silently does
//   nothing — the same as it already does whenever the phone is offline.

import { h } from '../dom.js';
import { plainError } from '../ui.js';
import { pageHead } from './chrome.js';
import { newId } from '../ids.js';
import { rememberUnlock } from '../gate.js';
import { looksLikeAuthCallback, teamLinkFromAddress, signInWithTeamLink, sendMagicLink, completeSignIn, saveNameToAccount, existingSession, verifyEmailCode, cleanEmailCode } from '../auth.js';

const PENDING_NAME_KEY = 'tourdocs.pendingName'; // best-effort fallback only; the link itself is the real carrier

// Survives a redraw (like the fold flags elsewhere in the app); reset by a full page reload,
// which is exactly what happens after signing in or out.
let step = 'form';      // 'form' | 'callback' | 'confirm-name' | 'sent' | 'error'
let pendingEmail = '';  // shown on "check your email" and on "confirm your name"
let pendingId = null;   // set once completeSignIn() succeeds, used by the "confirm your name" step
let pendingName = '';   // best guess at the name, to pre-fill "confirm your name" (may be blank)
let errorText = '';
let recoveryTried = false; // trySilentRecovery below only ever needs to run once per boot

export function welcomeView(ctx) {
  if (step === 'form' && (looksLikeAuthCallback(location.hash, location.search) || teamLinkFromAddress(location.search))) {
    step = 'callback';
    finishCallback(ctx); // async; does not block this render
  } else if (step === 'form' && !recoveryTried) {
    recoveryTried = true;
    trySilentRecovery(ctx); // async; does not block this render — the ordinary form shows meanwhile
  }

  if (step === 'callback') return callbackScreen();
  if (step === 'confirm-name') return confirmNameScreen(ctx);
  if (step === 'sent') return sentScreen(ctx);
  return formScreen(ctx); // 'form' and 'error' share the same screen
}

// Recovers a sign-in this exact icon/tab never saw a callback URL for — see auth.js's
// existingSession for why (Safari vs. the Home Screen icon not sharing storage). Silent: finding
// nothing here is the normal state for a fresh sign-in, not shown as an error.
async function trySilentRecovery(ctx) {
  const session = await existingSession();
  if (!session || step !== 'form') return; // nothing to recover, or the form was already acted on meanwhile
  pendingId = session.id;
  pendingEmail = session.email;
  pendingName = session.name;
  step = 'confirm-name';
  ctx.refresh();
}

async function finishCallback(ctx) {
  // Read before completeSignIn() runs: it scrubs the address once it has used what it needs.
  let nameFromLink = '';
  try { nameFromLink = new URLSearchParams(location.search).get('name') ?? ''; } catch { /* ignore */ }

  const teamLink = teamLinkFromAddress(location.search); // a QR code from the trip's owner: signs in with no e-mail
  if (teamLink) nameFromLink = teamLink.name;
  try {
    const { id, email } = teamLink ? await signInWithTeamLink(teamLink) : await completeSignIn();
    if (teamLink) rememberUnlock(); // the server accepted the owner's QR code: this phone is trusted, like after the PIN
    pendingId = id;
    pendingEmail = email;
    pendingName = nameFromLink;
    if (!pendingName) {
      try { pendingName = localStorage.getItem(PENDING_NAME_KEY) ?? ''; } catch { /* storage blocked */ }
    }
    try { localStorage.removeItem(PENDING_NAME_KEY); } catch { /* storage blocked */ }
    step = 'confirm-name';
  } catch (error) {
    step = 'error';
    errorText = error.message;
  }
  ctx.refresh();
}

function callbackScreen() {
  return {
    node: h('div', { class: 'screen' },
      pageHead({ eyebrow: 'Tour Docs', title: 'Signing you in…' })),
  };
}

// Always shown once signed in: a chance to keep or fix the name, never a silent step and never a
// blank re-ask when it is already known (see finishCallback).
function confirmNameScreen(ctx) {
  const input = h('input', {
    class: 'text-input', type: 'text', placeholder: 'Your name', autocomplete: 'given-name',
    'aria-label': 'Your name', maxlength: '60', value: pendingName,
  });

  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (name === '') { input.focus(); return; }
      saveNameToAccount(name); // fire-and-forget
      await ctx.saveOwner(name, pendingId); // navigates to the Trips screen; welcome.js is not shown again
    },
  }, input, h('button', { class: 'btn', type: 'submit' }, pendingName ? 'Continue' : 'Save'));

  return {
    node: h('div', { class: 'screen' },
      pageHead({ eyebrow: 'Tour Docs', title: 'Welcome', subtitle: `Signed in as ${pendingEmail}` }),
      h('p', { class: 'muted' }, 'This is your name in the journal and on the lists you export, so everyone knows who changed what. Keep it, or change it below.'),
      form),
  };
}

// True when running as an app icon added to the home screen, not a plain browser tab (the
// non-standard `navigator.standalone` is Apple's own iOS Safari flag; other platforms report it
// through the standard `display-mode` media feature).
const isStandalone = () => navigator.standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);

function sentScreen(ctx) {
  // The same email can carry a short code as well as the link (the Supabase email template needs
  // {{ .Token }} in it). Typing it here signs in inside THIS app, with no browser hop, which is the fix
  // for iPhone's Safari-versus-icon storage split (see the top of this file).
  const codeMessage = h('div', { class: 'message', role: 'alert', hidden: true });
  const codeInput = h('input', {
    class: 'text-input', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code',
    placeholder: 'Code from the email', 'aria-label': 'Code from the email', maxlength: '12',
  });
  const codeForm = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      if (cleanEmailCode(codeInput.value).length < 6) { codeInput.focus(); return; }
      try {
        const { id, email } = await verifyEmailCode(pendingEmail, codeInput.value);
        pendingId = id;
        pendingEmail = email;
        step = 'confirm-name';
        ctx.refresh();
      } catch (error) {
        codeMessage.textContent = plainError(error.message);
        codeMessage.hidden = false;
      }
    },
  }, codeInput, h('button', { class: 'btn', type: 'submit' }, 'Sign in with the code'), codeMessage);

  return {
    node: h('div', { class: 'screen' },
      pageHead({ eyebrow: 'Tour Docs', title: 'Check your email', subtitle: `We sent a sign-in link to ${pendingEmail}.` }),
      h('p', { class: 'muted' }, 'Open it on this phone to continue. It can take a minute to arrive.'),
      h('p', { class: 'muted' }, 'If the email also shows a code, type it here instead: it signs you in inside this app, with no browser hop (the reliable way on iPhone).'),
      codeForm,
      // Tapping the link from Mail often opens Safari instead of the installed app icon on the
      // iPhone (a quirk of "Add to Home Screen" apps, not something the app can avoid). Warning
      // about it here, right before they go tap it, turns a confusing moment into an expected one.
      isStandalone()
        ? h('p', { class: 'notice' }, 'On iPhone, the link may open in Safari instead of this app icon — that is normal. Once it says you are signed in there, reopen this app from its icon: it checks for that on its own and finishes signing in.')
        : null,
      h('button', {
        class: 'btn btn--plain', type: 'button',
        onclick: () => { step = 'form'; ctx.refresh(); },
      }, 'Use a different email')),
  };
}

// A test-access QR code (Settings > Team) opens the app at  <app>/?email=...&name=...  so the form is already filled in: the person only taps
// "Send me a sign-in link" and types the code from the e-mail. Used once per page load; whatever was typed or kept afterwards wins.
function prefillFromAddress() {
  if (pendingEmail !== '' || pendingName !== '') return;
  const params = new URLSearchParams(location.search);
  const email = (params.get('email') ?? '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { pendingEmail = email; pendingName = (params.get('name') ?? '').trim().slice(0, 60); }
}

function formScreen(ctx) {
  prefillFromAddress();
  const message = h('div', { class: 'message', role: 'alert', hidden: step !== 'error' });
  if (step === 'error') message.textContent = errorText;

  const nameInput = h('input', {
    class: 'text-input', type: 'text', placeholder: 'Your name', autocomplete: 'given-name',
    'aria-label': 'Your name', maxlength: '60', value: pendingName,
  });
  const emailInput = h('input', {
    class: 'text-input', type: 'email', placeholder: 'Your email', autocomplete: 'email', value: pendingEmail,
    'aria-label': 'Your email', autocapitalize: 'off', spellcheck: 'false',
  });
  let sending = false; // ignore a second tap while the first is being sent

  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const email = emailInput.value.trim();
      if (name === '') { nameInput.focus(); return; }
      if (email === '') { emailInput.focus(); return; }
      if (sending) return;
      sending = true;
      pendingName = name;   // kept for a retry after an error, whether or not this attempt succeeds
      pendingEmail = email;
      try { localStorage.setItem(PENDING_NAME_KEY, name); } catch { /* storage blocked: the name travels in the link itself anyway */ }
      try {
        await sendMagicLink(email, name);
        step = 'sent';
      } catch (error) {
        step = 'error';
        errorText = error.message;
      }
      sending = false;
      ctx.refresh();
    },
  }, nameInput, emailInput, h('button', { class: 'btn', type: 'submit' }, 'Send me a sign-in link'), message);

  // No email, no Supabase account: saves the name straight onto this phone, like every screen
  // before v0.19.0 did. The one real cost, said plainly rather than hidden: the online backup push
  // (Phase 2) has no account to push as, so it silently does nothing — same as being offline.
  async function skipSignIn() {
    const name = nameInput.value.trim();
    if (name === '') { nameInput.focus(); return; }
    await ctx.saveOwner(name, newId()); // navigates to the Trips screen; welcome.js is not shown again
  }

  return {
    node: h('div', { class: 'screen' },
      pageHead({ eyebrow: 'Tour Docs', title: 'Welcome', subtitle: 'Sign in to get started' }),
      h('p', { class: 'muted' }, 'We email you a link: no password to remember. Your name goes in the journal and on the lists you export, so everyone knows who changed what.'),
      form,
      h('button', { class: 'btn btn--plain btn--small', type: 'button', style: 'margin-top: 16px;', onclick: skipSignIn },
        'Skip this for now — just use my name (no email, no online backup)')),
  };
}
