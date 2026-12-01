// how much does each level of the computer coach actually help? Same dealt teams, one side's level varied.
const BB=require('../data.js'),E=require('../engine.js'),C=require('../coach.js');const N=+process.argv[2]||40;
function ppp(lo,ld){let pts=0,n=0;for(let g=0;g<N;g++){const rand=C.rng(500+g);const G={teams:C.deal(900+g),off:0,score:[0,0],hist:[],hot:{},calls:[[],[]]};let calls=[];
  for(let k=0;k<6;k++){const pick=C.aiOff(G,0,lo,rand,calls);const call=C.aiDef(G,1,ld,rand);calls.push(call);G.calls[1].push(call);const r=C.run(G,C.offPlan(pick.play,G),C.defPlan(call),g*50+k);pts+=r.pts;n++;
    G.hist.push({off:0,pid:pick.base.id,kind:C.KIND[pick.base.id],play:pick.play,pts:r.pts,whoSlot:r.who>=0?r.who%5:-1,sch:call.sch});}}
  return (pts/n).toFixed(3);}
console.log('offense level 0/1/2 vs normal defense:',ppp(0,1),ppp(1,1),ppp(2,1));
console.log('defense level 0/1/2 vs normal offense:',ppp(1,0),ppp(1,1),ppp(1,2));
