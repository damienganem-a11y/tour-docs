// The settings of the PIN that opens the app (see gate.js; the lock screen is views/passcode.js).
//
// null  = no access code: the app opens straight away.
// Otherwise it looks like { salt: '...', hash: '...', iterations: 150000 }, made by
//   python3 tools/make_passcode.py "the code"
// It contains a scrambled version of the code, never the code itself.

export const PASSCODE_CONFIG = {
  salt: '4865552b8a501209166307d3796f1e25',
  hash: 'ff2b804a28e2c88ad15e2f401079b0e7a5afe037d2b153d8f1fa7f60e2bf5460',
  iterations: 150000,
};
