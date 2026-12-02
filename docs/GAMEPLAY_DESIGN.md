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

- **Basketball.** Down 3 with the last ball, everyone knows a three is coming, and late threes go in less than 19% of the time. A team fouled on its last trip while still behind makes the first free throw and misses the second on purpose, hoping for the rebound.
- **Sideline now.**
  - **Defense, up 2 or 3 on the final possession:** Straight or No threes. No threes switches everything and stays tight to shooters.
  - **Offense, down 3 or more on the final possession:** a "Need a three" call. Nobody takes a two, and players relocate behind the arc. The defense knows it is coming, so every three is closely contested and a little rushed.
  - **Fouled on your team's last possession while 2 or more behind:** the free throws play out one at a time. If making the last one cannot tie, the shooter misses it on purpose and four men crash. It is automatic, because it is never the wrong call.
- **Removed (Shu's call, Nov 30):** the defensive "Foul up three" call. It took the last shot away from the trailing team, which felt bad to play against.
- **Measured (`tests/lategame.js`).** Up 3, No threes wins at least as often as plain man. Fouled on the last trip and down 3, players miss on purpose about 12% of the time, and about 1 in 10 of those misses comes back for a putback. Nobody ever misses on purpose when making it would tie, or before the last possession.

### 9. Telling the coach why

- **Each result card** now says what the shot was worth ("at the rim · worth 1.3 pts"). It also names and-ones, three-shot fouls and intentional fouls in plain words.
- **The final screen** has a Coach's report:
  - your points per trip, and what your looks were worth (shot quality, from your calls);
  - how far the shooting ran above or below that (shot making, mostly luck);
  - the same split for your defense;
  - your best call and your best defensive look.
- **Why here.** "No guessing" is a core rule of this game. A coach who lost on bad luck should learn that his calls were good, and the reverse. This is the telemetry idea from the brief's sim-balance list, aimed at the player rather than the developer.

### 10. Shooting is never worse than the NBA

- **Rule (Shu, Nov 30).** Every shooting percentage is at or a little above the NBA average: at the rim, mid-range, three, corner three, free throws. `tests/balance.js` gates each one at the NBA number.
- **Sideline now.** `E.RIM0` 0.705, `E.SHORT0` 0.455, `E.MID0` 0.435, `E.THREE0` 0.314, `E.CORNER` 0.085, and free throws get 5 points on top of each player's real FT% blend.
- **Cost.** Points per possession run higher than the NBA (about 1.27 against 1.11), because the shot mix still leans to the rim (see Still wrong). Games are higher scoring.

### 11. Shot tendencies and kick-outs

- **Basketball.** Curry takes threes, Zion takes layups, Shai takes elbow pull-ups, even when another shot is worth about the same.
- **Sideline now.** Each player carries three tendencies from his real shot chart (`data.js`): share of shots from three (`t3`), at the rim (`tr`) and mid-range (`tm`). In `decide`, his own shot, his drives and passes to him lean toward his habits (`E.TEND`). A league-wide lean toward the three (`E.HAB3`) reflects the modern game. A driver who reaches the paint and draws help now kicks it out to an open shooter when that look beats his finish (`kickOut`).
- **Measured.** Across players, simulated three share follows real three share with a correlation of 0.8, and rim share 0.8.

### 12. Reads: IQ, vision and badges decide who makes the right play

- **Basketball.** Great passers see the whole floor and find the man with the edge. Poor readers see what is in front of them, force their own shot and throw into lanes they think are open.
- **Sideline now.** A read score per player combines IQ (55%) and passing vision (45%), plus the Floor General and Versatile Visionary badges.
  - **What he sees.** Teammates in front of him are always seen. Men to the side are usually seen. A man behind him or a skip pass away is found mostly by great readers (`sees`).
  - **How well he judges.** Every look he weighs carries an error. The error is about three times bigger for a poor reader (`readNoise`). Poor readers also underrate how covered a passing lane is, so they throw more risky passes.
  - **What he weighs.** Beyond "is he open", a good reader adds the matchup (his man cannot stay in front, or a big is on a small), the hot hand, and in the clutch the closer (`readBonus`). A poor reader weighs these only in part.
  - **Shot IQ.** Low IQ players overrate their own shot ("hero ball", up to 0.08 points).
- **Measured (`tests/reads.js`).** For every decision, the engine logs the best look on the floor minus the one taken. Poor readers lose about 0.024 points per decision and make the best read 90% of the time. Great readers lose 0.004 and make it 98% of the time.

### 13. Handoffs you can draw

- **Basketball.** In a dribble handoff the man giving the ball is a screen. After it he rolls, pops, or goes to screen again, and the receiver attacks.
- **Sideline now.** In the play editor, after a handoff, drag the receiver again with Dribble to attack from the handoff spot. Drag the man who handed it off with Screen or Cut. If you draw nothing for him, he holds the screen for a second, then rolls to the rim, or pops to the arc if he can shoot.
- **Measured (`tests/handoff.js`, `tests/editor.js`).** The handoff happens in 40 of 40 runs for each case. The receiver dribbles on and the giver moves after it.

### 14. The help packs the paint, so the ball goes back out

- **Basketball.** NBA teams take about 31% of their shots at the rim and 43% from three, because the weak-side defenders sit in the paint. A roller or driver who meets that help kicks it out or stops for a floater.
- **Sideline before.** Weak-side help sat too high, so rollers, cutters and drivers got clean layups. About 60% of shots came at the rim and 25% from three.
- **Sideline now.**
  - Off-ball man defenders sag further toward the help spot the farther their man is from the ball (help factor 0.62, up from 0.36).
  - A roller or cutter who catches near the rim, and a driver whose layup is drawn, first looks for the open shooter (`kickOut`), judged by his read skill.
  - A driver who meets a help defender between him and the rim at 7 to 13 feet pulls up for a floater, or kicks it out if that is clearly better.
  - A help defender within 9 feet of the rim tags rim catches in every man defense (`E.TAG` 0.35; 0.12 since Dec 1, when real rotations took over the tag).
  - Scorers lean harder on the pull-up the defense gives them (`E.PULLUP` 0.3).
- **Measured.** Computer against computer, rim attempts fell from about 60% to between 37% and 48% of shots, and threes rose from 25% to between 35% and 41%. The range depends on how often the computer coach calls cut plays, which its measured table rates highest, as Synergy does for real cuts. Zones are no longer better than man on average. Every shooting percentage stays at or above the NBA.

### 15. Reading the floor: IQ, vision and passing (Dec 1)

- **Basketball.** Good decision makers notice free space sooner and judge it better, and the gap widens under pressure (Fan, Jin et al. 2023; Guo and Wang 2025). A cutter is led to where the ball meets him. When the help comes from somewhere, the help's man is open, and a smart passer knows where to look. When a defender leaves his man to help, a teammate rotates. Smart players hunt mismatches: post the big with a guard on him, screen to get the weakest defender switched onto the ball, and cut when their man turns his head.
- **Sideline before.** A drawn play was a script: during a drawn step the handler never looked at anyone but the man the play named. In custom plays a wide-open shooter got the ball 0% to 42% of the time. IQ and passing were the same number, the defense never rotated, and nobody said why an open man was passed up.
- **Sideline now.**
  - Three read skills per player, built from 2K27 (data.js): IQ (Shot IQ, Pass IQ, consistency), Vision (Pass Vision, Pass IQ) and Passing (Pass Accuracy, Pass IQ). Each is up to 10 points around card Vision, and the player sheet shows all three.
  - Vision decides who he notices (`sees`) and how often he looks again (`scan`, every 0.3 to 0.9 s). IQ sets how far off his judgment can be, how much he weighs matchups and the hot hand, and when he leaves the play (`E.BREAK`). Your drawn play gets the benefit of the doubt in proportion to how poorly he reads (`E.STICK`): a great reader leaves it for a clearly better look, a poor one sticks to it. Passing sets the risk through traffic and out of a double (`passRisk`), and good passers know which passes they cannot make.
  - At every drawn pass the passer weighs your target, with a bonus for the call (`E.PLAYB`), against everyone he sees (`drawnRead`). A pass that starts the next action is worth what the play is worth (`E.CONT`).
  - Cutters are judged where the pass meets them (`catchEV`). Post mismatches are valued as post-ups (`postEV`): the feed is one line in the feed, and the big man goes to work on the catch.
  - Defenders rotate when a teammate doubles, helps on a drive or hedges: they tag the roller or split two shooters, sooner with more defensive IQ.
  - Off the ball, a denied player goes backdoor and a non-shooter whose man is watching the ball cuts behind him (`offBall`). Each player cuts at most once every 4 s. In freelance, a smart handler calls the screener whose defender he wants switched onto him, or attacks a weak defender (`hunt`, and in pick and roll freelance against a switch).
  - A low-IQ player trusts the play too much, misjudges looks, and now and then forgets the play and shoots.
  - When the handler commits (shoots, passes or drives) while a man has been open for 0.7 s, the feed says why (`commitWhy`, `whyNot`), from the same numbers he used: never saw him, cannot make that pass, lane closed, not a shooter, stayed with the play, took his own shot, went to the rim himself, or went to someone else. A tag shows over the open man. At most two per possession.
  - The man found off the play who shoots on the catch shoots in rhythm (no improvised-shot penalty).
- **Measured.** Great open looks (worth 1.3 points or more) are found 70% of the time by the best readers, 48% by average ones and 30% by the poorest (`tests/openman.js`). Better readers make the right read 98% of the time, poor ones 82% (`tests/reads.js`). Passed-up open men get a line about 28 times per 100 possessions. All 14 league gates stay in band (10,000 possessions): 1.27 points per possession, 3P% 37.7, rim 69.4%, mid-range 46.9%, 45% of shots threes. To keep shooting at or above the NBA against the smarter defense, `RIM0` is 0.705, `MID0` 0.44, `THREE0` 0.306, and `FOUL_RIM` 0.36.
- **Watch.** The computer's drawn plays end in a read off the play about 40% of the time (mostly its smart handlers); those possessions score as well as the ones that stay on script, so this is a choice rather than a leak. About two in three threes come from the corners (NBA: about one in four). Challenge level 4-2 is a little harder (best play clears about 75%, was about 90%) because defenders now rotate to the kick-out shooter.

### 16. Flow, the coach's calls, memory, dunks and strength (Dec 1)

- **Flow.** A drawn step no longer has to finish before the ball moves. A man who catches it open (or when the play's shot is there) shoots in rhythm, and a ball handler who has his man beaten takes the lane the moment it opens (`live`). Passing to a man who comes open mid-step stays with the open-man scan (`scan`): an early pass to a cutter mid-route was tried and cost about 0.1 points per possession, because the catch came before the cut was done.
- **Shot clock.** 30 seconds from the moment the ball is in the half court. Players work it: early in the clock they hold out for a better look (`decide` thresholds, the `live` catch-and-shoot bar).
- **Shot call** (offense, every trip): Best look (default), Try for 2, Try for 3, Must get 2, Must get 3. "Try" leans the value of every option (`selB`). "Must" forbids the other shot until the last second (`need3Now`, `must2Now`). Down three on the last trip, Must get 3 is preselected and the defense knows it is coming.
- **Memory.** `C.memory` reads the game so far. Defense: how often this team has run this play (or one of the same kind). A defender who has seen it may read it, with odds rising with defensive IQ (`d.knows`). Right, he sits in the passing lane (`d.sit`) or beats the cutter to his spot. Wrong, he is caught leaning and his man comes open. Offense: how this kind of play has scored against this defensive look before. When it was stopped, smart players are quicker to leave it; when it worked, they trust it (`leash`). Against a defense they have seen, smart players cut more readily.
- **Leash** (coach setting, both ends): Stick to it, Balanced (default), Freedom. On offense, Stick to it makes everyone hold the play longer and forget it less, and Freedom makes everyone read and improvise more (poor readers force more). On defense, Stick to it means nobody guesses. Freedom has everyone play on instinct: smart defenders mostly read it right, poor ones mostly guess wrong (`tests/memory.js`).
- **Dunks.** 2K27 driving and standing dunk (`r.dnk`). Near the rim, how often he gets all the way up depends on his dunking against the defender's size, strength and rim protection. A dunk goes in about 90% of the time or more, and a contest touches it far less. The look is valued as the blend; `shoot` rolls which one it was ("throws it down"). About 1 in 8 shots is a dunk in computer games.
- **Open layups.** A man 6 to 9 feet out with nobody within 5 feet takes a step and lays it in. Before, he was scored as a floater, which is how a wide-open layup could show 49%.
- **Strength.** Already counted in post-ups, finishing through contact, screens, handoffs and rebounds. Now also in walling off a drive, holding position at the rim, getting up for a dunk through a body, and-ones, and drawing fouls.
- **Measured.** All 14 league gates in band (10,000 possessions): 1.25 points per possession, 3P% 36.1, rim 69.4%, mid-range 48.0%. `RIM0` is 0.63 and `THREE0` 0.297 to keep shooting at or above the NBA with dunks and the open-layup fix. Shot calls do what they say (`tests/shotcall.js`): Must get 2 takes no threes, Must get 3 only threes, and Try for 3 raises the three share from 50% to 66%.
- **Watch.** Shots at the rim are about 47% of attempts (NBA: about a third). A read the defense gets right moves points by only a few hundredths, so the memory test checks the mechanism, not points.

## What was considered and left out

| Idea | Why not now |
|---|---|
| Fatigue and substitutions | A game is 10 to 20 possessions, about 4 to 8 real minutes, where fatigue barely moves. It would need a bench, which changes the auction and the five-player identity. Fatigue without a bench is a hidden penalty the player can only guess at. **This is the person's call to make, so I did not make it.** |
| Game clock, bonus and team fouls | Sideline counts possessions, not minutes. Team fouls never reach the bonus in 10 possessions. |
| Timeouts and after-timeout plays | Every possession already starts with a fresh call, which is what a timeout buys. Studies of after-timeout plays find little or no efficiency edge. |
| Real-time quick-calls during the replay | The engine supports them (`Sim.call`), but required mid-play tapping breaks one call per possession and makes friend games hard to sync. |
| Unity, Godot or a physics library | No gain for this game (see Architecture), and it would break the no-build, no-dependency stack. |
| Real play-by-play data (pbpstats, `nba_data`) | League-average zone, contest and play-type numbers were enough to calibrate a 70-player pool. Lineup synergy models need hundreds of games per lineup. |

### 17. Openness, then making it (Dec 1)

Shu's rule: openness and shot making are two separate things. You see openness. The shooter's ability stays in the back end and decides whether it goes in.

- **Openness** (`shotInfo`): each defender's pressure comes from three things. The first is his distance on the court. The second is his reach relative to the shooter: height gap times 0.05 ft per inch, plus leap ("ups"). The third is his skill at that contest: perimeter defense on a jumper; rim protection, blocks and strength at the rim. A beaten man (stunned, trailing, on the wrong side) counts a little farther away: 0.5 to 1.0 ft, down from up to 2.4 ft, which had called covered shots "open". On a jumper the closest pressure counts. At the rim the help adds to it. Openness is 1 minus pressure. `d1` restates it as feet, so every label and threshold reads one number.
- **Making it**: the shooter's own chance from that spot comes first. That is the shot type and distance, his rating there (the three slope is now 0.006 a point around the pool average of 80, so specialists stand out), badges, rhythm and the dunk. Then openness takes its share off it. A contest costs a layup most (`E.RIMK`), a jumper next (`E.CONTEST`), and a floater least.
- **What you see**: the result card and the court sticker show openness (wide open, open, contested, smothered), not the make chance. Once the trip is over, the court freezes on the moment the ball left his hand, so you see who was on him.
- **Checked** in `tests/openness.js`, in two parts. Rules with hand-placed players: closer, taller, bouncier and better defenders all lower openness; the shooter's rating never changes it; a better shooter makes more at the same openness. Real games: a shot called wide open never has a man within 3 ft, and a smothered one always has a man within 4.5 ft.
- **Measured** (10,000 possessions): wide open threes about 42%, tight 34%; layups called wide open about 88%, smothered 57%.

### 18. Player balance: specialists and stars (Dec 1)

`tests/players.js` plays random fives from the whole pool. It fits each player's offense and defense impact per 100 possessions (ridge regression on who was on the floor, like RAPM) and compares it to his overall rating. It also checks that each skill shows in its own stat: rebounds, blocks, steals and assists track their ratings at 0.97, 0.90, 0.71 and 0.83.

Before this pass, bigs dominated and ball-handling stars played far under their ratings: impact against overall correlated at only 0.40. Four simple blends moved it to 0.65 and cut the spread from 4.1 to 3.5:
- **Pull-ups** (`live`): a shot maker on the move rises up when the defense gives him room. His habit grows with his rating there. Pull-up threes went from under 1% of threes to about 7%.
- **Shooting over a hand**: a contest costs a great shooter less. Off the bounce, the handle helps too (up to 35% less), and on the catch, a quick release (up to 15%).
- **Finishing craft**: a guard's handle and touch get a layup around a contest (up to 30% less). Straight-up post bigs get none.
- **Rim protection and dunks** were softened: rim skill counts 0.25 instead of 0.35, height reach 0.04 ft per inch, and a contested dunk loses more.

### 19. Smoother plays, improvised cuts and coach reads (Dec 1)

The engine's outcome numbers are protected: `tests/feel.js` replays 6,000 seeded possessions and compares them to `tests/feel-baseline.json`. Re-save the baseline only when Shu asks for a mechanics change.

**Play editor.** "Swap two players" trades two players' spots without redrawing; every action, pass target and read follows the player. "Flip the play" mirrors it left to right. Both round-trip in `tests/editor.js`. A cut, screen route or drive can be drawn free hand with as many curves as you like: the stroke is kept as up to six waypoints (Douglas-Peucker), the board draws a smooth line through them and the player runs that line (`setPath`). `tests/editor.js` draws an S-shaped cut and checks the player passes within 3 ft of every bend.

**Coach reads per step.** The player who ends a step with the ball can be given an ordered list of looks (pass to a teammate, shoot, go to the rim). He checks them in order and takes the first one that is there. It only tells him where to look; it never makes a look better. Stored as an `opt` action on the step, owned by whoever holds the ball at its end, and kept in sync by the editor when the play changes.

**Stuck movers.** A player held up on his drawn route (a body or a screen in the way, nearly stopped) settles where he is and plays on. A smart player does it in about half a second, a poor one waits up to 1.25 s.

**Improvised cuts to open spots (`findGap`).** An idle off-ball player can read where the defense is not and go there: the zone's middle seam, an elbow, a short corner, the dunker spot, a corner or wing three. How often he sees it is IQ squared plus the Zone Buster trait, scaled by the coach's leash and halved inside a drawn play. Where he goes fits his game: shooters find threes, bigs and slashers the short corner and dunker spot, passers and mid-range scorers the elbows. He does not move if he is already open, if the next step needs him, or if the holder already has a clean pass to an open man (moving then walks through the lane and costs the read; `tests/openman.js` caught this). About 0.1 relocations per possession.

**Why he didn't pass.** More reasons on the play-by-play when an open man is passed up: a beat too late, can't see over the defender, eyes on the trap, tunnel vision (low IQ), a skip pass he never looks for. Up to three per possession.

### 20. A bigger player pool (Dec 1)

The pool grew from 70 to 151 players, then 174: every other player with 6+ games and 20+ minutes a game in the first 174 rows of Basketball-Reference's 2026-27 per-game table, plus their advanced stats and shot profiles from the same site and their NBA 2K27 attributes from nba2klab.com. Raw pulls are in `research/pool2/`, and `research/pool2/build.py` writes them into `data.js`. Existing players keep their ids, so saved games still load.

- **174 players, every team five deep.** A second pass added the seven players whose advanced tables would not load (McCollum, Schröder, Zubac, Grant, Traoré, Dëmin, Mara) and 16 fill-ins so every team has at least five (the most minutes per game on each short roster: Warriors, Thunder, Nets, Mavericks, Lakers, Knicks, Jazz). Their advanced lines are estimated from the per-game box score (`research/pool2/estadv.py`, within about a point of the real lines it was checked against; box plus-minus left at 0), and 2K27 carries most of their rating. Jonathan Kuminga has no 2K27 page, so he is rated from his stats alone.
- **NBA teams.** A quick game can be played as real teams (`C.realTeams`, `C.starters`): each team plays its two best guards, two best forwards and best big man by overall; a team short at a spot fills it with its next best player.
- **Traits stay rare:** each trait's count is per 70 players and scales with the pool.
- **Same strength, more variety:** dealt teams and auction blocks pick a rating from the original pool's bands (top 30 percent, bottom half), then a random player at that rating. Matchups are as strong as before; who shows up varies far more.
- **Tendency anchors:** the shot-habit lean (`tend`) is centred on the pool's average player, so the anchors moved with the pool (three 0.417, rim 0.227, mid 0.153).
- **What moved:** the added role players take and make fewer mid-range shots than the top scorers did (their real shot charts), so the mid-range share fell from about 15% to 10% of shots and mid-range FG% from 47% to 45% (12,000 possessions). Everything else held, and the feel baseline was re-saved for this change only.

### 21. The defense gets a say: pointers, memory and a court you can touch (Dec 1)

Shu's ask: "I pass to Steph Curry, smothered, make it, smothered again, still make it." Stars can stay great, but the defense needs ways to stop them, and smart defenders should notice when the same action keeps coming.

**Audit first (`tests/makers.js`, 40,000 possessions, report only).** It splits every shot by player, type and the openness label the coach sees.
- League: threes go in 41% wide open, 37% open, 36% contested, 34% smothered. Real tracking runs about 38/36/34/31, so a hand in the face costs less here than in the NBA, but the gap is in the right direction.
- Stars on covered shots: Curry makes 39% of smothered threes (714 shots, 1.18 points a shot, better than the league's open three). Durant makes 45% of contested threes (761). Curry's smothered short floaters go in 51%. These are the "he just makes it" shots.
- Rebounding tracks the rating (correlation 0.97). Wembanyama is fourth on the boards, behind Hartenstein, Sabonis and Towns; his height and 94 rebounding carry him, and strength already decides box-outs, so nothing changed.
- Decision: leave the shot model alone (it is what `tests/feel.js` protects) and give the defense tools instead.

**Pointers (defense screen).** The coach taps the court to place up to three pointers, each one of three kinds:
| Pointer | What a defender who takes it in does | What it costs |
|---|---|---|
| Screen (watch for a screen) | The man the screen is set on sees it coming: he loses about a third of the usual step, goes over the top and stays attached to his man for 2 s. On the ball, the handler gets no edge off it. | Nothing extra, but it only helps if a screen comes there. |
| Spot (fight for this spot) | His man in (or headed to) that spot is denied: between him and the ball, no head start on a cut there, passes there are riskier, a shot there is 1.5 ft more covered (1 ft at the rim). If nobody is in it, the nearest free defender shades toward it. | The man up on the spot is easier to drive by; the shading defender's own man gets room. |
| Steal (jump the pass) | He sits in the lane of any pass thrown there: much riskier passes, and the steal is his. | If the pass is thrown and he misses it, he is a step behind and his man is open. A gamble at the rim usually loses. |

Pointers are guidance, not orders. Each defender takes them in or not, once per trip, by defensive IQ (15% of the poorest defenders, 95% of the best). Every pointer also pulls a little help away from everywhere else (shots more than 9 ft from every pointer are half a point better per pointer). The coach sees what happened in the play by play and over heads: "over the screen", "took the spot", "jumped it", "gambled".

Measured (`tests/pointers.js`, expected points so the make-or-miss luck is out):
- Smart defense, pointers on the play's screen and catch spot: 0.98 to 0.88 points a trip. In the wrong spots: 0.98 to 1.01. Poor defense on the right spots: 1.17 to 1.15.
- Off-ball screen plays (pin down) and post-ups are where pointers bite hardest (0.12 to 0.18). Pick and roll barely moves: the coverage call (drop, show, trap) is still the tool there.

**Memory of an action.** Each trip now stores the play's fingerprint: its screens, cuts, drives, passes and shot on an 8 ft grid, with no names attached (`C.sig`). Two trips match on what they do and where, with a step to the next square counting 0.6 (`C.likeness`). The same play scores 1.0, the same play with one cut moved about 0.8, a different play under 0.4. Before this, copying a play and moving one cut made it brand new to the defense (and even gave it the fresh-play bonus).
- Familiarity counts every earlier trip that ran the action, the latest most (0.8 per trip back). Smart defenders who read it act as if their coach had pointed at its screen and catch spot, and say so: "has seen this one and is a step ahead".
- The computer coach scouts the same way. When one of your last three trips ran an action it has now seen about twice, it points its defense at that play's screen and catch spot (sometimes the steal instead, never at the rim). When one of your players scores twice from the same spot, it tells them to fight him for it. Its pointers show faintly on your live court and in the play by play.
- Measured against the computer (level 2, the user's pattern): the same play five straight times goes from 1.03 expected points on the first trip to 0.84 to 0.90 on trips 3 to 5. The copy with one cut changed now drops the same way (1.03 to 0.88 to 0.91; before: 0.93 to 0.95). Varying plays holds at 1.07 to 1.09.

**The defense court.** All of it happens on the defense screen, never during the play:
- Players: tap two of yours to swap who they guard, or one of yours and then one of theirs; tap one of theirs to take him away (double, deny, sag).
- Zone: drag your players to shape the zone. Their five are drawn so you can shape it against them. The shape is kept per zone (`call.zsp`).
- Box and 1: tap the man you want chased.
- Screen, Spot, Steal: tap to place, tap a pointer to take it off. Pointers carry over to the next call, like the rest of it.
- Fit: on tall phones the tool row sits under the court (the court is sized above it); on short phones it moves into the title band as icons; sideways it sits under the court. `tests/defcourt.js` drives every one of these with real pointer events at 390x800, 320x568 and 844x390.

**What did not change.** With no pointers, every number is identical to before: `tests/feel.js` holds with no re-save, the challenge levels clear exactly as before, and the computer only places pointers once it has a fingerprint to read (real games, not the headless league sweep).

### 22. Leaving a drawn play for a shooter takes a real look (Dec 1)

- **Why.** Shu: with Curry on the floor, teammates threw him the ball the moment he barely moved, which broke up drawn plays. A great shooter should need less space than a poor one, but he still needs a look.
- **Rule.** Mid-play looks (`scan`) and the drawn-pass switch (`drawnRead`) only leave the play for a three when the man is open enough where the ball will meet him, judged before the closeout (`openNeed`). The bar is `OGATE - (three - 75) * OSLOPE`, at least `OFLOOR`: Curry needs about 0.78 open, an average shooter 0.85, a poor one up to 0.99. Freelance (`o.gen`) is not gated in `scan`. Cuts to the rim are not gated: getting a cutter the ball is what plays are for.
- **Mid-range habit.** Plays that run to the end finish at the rim more often, which pulled mid-range share under the 10% floor. `HABM` (0.07) is a small lean toward mid-range looks, like `HAB3` for threes.
- **Measured.** Curry drawn-play audibles fell from 0.024 to 0.011 per possession, all at 0.78 open or better, none to a covered Curry. All 14 league gates in band at 4,000 and 12,000 possessions; open-man, reads, late-game and level checks unchanged. The feel baseline was re-saved for this change (the only number past tolerance was free throw %, which no shot rule touches).

### 22. Skill beats a hand, not a body (Dec 1)

Shu: smothered was not strong enough; Curry kept making smothered threes. Two changes in `shotInfo`, for every shooter and shot type:
- The shooter's contest resistance (quick release, handle, Deadeye) fades as pressure rises: full up to contested, gone at the tightest smothered (`E.SKFADE` 0.9). At the rim, finishing craft keeps half of it.
- A smothered jumper costs up to 4 extra points (`E.SMOT`), 60% of that on floaters.

Expected make, smothered three: league 34% to 30%, Curry 38% to 34%, Durant 40% to 36%. Contested shots barely move. Smothered mid: Curry 46% to 40%. League scoring holds (PPP 1.277 to 1.270 over 20k trips); players take a few fewer threes (share 0.387 to 0.347) because they pass up the smothered ones. Feel baseline re-saved on Shu's ask.

### 23. Real basketball for real coaches: the clock, the coverages, the whistle and the scouting (Dec 2)

Shu's ask: make the game feel real to knowledgeable players and coaches (how players behave, how a possession flows, the events and the decisions) while it stays easy to pick up. A measuring pass first (`tests/realism.js` and probes over 4,000 to 12,000 computer possessions) found where Sideline looked least like basketball:
- Half of all shots were layups off a catch (cutters and rollers fed at the rim). In the NBA about a third of shots are at the rim, and most of those come off drives.
- Drop, Show and Trap gave the same points against ball screens (1.27, 1.27, 1.29 in the coach's table), and nothing on screen said which one was on.
- The shot clock showed 30.
- Turnovers were almost all intercepted passes. No charges, no moving screens, no travels.
- A defense only recognised the same play, never "they run pick and roll every time".

What changed:
- **A 24 second clock.** The set starts with about 19 on it, because the ball came up the floor (20 on a quick pace, 18 patient). An offensive board resets to 14, as before. The "early, middle, late clock" patience bars moved with it, so players still hunt a better look early and take what is there late.
- **The low man.** A cutter or roller who lost his man on the way to the rim is treated like any other man left open: the nearest free defender rotates over to tag him, and his own man in the corner is the one left open. Passers now judge a rim catch with a waiting help defender as worth much less (`E.TAG` 0.12 to 0.35), so the ball goes to the next man: the kick-out, the skip to the corner, the swing. Together with the play-calling habits below, rim shots went from 54% to 44% of attempts and threes from 35% to 43% (NBA 43%).
- **Coverages that play like the real ones.** In a drop the big sits 6.5 to 9.5 ft off the rim, between the ball and his roller, so the handler gets pull-up jumpers. Show jumps out and leaves the weak side open for a beat. A trap takes the ball out of the handler's hands and leaves a four on three behind it. A switch leaves the screener sealing a smaller man. Each coverage says itself once a trip in the play by play ("Adebayo drops back to protect the rim. Curry has room to pull up."). Measured on pick and roll and pick and pop: the handler shoots 51% of the time against a drop (31% of shots are his mid-range pull-ups), 40% against a show and 28% against a trap; the weak side shoots 15%, 34% and 45% of the threes.
- **The computer schemes to personnel.** It drops less against a handler who can pull up (Curry: 1% of its looks; Giddey: 25%), less when the screener pops, more with a real rim protector; it shows less with a slow big; it traps a star who will not pass and stays out of traps against a playmaker. All of it weighted by how many ball screens the offense runs.
- **The whistle.** A help defender who walls off a drive while set outside the restricted area can take a charge (fast, out-of-control drivers more often, smart defenders more often). A screener who is still moving on a ball screen can be called for it. A poor ball handler, a big putting it on the floor or a man under pressure can travel. A pass that is not clean is now sometimes only tipped and tracked down by the offense. Strips on drives happen about as often as in the NBA. Turnovers stay at about 12% of trips, but the mix is the NBA's now: about two thirds are steals (picked-off passes and strips; it was nine in ten), a pass is sometimes thrown away out of bounds, and about 2% of trips end in a charge, a moving screen or a travel (NBA: 2 to 3 a team a game).
- **Families of actions.** Each trip tells the defense how much of the night has been this kind of action: ball screens, off-ball screens, cuts, drives or post-ups, any play and any players. After a few of the same kind, smart defenders lean for it: over the top of screens (as if their coach pointed at it), quicker rotations and tags, jumping cuts, walling drives and fronting posts a little sooner. A defense leaning for screens is a step late on a cut, so a coach who breaks his own tendency is rewarded. Measured: the same pick and roll against the smartest defenders drops from 0.953 to 0.926 expected points after six ball screens.
- **The computer calls plays like a real staff.** It still picks from the measured play-versus-look table, but now with a coach's habits on top, the same way man-to-man is home on defense: an offense lives in the pick and roll and uses cuts as counters (pick and roll +0.03, cuts -0.05), it rotates the kind of action as well as the play (the last three trips count, the latest most), and full-court pressure for a whole trip is a rare change-up. Measured over 12,000 computer trips: cut plays fell from 46% of its calls (on the re-measured table, before the habit) to about 27%, pick and roll is now the most called kind, and full-court pressure fell from 18% to about 7% of its defensive looks.
- **The coach's report** now has the four factors for both teams (effective FG%, turnovers per trip, offensive rebound %, free throw rate) and your points a trip by action (pick and roll, off-ball screens, cuts, post-ups, drives). Older saved games without the numbers simply skip the table.

What did not change: the shot model (openness, making it, contests), the player ratings, the reads and the play editor. Every shooting percentage stays at or above the NBA average.

**Measured** (12,000 possessions, computer against computer, before and after): shots at the rim 54% to 44% of attempts (NBA about 33%), three-point attempts 35% to 43% (NBA 43%), mid-range 11% to 14% (NBA about 30%); 1.29 to 1.25 points a trip, eFG .632 to .611 (NBA .536), 3P% .387 to .374, rim FG% .696 to .705, mid-range FG% .480 to .472, free throws per shot .282 to .285 (`FOUL_RIM` 0.29 to 0.34, since fewer rim shots meant fewer fouls), turnovers .123 to .129, 5.9 to 6.0 seconds a trip. All 14 league gates in band. The feel baseline was re-saved for this change because Shu asked for it: the shot mix moved on purpose; points a trip, free throws, turnovers, rebounds and every shooting percentage stayed close to before.

### 24. The spammed ball screen: rear contests, real help, and Hedge and Stay (Dec 2)

Shu ran the same wing screen for Brunson trip after trip and scored on about half of them. The court showed why: a defender right next to him and the label said open, and nobody else came. Replaying the play against the computer (Brunson and Towns against Denver) found three things:
- **The help came from the wrong man.** On a drive the nearest defender to the help spot stepped in, and that was usually the man guarding the strong side corner, one pass away. 90% of shots in a Brunson and Towns pick and roll against a drop were wide open threes from that corner (made 45%), 1.42 points a trip.
- **The tag on the roller let go at the worst moment.** While a pass was in the air every rotation reset, and a roller whose man was trailing him counted as covered. After a hedge, the roller scored wide open at the rim on most trips.
- **A man chasing over a screen could not contest a jumper.** Stunned, trailing or behind the shooter, a defender counted up to 1.2 ft farther away than he was, so a man three feet behind read as open.

What changed:
- **The low man helps, the strong side corner stays home.** The help on a drive never comes from a shooter's man on the ball side (it costs 2.4 times as much), never from a man busy in a coverage, and while a drop big already walls the lane, only the weak side steps in behind him. The help also comes when the ball is in the paint with his man behind him, not only while he is still dribbling.
- **The tag holds.** The rotation follows the ball through a pass, the man who just helped stays on the roller the ball goes to, a man who is loose twice in a beat is one rotation (the timer does not restart), and the tag lets go only when the roller's own man is back between him and the rim. The tag is all the way in now (80 to 100% of the way, by defensive IQ).
- **Rear contests count.** On a jumper a stunned, trailing or behind defender now loses at most 0.45 ft (it was up to 1.2). At the rim the old numbers stand: a man behind a layup really cannot block it.
- **Hedge, not Show.** The coverage is called what coaches call it.
- **Stay, a fourth coverage.** Nobody leaves his man. The ball's defender fights over the screen alone and chases, the screener's man rides the screener between him and the rim, and no shooter's man helps until the ball is about to be a layup. Measured on pick and roll and pick and pop: the fewest wide open threes of the help coverages, and the handler gets the most of his own shots at the rim. The computer stays home more against a team of shooters and less against a handler who beats his man off the dribble. Stay is the ninth look in the coach's table (it came last, so saved games keep their numbers).

**Measured:** Brunson and Towns pick and roll against Denver in a drop went from 1.42 to about 1.23 points a trip, and wide open corner threes from 90% of its shots to under 10%. Running the same pick and roll every trip against a hard computer coach now falls from about 1.38 points a trip in the first eight to about 1.2 in the last eight (it was about flat). The league (three seeds, 12,000 computer possessions): 1.25 to 1.23 points a trip, rim FG% .698 to .669 (more layups meet a second man), wide open threes go in a little more often (.399 to .427, the kick-out now goes to the weak side, where the closeout is longer), threes stay 43% of shots and rim shots 43% to 45%. `FOUL_RIM` went back from 0.34 to 0.28, since a second man at the rim now draws more contact. The coach's table was re-measured with Stay as a ninth column, and two play-calling habits were added (post-ups -0.04, isolations and handoffs +0.04: about 5% and 15% of NBA plays), because the new help made drive and kick worth less in the table and the computer had stopped driving. `tests/balance.js` now runs three seeds: one seed swung mid-range FG% by 0.04 on the teams it dealt. The feel baseline was re-saved because Shu asked for this change: averaged over seeds only rim FG% and wide open 3P% moved past tolerance.

### 25. Better decisions: the open man, the pull-up, the deep three (Dec 2)

Shu: players miss too many open teammates, sometimes pull up when they should not, and every three plays the same from any distance. Measured first (12,000 computer possessions and `tests/openman.js`):
- With a great open look on the floor, an average reader found the man 55% of the time (poor 54%, smart 87%). Mid-play looks (`scan`) only left the drawn play for a look worth at least `BREAK` 1.3 points, more than a wide open catch-and-shoot three by an average shooter is worth, so only great shooters were ever found.
- About one pull-up in five went up with a hand in the shooter's face, even with 15 seconds on the clock.
- A three lost value only from 26 ft out, 1.2 points a foot.

What changed:
- **`BREAK` 1.3 to 1.18.** A wide open teammate now pulls the ball off the drawn play about 70% of the time (smart readers 92%). The open-enough gate from section 22 is unchanged, so a covered Curry still does not get the ball just for being Curry.
- **Pull-ups need room early.** With more than 6 seconds on the clock a pull-up needs about 3.4 ft of effective room (it was 2.8) and the scorer's pull-up habit applies only then; late in the clock the old bars stand.
- **Deep threes cost more.** Every foot past 24.5 ft costs 1.6 points (`E.DEEP3`; NBA: about 37% at 24 to 25 ft, 33% at 28, under 30% from 30 out). Range shooters (the Limitless badge) keep up to 60% of it over the first four feet.
- Checked and not changed: a drawn shot that is contested is still taken. When it is, the open men on the floor are not open by the time a pass would get there (their catch is worth 0.2 to 0.6 points in the passer's read, and that read matches what the shots actually turn out to be).

**Measured** (four seeds): 1.23 to 1.21 points a trip, 3P% .377 to .372, threes 43% to 45% of shots, rim shots 45% to 44%, mid-range FG% .48 to .45. All 14 league gates in band, and `tests/memory.js` now passes its offense-freedom check. Feel baseline re-saved because Shu asked for this change (only mid-range FG% moved past tolerance).

### 26. Hunting good looks: the early pull-up three and the extra pass (Dec 2)

Shu: random pull-up threes got harder to make after section 25, but players kept taking them just as often; smart players should hunt a better look. And a screenshot: Shamet shoots a three with a man 3.7 ft in front of him while Anunoby stands wide open about 9 ft away on the wing. Whether to pass should come from where the men are, how open, and whether the pass is clean, not only from the passer's ratings.

Audit (computer games, seeds 99, 7 and 123): pull-up threes were 0.7% of shots after section 25, and 70% of them went up with more than 12 seconds left at about 0.98 expected points, below the league's 1.2 a shot. The bar a pull-up three had to clear early was 0.1 above the late one for everyone, and the shooter's habit and tendency bonuses carried it over. Shu was right.

What changed:
- **Early pull-up threes must be worth a good possession.** With more than 12.5 seconds left the bar rises by 0.08 plus 0.14 times his IQ (half that from 8 to 12.5), and his pull-up habit and three-point tendency count half. A smart shooter waits for a better look; a poor decision maker still jacks a few. Coming off a ball screen with his man under it, the early bar rises by 0.06 times IQ. Mid-range pull-ups are unchanged, so a drop still gives the handler his pull-up jumper.
- **The extra pass (`extraPass`).** Before any jumper that is not wide open (d1 under 4.5), the shooter checks his teammates. A man counts when the lane is clean (pass risk 0.1 or less), he is open enough on the catch (the section 22 gate for threes, 0.8 for twos), and his catch is worth at least `E.XPASS` 0.15 more than the shot in hand. A teammate within 16 ft is always seen; farther needs vision. His catch is judged with the quick-swing closeout (`E.CLOSE0` 0.18 s: the man guarding the passer needs a beat to leave him), which matched what such catches actually score (1.07 predicted, 1.07 real for 15 to 25 ft threes; the old read said 0.97). One extra pass per 1.5 s, so the ball does not ping-pong. It covers drawn shots, catch-and-shoots, pull-ups and the handler's own read. It fires about once every 250 trips: only when the better look is plain.

**Measured** (three seeds, 5,000 trips each, main to this): 1.21 points a trip both, threes 45% of shots both, mid-range share 10.7% to 11.3%, turnovers .133 both. Pull-up threes per shot in the feel gate .020 to .014; the ones still taken early are worth about 1.1 points instead of 0.98. Feel baseline holds without a re-save. `tests/realism.js` rebuilds Shu's screenshot: the pass goes to Anunoby 10 of 10 times, also with a 40 IQ, 40 vision passer.

### 27. The swing: open men next to you in the middle of a play (Dec 2)

Shu: after section 26 players found the open man when choosing between a shot and a pass, but not in the middle of a play or at the end of a step, even on the same floor as Shamet and Anunoby.

Why: the mid-play look (`scan`) only left the drawn play for a catch worth `BREAK` 1.18 minus IQ plus the leash, read through the passer's noisy judgment, and the catch was priced as if every defender closed out the moment the ball left. Anunoby open on the wing priced at 0.96, so nobody below a great reader ever swung it.

What changed:
- **Quick-swing closeout, for the right man only.** `catchEV` now gives the passer's own defender (within 6 ft of him, man defense) `E.CLOSE0` 0.18 s less to close out on a short pass; every other defender is unchanged. In section 26 this applied to every defender and was scoped to the extra pass because it overpriced swings (1.30 predicted, 1.17 real). Now it matches: shots after a swing predicted 1.33, actual 1.26 at release with the closeout. Without the swing the league numbers are identical to main.
- **`swing(H)`, run first in every `scan`.** A teammate within `E.SWD` 22 ft (always seen inside 16 ft, vision past that), a clean lane (risk 0.08 or less), wide open on the catch (0.8 and the section 22 gate for threes), and a catch worth `E.SWING` 1.08 and at least 0.15 more than the holder's own shot. Then he swings it, play or no play. "Stick to it" turns it off; "freedom" lowers the bar by 0.08. It fires about 0.29 times a trip.

**Measured** (three seeds, 5,000 trips): 1.21 to 1.20 points a trip, threes 45% to 49% of shots (in band, above the NBA's 42%: the swing finds threes), 3P% .375, free throw rate .26 to .22 (fewer forced drives), turnovers .133. Feel gate holds without a re-save.

Tests: `tests/realism.js` checks the Shamet floor mid-play as well, 10 of 10 swings, also by a 40 IQ passer. The spammed pick-and-roll check now runs 12 games and judges expected points too: at 6 games realized points swung by 0.2 from luck alone (40 games on main: expected 1.00 first eight, 0.98 last eight; spam is below league average from the start rather than decaying). `tests/memory.js` counts swings and extra passes as reads off the play.

## Still wrong (measured, not fixed)

| Problem | Measured | Real | Note |
|---|---|---|---|
| Mid-range is still light | about 14% of shots (drop coverage now gives handlers pull-ups) | about 30% | The next lever is the drive: a driver who meets the help pulls up or floats more often instead of kicking out. |
| Still a few too many shots at the rim | about 44% of attempts (was 54%) | about 33% | The low man, the tag and a real staff's play calling closed close to half of the gap. |
| Possessions are short | about 6 seconds of game time | about 14 | This is partly deliberate: a shorter replay is a faster 10 minute game. |
| The computer still likes cuts | cut plays about 30% of its calls (pick and roll 34%) | cuts are about 6% of NBA plays | Cuts are the most efficient play type, in Sideline as in Synergy. A habit now keeps them a counter, and a smart defense reads a cutting team as a family of actions. |
| Two stars still above their rating | Giannis and Wembanyama sit about 10 to 12 points per 100 above the overall-rating line (`tests/players.js`, 120,000 possessions). Bigs take most rim shots, and the computer feeds the best finisher nearly every time. | | Usage is the next lever: no defense keys on a hot star yet beyond the scouting focus. |
| Not checked on a phone | | | All screenshots come from headless Chromium at 390 by 800. |

## How to check all of this

Run these from the repo root:

| Command | What it checks |
|---|---|
| `node tests/balance.js 4000` | League numbers against the bands above. Exits 1 if a gated number is out. |
| `node tests/lategame.js` | No threes is not worse than plain man. "Need a three" produces threes. Intentional misses happen only on the last trip, and only when making it cannot tie. |
| `node tests/reads.js` | Better readers make better decisions |
| `node tests/realism.js` | The 24 second clock, the four coverage signatures, the turnover mix (steals, charges, moving screens, travels, tips), a family of actions read by a smart defense, the computer's coverage by personnel, four factors on every trip |
| `node tests/memory.js` | Defenders read plays they have seen (smart ones right more often), and the leash works on both ends |
| `node tests/shotcall.js` | The coach's shot call: must means only that shot, try leans the mix |
| `node tests/openman.js` | Players find great open looks, better readers more often, and passed-up open men are explained without flooding the feed |
| `node tests/handoff.js` | Handoffs happen, the receiver dribbles on, the giver screens, cuts or rolls |
| `python3 -m http.server 8765`, then `node tests/editor.js` | The play editor: draw a handoff, dribble out of it, screen after it, a free-form cut with two curves |
| `node tests/determinism.js` | Same seed, same possession, frame for frame |
| `node tests/matrix.js 150`, then `python3 tests/settable.py` | Re-measures the play-versus-look table the computer coach uses. Rerun it after any engine change. |
| `python3 -m http.server 8765`, then `node tests/learn.js` | Runs every lesson with real taps at three phone sizes: each step finds its control, each try-it step moves on, the note stays on screen |
| `python3 -m http.server 8765`, then `node tests/browser.js` | Plays a practice game, two full games and the late-game spots in headless Chromium. Fails on any page error and saves screenshots. |

## Sources

- Basketball-Reference, 2026-27 league averages: https://www.basketball-reference.com/leagues/NBA_2027.html
- Cleaning the Glass, league shot profile: https://cleaningtheglass.com/stats/league/shots
- Kirk Goldsberry, "How rebounds work", Grantland (2014): https://grantland.com/features/how-rebounds-work/
- Northwestern Sports Analytics, "Do longer shot attempts mean longer rebounds?" (2018): https://sites.northwestern.edu/nusportsanalytics/2018/02/28/do-longer-shot-attempts-mean-longer-rebounds
- Opta Analyst, offensive rebounding in 2025-26: https://theanalyst.com/articles/offensive-rebounding-increase-nba-2025-2026
- Nylon Calculus, Synergy play type data (2017): https://fansided.com/2017/09/08/nylon-calculus-understanding-synergy-play-type-data/
- Zach Kram, "Is foul up 3 a game-winning strategy?", TSN (2026): https://www.tsn.ca/nba/article/is-foul-up-3-a-game-winning-strategy-or-clutch-time-saboteur-n1-48582233/
- Cervone et al., expected possession value (2014): https://arxiv.org/abs/1408.0777
- Fan, Jin et al., visual search by expertise, Scientific Reports (2023): https://pmc.ncbi.nlm.nih.gov/articles/PMC9876905/
- Guo and Wang, time pressure and decision making, Frontiers in Psychology (2025): https://pmc.ncbi.nlm.nih.gov/articles/PMC12380712/
- Cleaning the Glass, "Flipping the switch" (2017): https://cleaningtheglass.com/flipping-the-switch/
- Zapata-Hall, "College basketball: an in-depth study of the foul up 3 dilemma" (2024): https://arxiv.org/pdf/2402.13289

