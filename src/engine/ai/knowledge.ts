// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* KNOWLEDGE: what defenders know (the coach's pointers, a play they have seen, the actions a team keeps running) (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { clamp, dist, pd } from '../core';
import { Sim } from '../sim';

Sim.prototype.knowNote = function (G, M, ok) { var d = this.d; if (d.toldK[G.slot]) return; d.toldK[G.slot] = 1; this.tag(ok > 0 ? 18 : 20, G); this.ev(ok > 0 ? G.name + ' has seen this one and is a step ahead of ' + M.name + '.' : G.name + ' thinks he knows what is coming and guesses wrong on ' + M.name + '.', 'i'); };
Sim.prototype.knowLanes = function (i) { // a defender who reads the play sits in the lane of the pass it is building to
  var o = this.o, d = this.d, self = this; if (o.gen || !d.knows) return;
  [o.beats[i], o.beats[i + 1]].forEach(function (bt) { (bt || []).forEach(function (a) { if (a.k !== 'pass') return; var T = self.op(a.to), G = T && self.guardOf(T); if (!G || !d.knows[G.slot]) return;
    if (d.knows[G.slot] === 1) { d.sit[G.slot] = Math.max(d.sit[G.slot] || 0, self.t + 2.2); self.knowNote(G, T, 1); } else if (!d.toldK[G.slot]) { G.stun = Math.max(G.stun, 1.0); self.knowNote(G, T, -1); } }); });
};
// an offensive foul or a violation: the whistle goes, the ball goes the other way (a dead ball, so no fast break)
// how much this defender leans toward the family of actions the offense keeps running (0 to 1): the coach's scouting, read with IQ
Sim.prototype.famQ = function (D, k) { var f = this.d && this.d.fam; if (!f || !f.q || !D || (k && f.k !== k && !(k === 'scr' && (f.k === 'pnr' || f.k === 'screen')))) return 0; return f.q * clamp((D.r.diq - 60) / 35, 0.15, 1); };
// the coach's pointers: the nearest spot of kind k within r feet of (x, y), and whether defender q took the pointer in
Sim.prototype.spotNear = function (x, y, k, r, sp) { sp = sp || (this.d ? this.d.spots : null); var b = null, bd = r; if (sp) for (var i = 0; i < sp.length; i++) { if (sp[i].k !== k) continue; var dd = dist(x, y, sp[i].x, sp[i].y); if (dd < bd) { bd = dd; b = sp[i]; } } return b; };
Sim.prototype.heeds = function (q) { return !!(q && this.d && this.d.heed && this.d.heed[q.slot]); };
// the spot of kind k near (x, y) that defender D acts on: one his coach pointed to (if he took the pointer in), or, if he has seen
// this action before and read it, the same spot found on his own (where the screen comes, where the ball is going)
Sim.prototype.spotFor = function (D, x, y, k, r) {
  var d = this.d; if (!D || !d || !d.anySp) return null;
  var z = this.heeds(D) ? this.spotNear(x, y, k, r) : null;
  if (!z && d.mspots && d.knows && d.knows[D.slot] === 1 && this.o && !this.o.gen) z = this.spotNear(x, y, k, r, d.mspots);
  return z;
};
Sim.prototype.spotNote = function (z, G, c, txt, M) { if (!z || z.told > 1) return; if (z.mem) { if (M) this.knowNote(G, M, 1); return; } z.told++; this.tag(c, G); this.ev(txt, 'i'); };
// the steal pointer: the defender of the man the pass goes to is sitting on it (he took the pointer in, he is near, and he is not beaten)
Sim.prototype.jumper = function (T) { if (!this.d || !this.d.anySp) return null; var G = this.guardOf(T); if (!G || G.stun > 0.1 || pd(G, T) >= 10) return null; var z = this.spotFor(G, T.tx, T.ty, 'steal', 6.5) || this.spotFor(G, T.x, T.y, 'steal', 6.5); return z ? { G: G, z: z } : null; };
Sim.prototype.denier = function (T) { if (!this.d || !this.d.anySp) return null; var G = this.guardOf(T); if (!G || G.stun > 0.1 || pd(G, T) >= 8) return null; var z = this.spotFor(G, T.tx, T.ty, 'deny', 6) || this.spotFor(G, T.x, T.y, 'deny', 6); return z ? { G: G, z: z } : null; };
