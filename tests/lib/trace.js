// The decision trace: watches the V2 engine make its decisions without changing a thing (no random number is drawn, nothing is
// evaluated that the engine did not evaluate itself). It wraps the engine's decision moments from the outside and, each time the
// man with the ball commits (a shot, a pass, a drive, a post-up), records which moments led there, the clock and the play state.
//   const T = require('./lib/trace.js'); T.install(E); ... sims run ... T.take() -> the records since the last take
const MOMENTS = ['updOffense', 'runBeats', 'decide', 'live', 'scan', 'swing', 'extraPass', 'kickOut', 'drawnRead', 'tryOptions', 'audible', 'floater', 'cutThrough', 'transRead', 'updTrans', 'transition', 'fastBreak', 'startBeat', 'resetStep', 'advance', 'call'];
const ACTIONS = { shoot: 'shot', pass: 'pass', startDrive: 'drive', postUp: 'post' };
let recs = [], installed = false;
function install(E) {
  if (installed) return; installed = true;
  const P = E.Sim.prototype;
  MOMENTS.forEach((name) => {
    const f = P[name]; if (typeof f !== 'function') return;
    P[name] = function () { const st = this._tst || (this._tst = []); st.push(name); const ev0 = this.events.length; this._tev = this._tev || []; this._tev.push(ev0); try { return f.apply(this, arguments); } finally { st.pop(); this._tev.pop(); } };
  });
  Object.keys(ACTIONS).forEach((name) => {
    const f = P[name]; if (typeof f !== 'function') return;
    P[name] = function (H) {
      const st = this._tst || [], o = this.o, inGather = name === 'shoot' && this.relNow; // V2: the release of a shot already chosen at the gather is not a new decision
      if (!inGather && !(name === 'pass' && o && o.safe) && st.length) {
        const ev0 = this._tev && this._tev.length ? this._tev[0] : this.events.length, said = this.events.slice(ev0).filter((e) => e.kind === 'play' || e.kind === 'i').map((e) => e.txt).pop() || '';
        recs.push({ path: st.join('>'), act: ACTIONS[name], sc: this.sc, t: this.t, play: !!(o && o.beats && !o.gen), gen: !!(o && o.gen), phase: o ? o.phase : '', fr: o ? o.fr : 1, said: said.replace(/^[^ ]+ /, ''), who: H ? H.i : -1, sim: this });
      }
      return f.apply(this, arguments);
    };
  });
}
function take() { const r = recs; recs = []; return r; }
module.exports = { install, take, MOMENTS };
