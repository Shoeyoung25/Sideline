# The V2 engine (behind a switch)

Wave 2 of the V2 plan: real basketball upgrades to the possession engine. All of it sits behind one switch that is **off by
default**, so the live game plays exactly like Classic V1 (`tests/classic.js` checks 400 possessions against `classic/v1/`).

## Turning it on

- On a phone: open the game with `?engine=2` in the address (stays on, stored as `sl2.engine`); `?engine=1` turns it off again.
  This is separate from the "Try V2" switch (`?v2=1`, `src/app/v2.ts`), which shows the V2 screens.
- In code: `C.v2.engine(true)` sets `E.REAL` and adds the V2 plays, looks and table rows; `C.v2.engine(false)` takes them out again.
- A game remembers the engine it started with (`G.rv`), so both phones in a friend game play the same one. Each `Sim` reads
  `sim.rv`; with it false nothing in `src/engine/real.ts` runs and no extra random number is drawn.

The feel baseline (`tests/feel.js`) is still V1's. Re-save it only after Shuyang has played both engines and said yes.

## What changes with it on

| Area | V1 | V2 | Where |
| --- | --- | --- | --- |
| Shooting motion | the shot is judged the moment he decides | a gather and rise first: catch (or stop) to release about 0.6 s, quicker for great shooters; judged where the defense is at release | `releaseTime`, `gather`, `updGather` |
| Ball flight | fixed 0.33 s style arc, apex about 10.5 ft on a three | real release height and entry angle (45 deg ideal, flatter when contested or deep), apex about 15 ft on a three, flight time from gravity | `flight2` |
| Rim | the recorder guessed how a miss hit the rim | the engine picks swish, rim-in, front, back, side or airball, and the rebound comes off that rim | `rimResult`, `missLanding` |
| Rebounds | one offensive rebound rate | by shot distance: misses at the rim come back far more than long twos; long threes bounce long | `orbK` |
| Fouls | one foul rate | by zone: rim about 20% of shots, short 10%, long two 6%, three 1% | `foulZone` |
| Shot diet | mid-range share .12 | about .21: short pull-ups and floaters when the help is late, long twos still discouraged | `puRoom`, `floater`, shooting.ts `short` type |
| Transition | every trip starts set | in the live 4th quarter only (Shuyang, Dec 3 2026: every other trip starts with a half-court inbound that cannot be stolen), a defensive rebound or steal can start a push: outlet, lanes, a rim runner and a trailer, early offense or a numbers drive; the defense sprints back and matches up | `chainOut`, `chainStart`, `updTrans`, `transRead`, `updDefTrans` |
| Off-ball screens | 1.27 points per play | about 1.13 (NBA about 0.97 to 1.0): less stun, a moving catch costs, no rhythm bonus coming off a screen | defense.ts `applyScreen`, shooting.ts |
| Usage | every player equal | a player who has taken many of his team's shots in the game is read and shoots a little worse | `C.v2.usage`, shooting.ts |
| Coverages | nine looks | plus Ice (send him sideline, the big waits) and At the level | defense.ts, `src/coach/v2.ts` |
| Playbook | V1 plays | plus Spain pick and roll, Ghost screen, Chicago, Floppy, Hammer | `src/coach/v2.ts` |
| Calls | | Push or Set it up (`fb.pace`), Crash or Get back (`fb.crash`); the engine reads them, the call screens do not show them yet | `src/coach/run.ts` |

No fatigue, by decision.

## Review pass (Dec 3 2026): bugs, contests and shot decisions

Shuyang played the V2 engine and saw players sprint back up the court as a possession began. A sweep of seeded games
(`tests/transition.js`) found two causes, both in the open floor after a rebound or a steal:

- **Defenders ran back up the floor.** In `updDefTrans` every defender behind the ball was matched to the nearest attacker and sent
  to a spot 3 ft in front of him, even when that attacker was still standing at the far baseline. A defender who was already back
  turned around and ran 10 to 25 ft the wrong way (about a third of all pushes). Now nobody guarding a man off the ball goes farther
  from the basket than the ball (and 30 ft): get back first, then find your man as he comes.
- **The outlet guard parked in the backcourt.** The guard always ran to a fixed spot near half court to take an outlet pass, but the
  pass only came from a rebounder who could not handle it, and only if it was open on the first look. Otherwise he stood there for
  the rest of the break. Now he comes to the ball's side a step ahead of the ball (never back past where he is), keeps asking for it
  for a second, then runs ahead; a rebounder who can handle it brings it up himself and the guard fills the other lane.
- Also: a break whose ball handler reached the top of the key with nothing there stood still until the 5 s limit (now it sets up at
  once); the man dribbling it up ran stride for stride with the rim runner (now he is a step slower, `DRIBV`).

**Contests.** At release, a defender's pressure now comes from where he was a beat before it (`HAND`, 0.2 s: his hand follows his
body), not from where he started the gather. Before, a closing defender got back 75% of the ground he covered in the whole gather,
so 9% of jumpers had a man within 3 ft but were scored 5+ ft open (now 1.7%, checked by `tests/engine2.js` as `ghost`). A closeout on
a catch arrives under control about 0.7 ft farther out (`CLGAP`), not for a man chasing a shooter off a screen. A shooter who sees a
man flying at him late in his gather may pump fake: the defender flies by (`pumpFake`).

**Shot decisions.** Before he goes up, the man with the ball judges the look he will get at release, not the one in front of him: each
defender is moved toward where he is running as far as his speed allows (`projDist`). The V1 "stops short of the help and floats one"
fallback was taking contested 14 to 15 ft long twos early in the clock (long twos were 14% of shots against the NBA's 7.5%); a driver
that far out now keeps going and looks again a step closer, and early in the clock a contested floater needs a better look. Handlers
pull up from three a little more (`PU3`, `PU3D`): pull-up threes were 8% of threes (NBA about a third), now 13%.

After the pass (3 seeds x 3000): points per possession 1.19, 3PA share .39 (was .38), 3P% .363, mid-range share .21 (short .19, long .02),
mid FG% .43, rim FG% .62, transition 14% of trips at 1.29. `tests/engine2.js` now checks the wide-open 3P% band on the expected rate
(only about 400 wide-open threes per sweep, so the made rate swings by 2 to 3 points with any reshuffle) and prints the made rate.

**Cutters keep going (Dec 4 2026).** A cutter who caught the pass on the run toward the rim stopped where the ball met him and took
a short jumper or floater: with an open lane, 9 to 17 ft catches ended that way about a third of the time and finished at the rim
under 30%. Three things did it: the "roller or cutter" shot line in `updOffense` shot from wherever he caught it, a drive started from
the catch rolled `pBeat` as if his man were still in front, and the floater check and the mid-play `scan` then stopped him or moved
the ball. Now `cutThrough` (real.ts) looks once in the first 0.25 s after a catch: 6.8 to 18 ft out, running at the rim (over 6 ft/s,
within about 53 degrees), his man beaten and nobody between him and the basket (`laneOpen`; a shot blocker at the rim does not close
it, he contests the finish). Then he takes the last steps as a layup drive that counts as beaten, skips the floater stop and the scan
for 1.5 s, and the finish can still kick it out if the help comes; a help defender who walls him off on the way still
stops him, and then he reads it like any driver. A shut lane is left to the usual reads. The finish counts as in rhythm (no improvised-shot penalty), a rebound is
not a catch, a live call the coach just made wins, and he only goes if the shot clock leaves time to get there. Open-lane catches 9 to 17 ft
with his man beaten now finish at the rim 79% (was 27%) and stop for a jumper or floater 8% (was 39%); shut lanes still pull up, float or move it about 77% (`tests/cutters.js`).
After (3 seeds x 3000): points per possession 1.20 (was 1.17), rim FG% .633, rim share of shots .41 (was .40), every band holds.

## Threes and contests (Dec 4 2026)

Shuyang asked whether players pull up from three too much without weighing the contest, or whether contests hurt too little.
An audit of 9,000 seeded possessions (3 seeds x 3000) said yes to the second and to the spirit of the first:

- **A contest barely changed the make chance.** Threes with the nearest man 2 to 4 ft away at release were *expected* to go in
  more often (.372) than threes with him 4 to 6 ft away (.356). The contest cost on a tight three was only 3.7 points more than on a
  wide open one; NBA tracking puts the gap near 7 to 8 (tight about .31 to .33, wide open about .387).
- **Kick-out catches fired over the closeout.** 62% of all threes came from the "shoot on the catch" line after a kick-out or an
  extra pass (`o.soc` in `updOffense`), which shot anything worth 0.8 points, so the closeout had already landed on 62% of them.
- **Habits outweighed hands.** A shooter's lean toward the three (`tend`, about +0.15 points for everyone plus his shot chart) was
  added in full even with a man in his face.
- **The corner was overpriced.** Only 6.5% of passes went to the corner, but 57% of threes came from there (NBA about 26%): a
  corner three got +8.5 points over an above-the-break one (NBA about +3.3), so wing and top catchers passed up their threes.
- Pull-ups were not the problem: 12.6% of threes (NBA about 28%).

Changes (all V2 only, constants in `E.V2`):

| What | Where | Constant |
| --- | --- | --- |
| A hand at release costs more on a three | shooting.ts jumper branch | `CK` 1.9 (contest cost multiplier, threes only) |
| Base three and corner repriced so the league rates stay NBA-like; wide-open jumpers (twos too) a touch harder | shooting.ts | `B3` 0.12, `COR` 0.05, `OPEN0` -0.04 (all jumpers) |
| The lean toward the three fades as the closeout arrives (none at 2.5 ft, full from 4.5 ft) | passing.ts `tendS`, used by decide, live, catchEV and the kick-out catch | `HABD` 2.5 |
| A kick-out or extra-pass receiver re-reads the closeout as the ball arrives: still open, he shoots; closed out, he goes to `decide` (attack the closeout, swing it, or shoot if it is still his best look) | reads.ts `o.soc` line | `SOC` 1.1 (bar, lower later in the clock) |
| Floaters and short pull-ups a touch better, moving catches a touch worse | shooting.ts | `SB` 0.08, `MOVE` 0.12 |

After (same seeds): contest cost gap (the `cost` term, man 2-4 ft vs 6+ ft) 7.6 points; on expected make rates by the nearest man's distance, tight .361 against wide open .395 (main: .372 against .376, so a contest used to be a wash). Made rates on the few hundred wide-open threes per sweep swing by 2 to 3 points, so judge the gap on these, not on `open3` minus `tight3`. Also, after rebasing on the cutter change (SB raised to 0.08 to hold mid-range share at .21): 3PA share .39 (was .39), 3P% .368, contest cost gap 7.3, pull-ups about 17% of threes, corner share .38,
kick-out threes taken with a man within 4 ft 36% (was 62%), points per possession 1.19. `tests/engine2.js` now checks the contest
gap (`gap3`, .06 to .11) and the corner share (`fcorner`, .20 to .45; NBA .26, the rest is spacing).

The off-screen band (`screenK`) moved from 1.14 to 1.25: with above-the-break threes priced like the NBA's, a pin down that frees a
wing shooter is worth more. Main itself measured 1.153 on 600 trips per cell (the old pass at 1.13 was within noise of the line).
The computer calls these plays at about 0.97 a play, inside the NBA range.

Known gaps: the closest defender sits 3.5 to 4.5 ft from most shooters at release (the closeout stops there), so the NBA's
"tight" (2 to 4 ft) bucket is about half of all threes here against 17% in the NBA; the effective openness (`d1`) already reads that
spacing, so make rates are right, but the bucket shares are not comparable one to one. Corner share is .40 against .26.

## Calibration (tests/engine2.js)

`node tests/engine2.js 3000` plays 3 seeds of 3000 possessions with the switch on and checks each measure against a band
from the NBA numbers in the V2 basketball research. Last run (Dec 3 2026, computer coach reading the measured table): points
per possession 1.191, eFG .548, turnovers .121, ORB .280, FT rate .237, 3PA share .380, 3P% .361, rim FG% .627, mid-range
share .219 (V1 .12), wide-open 3P% .405, release .65 s, three apex 15.1 ft, ORB by distance .344 / .196 / .275, transition
17% of trips at 1.36, off-screen plays called blind 1.05 (V1 1.27).

Known gap: 3PA share is .38 against the NBA's .43. Off-ball screen plays are now priced like the NBA's, so the computer calls
them less (and cuts and pick and rolls more). Next lever: let the computer value pick and roll kick-outs for threes.
It also checks that turning the switch on and off again leaves the V1 playbook, looks and table as they were.

`node tests/matrix2.js [games] [plays]` measures every play against all eleven looks with the switch on; its rows are
`TABLE2` in `src/coach/v2.ts`, which the computer coach uses to choose.

All tuning constants are in `E.V2`, defined by topic with their meaning and units in `src/engine/tuning.ts`.

## For the art layer

With the switch on, a shot flight in the recording is engine-made (`derived: false`): `z0`, `apex`, `shot.entry`,
`shot.result` come from the engine, and `shot.gather` is when the shooting motion began. The shooter's `shoot` action runs
from the gather (phase 0) through the release (phase 0.55) to the landing, so the body and the ball line up.

## Passes past bodies (Dec 4 2026)

`passRoute` (passing.ts) picks how each V2 pass travels and puts it on the flight (`style`, and for a lob `pz0`, `pz1`, `pap`): a
body in its line (`laneBody`, judged now and where everyone will be as it arrives) means a lob over a man in the middle of the
lane, fronting the catcher or between the ball and a rim catch, an overhead over the passer's own man, or a bounce under him on a
short pass. A lob is released and caught over the head and timed as real flight under 32.2 ft/s². An open lane takes a chest pass.
A man glued in the line, right on the passer or the catcher, adds `E.V2.BODY` to `passRisk` (nothing gets past him), and if the
pass is picked off he is the one who gets it. The recorder takes the route as the flight kind and caps every derived pass arc
to real gravity; the court raises the hands for passes and catches over the head (`Body.hi`, `Body.hic`). A dunk is put down
through the rim and never rises. The inbound catcher's man plays goal side (the inbound cannot be stolen), and the catcher's man
steps round the line of a pass in the air to his man. Measured with tests/courtmotion.js at 320 trips: V2 balls through a body
went from 1.21 frames a trip to 0.24. What is left is very short passes in a crowd, where the drawn hands reach a man in contact.

## Bookkeeping

Every name the V2 engine adds to `E`, `C` or `Sim.prototype` is listed in `E.V2_API`; `tests/lib/fingerprint.js` skips them
when it compares shapes with Classic. Add a new name there or `tests/classic.js` fails.

## Safety net for the engine restructure (Dec 4 2026)

The engine is being reorganized into rules by topic (plan: thread "Restructure engine into rules-based AI"). Three tools guard it:

- `node tests/v2print.js` (in `npm test`): the V2 fingerprint. 2000 seeded trips and 20 whole live 4th quarters (fast breaks,
  timeouts cut and resumed, late fouls, free throws), every engine step hashed at full precision with the count of random draws.
  A pure restructure (moving code, renaming, splitting files) must match it exactly. `--dump <case>` prints one case step by step
  so two checkouts can be diffed; `--save` re-saves it, only in a PR that means to change play (say so in the PR).
- `node tests/equiv.js` (in `npm test -- --all`): statistical equivalence. 2000 possessions on each of the 9 band seeds, each
  measure compared seed by seed with the saved baseline; it fails only on a shift that is both clear (paired t over 3.5) and bigger
  than the measure's tolerance. For changes that move single trips but should not move the game. Save the baseline on the commit
  you compare against (`--save`).
- `node tests/trace.js`: the decision trace (`tests/lib/trace.js` watches the engine's decision moments from outside and changes
  nothing). It lists every commit by the chain of moments that led to it, and the measured value of waiting: what a half-court
  trip with the ball in hand went on to score at each shot clock. First run (3000 trips): about 1.18 from 24 to 14 s and about
  1.03 to 1.05 from 14 to 7 s, close to `decide`'s clock bars (1.24, 1.07, 0.99).

## Where the engine lives, by topic (Dec 4 2026)

The engine files were split by topic, code unchanged (the V2 fingerprint and Classic V1 both match frame for frame). Older notes in
this file name the old files; this is where each part went.

| Topic | File | Was in |
| --- | --- | --- |
| Contesting: hand at release, closeout projection, pump fake | `src/engine/ai/contest.ts` | real.ts |
| Shot value: openness and make chance (`shotInfo`), shooting motion, fouls by zone, habits (`tend`), a catch's value (`catchEV`) | `src/engine/ai/shots.ts` | shooting.ts, real.ts, passing.ts |
| Passing vision: IQ, vision and passing skill, `sees`, `passRisk`, `passOpt`, `laneBody`, `passRoute`, `pass` | `src/engine/ai/vision.ts` | reading.ts, passing.ts |
| Decisions: `decide`, `live`, `scan`, `swing`, `extraPass`, `drawnRead`, `kickOut`, `floater`, `cutThrough`, `tryOptions`, `forceDrawn` | `src/engine/ai/decide.ts` | reading.ts, reads.ts, real.ts, passing.ts |
| Running a drawn play: steps, handoffs, lead passes, inbound, `updOffense` | `src/engine/ai/plays.ts` | reads.ts |
| Explaining a pass-up (`whyNot`, `commitWhy`) | `src/engine/ai/explain.ts` | reads.ts |
| Knowledge: pointers, plays seen, scouted families | `src/engine/ai/knowledge.ts` | sim.ts, shooting.ts, reads.ts |
| Ball handling: `pBeat`, `laneOpen`, `driveEV`, `startDrive` | `src/engine/ai/handle.ts` | driving.ts |
| Off the ball: spacing, cuts, gap cuts, ghost screens, `styleAction` | `src/engine/ai/offball.ts` | offense.ts, real.ts |
| Transition (live 4th only) | `src/engine/ai/transition.ts` | real.ts, reads.ts |
| Defense and screens | `src/engine/ai/defense.ts` | defense.ts |
| Ball flight, rim, rebound landing | `src/engine/physics/flight.ts` | real.ts, passing.ts |
| What a shot, rebound, turnover or foul does to the trip | `src/engine/physics/outcome.ts` | shooting.ts |

Unchanged: `core.ts`, `sim.ts` (the Sim and the start of a trip), `movement.ts`, `freethrows.ts`, `calls.ts`, `frame.ts`, `api.ts`
(now also `E.V2_API`).

## Passing vision as rules (Dec 4 2026, restructure wave 2, first PR)

`src/engine/ai/vision.ts` now judges every defender in the line of a pass, not only the squarest one (`laneBodies`, one entry a
defender; `laneBody` is the squarest of them):

- **Risk.** Each glued body (right on the passer or the catcher) adds its own `E.V2.BODY` term and the pass takes the largest, so a
  man stepping into the middle of the lane can never hide the one fronting the catcher. Before, the squarest body stood in for all
  of them, and 4.5% of the time a defender stepping into the line made the pass look safer (tests/props.js property 4, now a gate).
  `E.V2.BODY` went from 0.25 to 0.12: a pass now meets every glued man, so each counts for less; this is the one knob the PR uses.
- **Route.** One rule for every body: a man in the middle of the lane or fronting the catcher is thrown over (a lob, 12+ ft); near the
  rim any body in the line means a lob from 15+ ft; the passer's own man alone means an overhead or a bounce. The tallest body sets
  the lob's height. Before, a fronted big at the rim got a line drive 26% of the time (12-14 ft entries, and entries where the
  passer's own man was squarer than the fronter); now 7% (tests/scenarios.js 11b, now a gate with 11).
- **Recorder.** A pass caught and thrown on in the same engine step is recorded as a catch and a throw by the catcher. Before, the
  next flight was drawn from the old passer's hands, an 18 ft jump (courtmotion seed 345).

Measured on the 9 band seeds (tests/equiv.js, 2000 possessions a seed) against main before the change: every measure within its
tolerance (points per possession 1.172 to 1.177, rim FG .624 to .624, 3P% .358 to .378, ORB% .284 to .267). Fingerprint and
equivalence baselines re-saved. Left over: a pointer man (`jumper`) who leaves his catcher to stand in the lane stops counting
as a jumper (rare, property 4 allows 0.05%).

## Contest rules: a closer man never makes a shot easier (Dec 4 2026)

The edge-case bank found that moving the nearest defender 1.5 ft closer raised the make chance in 6.1% of moments, and the shot's
value (with free throws) in 7.0%. Three causes, each replaced by one general rule (V2 only; Classic V1 is unchanged):

| Cause | Rule now | Where |
| --- | --- | --- |
| The closeout projection let a man already inside his closeout stop step back out to it before the release (also why a quicker release looked more contested) | Nobody backs off a rising shooter: the distance that counts is the closest he comes on his route to his spot, never closer than the ground he can cover in time allows | `projDist`, `ai/contest.ts` |
| The wide-open cost (`OPEN0`, 4 points) faded faster than the hand's cost grew, and skill and Deadeye discounted it | Wide open is a floor: a jumper pays the larger of the open cost and the hand. Skill and Deadeye discount only the hand | `jumperCost`, `ai/contest.ts` |
| Flat badge bonuses switched on at a distance (Mismatch under 5 ft, Giant Slayer and Post spin under 4 ft, strength under 3.2 ft, Limitless and Physical under 3.6 ft), and Challenger and Ace followed whichever man had the most pressure | Each man's contest is priced on its own with his badges and the shooter's counters against him (shares of that man's cost, `E.V2.CTR`); the shot pays the most expensive. Counters on one jumper contest stack the usual way there and stay out of the shot's other badge pile. A floor pressure (denier, known action, switch, must-have three) is priced with the shooter's best counter, so it only adds | `jumperCost`, `rimCounters` |

Free throws on a jumper now come with the hand (`jumperContact`): none on a look no tighter than open, the zone's full rate
(`FOUL_MID`, `FOUL_THREE`, `FOUL_SHORT`) from pressure `FT_P` (about 2.5 ft). The rate never rises faster than the contest takes
points away, so contact never makes a closer man worth having (a floater, hurt least by a hand, ramps slowest). The rim keeps its
contact model.

**A man the lob went over is behind the catcher** for `OVER_T` (0.6 s) after the catch: he counts like a man on the wrong side, so
he cannot block the finish, but he still fouls it from behind (rim free throws use his contact as before). After passing vision made
lobs over fronters common, 1,745 of about 6,000 rim tries per sweep came off one, with the fronter still scored as a full contest.

Calibration after merging passing vision (#63): `CK` 1.7 to 1.74 holds the contest gap (gap3 .063, about the 7.6 points of the
cost term), and `B3` .12 to .125 holds corner share and 3PA share with mid-range share above its floor.

`tests/props.js` checks 1 (make chance), 1b (shot value, 1% allowed) and 2 (a better shooter) now fail the build: 0 of 9,433,
0.1% and 0 of 12,766 moments. On the 9 band seeds (2,000 trips each, against main at ead5b0c): rim FG% .624 to .669 (the moved
measure in `tests/equiv.js`), rim share .398 to about .41, 3PA share .383 to .388, 3P% .378 to .368, free throws per FGA .245 to
.238, mid-range share .219 to .208, corner share .427 to .439, points per possession 1.177 to 1.204. Every engine2 band holds on
the 9-seed average and on `tests/engine2.js`'s own seeds.

## The objective and the value of waiting (Dec 4 2026)

`src/engine/ai/objective.ts` holds two rules that decisions share instead of their own bars and vetoes.

**The value of waiting (W).** When the man with the ball weighs his options in `decide` and passes them all up, the trip goes on.
W is what those trips went on to score, by shot clock, measured from seeded V2 play and kept in `E.WAIT.TABLE`. In V2 `decide`
acts when its best believed option clears W + `E.WAIT.K` (0.2), instead of the hand-set clock bars 1.24 / 1.07 / 0.99 / 0.88
(Classic V1, frozen in `src/engine-v1`, keeps those). K is the one knob: believed values carry habits, the coach's shot call and a read error, and he acts on the best
of several noisy looks, so a believed number runs above what the look really yields. The pace call and the stale-trip term
(drives, failed tries, passes) are unchanged.

| Shot clock | Old bar | W measured | New bar (W + 0.2) |
| --- | --- | --- | --- |
| 19.5 to 14.5 s | 1.24 | 1.05 | 1.25 |
| 13 s | 1.24 | 0.91 | 1.11 |
| 11 s | 1.07 | 0.64 | 0.84 |
| 8.5 s | 0.99 | 0.46 | 0.66 |
| 4 to 5.5 s | 0.88 | 0.40 to 0.42 | 0.60 to 0.62 |

What it showed: early in the clock the old bar was W + 0.19, but late it was W + 0.4 or more, so a player with 8 s left passed
up looks worth much more than what the trip went on to give (pass-ups from 10 to 7 s went on to score about 0.45 to 0.65 a trip,
while acting at the same clock scored about 1.0). With one offset across the clock the early bar stays where it was (1.25 against 1.24) and he acts sooner late in the clock.
Choosing K: on the 9 seeds after the passing-vision and contest PRs (62, 63), K 0.2, 0.3 and 0.35 all play like main on every
`tests/equiv.js` measure; 0.2 is closest (points 1.204 to 1.204, turnovers 0.138 to 0.140, trips 0.08 s shorter). Rim FG% drops about
0.014 at every K (0.669 to 0.655, inside the noise and well inside the .62 floor). V2 bands on the three seed groups: all hold on
99/7/123 and 11/22/33; corner share of threes reads .453 on 41/52/63 against its .45 ceiling (9-seed average .438, main .433), so
corner share and the .20 mid-range floor (.215 here) are the bands to watch.

The table was measured three times (the bar changes who passes up what), with the second round averaged in, and it matches play
in every clock band. `tests/wait.js` (in `npm test -- --all`) re-measures it on the 9 seeds and fails when the table drifts from
play by more than the noise, or when less clock would be worth more. Re-measure after any change that moves decisions: run
`node tests/wait.js 4000`, put the measured numbers in the table, run it again and average the two rounds.

Not in W, on purpose: the measured value does not fall after drives or failed tries at the same clock (it rises a little: trips
still alive after a drive are the better ones), so the stale-trip term is patience, not the value of waiting. It stays as it was
for the decision chooser to name. Offense quality moves W by about 0.06 between the weakest and strongest third of teams; one
league table for now.

**The late-game objective.** On the last trip of a game (the coach marks it, `o.need3`) points are worth what they do to the
result: win 1, tie 0.5, lose 0. A shot that cannot change the result is no option, and when nothing reaches a tie the trip plays
for the most points. `need3Now()` is now read off that rule (down three or more: only a three) and replays the old behavior exactly;
`must2Now()` and the coach's must3 stay orders.

## The catch rule (Dec 4 2026, decision chooser, first PR)

Three moments used to judge a catch with their own hand-set bars. Now they share one rule, `catchShot` in `src/engine/ai/decide.ts`:

| Moment | Old bar | Now |
| --- | --- | --- |
| A catch inside a step (`live`) | 1.12, plus 0.12 early in the clock, plus 0.08 for a poor reader, at the rim 1.02; checked again every 0.12 s | one look per catch |
| The man the kick-out found (`o.soc`) | 1.1 for a three (less late), a flat 0.8 for anything else | the same rule |
| A catch at the end of a step (`o.caught`) | 1.02 at the rim, 1.1 outside (no read error) | the same rule |

The rule asks whether the shot is worth more than the rest of the trip. On one side is what he believes the shot is worth. That is his make chance, plus half his shot habits, a read error and the catch rhythm. Away from the rim it also counts the coach's shot call, the floater habit for a short shot, and the cost of a hand in his face early in the clock. On the other side is `waitNow`: the measured value of waiting plus the coach's pace and the stale-trip term. That is the same bar `decide` uses.

The one knob is `E.V2.RHY` (0.1), what a fresh catch's rhythm is worth. It fades to nothing over `E.V2.RHY_T` (1.1 s). Lowering the bar this way does the same as lowering the 0.2 offset for catches, since a single look has none of the best-of-many optimism that offset corrects. Driving floaters and short catches now share one floater habit (`floatHab`).

What the measurements showed, on 6 seeds with 2,500 trips each:
- Passing up a short catch off a kick-out went on to score 1.12 a trip, against 1.00 for taking it. The old flat 0.8 bar was taking a worse shot.
- Taking an early catch-and-shoot three scored 1.35, against 1.33 for passing it up. That is about even, so the old early bar of 1.24 or more was stricter than points ask for.
- Checking the old catch every 0.12 s let the read error decide: the best of many noisy looks always comes up high eventually. One look per catch removes that.
- A catch at the rim is worth much more than its make chance says: those trips scored 1.88, against a believed 1.31, because of fouls and putbacks. Without the rhythm, rim catches passed up turned into dump-offs into a fronting defender, which edge case 11b counts.

Bands on the 9 seeds (`tests/engine2.js` on each seed group, averaged), all inside, and every group inside on its own:

| Measure | Before | After |
| --- | --- | --- |
| Three-point attempt share | .384 | .439 (NBA .43) |
| Corner share of threes | .438 (.453 on 41/52/63, over its .45 ceiling) | .360 |
| Three-point % | .374 | .363 |
| Points per possession | 1.204 | 1.187 |
| Mid-range share | .214 | .203 (floor .20) |
| Free throws per FGA | .235 | .207 (floor .20) |
| At the rim FG% | .655 | .651 |

The value of waiting still matches play (`tests/wait.js`). In finer bins with 4,000 trips a seed it matches the table within noise down to 7 s.

`tests/wait.js` used to report a spread of 0 when every pass-up in a band scored 0. That happens for the last band (7 to 3.6 s), which has about 30 pass-ups. A band with under 50 pass-ups now uses the spread of all pass-ups, which is the defense thread's fix, taken as it is.

**A contest bug the new shot mix exposed (property 1).** At the rim, the finisher's counters only priced the first man's share of the contest (`rimCounters`). Those are his strength, a size or height mismatch, and the wall and ace badges. The help's share got none of them. So moving a help defender closer could make him the "first man" and swap which share got priced, which raised the make chance (.541 to .562 in the example the gate caught). Both shares are now priced, each against its own man, so who counts as first no longer changes what the contact costs. Rim FG% held (.651).

`tests/pullups.js` now takes its IQ forcing check from the defense thread's version. That version compares each reader's chance to force a contested drawn shot, found by replaying the roll. The old version counted the rolls, and the best readers get about 5 a sweep.

Bands to watch next: mid-range share (.203) and free throws per FGA (.207). Both are close to their floors.

## The shot read: players judge a shot like players (Dec 4 2026, decision chooser)

Shuyang asked for shooting decisions that are not based on how many points a shot is worth. A player reads the contest, his own ability, his traits, his shot preferences and his IQ, and whether he is moving or set. Before this change every shooting moment compared the shot's expected points with a bar, so a contested three (about 1.0 point) looked as good as an open floater, and players took threes into a hand.

Now every half-court shooting moment asks one question, `wantsShot(H, si, how)` in `src/engine/ai/decide.ts`: is this my shot, now? The moments are the main read in `decide`, the catch, the live pull-up, the pull-up three off a ball screen, the floater at the help wall and the stop after a failed kick-out, the coach's drawn shot, the end-of-step shot, the poor reader who forgets the play, and the layup at the end of a drive. The read (`shotRead`) is built from:

| Cue | What it is |
| --- | --- |
| His make chance with nobody on him | Rating at the spot, range, corner, zone in front of him (from `shotInfo`) |
| The contest he sees | What the hand takes off that, with the closeout read ahead and his counters and badges in it, weighed `E.V2.READ.A` (4) times. A poor reader sees half of it (`SEE0`), a smart one all of it. Contact in the paint he can draw a whistle from does not put him off (`FOUL`) |
| What he likes | Shot diet (`tendS`), the coach's shot call, pull-up or floater habit on the move, catch rhythm, the low-IQ hero streak, the play's leash |
| A read error | `readNoise` by IQ, held for `READ.T` (0.8 s) per catch, so looking again does not make a contested shot look better |

He shoots when the read clears what a shot of this kind must feel like (`READ.N`: rim .50, short .46, long two .45, three .23 after the contest weight; an open three feels fine, a contested one does not) plus his bar for the moment (`shotBar`: +0.04 with the whole clock, -0.08 late, moved by the coach's pace and a stale trip). With 3.6 s or less the old points comparison still picks the best shot or pass. Passes, drives and post-ups are still judged by what they get the team, and transition reads (live 4th) are unchanged.

Before and after on the 9 band seeds (2,000 trips each):

| Measure | Main | Shot read |
| --- | --- | --- |
| Threes with the closest man under 4 ft (effective) | .526 of threes | .421 |
| Tightly contested threes per trip | .201 | .152 |
| Three-point attempt share | .418 | .391 |
| Points per possession | 1.209 | 1.202 |
| Mid-range share (short + long) | .209 | .240 |
| Free throws per FGA | .217 | .232 |
| Turnovers per possession | .135 | .124 |

The three-point attempt share band is now .36 to .41, under the NBA's .42 (Shuyang asked for fewer threes than the league). Every band in `tests/engine2.js` holds on all three seed groups at 10,000 trips a seed. The tight-minus-open contest cost of threes (`gap3`) sits at .061 to .063 against its .06 floor: players now pass on the worst contests, so the tight threes that do go up are the ones the hand bothers least.

Traps found tuning it: the whistle read on jumpers made long twos into contact look free (long twos drawing free throws went over .09); applied to the paint only. A long-two norm of .50 cut long twos to 0.5% of shots, which left the ORB% on long misses to noise; .45 brings them back to about 1.5%.

## Passing reads: what the passer sees of a teammate (Dec 4 2026, decision chooser 7c)

The same principle as the shot read, for the moments a man leaves the play or moves the ball on. These are the look around mid-play (`scan`), the swing to a man wide open a pass away (`swing`), the extra pass (`extraPass`), reading the drawn pass (`drawnRead`) and the play's ordered options (`tryOptions`). They used to compare each teammate's catch in expected points with hand-set point bars (`E.BREAK` 1.18, `E.SWING` 1.08, `E.XPASS` 0.15, `E.CONT` 1.1, 0.9).

Now the passer reads a teammate the way the teammate reads his own shot (`mateRead` in `src/engine/ai/decide.ts`). That read is the man's make chance where the ball will meet him, less the hand that will be on him when it arrives, and his shot diet. The contest is seen through the passer's eyes: a poor reader thinks a closing man is not there. A help defender waiting at the rim for a roller or cutter counts against the catch. A body on a roller counts fully, because nobody throws to a covered man hoping for a foul. `passOpt` takes off the lane risk the passer believes and adds his read error. A post feed keeps its mismatch read, scaled into the same units (`READ.POST`).

The bars are the shot read's: a man is worth leaving the play for when his read clears the trip's bar (`shotBar`) by `READ.M` (0.06). The old IQ, leash and doubled terms carry over, scaled by `READ.K` (0.4, points to read units). The swing and the extra pass need a man clearly better than the holder's own read (`READ.XP`, 0.06). The new passes found more shooters, so the three norm moved from .23 to .27, and the contest weight `READ.A` from 4 to 3.5. At 4, the tight-minus-open contest cost of threes (`gap3`) fell to .059 on seeds 11/22/33, under its .06 floor, because players skip the worst contests.

On the 9 band seeds (2,000 trips each), against main:

| Measure | Main | Passing reads |
| --- | --- | --- |
| Three-point attempt share | .391 | .390 |
| Tight threes (share of threes) | .421 | .444 (.526 before the shot read) |
| Points per possession | 1.202 | 1.203 |
| Mid-range share | .240 | .252 |

Every `tests/engine2.js` band holds on all three seed groups at 6,000 trips a seed.

Trap: with the shot read's whistle rule in the passer's read, passers threw to rollers with a body on them, and mid-range share went to .29.

Court motion: the 80-trip court motion check found 13 hand pops against 11 allowed. Main already sat at 10, and the different trips tipped it over. At a full sprint, the arm swing follows a stepping foot fast enough to jump just over 0.85 ft in a frame. The sprint swing is a little narrower now (`src/court/rig.ts`, 0.6 + 0.75 × speed instead of 0.6 + speed). Hand pops went from 39 to 24 on 320 trips.
