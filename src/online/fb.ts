// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// The Firebase project behind friend games and accounts, and the bundled libraries (vendor/, Firebase JS SDK 10.12.2 compat).
// The database library loads after the game is up (index.html, window.sidelineFb); the sign-in library loads only when
// something needs an account. Tests point both at the local Firebase emulators with window.SL_EMU.
/* eslint-disable @typescript-eslint/no-explicit-any */
export const FB = { apiKey: 'AIzaSyASIwaxJLMKH_OrkbPwFTeAykEgccJzNZ8', authDomain: 'sideline-ba3b3.firebaseapp.com', databaseURL: 'https://sideline-ba3b3-default-rtdb.firebaseio.com', projectId: 'sideline-ba3b3', storageBucket: 'sideline-ba3b3.firebasestorage.app', messagingSenderId: '124150828119', appId: '1:124150828119:web:7baa6af5b83980fe492712' };
export const SDK = '10.12.2';
// where Apple sends a web sign-in back to (Firebase's own handler); also asked for when revoking an Apple sign-in code
// Sign in with Apple needs the Apple Developer Program (APP.md, "Accounts for friend records"). Until it is set up the
// button stays hidden and guest accounts carry the record. To turn it on: set this to true and put CODE_SIGN_ENTITLEMENTS
// back in the Xcode project (APP.md).
export const APPLE_SIGNIN = false;
export const AUTH_HANDLER = 'https://' + FB.authDomain + '/__/auth/handler';

type W = Window & { firebase?: any; sidelineFb?: () => Promise<boolean>; SL_EMU?: { db?: string; auth?: string } };
const w = (): W => window as W;
let emuDb = false, emuAuth = false;

export function fbApp(): any {
  const fb = w().firebase; if (!fb || typeof fb.initializeApp !== 'function') return null;
  try { if (!(fb.apps && fb.apps.length)) fb.initializeApp(FB); return (fb.apps && fb.apps[0]) || null; } catch (e) { return null; }
}
export function fbDb(): any {
  const fb = w().firebase; if (!fb || typeof fb.database !== 'function' || !fbApp()) return null;
  try {
    const d = fb.database(), emu = w().SL_EMU;
    if (emu && emu.db && !emuDb) { const [host, port] = emu.db.split(':'); d.useEmulator(host, +port); emuDb = true; }
    return d;
  } catch (e) { return null; }
}
export function fbAuth(): any {
  const fb = w().firebase; if (!fb || typeof fb.auth !== 'function' || !fbApp()) return null;
  try { const a = fb.auth(), emu = w().SL_EMU; if (emu && emu.auth && !emuAuth) { a.useEmulator(emu.auth, { disableWarnings: true }); emuAuth = true; } return a; } catch (e) { return null; }
}
export const now = (): any => { try { return w().firebase.database.ServerValue.TIMESTAMP; } catch (e) { return Date.now(); } };

function script(src: string): Promise<void> {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('load ' + src)); document.head.appendChild(s); });
}
let authP: Promise<boolean> | null = null;
// both libraries, or false after 12 s with no signal (offline): callers carry on without an account
export function loadAuth(): Promise<boolean> {
  if (fbAuth()) return Promise.resolve(true);
  if (authP) return authP;
  const base = w().sidelineFb ? w().sidelineFb!() : Promise.resolve(!!fbApp());
  authP = Promise.race([
    base.then((ok) => { if (!ok) return false; if (typeof w().firebase.auth === 'function') return true; return script('vendor/firebase-auth-compat.js?v=' + SDK).then(() => true); }),
    new Promise<boolean>((ok) => setTimeout(() => ok(false), 12000))
  ]).catch(() => false).then((ok) => { if (!ok) authP = null; return ok; });
  return authP;
}
