// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// Upkeep for the friend-game database (Firebase Realtime Database, project sideline-ba3b3). Run by
// .github/workflows/database.yml, or by hand:
//   FIREBASE_SERVICE_ACCOUNT="$(cat key.json)" node scripts/firebase-maint.mjs [rules] [expire] [--dry-run]
// rules   publishes database.rules.json, so the live rules always match the repo.
// expire  clears games nobody has touched for EXPIRE_DAYS (default 60). The app writes rooms/<code>/t, the last-active
//         time, when a game is made, opened or played. A game from before that has no t: it gets one now, so it is
//         kept for another EXPIRE_DAYS rather than cleared on a guess.
// The service account key needs the "Firebase Realtime Database Admin" role. No packages: Node 20+ only.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB = process.env.FIREBASE_DB_URL || 'https://sideline-ba3b3-default-rtdb.firebaseio.com';
const DAYS = +(process.env.EXPIRE_DAYS || 60);
const args = process.argv.slice(2), dry = args.includes('--dry-run');
const jobs = args.filter((a) => !a.startsWith('--')); if (!jobs.length) jobs.push('rules', 'expire');

// pure: which rooms to clear and which to stamp, given { code: t or null } and the time now
export function plan(rooms, now, days = DAYS) {
  const cut = now - days * 864e5, drop = [], stamp = [];
  for (const [code, t] of Object.entries(rooms)) {
    if (typeof t !== 'number') stamp.push(code); else if (t < cut) drop.push(code);
  }
  return { drop, stamp };
}

async function token(sa) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email' });
  const jwt = body + '.' + createSign('RSA-SHA256').update(body).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  if (!r.ok) throw new Error('Google sign-in failed: ' + r.status + ' ' + await r.text());
  return (await r.json()).access_token;
}

async function main() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT, emu = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(DB);
  if (!raw && !emu) { console.log('FIREBASE_SERVICE_ACCOUNT is not set: nothing to do. See APP.md, "Database upkeep".'); return; }
  const tok = emu ? 'owner' : await token(JSON.parse(raw)), ns = emu ? 'ns=sideline-ba3b3' : ''; // the local emulator takes "owner" as the admin
  const call = async (method, path, body) => {
    const r = await fetch(DB + path + (ns ? (path.includes('?') ? '&' : '?') + ns : ''), { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: body == null ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error(method + ' ' + path + ': ' + r.status + ' ' + await r.text());
    return r.json();
  };
  if (jobs.includes('rules')) {
    const rules = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'database.rules.json'), 'utf8');
    if (dry) console.log('would publish database.rules.json'); else { await call('PUT', '/.settings/rules.json', JSON.parse(rules)); console.log('published database.rules.json'); }
  }
  if (jobs.includes('expire')) {
    const keys = Object.keys((await call('GET', '/rooms.json?shallow=true')) || {}), rooms = {};
    for (let i = 0; i < keys.length; i += 50) { // one small read per room: only t, never the game itself
      const got = await Promise.all(keys.slice(i, i + 50).map((k) => call('GET', '/rooms/' + encodeURIComponent(k) + '/t.json')));
      got.forEach((t, j) => { rooms[keys[i + j]] = t; });
    }
    const p = plan(rooms, Date.now()), patch = {};
    p.drop.forEach((k) => { patch[k] = null; });
    p.stamp.forEach((k) => { patch[k + '/t'] = { '.sv': 'timestamp' }; });
    console.log(keys.length + ' games on the server: ' + p.drop.length + ' untouched for ' + DAYS + ' days' + (dry ? ' (would clear)' : ' cleared') + ', ' + p.stamp.length + ' had no last-active time' + (dry ? ' (would stamp)' : ' (stamped now)'));
    if (!dry && Object.keys(patch).length) await call('PATCH', '/rooms.json', patch);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
