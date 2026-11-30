// The lock screen: a 4-digit PIN (v0.156.0, owner's request of 30 Nov 2026: "replace the access code by a PIN, 1234 for now"). Shown before anything
// else when the online version is locked (see gate.js and, when Face ID/Touch ID is turned on, biometrics.js).
// A keypad of large keys, four dots that fill as you type, and the PIN is checked as soon as the 4th digit is in: no "Unlock" button to find.
// The PIN itself is never in the app: only a scrambled version (js/passcode-config.js, made by tools/make_passcode.py).

import { h } from '../dom.js';
import { pageHead } from './chrome.js';
import { putIn } from '../put.js';

export const PIN_LENGTH = 4;

export function passcodeView(ctx) {
  const message = h('div', { class: 'pin-message', role: 'alert' });
  const dots = h('div', { class: 'pin-dots', 'aria-hidden': 'true' });
  let typed = '';
  let checking = false; // ignore taps (and Face ID) while one check is in flight

  const drawDots = () => putIn(dots, ...Array.from({ length: PIN_LENGTH }, (_, i) => h('span', { class: `pin-dot${i < typed.length ? ' is-on' : ''}` })));
  drawDots();

  async function check() {
    checking = true;
    const ok = await ctx.tryUnlock(typed);
    checking = false;
    if (ok) return;
    typed = ''; drawDots();
    message.textContent = 'Wrong PIN. Try again.';
    dots.classList.remove('is-wrong'); void dots.offsetWidth; dots.classList.add('is-wrong'); // shake once
    try { navigator.vibrate?.(80); } catch { /* no buzz on this phone */ }
  }
  function press(digit) {
    if (checking || typed.length >= PIN_LENGTH) return;
    typed += digit; message.textContent = ''; drawDots();
    if (typed.length === PIN_LENGTH) check();
  }
  function back() { if (checking) return; typed = typed.slice(0, -1); drawDots(); }

  // A keyboard works too (a computer, or a keyboard on an iPad). The listener removes itself once this screen is gone.
  const onKey = (e) => {
    if (!document.body.contains(dots)) { document.removeEventListener('keydown', onKey); return; }
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') back();
  };
  document.addEventListener('keydown', onKey);

  // Face ID / Touch ID turned on: offered first, the PIN always available as the fallback (a cold finger, a bad reading...).
  async function tryFaceId() {
    if (checking) return;
    checking = true;
    const ok = await ctx.unlockWithBiometric();
    checking = false;
    if (!ok) message.textContent = 'Face ID / Touch ID did not work. Type your PIN instead.';
  }

  const key = (label, run, attrs = {}) => h('button', { class: 'pin-key', type: 'button', onclick: run, ...attrs }, label);
  const pad = h('div', { class: 'pin-pad' },
    ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => key(d, () => press(d), { 'aria-label': d })),
    ctx.biometricOn ? key('Face ID', tryFaceId, { class: 'pin-key pin-key--word', 'aria-label': 'Unlock with Face ID / Touch ID' }) : h('span'),
    key('0', () => press('0'), { 'aria-label': '0' }),
    key('⌫', back, { class: 'pin-key pin-key--word', 'aria-label': 'Delete the last digit' }));

  // Most people expect the Face ID prompt to pop up on its own. Only the first time the lock screen appears: this screen is rebuilt on every redraw.
  if (ctx.biometricOn && ctx.takeAutoBiometricTurn()) requestAnimationFrame(tryFaceId);

  return {
    node: h('div', { class: 'screen pin-screen' },
      pageHead({ eyebrow: 'Tour Docs', title: 'Enter your PIN', subtitle: ctx.biometricOn ? 'Or use Face ID / Touch ID.' : null }),
      dots, message, pad),
  };
}
