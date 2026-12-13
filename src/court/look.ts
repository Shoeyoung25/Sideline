// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Studio Ink: the V2 court's palette and line weights, in one place (the slow-mo replay draws with these too, so the two
   always match). Night navy and basketball orange as in the rest of the app; yellow only on the court, for the ball handler.
   Your team wears home white with orange trim, the other team red with white trim (red is the other team everywhere in the
   app), so the two read apart at a glance on the wood and in the navy key, at any size. */
export const LOOK = {
  out: 0x0b1531,          // around the floor (the app's night navy)
  stands: 0x0e1a3d,
  floor: 0xcf9354, floor2: 0xc4874a, grain: 0xb87a3f, // maple: base, alternate boards, grain
  key: 0x24418c, arc: 0xc68a4f, circle: 0x24418c,
  line: 0xfffdf8,
  outline: 0x14151c,      // the ink line around every body
  mine: { jersey: 0xf6f3ec, shade: 0xcfc9bd, trim: 0xff7a1a, shorts: 0xe4ded2, sock: 0xffffff, shoe: 0xf2f2f2, sole: 0xff7a1a, num: 0x14151c },
  theirs: { jersey: 0xc8323b, shade: 0x8f1f27, trim: 0xfffdf8, shorts: 0xa9262f, sock: 0xfffdf8, shoe: 0x14161f, sole: 0xfffdf8, num: 0xfffdf8 },
  skin: 0x9b7157, skinShade: 0x704f3c, skinLight: 0xbd8e70, // one neutral tone for everyone until a reviewed appearance table exists
  hair: 0x17110d,
  ball: 0xff7a1a, ballLine: 0x2a1407,
  rim: 0xff7a1a, net: 0xffffff, board: 0xffffff,
  handler: 0xffd23f,      // the ring under the man with the ball (yellow, as in V1)
  go: 0xff7a1a, navy: 0x14151c, chalk: 0xfffdf8,
  open: 0x3ddc84, tight: 0xff5a4e,
  stanchion: 0x1b2240, arm: 0x2a3047, // the hoop's base and the arm out to the backboard
  apron: 0x162457,        // the out-of-bounds band around the maple
  crowd: [0x2a2f45, 0x3a3f58, 0x1c2033, 0xff7a1a, 0xe8e2d6, 0x3e5bb5, 0x5a4a3c, 0x7b2d2d, 0x23356e], // fans' shirts in the stands
  fanSkin: [0x3b2c25, 0x5b4033], cheer: 0xfff4d8, // fans' heads; their hands up after a make
  shadow: 0x000000, gloss: 0xffffff // shadows and the call box's drop; the shine on the ball
} as const;

/** Every word on the court is Archivo Black-weight, as in the rest of the app. */
export const TYPE = { fontFamily: 'Archivo, system-ui, sans-serif', fontWeight: '900' } as const;

export type Kit = typeof LOOK.mine | typeof LOOK.theirs;

/** Bodies are drawn a little bigger than life so a player reads at 320 px; the floor and the spacing stay true. */
export const BODY_SCALE = 1.28;

export function shade(c: number, f: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return (Math.min(255, Math.round(r * f)) << 16) | (Math.min(255, Math.round(g * f)) << 8) | Math.min(255, Math.round(b * f));
}
