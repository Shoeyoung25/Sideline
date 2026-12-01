// plays every level with every playbook play and freelance style, and reports how often each meets the goal
const BB=require('../data.js'),E=require('../engine.js');require('../levels.js');
const N=+process.argv[2]||150, only=process.argv[3];
const byName=n=>{const p=BB.players.find(x=>x.name===n);if(!p)throw new Error('no player '+n);return p;};
function tryOnce(teams,po,pd,seed){const sim=new E.Sim(teams,seed);sim.begin(0);sim.sharp=1.1;sim.startPossession(0,po,pd);let g=0;while(!sim.done&&g++<3600)sim.step(1/30);if(!sim.done)sim.finish('to',0,false);for(let q=0;q<30;q++)sim.step(1/30);
  const ls=sim.lastShot||{};return {pts:sim.score[0],type:ls.type,who:ls.i};}
let bad=0;
for(const L of BB.LEVELS){ if(only&&L.id!==only)continue;
  const you=L.you.map(byName),them=L.them.map(byName),teams=[you,them];let line=L.id+' '+L.name.padEnd(18)+' tries '+L.tries+' |';let pLevel=1,stageBest=[];
  L.stages.forEach((st,si)=>{const pd=BB.levelDef(st,them,you);const cands=[];
    for(const p of BB.PLAYS)cands.push([p.name,{style:'motion',plays:[p]}]);
    for(const s of ['motion','pnr','iso','post','dnk'])cands.push(['free:'+s,{style:s,plays:[]}]);
    const res=cands.map(([nm,po])=>{let ok=0,pts=0;for(let i=0;i<N;i++){const r=tryOnce(teams,po,pd,5000+i*7+si);pts+=r.pts;r.cum=r.pts;if(st.goal.k==='pts'){ } else if(BB.goalMet(st.goal,r))ok++;}
      return [nm,st.goal.k==='pts'?pts/N:ok/N];}).sort((a,b)=>b[1]-a[1]);
    const free=res.filter(r=>r[0].startsWith('free:')),fa=free.reduce((s,r)=>s+r[1],0)/free.length, med=res[Math.floor(res.length/2)][1];
    stageBest.push([res[0][1],med,st.goal.k]);
    line+=` S${si+1} ${st.goal.k}${st.goal.n||''}: best ${res[0][0]} ${res[0][1].toFixed(2)}, 2nd ${res[1][0]} ${res[1][1].toFixed(2)}, median ${med.toFixed(2)}, freelance ${fa.toFixed(2)} |`;});
  // chance to clear the level with the best play and with a median play (independent tries, stages in order)
  function clear(idx){ if(L.stages[0].goal.k==='pts'){ // rough: points per possession times tries against the target
      const ppp=stageBest[0][idx];return 'exp '+(ppp*L.tries).toFixed(1)+' of '+L.stages[0].goal.n; }
    const ps=stageBest.map(s=>s[idx]);const S=ps.length;let dp=new Array(S+1).fill(0);dp[0]=1;for(let t=0;t<L.tries;t++){const nd=dp.slice();for(let s=0;s<S;s++){nd[s]-=dp[s]*ps[s];nd[s+1]+=dp[s]*ps[s];}dp=nd;}return dp[S].toFixed(2);}
  console.log(line+' CLEAR best '+clear(0)+' median '+clear(1));
}
