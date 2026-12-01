// is taking one man away worth it? Same teams and plays, with and without each focus on their best player / worst shooter
const BB=require('../data.js'),E=require('../engine.js'),C=require('../coach.js');const N=+process.argv[2]||300;
function go(mk){let pts=0,n=0;for(let g=0;g<N;g++){const rand=C.rng(77+g);const G={teams:C.deal(300+g),off:0,score:[0,0],hist:[],hot:{},calls:[[],[]]};const O=G.teams[0].map(C.P);let star=0,worst=0;for(let k=1;k<5;k++){if(O[k].r.ovr>O[star].r.ovr)star=k;if(O[k].c.sht<O[worst].c.sht)worst=k;}
  const match=C.bestMatch(G.teams[1],G.teams[0]);for(let k=0;k<5;k++){const pick=C.aiOff(G,0,1,rand,[]);const call=mk(star,worst,match);if(!call)continue;const r=C.run(G,C.offPlan(pick.play,null),C.defPlan(call),g*31+k);pts+=r.pts;n++;}}return (pts/n).toFixed(3);}
console.log('man, natural matchups',go((s,w,m)=>({sch:'man',match:[0,1,2,3,4]})),' best fit',go((s,w,m)=>({sch:'man',match:m})));
for(const k of ['dbl','deny','sag'])console.log(k,'star',go((s,w,m)=>({sch:'man',match:m,focus:{k,s}})),' worst shooter',go((s,w,m)=>({sch:'man',match:m,focus:{k,s:w}})));
