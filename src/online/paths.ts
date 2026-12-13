// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// The one place that names where friend games and accounts live on the server, and the upkeep timings that go with them.
// database.rules.json guards the same layout, and scripts/firebase-maint.mjs clears rooms by EXPIRE_DAYS.
//   rooms/<room>/g               the shared game record (a JSON string), readable by anyone with the code
//   rooms/<room>/t               last-active time, written at most once per STAMP_MS while a game is open
//   rooms/<room>/p/<seat>        the account in each seat, set once by the coach who sits there
//   rooms/<room>/c/<turn>/<seat> each coach's sealed call for a turn, written once (seal.ts)
//   rooms/<room>/f/<seat>        each coach's claim of the final result, set once
//   users/<uid>/p                the coach's name, readable by other signed-in coaches
//   users/<uid>/g/<room>_<game>  each finished game from this coach's side

// the public address of the game: shared links and the privacy page point here
export const SITE_URL = 'https://sideline-dys.pages.dev/';
// games nobody has touched for this many days are cleared off the server; a result still unfiled by then is dropped too
export const EXPIRE_DAYS = 60;
// how often an open game refreshes its last-active time
export const STAMP_MS = 36e5;

// a 4 letter game code (any case) -> its room key; the rules accept t- and 4 to 8 lower-case letters or digits
export const roomKey = (code: string) => 't-' + String(code || '').toLowerCase();
export const roomPath = (code: string) => 'rooms/' + roomKey(code);
export const gamePath = (code: string) => roomPath(code) + '/g';
export const seatsPath = (code: string) => roomPath(code) + '/p';
export const callsPath = (code: string, stage: string) => roomPath(code) + '/c/' + stage;
export const claimsPath = (code: string) => roomPath(code) + '/f';
export const userPath = (uid: string) => 'users/' + uid;
export const profilePath = (uid: string) => userPath(uid) + '/p';
export const recordPath = (uid: string) => userPath(uid) + '/g';
