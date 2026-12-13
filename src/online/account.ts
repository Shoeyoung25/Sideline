// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// Accounts for friend records: a silent guest account made the first time it is needed, optional Sign in with Apple to
// keep it across phones, and deleting it from inside the app (App Store guideline 5.1.1(v)).
//
// A guest account is a Firebase anonymous account: no name, email or phone number, just a random id kept by the
// sign-in library on this phone. Sign in with Apple links that same account to an Apple ID (asking Apple for no name
// and no email), so the record follows the coach to a new phone. If Firebase sign-in is not switched on for the project,
// or the phone is offline, everything here reports "unavailable" and friend games carry on exactly as before.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AUTH_HANDLER, FB, fbAuth, fbDb, loadAuth, now } from './fb';
import { randomHex, sha256 } from './sha256';
import { profilePath, userPath } from './paths';
import { S as ST } from '@sl/store';

export type State = 'idle' | 'loading' | 'guest' | 'apple' | 'unavailable';
export interface Me { state: State; uid: string; name: string; why?: string }

let me: Me = { state: 'idle', uid: '', name: '' };
const subs: Array<(m: Me) => void> = [];
function set(m: Partial<Me>) { me = { ...me, ...m }; subs.forEach((f) => { try { f(me); } catch (e) { /* a screen gone */ } }); }
export const account = (): Me => me;
export function onAccount(f: (m: Me) => void) { subs.push(f); }

const NAME_KEY = 'sl2.coachName';
export const MAXNAME = 20;
// a coach name is what friends see next to your record with them: no control characters or markup symbols
export function cleanName(s: string): string { return String(s || '').replace(/[\u0000-\u001f\u007f<>{}\[\]\\\/@#$%^*=+|~`"]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAXNAME); }
function localName(): string { return cleanName(String(ST.get(NAME_KEY, '') || '')); }
function keepLocalName(n: string) { ST.set(NAME_KEY, n || null); }
const defaultName = () => 'Coach ' + (100 + Math.floor(Math.random() * 900));

const isApple = (u: any) => !!u && (u.providerData || []).some((p: any) => p && p.providerId === 'apple.com');
const appleNative = (): any => { const c = (window as any).Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.SignInWithApple ? c.Plugins.SignInWithApple : null; };

function profileRef(uid: string) { const d = fbDb(); return d ? d.ref(profilePath(uid)) : null; }
// the profile friends can read: just the coach name and when it was last set
const loadingProfile: { [uid: string]: Promise<void> } = {};
function loadProfile(u: any): Promise<void> { return loadingProfile[u.uid] = loadingProfile[u.uid] || readProfile(u).finally(() => { delete loadingProfile[u.uid]; }); }
async function readProfile(u: any): Promise<void> {
  const ref = profileRef(u.uid); let name = '';
  if (ref) { try { const sn = await ref.once('value'); name = cleanName((sn.val() || {}).n || ''); } catch (e) { /* offline: keep the local name */ } }
  if (!name) { name = localName() || defaultName(); if (ref) ref.set({ n: name, t: now() }).catch(() => { /* best effort */ }); }
  keepLocalName(name);
  set({ state: isApple(u) ? 'apple' : 'guest', uid: u.uid, name });
}

let started: Promise<Me> | null = null, watching = false;
// The account, made as a guest the first time. Resolves once signed in, or with state "unavailable".
export function ensure(): Promise<Me> {
  if (me.state === 'guest' || me.state === 'apple') return Promise.resolve(me);
  if (started) return started;
  set({ state: 'loading' });
  started = (async () => {
    if (!(await loadAuth())) { set({ state: 'unavailable', why: 'offline' }); return me; }
    const auth = fbAuth(); if (!auth) { set({ state: 'unavailable', why: 'offline' }); return me; }
    // the sign-in library restores a saved account from the phone first, and reports it in its first state change: wait
    // for that (or 8 s) before making a new guest, or a signed-in Apple account would be replaced by a new guest
    let first: () => void = () => undefined; const restored = new Promise<void>((ok) => { first = ok; });
    if (!watching) { watching = true; auth.onAuthStateChanged((u: any) => { first(); if (u && u.uid !== me.uid) loadProfile(u); }); } else first();
    try {
      await Promise.race([restored, new Promise((ok) => setTimeout(ok, 8000))]);
      let u = auth.currentUser;
      if (!u) u = (await auth.signInAnonymously()).user;
      await loadProfile(u);
    } catch (e: any) {
      set({ state: 'unavailable', why: e && e.code === 'auth/operation-not-allowed' || e && e.code === 'auth/admin-restricted-operation' ? 'off' : 'offline' });
    }
    return me;
  })().finally(() => { started = null; });
  return started;
}

export async function setName(n: string): Promise<boolean> {
  n = cleanName(n); if (!n) return false; keepLocalName(n);
  const ref = me.uid ? profileRef(me.uid) : null; set({ name: n });
  if (!ref) return true;
  try { await ref.set({ n, t: now() }); return true; } catch (e) { return false; }
}

// An Apple credential: in the app from the system sheet (the plugin), on the web null (the popup is used instead).
// Apple gets the SHA-256 of a one-time nonce and Firebase the nonce itself, so a stolen token cannot be replayed.
async function appleCred(): Promise<{ cred: any; code: string } | null> {
  const plug = appleNative(); if (!plug) return null;
  const raw = randomHex(16);
  const r = await plug.authorize({ clientId: 'io.github.shoeyoung25.sideline', redirectURI: AUTH_HANDLER, scopes: '', state: randomHex(8), nonce: sha256(raw) });
  const res = r && r.response; if (!res || !res.identityToken) throw Object.assign(new Error('no token'), { code: 'apple/no-token' });
  return { cred: new (window as any).firebase.auth.OAuthProvider('apple.com').credential({ idToken: res.identityToken, rawNonce: raw }), code: res.authorizationCode || '' };
}
const cancelled = (e: any) => { const s = String((e && (e.code || e.message)) || ''); return /cancel|1001|popup-closed|user-cancelled/i.test(s); };

export type AppleOutcome = { ok: true } | { ok: false; why: 'cancel' | 'taken' | 'off' | 'error'; switchTo?: () => Promise<boolean> };
// Link this guest account to an Apple ID. If that Apple ID already has its own Sideline account (signed in on another
// phone), nothing changes yet: the caller can offer to switch to it, which leaves this guest account's record behind.
export async function signInApple(): Promise<AppleOutcome> {
  await ensure(); const auth = fbAuth(); if (!auth || !auth.currentUser) return { ok: false, why: 'error' };
  const fb = (window as any).firebase;
  try {
    const nat = await appleCred();
    if (nat) await auth.currentUser.linkWithCredential(nat.cred);
    else { const p = new fb.auth.OAuthProvider('apple.com'); await auth.currentUser.linkWithPopup(p); }
    await auth.currentUser.reload(); await loadProfile(auth.currentUser); return { ok: true };
  } catch (e: any) {
    if (cancelled(e)) return { ok: false, why: 'cancel' };
    if (e && (e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use')) {
      const cred = e.credential || (fb.auth.OAuthProvider.credentialFromError ? fb.auth.OAuthProvider.credentialFromError(e) : null);
      return { ok: false, why: 'taken', switchTo: cred ? async () => {
        // the guest account's record cannot move to the Apple one (each game names its seats), so it is deleted, server
        // data and sign-in both, rather than left behind where the app could no longer reach it
        const guest = auth.currentUser, d = fbDb();
        try { if (guest && guest.isAnonymous && d) { await d.ref(userPath(guest.uid)).remove(); await guest.delete(); } } catch (x) { /* the switch still goes ahead */ }
        try { const r = await auth.signInWithCredential(cred); await loadProfile(r.user); return true; } catch (x) { set({ state: 'idle', uid: '', name: '' }); await ensure(); return false; }
      } : undefined };
    }
    if (e && (e.code === 'auth/operation-not-allowed' || e.code === 'auth/unauthorized-domain')) return { ok: false, why: 'off' };
    return { ok: false, why: 'error' };
  }
}

// Sign out of an Apple-linked account on this phone (it stays safe with Apple); a fresh guest account takes over.
export async function signOut(): Promise<void> {
  const auth = fbAuth(); if (!auth) return;
  await auth.signOut(); set({ state: 'idle', uid: '', name: '' }); keepLocalName(''); await ensure();
}

// Apple asks apps to revoke their Sign in with Apple tokens when an account is deleted. Best effort: deleting the
// account never waits on it.
async function revokeApple(user: any, code: string, accessToken: string) {
  try {
    const a = fbAuth(), modular = a && (a._delegate || a); // the compat wrapper does not pass revokeAccessToken through
    if (accessToken && modular && modular.revokeAccessToken) { await modular.revokeAccessToken(accessToken); return; }
    if (!code) return;
    // a code from the app's own sign-in sheet; the API asks for a return address with codes, so the app's is tried bare first
    const send = (extra: object) => fetch('https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=' + FB.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: 'apple.com', tokenType: 'CODE', token: code, ...extra })
    });
    const idToken = await user.getIdToken();
    const r = await send({ idToken }); if (!r.ok) await send({ idToken, redirectUri: AUTH_HANDLER });
  } catch (e) { /* best effort */ }
}

export type DeleteOutcome = 'deleted' | 'cancel' | 'error';
// Delete the account: its profile, record, and private saved calls on the server, then the sign-in itself. Games
// already played stay in the other coach's record with the name they had then. A new guest account is made the next
// time one is needed.
export async function deleteAccount(): Promise<DeleteOutcome> {
  await ensure(); const auth = fbAuth(), d = fbDb(); const u = auth && auth.currentUser; if (!u || !d) return 'error';
  const fb = (window as any).firebase;
  try {
    let code = '', access = '';
    if (isApple(u)) { // Apple and Firebase both want a fresh sign-in before an account is removed
      const nat = await appleCred();
      if (nat) { await u.reauthenticateWithCredential(nat.cred); code = nat.code; }
      else { const r = await u.reauthenticateWithPopup(new fb.auth.OAuthProvider('apple.com')); access = (r && r.credential && r.credential.accessToken) || ''; }
    }
    await d.ref(userPath(u.uid)).remove();
    if (isApple(u)) await revokeApple(u, code, access);
    try { await u.delete(); } catch (e: any) { if (e && e.code === 'auth/requires-recent-login') { await auth.signOut(); } else throw e; } // a guest whose sign-in is stale: the data is gone and the id is dropped from this phone
  } catch (e) { return cancelled(e) ? 'cancel' : 'error'; }
  ST.set(NAME_KEY, null);
  set({ state: 'idle', uid: '', name: '' });
  return 'deleted';
}
