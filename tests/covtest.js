// zone shapes and ball-screen coverages against the playbook: points per possession
const T=require('./test.js'),C=require('../coach.js');const N=+process.argv[2]||110;
const Z={z23:[[-9,21],[9,21],[-13,9.5],[13,9.5],[0,8]],z32:[[0,27],[-11,19],[11,19],[-8,8],[8,8]],z131:[[0,26],[-14,17],[14,17],[0,15],[0,6]]};
function row(name,pd,ids){let line=name.padEnd(10),sum=0;ids.forEach(id=>{const r=T.run({style:'motion',plays:[C.PLAYS.find(p=>p.id===id)]},pd,N);line+=r.ppp.padStart(7);sum+= +r.ppp;});console.log(line+(sum/ids.length).toFixed(3).padStart(8));}
const all=C.PLAYS.map(p=>p.id);console.log(''.padEnd(10)+all.map(x=>x.padStart(7)).join('')+'     avg');
row('man',{style:'man',match:[0,1,2,3,4],cover:'drop',press:'normal',help:'help'},all);
for(const k in Z)row(k,{style:'zone',match:[0,1,2,3,4],press:'normal',help:'help',zone:{spots:Z[k]}},all);
const pn=['hpnr','ppop','horns','dho'];console.log(''.padEnd(10)+pn.map(x=>x.padStart(7)).join('')+'     avg');
for(const c of ['drop','hedge','switch','trap','stay'])row(c,{style:'man',match:[0,1,2,3,4],cover:c,press:'normal',help:'help'},pn);
