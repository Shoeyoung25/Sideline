const BB=require('../data.js'), E=require('../engine.js');
function lineup(ids){return ids.map(i=>BB.players[i]).sort((a,b)=>a.r.size-b.r.size||b.r.ply-a.r.ply);}
function rnd(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function draft(r){const pool=BB.players.slice(0,40).map(p=>p.id);const A=[],B=[];for(let k=0;k<10;k++){const i=Math.floor(r()*pool.length);(k%2?B:A).push(pool.splice(i,1)[0]);}return [lineup(A),lineup(B)];}
function run(po,pd,N,opt){opt=opt||{};const sh={};let pts=0,n=0,to=0,ft=0,oreb=0,three=0,fb=0,dur=0,hang=0,brk=0,scr=0;const types={};
  const r=rnd(7);
  for(let g=0;g<N;g++){const teams=opt.teams?opt.teams:draft(r);const sim=new E.Sim(teams,1000+g);sim.begin(0);let off=0;
    for(let k=0;k<6;k++){const before=sim.score[off];sim.startPossession(off,typeof po==='function'?po(sim,off):po,pd);const t0=sim.t;let guard=0;
      while(!sim.done&&guard++<3000)sim.step(1/30);if(!sim.done){hang++;sim.finish('to',0,false);}
      for(let q=0;q<36;q++)sim.step(1/30);
      if(k>=0){n++;pts+=sim.score[off]-before;types[sim.done.type]=(types[sim.done.type]||0)+1;dur+=sim.t-t0;}
      off=1-off;}
    sim.events.forEach(e=>{if(/offensive rebound/.test(e.txt))oreb++;if(/three/.test(e.txt)&&e.kind!=='i')three++;if(/Fast break/.test(e.txt))fb++;if(/broken up/.test(e.txt))brk++;});scr+=sim.nScr||0;(sim.shots||[]).forEach(x=>{const k=x[0];sh[k]=sh[k]||[0,0];sh[k][0]++;sh[k][1]+=x[1];});}
  const shs=Object.keys(sh).map(k=>k+':'+(sh[k][0]/n).toFixed(2)+'@'+(sh[k][1]/sh[k][0]).toFixed(2)).join(' ');
  return {ppp:(pts/n).toFixed(3),to:((types.to||0)/n).toFixed(2),ft:((types.ft||0)/n).toFixed(2),oreb:(oreb/n).toFixed(2),th:(three/n).toFixed(2),fb:(fb/n).toFixed(2),brk:(brk/n).toFixed(2),scr:(scr/n).toFixed(2),dur:(dur/n).toFixed(1),hang,shs};}
function fmt(r){return `ppp ${r.ppp} to ${r.to} ft ${r.ft} oreb ${r.oreb} fb ${r.fb} brk ${r.brk} scr ${r.scr} dur ${r.dur} hang ${r.hang} | ${r.shs}`;}
module.exports={run,fmt,BB,E,lineup,draft,rnd};
if(require.main===module){
  const D={style:'man',match:[0,1,2,3,4],cover:'drop',press:'normal',help:'help',after:'box'};
  console.log('--- offense styles vs base man');
  for(const st of ['motion','pnr','iso','post','dnk'])console.log(st,fmt(run({style:st,tempo:'set',after:'crash',plays:[]},D,300)));
  console.log('--- plays vs base man');
  for(const p of BB.PLAYS)console.log(p.id,fmt(run({style:'motion',tempo:'set',after:'crash',plays:[p]},D,200)));
}
