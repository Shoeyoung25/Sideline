// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The floor, the stands and the hoop for the Studio Ink court.
   The floor and the stands never change during a possession, so they are drawn once, in feet, into a container that the
   camera only moves and scales. The hoop stands ten feet up, so it is drawn through the camera each frame (it is small). */
import { Container, Graphics, Text } from 'pixi.js';
import type { Camera } from './camera';
import { LOOK, TYPE } from './look';
import { RIM } from './motion';

// a small fixed sequence for the grain and the crowd: same picture every time, never the game's random numbers
function seq(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

const ARC_R = 23.75, ARC_X = 22;

export function buildFloor(depth: number, opts: { name?: string }): Container {
  const c = new Container(), g = new Graphics(), rnd = seq(11);
  const y1 = Math.max(depth + 6, 50);
  // out of bounds band, then the maple (the arena around it is the stands' own backdrop, drawn under this)
  g.rect(-28.5, -4.5, 57, y1 + 6).fill(LOOK.apron);
  g.rect(-25, 0, 50, 94).fill(LOOK.floor);
  // boards run the length of the floor, 1.25 ft apart in two tones, with a few long grain streaks
  for (let x = -25; x < 25; x += 2.5) g.rect(x + 1.25, 0, 1.25, 94).fill({ color: LOOK.floor2, alpha: 0.35 });
  for (let k = 0; k < 140; k++) { const x = -25 + rnd() * 50, y = rnd() * y1, l = 2 + rnd() * 7; g.rect(x, y, 0.06, l).fill({ color: LOOK.grain, alpha: 0.12 + rnd() * 0.12 }); }
  // the three-point area a shade darker, the key and the center circle painted
  const a = Math.acos(ARC_X / ARC_R), arc: number[] = [-ARC_X, 0, -ARC_X, RIM.y + ARC_R * Math.sin(a)];
  for (let i = 0; i <= 40; i++) { const t = Math.PI - a + (2 * a - Math.PI) * i / 40; arc.push(Math.cos(t) * ARC_R, RIM.y + Math.sin(t) * ARC_R); }
  arc.push(ARC_X, RIM.y + ARC_R * Math.sin(a), ARC_X, 0);
  g.poly(arc).fill({ color: LOOK.arc, alpha: 0.55 });
  g.rect(-8, 0, 16, 19).fill(LOOK.key);
  g.circle(0, 47, 6).fill({ color: LOOK.circle, alpha: 0.92 });
  g.circle(0, 47, 2).fill({ color: LOOK.go, alpha: 0.9 });
  // lines, 2 inches wide
  const lw = 0.17, L = { width: lw, color: LOOK.line, alpha: 0.95, cap: 'round' as const, join: 'round' as const };
  g.rect(-25, 0, 50, 94).stroke(L);
  g.moveTo(-25, 47).lineTo(25, 47).stroke(L);
  g.poly(arc, false).stroke(L);
  g.rect(-8, 0, 16, 19).stroke(L);
  g.moveTo(-6, 0).lineTo(-6, 19).stroke({ ...L, alpha: 0.5, width: lw * 0.7 }); g.moveTo(6, 0).lineTo(6, 19).stroke({ ...L, alpha: 0.5, width: lw * 0.7 });
  g.arc(0, 19, 6, 0, Math.PI).stroke(L);
  for (let k = 0; k < 8; k++) { const t0 = Math.PI + k * Math.PI / 8; g.arc(0, 19, 6, t0, t0 + Math.PI / 16).stroke({ ...L, alpha: 0.7 }); } // the dashed top of the circle
  g.arc(0, RIM.y, 4, 0, Math.PI).stroke(L); // restricted area
  g.circle(0, 47, 6).stroke(L); g.circle(0, 47, 2).stroke(L);
  for (const d of [7, 8, 11, 14]) { g.moveTo(-8, d).lineTo(-8.8, d).stroke(L); g.moveTo(8, d).lineTo(8.8, d).stroke(L); }
  g.moveTo(-25, 28).lineTo(-22, 28).stroke(L); g.moveTo(25, 28).lineTo(22, 28).stroke(L); // the hash marks at the 28 foot line
  c.addChild(g);
  // the gym's name, painted across the far half when it is on screen
  if (opts.name) {
    const t = new Text({ text: opts.name.toUpperCase(), style: { ...TYPE, fontSize: 40, fill: LOOK.chalk, letterSpacing: 6 } });
    t.alpha = 0.18; t.anchor.set(0.5); t.scale.set(0.06); t.x = 0; t.y = Math.min(38, depth - 4); c.addChild(t);
  }
  // the stands: courtside seats and rows of fans seen from above, behind the baseline and down both sides
  const s = new Graphics(), tones = LOOK.crowd;
  s.rect(-60, -40, 120, y1 + 80).fill(LOOK.out);
  s.rect(-60, -40, 120, 35.5).fill(LOOK.stands);
  s.rect(-60, -4.5, 31.5, y1 + 40).fill(LOOK.stands); s.rect(28.5, -4.5, 31.5, y1 + 40).fill(LOOK.stands);
  const seat = (x: number, y: number) => { const col = tones[Math.floor(rnd() * tones.length)]; s.ellipse(x, y + 0.15, 0.78, 0.56).fill({ color: col, alpha: 0.9 }); s.circle(x, y - 0.05, 0.34).fill({ color: LOOK.fanSkin[rnd() < 0.5 ? 0 : 1], alpha: 0.95 }); };
  for (let r = 0; r < 12; r++) { s.rect(-60, -6.2 - r * 1.9, 120, 0.12).fill({ color: LOOK.shadow, alpha: 0.25 }); for (let x = -40; x <= 40; x += 1.6) if (Math.abs(x) > 3.6 || r > 1) seat(x + (r % 2) * 0.8, -6.6 - r * 1.9); }
  for (const side of [-1, 1]) for (let r = 0; r < 12; r++) for (let y = -4; y <= y1 + 8; y += 1.6) seat(side * (30 + r * 1.9), y + (r % 2) * 0.8);
  c.addChildAt(s, 0);
  return c;
}

/** Fans on their feet with their arms up, after a make (drawn over the stands, fading). */
export function drawCheer(g: Graphics, amt: number, t: number) {
  g.clear(); if (amt <= 0) return;
  const rnd = seq(5);
  for (let k = 0; k < 150; k++) { // a crowd's worth, cheap enough for a phone frame
    const side = rnd(), x = side < 0.5 ? -40 + rnd() * 80 : (rnd() < 0.5 ? -1 : 1) * (30 + rnd() * 20), y = side < 0.5 ? -6.6 - rnd() * 20 : -4 + rnd() * 60, ph = rnd() * 6;
    const up = Math.max(0, Math.sin(t * 9 + ph)) * amt;
    if (up < 0.15) continue;
    g.circle(x - 0.35, y - 0.25 - up * 0.3, 0.16).fill({ color: LOOK.cheer, alpha: 0.85 * amt });
    g.circle(x + 0.35, y - 0.25 - up * 0.3, 0.16).fill({ color: LOOK.cheer, alpha: 0.85 * amt });
  }
}

/** The basket: stanchion, backboard edge-on from above, the rim and the net. swing: the net's ripple after a make;
 *  shake: the rim's rattle after a miss. */
export function drawHoop(g: Graphics, cam: Camera, swing: number, shake: number, front: boolean) {
  const P = (x: number, y: number, z: number) => cam.project(x, y, z);
  g.clear();
  if (!front) {
    // stanchion pad behind the baseline and the arm out to the board
    const b0 = P(-2.2, -6.2, 0), b1 = P(2.2, -4.4, 0); g.roundRect(b0.x, b0.y, b1.x - b0.x, b1.y - b0.y, 0.4 * b0.s).fill(LOOK.stanchion).stroke({ width: Math.max(1, 0.12 * b0.s), color: LOOK.go, alpha: 0.9 });
    const a0 = P(0, -5.3, 11), a1 = P(0, 4, 11.2); g.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ width: Math.max(2, 0.55 * a1.s), color: LOOK.arm, cap: 'round' });
    return;
  }
  // the board, seen nearly edge on: a thin glass bar with a white frame
  const l = P(-3, 4, 12.2), r = P(3, 4.25, 12.2), lb = P(-3, 3.75, 12.2);
  g.rect(lb.x, lb.y, r.x - lb.x, r.y - lb.y).fill({ color: LOOK.board, alpha: 0.55 }).stroke({ width: Math.max(1, 0.1 * l.s), color: LOOK.board, alpha: 0.95 });
  const ox = shake ? Math.sin(shake * 60) * 0.06 * Math.exp(-shake * 6) : 0;
  const c = P(RIM.x + ox, RIM.y, RIM.z);
  const nb = P(RIM.x, 4.35, RIM.z); g.moveTo(nb.x, nb.y).lineTo(c.x, c.y - 0.72 * c.s).stroke({ width: Math.max(1, 0.16 * c.s), color: LOOK.rim });
  // the net: strings from the rim in toward the bottom of the net, pushed out by a made shot
  const sw = swing > 0 ? Math.sin(swing * 18) * Math.exp(-swing * 4) * 0.3 : 0;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, a2 = a + 0.45, top = P(RIM.x + Math.cos(a) * 0.75 + ox, RIM.y + Math.sin(a) * 0.75, 10), bot = P(RIM.x + Math.cos(a2) * (0.42 + Math.abs(sw)) + sw * 0.5, RIM.y + Math.sin(a2) * (0.42 + Math.abs(sw)) + Math.abs(sw), 8.4);
    g.moveTo(top.x, top.y).lineTo(bot.x, bot.y).stroke({ width: Math.max(0.6, 0.06 * c.s), color: LOOK.net, alpha: 0.8 });
  }
  const nr = P(RIM.x + sw * 0.5, RIM.y + Math.abs(sw), 8.4); g.circle(nr.x, nr.y, 0.42 * nr.s).stroke({ width: Math.max(0.6, 0.05 * c.s), color: LOOK.net, alpha: 0.7 });
  g.circle(c.x, c.y, 0.75 * c.s).stroke({ width: Math.max(1.6, 0.16 * c.s), color: LOOK.rim });
}
