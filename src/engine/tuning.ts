// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* THE ENGINE'S TUNING: every calibrated number the possession engine reads through E.X or E.V2.X, in one place, grouped by topic.
   Probabilities are 0 to 1, distances are feet, times are seconds, "points" are make-chance points (0.01 = one percentage point).
   Most were fitted against the NBA bands the gates check (tests/balance.js for V1, tests/engine2.js and tests/equiv.js for V2), so a
   change here is a gameplay change: run those gates and say in the PR which band moved and why.
   E keeps every name Classic V1 had (tests/classic.js compares the shape of E with the frozen V1 engine), including the few the V2
   engine no longer reads; they are listed last. api.ts merges these groups into E and E.V2. */

// ---------- E: the base model, shared names with Classic V1 ----------

/** Where a shot's make chance starts, before the defense: the league-average shooter wide open, by zone. */
export var MAKE = {
  RIM0: 0.70, // a layup or dunk
  SHORT0: 0.47, // a floater or short pull-up (4 to 14 ft)
  MID0: 0.42, // a long two
  THREE0: 0.344, // a three (E.V2.B3 is added on top)
  DEEP3: 0.016, // each foot past 24.5 ft (range shooters keep most of the first four feet)
  BADGE_BASE: 0.025, // the average player's badges are already in the numbers above: taken back once per shot
  FREE: 0.05, // an improvised shot after the play is over or broken is this much harder
  SPOTCOST: 0.005 // each coach's pointer pulls a man toward it: a shot away from every pointer is this much easier per pointer
};

/** What a defender's hand and body cost a shot (ai/contest.ts). */
export var CONTEST = {
  CONTEST: 0.155, // a full contest on a jumper (pressure 1), before the shooter's skill
  SMOT: 0.04, // extra for a body in the shooter's chest (smothered)
  SKFADE: 0.9, // above this pressure, shooting skill stops beating the hand
  RIMK: 0.30, // a full contest at the rim
  ZC: 0.008, // a three inside a zone defender's area (7 ft, fading out by 13 ft)
  ZRIM: 0.014, // each man a zone keeps low makes the rim this much harder
  TAG: 0.35, // help at the rim tags a catch there: what it takes off the passer's read of a pass to the rim
  CLOSE0: 0.18, // seconds the passer's defender needs to leave him on a quick swing
  AND1: 0.4, // how often a made shot through a foul counts (times the make chance)
  FOUL_RIM: 0.28 // V1 contact at the rim (V2 uses the zone rates in E.V2.FOUL_*)
};

/** A player's shot habits: where he likes to shoot, from his real shot chart. */
export var HABITS = {
  TEND: 0.9, // how strongly his real shot mix pulls his choices
  HAB3: 0.15, // the league's lean toward threes
  HABM: 0.07, // and toward long twos
  PULLUP: 0.3, // a pull-up the defense gives a shot maker
  KICK: 0, // a driver's kick-out has to be this much better than his own finish
  PLAYB: 0.1, // a drawn pass gets this benefit of the doubt
  STICK: 0.25, // how much a low-IQ man sticks to the call instead of reading
  SWING: 1.08, // a swing pass has to find a look this many times better
  SWD: 22, // farthest swing pass a passer looks for (ft); past 16 ft it takes vision
  OGATE: 0.85, OSLOPE: 0.004, OFLOOR: 0.78 // leaving a drawn play for a three: a 75 shooter must be 0.85 open, 0.004 less per rating point, never under 0.78
};

/** Turnovers, fouls and whistles. */
export var BALL_SECURITY = {
  TO_K: 1.6, // scales every pass and dribble risk
  STRIP: 7, // a strip on the drive (times TO_K)
  TIP: 0.4, // a bad pass only tipped: the offense chases it down
  AWAY: 0.25, // a bad pass nobody can reach sails out of bounds
  WALL: 0.3, // a help defender walls off a driver
  CHARGE: 0.14, // a set help defender draws the charge
  TRAVEL: 0.028, // a shaky handler under pressure travels
  MOVSCR: 0.014 // a screener moves and is called for it
};

/** The coach's pointers (spots on the floor) and what the defense remembers. */
export var POINTERS = {
  SPOTS: 3, // pointers a coach may set
  JUMP: 0.15, // a man sitting on a pass adds this to its risk
  DENY: 0.08, // a man fighting for the spot adds this to a pass's risk
  DENYD1: 1.5, DENYRIM: 1.0, // feet a denier takes off the catcher's room (jumper, at the rim)
  GAMBLE: 0.75, // seconds a man who jumped the pass and missed is beaten by
  SCRSEE: 0.35, // a man told to watch for a screen keeps this share of being screened
  OVERPLAY: 0.09, // a man up on his man for a pointer is easier to beat off the dribble
  FAM: 0.4, // how much a defense leans for a family of actions it keeps seeing
  LOWMAN: 1 // 1: the low man rotates to a driver who beat his man
};

/** The clock. */
export var CLOCK = {
  CLOCK: 24, // the shot clock
  WALK: 3.5 // seconds the ball takes to come up the floor into the half court
};

/** Classic V1 only: names E keeps for the shape check, not read by the V2 engine. */
export var V1_ONLY = { RIMC: 0.16, CORNER: 0.085, XPASS: 0.15, BREAK: 1.18, CONT: 1.1 };

// ---------- E.V2: the V2 engine ----------

/** Shot making in V2, on top of the base model. */
export var V2_MAKE = {
  B3: 0.125, // threes: the V2 base (with V2's tighter contests, it keeps the league's 3P%)
  COR: 0.05, // the corner three is the shortest one
  SB: 0.08, // floaters and short pull-ups
  MOVE: 0.12, // caught on the run (over 6 ft/s), he has to square up first
  RHY3: -0.09, // a three right after an off-ball screen, as a drawn shot (the chaser is on his hip)
  USE0: 0.33, USE: 0.08, // usage: past a third of the team's shots, each one is this much worse per share
  HABD: 2.5, // a three habit only counts with this much room (ft)
  FT_P: 0.78, // pressure at which a jumper draws its zone's full foul rate
  OPEN0: -0.04 // a wide-open jumper's bonus (the floor of every contest)
};

/** Contests in V2 (ai/contest.ts). */
export var V2_CONTEST = {
  CK: 1.74, // a hand at the release of a three costs this much more than on a two (NBA tracking)
  CTR: { mini: 0.15, mis: 0.15, ace: 0.25, phy: 0.11, gia: 0.09, pos: 0.06, str: 0.0065, wal: 0.1, acer: 0.12 }, // badge counters: the share of a contest each takes away (or adds)
  OVER_T: 0.6, // seconds after a lob a defender it went over cannot block the finish
  HAND: 0.2, HAND_RIM: 0.1, // a contest has to arrive this long before the release to count (jumper, rim)
  PROJ: 1, // 1: a shooter judges the look by where his man will be at release
  PFV: 6 // a man closing faster than this (ft/s) gets the pump fake
};

/** When the ball leaves a shooter's hands (ai/shots.ts releaseTime). */
export var V2_RELEASE = {
  REL_CS: 0.66, REL_SK: 0.007, REL_MIN: 0.4, REL_MAX: 0.75, // a catch and shoot: 0.66 s for an 80 shooter, 0.007 s quicker per point, 0.4 to 0.75
  REL_PU: 0.36, // a pull-up after the gather
  REL_LEFT: 0.15, // the least time left once he has started
  REL_RIM: 0.1, REL_DUNK: 0.2, REL_POST: 0.3, // a layup, a dunk, a post move
  ENTRY: 45 // the entry angle of an 80 shooter's set jumper (degrees; flatter under a hand or from deep)
};

/** Free throws and offensive rebounds by zone (physics/). */
export var V2_ZONES = {
  ORB_RIM: 1.9, ORB_SHORT: 1, ORB_MID: 0.75, ORB_THREE: 1.25, // how much the shot's zone helps the offense rebound its miss
  FOUL_RIM: 0.2, FOUL_SHORT: 0.1, FOUL_MID: 0.085, FOUL_THREE: 0.03 // a tight contest's foul rate by zone
};

/** Pull-ups, floaters and the drive (ai/decide.ts, ai/plays.ts). */
export var V2_PULLUPS = {
  PULLUP: 0.1, MIDCUT: 0.1, PU_MID: 0.15, // the pull-up the defense gives: short twos favoured, long twos less
  PU3: 0.01, PU3D: 3.0, // a great shooter's pull-up three, and the room it needs (ft, 0.4 less late in the clock)
  PU_D1S: 2.2, // room for a short pull-up (ft)
  PU_TIGHT: 0.08, PU_OPEN: 0.55, // a pull-up tighter than this needs this much more
  PU_STICK: 0.35, PU_PLAN: 0.03, // while the play runs: what a shot that leaves it must clear (stick to it, normal)
  PU_STICK_D1: 4.0, PU_PLAN_D1: 3.4, // and the room it must have (ft)
  FORGET_D1: 3.5, // a man who forgets the play only shoots with this much room
  FORCE0: 0.15, FORCE_IQ: 0.5, // how often he forces the drawn shot into a hand, less the higher his IQ
  FLOAT: 0.4, // a driver's floater habit
  KICKS: 0.2 // a driver stopped short of the rim: the kick-out must be this much better than the floater
};

/** The shot read (ai/decide.ts): how a player judges a shot, like a player, not by its points. */
export var V2_READ = {
  READ: { N: { rim: 0.5, short: 0.46, mid: 0.45, three: 0.27 }, A: 3.5, L: 0.3, FOUL: 1, SEE0: 0.5, EARLY: 0.04, LATE: -0.08, PACE: 0.04, STALE: 0.06, T: 0.8, ERR: 0.25, FLT: 0.5, M: 0.06, XP: 0.06, K: 0.4, POST: 0.4 }, // see the THE SHOT READ note in ai/decide.ts
  RHY: 0.1, RHY_T: 1.1 // rhythm right after a catch, fading over RHY_T s
};

/** The open floor (ai/transition.ts) and running speed (movement.ts). */
export var V2_TRANSITION = {
  TRANS_MAX: 5, // seconds the open floor lasts at most
  TRANS_BAR: 1.36, TRANS3: 0.2, TRANS_DRV: 0.12, // what a fast-break option must be worth to take it now, the trailer three's pull, a drive's per man of advantage
  PUSH_BACK: 2, // push it when no more than this many of the old offense are already back past half court
  SPR0: 15, SPRK: 8, DRIBV: 0.9 // sprint speed (ft/s) for a 0 and per 99 speed; the man dribbling is a step slower
};

/** Passing lanes (ai/vision.ts). */
export var V2_PASSING = {
  BODY: 0.12, // a defender glued in the line adds this much risk
  BODYW: 1.3, // a torso within this many feet of the line is in it
  REACH: 4.5, // within this of the passer or the catcher (along the line), a body guards that end
  GLUE: 2.6 // within this, no lob or bounce gets past him
};

/** Defense in V2 (ai/defense.ts, physics/outcome.ts). */
export var V2_DEFENSE = {
  CLGAP: 0.7, // a closeout on a catch arrives a long arm away (ft)
  CLTAU: 0.75, CLV0: 12, CLVK: 5, CLMAN: 1, // closeouts: quicker reaction, a sprint of 12 + 5 per 99 speed ft/s, man defenders too
  RANGE_P: 0.412, // a shooter is picked up out to where his open three falls to this
  CORNER_H: 0.1, // the man guarding a great corner shooter helps this much less
  OFFSCR: 0.4, // a chaser trails tight over an off-ball screen
  ICE_STUN: 0.12, ICE_BEAT: 0.05, // ice: the ball's man is slowed less, and the handler beats him to the sideline more
  ZSW: 6, // a zone man keeps his attacker unless another pairing saves this many feet
  HOME_R: 0.6, // on a shot, a defender whose man stays out sits this far along the gap to the rim
  DREB: 1.17 // keeps the league's rebound split with fewer defenders under the rim
};
