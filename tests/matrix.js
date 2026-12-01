// every playbook play against every defensive look: points per possession. Writes matrix.json for the computer coach's table.
// node matrix.js [games] [only these look numbers, e.g. 4,5,6]: with a list, only those columns are re-measured and merged in.
const T=require('./test.js'),C=require('../coach.js'),fs=require('fs');
const N=+process.argv[2]||120,only=process.argv[3]?process.argv[3].split(',').map(Number):null;const plays=C.PLAYS,L=C.LOOKS;
const old=only&&fs.existsSync('matrix.json')?JSON.parse(fs.readFileSync('matrix.json')).table:{},out={};
const nm=L.map(l=>l.sch==='zone'?l.zone:l.sch==='man'?l.cover:l.sch);console.log('play'.padEnd(7)+nm.map(k=>k.padStart(7)).join(''));
for(const p of plays){out[p.id]=(old[p.id]||[]).slice();let line=p.id.padEnd(7);L.forEach((k,i)=>{if(!only||only.indexOf(i)>=0)out[p.id][i]=+(+T.run({style:'motion',plays:[p]},C.defPlan(Object.assign({match:[0,1,2,3,4]},k)),N).ppp).toFixed(2);line+=out[p.id][i].toFixed(2).padStart(7);});console.log(line);}
const avg=L.map((k,i)=>+(plays.reduce((s,p)=>s+out[p.id][i],0)/plays.length).toFixed(3));console.log('avg'.padEnd(7)+avg.map(v=>v.toFixed(2).padStart(7)).join(''));
fs.writeFileSync('matrix.json',JSON.stringify({table:out,avg}));
