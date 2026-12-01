// every playbook play against every scheme: points per possession. Writes matrix.json for the computer coach's table.
const T=require('./test.js'),C=require('./coach.js');const B={match:[0,1,2,3,4]};
const N=+process.argv[2]||150;const plays=C.PLAYS,SCH=['man','switch','zone','press'],out={},col=[0,0,0,0];
console.log('play'.padEnd(8)+SCH.map(k=>k.padStart(8)).join(''));
for(const p of plays){out[p.id]=[];let line=p.id.padEnd(8);SCH.forEach((k,i)=>{const r=T.run({style:'motion',plays:[p]},Object.assign({},C.defPlan({sch:k}),B),N);line+=r.ppp.padStart(8);out[p.id].push(+(+r.ppp).toFixed(2));col[i]+= +r.ppp;});console.log(line);}
console.log('avg'.padEnd(8)+col.map(v=>(v/plays.length).toFixed(3).padStart(8)).join(''));
require('fs').writeFileSync('matrix.json',JSON.stringify({table:out,avg:col.map(v=>+(v/plays.length).toFixed(3))}));
