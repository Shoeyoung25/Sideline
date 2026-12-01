// each defensive look, held for a whole game, against the Normal computer offense on dealt teams: points per possession allowed
const BB=require('../data.js'),E=require('../engine.js'),C=require('../coach.js');const N=+process.argv[2]||160;
function go(mk){let pts=0,n=0;for(let g=0;g<N;g++){const rand=C.rng(77+g);const G={teams:C.deal(300+g),off:0,score:[0,0],hist:[],hot:{},calls:[[],[]]};const match=C.bestMatch(G.teams[1],G.teams[0]);
  for(let k=0;k<6;k++){const pick=C.aiOff(G,0,1,rand,G.calls[1]);const call=mk(match,G,rand);G.calls[1].push(call);const r=C.run(G,C.offPlan(pick.play,G,false,pick.fb),C.defPlan(call,G.teams[1]),g*31+k);pts+=r.pts;n++;G.hist.push({off:0,pid:pick.base.id,kind:C.KIND[pick.base.id],pts:r.pts,whoSlot:r.who>=0?r.who%5:-1,sch:call.sch});}}return (pts/n).toFixed(3);}
console.log('natural man',go(()=>({sch:'man',cover:'drop',match:[0,1,2,3,4]})));
C.LOOKS.forEach(L=>console.log(JSON.stringify(L).padEnd(34),go(m=>Object.assign({match:m},L))));
console.log('AI normal',go((m,G,rand)=>C.aiDef(G,1,1,rand)),' AI hard',go((m,G,rand)=>C.aiDef(G,1,2,rand)));
