/* Sideline challenges: one defense, one goal, a few tries.
   Each level names your five and theirs (slot 1 to 5, guard to center), then one or more stages.
   A stage is a defense, what the scout knows about it, and what you have to do against it.
   Goals: score (any basket or made free throws), three (make a three), rim (score at the rim or in the paint),
   who (a named slot scores), pts (total points across the tries you have). */
(function (root) {
  'use strict';
  var BB = root.BB = root.BB || {};
  var SHAPES = { z23: ['2-3', [[-9, 21], [9, 21], [-13, 9.5], [13, 9.5], [0, 8]], 0], z131: ['1-3-1', [[0, 26], [-14, 17], [14, 17], [0, 15], [0, 6]], 0],
    z122: ['1-2-2', [[0, 27], [-11, 19], [11, 19], [-8, 8], [8, 8]], 0], box1: ['Box and 1', [[-8, 17], [8, 17], [-7, 7], [7, 7]], 1] };
  function man(x) { var d = { style: 'man', cover: 'drop', press: 'normal', help: 'help' }; for (var k in x) d[k] = x[k]; return d; }
  function zone(id, x) { var d = { style: 'zone', zid: id, press: 'normal', help: 'help' }; for (var k in x) d[k] = x[k]; return d; }

  BB.CHAPTERS = [
    { n: 1, name: 'Warm-ups', note: 'Simple defenses. Learn to get the shot you want.' },
    { n: 2, name: 'Coverages', note: 'They change how they guard screens and stars. Read it and punish it.' },
    { n: 3, name: 'Zones', note: 'Every zone has a soft spot. Find it.' },
    { n: 4, name: 'Closers', note: 'Good defenders, changing looks, and more to do with fewer tries.' }
  ];

  BB.LEVELS = [
    // ---------- 1. Warm-ups ----------
    { id: '1-1', ch: 1, name: 'First bucket', tries: 3,
      you: ['Jalen Brunson', 'Devin Booker', 'Jayson Tatum', 'Pascal Siakam', 'Nikola Jokić'],
      them: ['Ty Jerome', 'Ayo Dosunmu', 'Saddiq Bey', 'Yaxel Lendeborg', 'Naz Reid'],
      stages: [{ goal: { k: 'score' }, def: man({ press: 'sag', help: 'home' }),
        clues: ['They play straight man to man and back off everyone.', 'Any decent shot will do. A pick and roll from the playbook is a fine start.', 'Their defenders stay with their own man, so a drive will not see much help.'] }] },
    { id: '1-2', ch: 1, name: 'Go inside', tries: 3,
      you: ['Darius Garland', 'Desmond Bane', 'Scottie Barnes', 'Giannis Antetokounmpo', 'Joel Embiid'],
      them: ['Davion Mitchell', 'Ty Jerome', 'Nickeil Alexander-Walker', 'Saddiq Bey', 'Yaxel Lendeborg'],
      stages: [{ goal: { k: 'rim' }, def: man({ press: 'tight', help: 'home' }),
        clues: ['Their tallest man is 6 foot 9. You have two giants.', 'They press up on the perimeter and nobody helps at the rim.', 'Post up, or cut a big to the basket and pass to him as he arrives.'] }] },
    { id: '1-3', ch: 1, name: 'Let it fly', tries: 3,
      you: ['Stephen Curry', 'Damian Lillard', 'Duncan Robinson', 'Lauri Markkanen', 'Karl-Anthony Towns'],
      them: ['Darius Acuff Jr.', 'Jeremiah Fears', 'RJ Barrett', 'Julius Randle', 'Alperen Şengün'],
      stages: [{ goal: { k: 'three' }, def: man({ press: 'sag', help: 'help' }),
        clues: ['They sag into the paint and dare you to shoot.', 'Everyone on your team can shoot. A screen for a shooter, then a pass, is enough.', 'A catch and shoot three is better than one off the dribble.'] }] },
    { id: '1-4', ch: 1, name: 'Feed the star', tries: 3,
      you: ['Immanuel Quickley', 'Austin Reaves', 'Kevin Durant', 'Julius Randle', 'Evan Mobley'],
      them: ['Keyonte George', 'Tyler Herro', 'Duncan Robinson', 'Cameron Boozer', 'Naz Reid'],
      stages: [{ goal: { k: 'who', slot: 2 }, def: man({ help: 'home' }),
        clues: ['Durant has to be the one who scores.', 'His defender is 6 foot 7 and a poor one. Durant is 6 foot 11.', 'Get him the ball on the move: a screen for him, a pass, then let him shoot or drive.'] }] },
    { id: '1-5', ch: 1, name: 'Back to back', tries: 4,
      you: ['Tyrese Maxey', 'Donovan Mitchell', 'Jaylen Brown', 'Pascal Siakam', 'Bam Adebayo'],
      them: ['Andrew Nembhard', 'Norman Powell', 'RJ Barrett', 'Saddiq Bey', 'Naz Reid'],
      stages: [
        { goal: { k: 'score' }, def: man({ press: 'sag' }), clues: ['First they sit back in man to man.', 'They help on drives, so the kick-out is there.'] },
        { goal: { k: 'score' }, def: man({ press: 'tight', cover: 'hedge' }), clues: ['Now they pressure the ball and jump out on ball screens.', 'Pressure up top leaves room behind it. Cut to the basket.', 'Your guards are quicker than theirs. A drive beats tight pressure.'] }] },
    { id: '1-6', ch: 1, name: 'The stoppers', tries: 3, boss: true,
      you: ['Shai Gilgeous-Alexander', 'Donovan Mitchell', 'Jayson Tatum', 'Giannis Antetokounmpo', 'Nikola Jokić'],
      them: ['Stephon Castle', 'Amen Thompson', 'OG Anunoby', 'Jaden McDaniels', 'Victor Wembanyama'],
      stages: [{ goal: { k: 'score' }, def: man({}),
        clues: ['Five excellent defenders in honest man to man. No tricks.', 'Wembanyama erases shots at the rim. Pull him away from it with a screen or a shooter.', 'Jokić is your best matchup. Run the play through him.'] }] },

    // ---------- 2. Coverages ----------
    { id: '2-1', ch: 2, name: 'Drop coverage', tries: 3,
      you: ['Stephen Curry', 'Devin Booker', 'Franz Wagner', 'Lauri Markkanen', 'Alperen Şengün'],
      them: ['Dylan Harper', 'Ajay Mitchell', 'Deni Avdija', 'Cooper Flagg', 'Joel Embiid'],
      stages: [{ goal: { k: 'score' }, def: man({ cover: 'drop' }),
        clues: ['On every ball screen their big drops back to the paint.', 'That leaves the man with the ball a clean pull-up, and the screener open if he pops out.', 'Try Pick and pop, or draw a screen and have the ball handler shoot behind it.'] }] },
    { id: '2-2', ch: 2, name: 'The trap', tries: 3,
      you: ['Trae Young', 'Tyler Herro', 'Jalen Johnson', 'Cameron Boozer', 'Karl-Anthony Towns'],
      them: ['Davion Mitchell', 'Nickeil Alexander-Walker', 'Jaden McDaniels', 'Scottie Barnes', 'Bam Adebayo'],
      stages: [{ goal: { k: 'score' }, def: man({ cover: 'trap', press: 'tight' }),
        clues: ['They send two at the ball on every ball screen.', 'Two on the ball means someone is open, usually the screener.', 'Screen, then pass straight to the screener and let him shoot or go.'] }] },
    { id: '2-3', ch: 2, name: 'Switch everything', tries: 3,
      you: ['Kyrie Irving', 'Desmond Bane', 'Brandon Miller', 'Zion Williamson', 'Joel Embiid'],
      them: ['Immanuel Quickley', 'Austin Reaves', 'Michael Porter Jr.', 'Kyshawn George', 'Evan Mobley'],
      stages: [{ goal: { k: 'rim' }, def: { style: 'switch', cover: 'switch', press: 'normal', help: 'home' },
        clues: ['They switch every screen, on and off the ball.', 'A switch gives you the matchup you ask for. Have a guard screen for a big and their small guard ends up on him.', 'Then throw it inside and score over the little man.'] }] },
    { id: '2-4', ch: 2, name: 'Denied', tries: 5,
      you: ['Stephen Curry', 'Norman Powell', 'Michael Porter Jr.', 'Kyshawn George', 'Naz Reid'],
      them: ['Stephon Castle', 'Ajay Mitchell', 'Franz Wagner', 'Pascal Siakam', 'Bam Adebayo'],
      stages: [{ goal: { k: 'three' }, def: man({ pp: { 0: 'deny' }, help: 'home' }),
        clues: ['They deny Curry the ball everywhere he goes.', 'A denied player is a perfect screener: his man will not leave him to help.', 'Start the ball with someone else and get one of your other shooters a three.'] }] },
    { id: '2-5', ch: 2, name: 'Double team', tries: 3,
      you: ['Jamal Murray', 'Desmond Bane', 'Michael Porter Jr.', 'Lauri Markkanen', 'Nikola Jokić'],
      them: ['Dylan Harper', 'Stephon Castle', 'Deni Avdija', 'Cooper Flagg', 'Anthony Davis'],
      stages: [{ goal: { k: 'score' }, def: man({ dbl: 4 }),
        clues: ['They send a second defender at Jokić the moment he catches it.', 'Jokić is the best passer in the game. Whoever they leave is open.', 'Give him the ball, then add a pass out to a shooter as the next step.'] }] },
    { id: '2-6', ch: 2, name: 'Scout team', tries: 6, boss: true,
      you: ['Luka Dončić', 'Tyler Herro', 'Jaylen Brown', 'Anthony Davis', 'Karl-Anthony Towns'],
      them: ['Amen Thompson', 'Stephon Castle', 'OG Anunoby', 'Scottie Barnes', 'Evan Mobley'],
      stages: [
        { goal: { k: 'score' }, def: man({ cover: 'trap', press: 'tight' }), clues: ['First look: they trap every ball screen.', 'The screener is open as soon as two go to the ball.'] },
        { goal: { k: 'three' }, def: { style: 'switch', cover: 'switch', press: 'tight', help: 'home' }, clues: ['Second look: they switch everything and press up. Now you need a three.', 'A switch can leave their center guarding a shooter far from the basket.', 'Towns can shoot. Get their big switched onto a guard and find Towns behind the line.'] }] },

    // ---------- 3. Zones ----------
    { id: '3-1', ch: 3, name: 'Two-three', tries: 3,
      you: ['Darius Garland', 'Tyler Herro', 'Brandon Miller', 'Lauri Markkanen', 'Naz Reid'],
      them: ['Keyonte George', 'Jeremiah Fears', 'RJ Barrett', 'Julius Randle', 'Alperen Şengün'],
      stages: [{ goal: { k: 'three' }, def: zone('z23'),
        clues: ['A 2-3 zone: two up top, three along the baseline.', 'It guards the paint and gives up threes from the wings and the top.', 'Put a shooter on the wing between the top man and the corner man, then swing the ball to him.'] }] },
    { id: '3-2', ch: 3, name: 'One-three-one', tries: 3,
      you: ['Jamal Murray', 'Desmond Bane', 'Duncan Robinson', 'Jalen Johnson', 'Alperen Şengün'],
      them: ['Davion Mitchell', 'Dylan Harper', 'Deni Avdija', 'Cooper Flagg', 'Evan Mobley'],
      stages: [{ goal: { k: 'score' }, def: zone('z131'),
        clues: ['A 1-3-1 zone: one chaser up top, three across the middle, one under the rim.', 'Nobody lives in the corners.', 'Put shooters in both corners and pass there quickly, before the baseline man gets across.'] }] },
    { id: '3-3', ch: 3, name: 'One-two-two', tries: 3,
      you: ['Dylan Harper', 'Jaylen Brown', 'Scottie Barnes', 'Zion Williamson', 'Anthony Davis'],
      them: ['Andrew Nembhard', 'Ajay Mitchell', 'Brandon Miller', 'Kyshawn George', 'Naz Reid'],
      stages: [{ goal: { k: 'rim' }, def: zone('z122'),
        clues: ['A 1-2-2 zone: one on the ball, two at the wings, two inside.', 'The gap is in the middle, around the foul line.', 'Flash a big to the foul line, get him the ball, and let him attack the two inside.'] }] },
    { id: '3-4', ch: 3, name: 'Box and one', tries: 3,
      you: ['Shai Gilgeous-Alexander', 'Ayo Dosunmu', 'Saddiq Bey', 'Cameron Boozer', 'Naz Reid'],
      them: ['Stephon Castle', 'Andrew Nembhard', 'Jaden McDaniels', 'Pascal Siakam', 'Bam Adebayo'],
      stages: [{ goal: { k: 'score' }, def: zone('box1'),
        clues: ['One defender chases Gilgeous-Alexander everywhere. The other four stand in a box.', 'Four defenders are guarding four of yours with a zone. It is soft against size and at the top.', 'Use the chased man as a screener or a decoy and let someone else take the shot.'] }] },
    { id: '3-5', ch: 3, name: 'Pack the paint', tries: 3,
      you: ['Tyrese Maxey', 'Donovan Mitchell', 'Franz Wagner', 'Pascal Siakam', 'Bam Adebayo'],
      them: ['Stephon Castle', 'Amen Thompson', 'OG Anunoby', 'Anthony Davis', 'Victor Wembanyama'],
      stages: [{ goal: { k: 'three' }, def: man({ press: 'sag', help: 'help' }),
        clues: ['Man to man, but every defender has a foot in the paint.', 'You do not have great shooters, so the three has to be wide open.', 'Drive first to pull them in, then kick it out. Or screen for the shooter so his man is a step late.'] }] },
    { id: '3-6', ch: 3, name: 'Shape shifter', tries: 6, boss: true,
      you: ['Jalen Brunson', 'Devin Booker', 'Kevin Durant', 'Jalen Johnson', 'Karl-Anthony Towns'],
      them: ['Dylan Harper', 'Stephon Castle', 'OG Anunoby', 'Cooper Flagg', 'Evan Mobley'],
      stages: [
        { goal: { k: 'score' }, def: zone('z23'), clues: ['They open in a 2-3 zone.', 'Wings and the top are soft.'] },
        { goal: { k: 'score' }, def: man({ press: 'tight', cover: 'hedge' }), clues: ['Now tight man to man, jumping out on screens.', 'Pressure leaves the basket open behind it.'] },
        { goal: { k: 'score' }, def: zone('z131'), clues: ['Last look: a 1-3-1.', 'The corners are empty.'] }] },

    // ---------- 4. Closers ----------
    { id: '4-1', ch: 4, name: 'Four in three', tries: 3,
      you: ['Cade Cunningham', 'Austin Reaves', 'Deni Avdija', 'Cooper Flagg', 'Alperen Şengün'],
      them: ['Dylan Harper', 'Ajay Mitchell', 'Franz Wagner', 'Jalen Johnson', 'Bam Adebayo'],
      stages: [{ goal: { k: 'pts', n: 4 }, def: man({}),
        clues: ['You need 4 points in total across your three possessions.', 'Two baskets do it. So does a three and a pair of free throws.', 'A miss costs you a possession, so take the shot your play was built for.'] }] },
    { id: '4-2', ch: 4, name: 'Down three', tries: 3,
      you: ['Damian Lillard', 'Desmond Bane', 'Michael Porter Jr.', 'Lauri Markkanen', 'Karl-Anthony Towns'],
      them: ['Stephon Castle', 'Amen Thompson', 'OG Anunoby', 'Jaden McDaniels', 'Evan Mobley'],
      stages: [{ goal: { k: 'three' }, def: man({ press: 'tight', pp: { 0: 'deny' }, cover: 'switch' }),
        clues: ['You need a three and they know it. Three tries.', 'They press up on everyone, switch screens and deny Lillard.', 'A switch puts their center on a shooter. Screen with Towns, then pop him out behind the line.'] }] },
    { id: '4-3', ch: 4, name: 'No stars', tries: 3,
      you: ['Ty Jerome', 'Ayo Dosunmu', 'Saddiq Bey', 'Yaxel Lendeborg', 'Naz Reid'],
      them: ['Stephon Castle', 'Amen Thompson', 'OG Anunoby', 'Scottie Barnes', 'Anthony Davis'],
      stages: [{ goal: { k: 'score' }, def: man({}),
        clues: ['Your bench against their best defenders.', 'Nobody on your side wins one on one. The play has to make the shot.', 'Two actions in a row beat a good defense: a screen away from the ball, then a pass to the man coming off it.'] }] },
    { id: '4-4', ch: 4, name: 'Five in three', tries: 3,
      you: ['Stephen Curry', 'Devin Booker', 'Jayson Tatum', 'Lauri Markkanen', 'Joel Embiid'],
      them: ['Dylan Harper', 'Stephon Castle', 'Jaden McDaniels', 'Cooper Flagg', 'Evan Mobley'],
      stages: [{ goal: { k: 'pts', n: 5 }, def: man({ pp: { 0: 'tight' } }),
        clues: ['5 points across three possessions.', 'Two baskets are not enough unless one of them is a three.', 'They crowd Curry. That makes his screens deadly: his man will not leave him.'] }] },
    { id: '4-5', ch: 4, name: 'Land of the giants', tries: 3,
      you: ['Kyrie Irving', 'Tyrese Maxey', 'Donovan Mitchell', 'Jaylen Brown', 'Scottie Barnes'],
      them: ['Amen Thompson', 'Giannis Antetokounmpo', 'Evan Mobley', 'Anthony Davis', 'Victor Wembanyama'],
      stages: [{ goal: { k: 'score' }, def: zone('z23'),
        clues: ['Four of them are 6 foot 10 or taller, in a 2-3 zone.', 'Do not go to the rim. Nothing lives in there.', 'You are much quicker. Move the ball side to side and shoot before they arrive.'] }] },
    { id: '4-6', ch: 4, name: 'The gauntlet', tries: 7, boss: true,
      you: ['Shai Gilgeous-Alexander', 'Stephen Curry', 'Jayson Tatum', 'Giannis Antetokounmpo', 'Nikola Jokić'],
      them: ['Stephon Castle', 'Amen Thompson', 'OG Anunoby', 'Evan Mobley', 'Victor Wembanyama'],
      stages: [
        { goal: { k: 'score' }, def: { style: 'switch', cover: 'switch', press: 'tight', help: 'help' }, clues: ['The best defense in the game, switching everything.', 'Hunt the matchup you want before you attack it.'] },
        { goal: { k: 'three' }, def: zone('box1'), clues: ['Now a box and one on your best scorer, and you need a three.', 'The chased man is a decoy. Curry is not the one being chased.'] },
        { goal: { k: 'rim' }, def: man({ press: 'tight' }), clues: ['Last: score at the rim. They go back to tight man to man with Wembanyama waiting at the basket.', 'Tight defenders get beaten by cuts. Send someone backdoor.', 'Pull Wembanyama away from the rim first: put the man he guards out at the three-point line.'] }] }
  ];

  BB.goalText = function (g, you) {
    return g.k === 'score' ? 'Score.' : g.k === 'three' ? 'Make a three.' : g.k === 'rim' ? 'Score at the rim.' : g.k === 'who' ? you[g.slot] + ' has to score.' : 'Score ' + g.n + ' points in total.';
  };
  // res: { pts: points this possession, type: last shot type, who: slot of the scorer, cum: points so far in this stage including this possession }
  BB.goalMet = function (g, res) {
    if (g.k === 'pts') return res.cum >= g.n;
    if (res.pts <= 0) return false;
    if (g.k === 'three') return res.pts >= 3 && res.type === 'three';
    if (g.k === 'rim') return res.type === 'rim' || res.type === 'short';
    if (g.k === 'who') return res.who === g.slot;
    return true;
  };
  // the stage's defense as a plan the engine can run, for these five defenders against these five
  BB.levelDef = function (stage, mine, opp) {
    var d = stage.def, p = { style: d.style, match: [0, 1, 2, 3, 4], cover: d.cover || 'drop', press: d.press || 'normal', help: d.help || 'help', pp: d.pp || {}, roles: d.roles || {}, dbl: d.dbl == null ? null : d.dbl, leak: [], rules: [], spots: d.spots || [] };
    if (d.style === 'zone') {
      var Z = SHAPES[d.zid] || SHAPES.z23, order = mine.map(function (q, i) { return i; }).sort(function (a, b) { return mine[a].r.hgt - mine[b].r.hgt || mine[b].r.spd - mine[a].r.spd; }), spots = [], mn = {}, k = 0;
      var tg = opp.map(function (q, i) { return i; }).sort(function (a, b) { return opp[b].r.ovr - opp[a].r.ovr; }).slice(0, Z[2]);
      order.slice().sort(function (a, b) { return mine[b].r.pd - mine[a].r.pd; }).slice(0, Z[2]).forEach(function (j, n) { mn[j] = tg[n]; });
      order.forEach(function (j) { spots[j] = mn[j] != null ? [0, 24] : Z[1][k++]; });
      p.zid = d.zid; p.zname = Z[0]; p.zone = { spots: spots, man: mn };
    }
    return p;
  };
  BB.level = function (id) { for (var i = 0; i < BB.LEVELS.length; i++) if (BB.LEVELS[i].id === id) return BB.LEVELS[i]; return null; };
  if (typeof module !== 'undefined') module.exports = BB;
})(typeof window !== 'undefined' ? window : globalThis);
