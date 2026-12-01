# Sideline gameplay design: the realism and playability overhaul

Written Nov 30, 2026. This covers why each engine, AI and feature decision was made, what it was checked against, and what is still wrong. Every number marked "measured" comes from the headless tests in `tests/`. Every number marked "real" comes from the sources at the end.

## Verdict

The engine was fun but did not play like basketball. Before this pass, nobody shot from mid-range (1% of shots, the real figure is about 30%). Layups went in 58% of the time (real: 66%). There were no and-ones, no three-shot fouls and almost no pull-up threes. The computer defense picked full-court Pressure on 44% of possessions. Nothing in the game told a coach why a possession worked.

After this pass:

- 12 of 13 league measures sit inside their real-world bands. The remaining one, the share of shots that are threes, is still too low.
- The computer defense scouts your tendencies and adapts.
- The last possession of a close game is a real coaching decision.
- Every result shows what the shot was worth, and the final screen splits your score into the quality of your calls and the luck of the shooting.

The core loop is unchanged: one call per possession, five players a side, a 10 minute game.

## Constraints this pass respected

These come from the project brief and decided what was in scope.

| Rule | What it ruled out |
|---|---|
| A relaxed mobile strategy game, not 2K | New ratings, more sliders, real-time joystick control |
| One call per possession | Mid-possession coaching taps as a required part of play |
| Cut anything the player only guesses at | Hidden systems the player cannot see or learn, such as fatigue with no bench |
| Plain JavaScript, no build step | Porting to Unity or Godot, or adding a physics library such as Rapier or Jolt |

## Architecture: already Intent, Action, Physics

The `eozgit/footballsim` reference splits a match engine into decisions (intent), the moves that carry them out (action), and movement and ball flight (physics). Sideline already has that split, so it was kept rather than rebuilt:

| Layer | Sideline code |
|---|---|
| Intent | `coach.js`: the coach's call becomes an offense plan and a defense plan (`C.offPlan`, `C.defPlan`) |
| Action | `engine.js`: plays run as beats (`startBeat`, `runBeats`); players read the floor (`decide`, `tryOptions`) |
| Physics | `engine.js`: `move` (acceleration, inertia, screens as bodies, collisions) and `updBall` (passes, shot arcs, rebounds) |

A rigid-body engine would not help. Sideline's movement is already deterministic and seeded (friend games depend on it), and the hard parts of basketball here are decisions and probabilities, not collisions. `tests/determinism.js` now guards this: the same seed gives the same possession frame for frame, free throw sequences included.

## Research: the numbers the engine is held to

| Measure | Real NBA | Source |
|---|---|---|
| Points per 100 possessions | about 111 (2026-27, early season) | Basketball-Reference league averages, derived |
| Effective FG% | .536 | Basketball-Reference |
| Turnovers per possession | about 13% | Basketball-Reference, derived |
| Offensive rebound % | about 27% (rising five straight seasons) | Basketball-Reference, Opta Analyst |
| Free throws per field goal attempt | .275 (fouls are up this season) | Basketball-Reference |
| Three-point attempts per shot | .43 | Basketball-Reference |
| Three-point % | .352 to .365 | Basketball-Reference, Cleaning the Glass |
| At the rim: share, FG% | 31%, 66% | Cleaning the Glass |
| Short mid-range: share, FG% | 23%, 44% | Cleaning the Glass |
| Long mid-range: share, FG% | 8%, 42% | Cleaning the Glass |
| Corner three vs other threes | 38.9% vs 35.6% | Cleaning the Glass |
| Free throw % | .778 | Basketball-Reference |
| Where misses land | longer shots carom longer, but about 80% land within 8 ft; 56% of missed corner threes go weak side; long rebounds (about 20%) stay strong side | Goldsberry, SportVU (Grantland, 2014) |
| Points per play type | cuts 1.25, transition 1.10, roll man 1.04, spot-up 1.00, off screen 0.94, handoff 0.92, post-up 0.89, isolation 0.88, PnR ball handler 0.85 | Synergy via Nylon Calculus (2017) |
| Up 3, last possession: foul or defend | about even: 92.0% wins fouling, 91.7% defending | TSN (Kram, 2026), 524 NBA games |
| Intentionally missed free throw, offensive rebound | 10.5% in general, 42% of 38 tries when trailing by 2 or 3 late | TSN (Kram, 2026) |
| Threes by teams trailing late | 18.9% made | TSN (Kram, 2026) |

The player pool is about 70 of the best players in the league, so Sideline should run a little hotter than the league average. The test bands allow for that.

## Decisions

Each decision gives the basketball reason, what the game now does, and why it fits this game.

### 1. Shot model: contests, pull-ups and corners behave like the real numbers

- **Basketball.** A hand up costs a shooter a few points. A body in his chest costs a lot. Pull-up threes go in about four points less often than catch-and-shoot threes. Corner threes are shorter and go in more.
- **Sideline now.** The contest penalty grows smoothly from nothing at 6 ft to about 12 points at arm's length. Floaters are only 60% as affected, because they go up over the hand. Pull-ups cost 3.5 points on threes and 1.5 on twos. Corner threes get a bonus of 2 points. The base rates are calibrated constants in `E` (`RIM0`, `SHORT0`, `MID0`, `THREE0`, `CORNER`, `CONTEST`).
- **Why here.** The coach's whole job in Sideline is creating space. If space barely changes the result, drawing a play is pointless. Measured: a wide-open three is now worth about 7 points more than a tight one for the same shooter. Players should see that on every result card.

### 2. A mid-range game, and why scorers take those shots

- **Basketball.** Scorers take the pull-up that drop coverage gives them, even when a three or a layup would be worth slightly more on paper. Elite pull-up shooters make about half of them.
- **Sideline now.** In `decide`, a scorer with a good mid-range rating gets a habit bonus (`E.PULLUP`, plus 0.6 points per rating point above 75) toward the pull-up he is given. The slope of mid-range rating to FG% is steeper, so a 95 shooter makes about 52% of them.
- **Why here.** This makes drop coverage a real trade-off, as in the NBA. It protects the rim and gives up the pull-up, so who your opponent's ball handler is decides whether drop is a good call. Measured: mid-range went from 1% to 17% of shots, at 37% to 42% FG.

### 3. Shooters pull up when you go under the screen

- **Basketball.** Going under a ball screen against a shooter is the classic mistake ("you can't go under on Curry").
- **Sideline now.** Within about a second of a ball screen, a ball handler rated 78 or better from three checks the space his man gave him. If it is a good look, he pulls up. Defenders already fight over screens against shooters rated 82 or better, and go under against everyone else.
- **Why here.** It gives the matchup sheet teeth. Your guard's shooting rating now decides how the other coach must defend your pick and roll.

### 4. Fouls: and-ones, three-shot fouls, real free throw shooting

- **Basketball.** Contact at the rim is the most common shooting foul, and some of those shots still go in. Closeouts that land on a shooter give three free throws. Free throw shooting varies a lot between players.
- **Sideline now.** Fouls at the rim are likelier the closer the contest. A fouled shot can still go in (and-one, `E.AND1`). Closeouts can foul a jump shooter, which gives three shots on a three. Free throw % now blends this season's real FT% (60%) with the shooting rating (40%), because a season this young has small samples (Curry's .987 in 10 games is clamped to .93).
- **Why here.** Strong finishers drawing contact is a real reason to attack a weak rim protector. Measured: 0.27 free throws per shot (real .275), and-ones on about 3% of possessions.

### 5. Rebounds come off like real ones

- **Basketball.** See the SportVU numbers above.
- **Sideline now.** The miss distance grows with shot distance, from about 3.5 ft on layups to about 6 ft on threes. Misses from the side go weak side 56% of the time. About a quarter of missed threes and one in seven missed twos are long rebounds that stay strong side. Blocked shots fall short.
- **Why here.** Crashing the glass and leaking out are already choices in the engine. Where the ball lands is what makes those choices matter. Measured: 25% offensive rebounds (real 27%).

### 6. The help defense walls off drives

- **Basketball.** Most drives that beat the first defender still end in a kick-out, because a second defender steps into the lane.
- **Sideline now.** When a driver beats his man, the nearest help defender in the lane can wall him off. The chance rises with defensive IQ and size, and is higher in a zone. Then the driver has to stop, and his man trails. Help defenders also contest rim shots harder (`E.RIMC`, with the help factor raised from 0.85 to 1.0).
- **Why here.** It makes spacing and shooters matter for the drive game too.

### 7. The computer defense scouts you

- **Basketball.** A coach adjusts to what the other team keeps running.
- **Sideline before.** The computer defense mostly reacted to its own last call, and picked Pressure on 44% of possessions.
- **Sideline now (`C.aiDef`).**
  - It keeps a scouting report: a prior from your roster (a great ball handler means pick and roll, shooters mean screens, a strong big means post-ups) updated by what you have actually run. Hard weights recent possessions more.
  - It values each of its eight looks against that report using the measured play-versus-look table.
  - It picks by softmax, so the best look most often and a close second sometimes. A human cannot simply read it.
  - Man is home. Zones and Pressure are change-ups, as in the NBA, where zones are a few percent of possessions.
  - Hard puts its best defender on whoever has been scoring (`C.bestMatch` with points weighting).
- **Why here.** The brief listed "Normal computer defense is no better than plain man" as a known weakness. A defense that learns your habits is what makes rotating your calls a skill.

### 8. The last possession is a real decision

- **Basketball.** Up 3 with the last possession, coaches argue about fouling. The data says it is about even. Down 3, everyone knows a three is coming, and late threes go in less than 19% of the time.
- **Sideline now.**
  - **Defense, up 2 or 3 on the final possession:** Straight, No threes, or Foul (up 3 only).
    - No threes switches everything and stays tight to shooters.
    - Foul sends him to the line before he can shoot. The real risks are modeled: about 5% three-shot fouls (more against great shooters and late closeouts), and the second free throw missed on purpose, with the offense crashing four men.
  - **Offense, down 3 or more on the final possession:** a "Need a three" call. Nobody takes a two, and players relocate behind the arc. The defense knows it is coming, so every three is closely contested and a little rushed.
- **Measured (`tests/lategame.js`, 1,500 trials each).** Up 3, the defense wins 94% fouling and 92% playing No threes. Down 3, the offense shoots a three 71% of the time with plain defense.
- **Why here.** It is the most argued-about moment in basketball, it needs no new systems, and it only appears when it matters. The computer uses it too: Hard fouls up 3 against teams with a great shooter.

### 9. Telling the coach why

- **Each result card** now says what the shot was worth ("at the rim · worth 1.3 pts"). It also names and-ones, three-shot fouls and intentional fouls in plain words.
- **The final screen** has a Coach's report:
  - your points per trip, and what your looks were worth (shot quality, from your calls);
  - how far the shooting ran above or below that (shot making, mostly luck);
  - the same split for your defense;
  - your best call and your best defensive look.
- **Why here.** "No guessing" is a core rule of this game. A coach who lost on bad luck should learn that his calls were good, and the reverse. This is the telemetry idea from the brief's sim-balance list, aimed at the player rather than the developer.

## What was considered and left out

| Idea | Why not now |
|---|---|
| Fatigue and substitutions | A game is 10 to 20 possessions, about 4 to 8 real minutes, where fatigue barely moves. It would need a bench, which changes the auction and the five-player identity. Fatigue without a bench is a hidden penalty the player can only guess at. **This is the person's call to make, so I did not make it.** |
| Game clock, bonus and team fouls | Sideline counts possessions, not minutes. Team fouls never reach the bonus in 10 possessions. |
| Timeouts and after-timeout plays | Every possession already starts with a fresh call, which is what a timeout buys. Studies of after-timeout plays find little or no efficiency edge. |
| Real-time quick-calls during the replay | The engine supports them (`Sim.call`), but required mid-play tapping breaks one call per possession and makes friend games hard to sync. |
| Unity, Godot or a physics library | No gain for this game (see Architecture), and it would break the no-build, no-dependency stack. |
| Real play-by-play data (pbpstats, `nba_data`) | League-average zone, contest and play-type numbers were enough to calibrate a 70-player pool. Lineup synergy models need hundreds of games per lineup. |

## Still wrong (measured, not fixed)

| Problem | Measured | Real | Note |
|---|---|---|---|
| Too few threes | 28% of shots | 43% | The computer offense favors pick and roll and drive plays, which end at the rim, because the measured table rates them highest. Rim attempts are 52% of shots against a real 31%. Review pass 1 added help rotations: a rim catch is worth less when a help defender sits within 9 feet of the rim. That moved rim share from 57% to 52% and threes from 25% to 28%. Kick-out reads off the help are the next fix. It is a watch item in `tests/balance.js`, not a gate. |
| Possessions are short | about 7 seconds of game time | about 14 | This is partly deliberate: a shorter replay is a faster 10 minute game. |
| Zones are strong on average | about 0.06 points per trip better than man on average | NBA zones are about average | Each zone has a play that beats it, and the table and AI know that. A human who never adjusts will find zones strong. |
| Not checked on a phone | | | All screenshots come from headless Chromium at 390 by 800. |

## How to check all of this

Run these from the repo root:

| Command | What it checks |
|---|---|
| `node tests/balance.js 4000` | League numbers against the bands above. Exits 1 if a gated number is out. |
| `node tests/lategame.js` | Foul up 3 vs No threes stay close. "Need a three" produces threes. |
| `node tests/determinism.js` | Same seed, same possession, frame for frame |
| `node tests/lvltest.js 60` | How clearable each challenge level is with the best and the median play |
| `node tests/matrix.js 150`, then `python3 tests/settable.py` | Re-measures the play-versus-look table the computer coach uses. Rerun it after any engine change. |
| `python3 -m http.server 8765`, then `node tests/browser.js` | Plays every level, two full games and the late-game spots in headless Chromium. Fails on any page error and saves screenshots. |

## Sources

- Basketball-Reference, 2026-27 league averages: https://www.basketball-reference.com/leagues/NBA_2027.html
- Cleaning the Glass, league shot profile: https://cleaningtheglass.com/stats/league/shots
- Kirk Goldsberry, "How rebounds work", Grantland (2014): https://grantland.com/features/how-rebounds-work/
- Northwestern Sports Analytics, "Do longer shot attempts mean longer rebounds?" (2018): https://sites.northwestern.edu/nusportsanalytics/2018/02/28/do-longer-shot-attempts-mean-longer-rebounds
- Opta Analyst, offensive rebounding in 2025-26: https://theanalyst.com/articles/offensive-rebounding-increase-nba-2025-2026
- Nylon Calculus, Synergy play type data (2017): https://fansided.com/2017/09/08/nylon-calculus-understanding-synergy-play-type-data/
- Zach Kram, "Is foul up 3 a game-winning strategy?", TSN (2026): https://www.tsn.ca/nba/article/is-foul-up-3-a-game-winning-strategy-or-clutch-time-saboteur-n1-48582233/
- Zapata-Hall, "College basketball: an in-depth study of the foul up 3 dilemma" (2024): https://arxiv.org/pdf/2402.13289
