# run from the folder where matrix.js wrote matrix.json. Loads it into the computer coach's tables in coach.js
import json,re,os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
m=json.load(open('matrix.json')); t=m['table']; avg=m['avg']
kind={'hpnr':'pnr','ppop':'pnr','horns':'pnr','pin':'screen','flare':'screen','dho':'drive','weave':'drive','gng':'cut','back':'cut','post':'post','iso':'drive','dnk':'drive'}
kt={}
for pid,row in t.items(): kt.setdefault(kind[pid],[]).append(row)
kt={k:[round(sum(r[i] for r in v)/len(v),2) for i in range(len(avg))] for k,v in kt.items()}
js=lambda d: '{ '+', '.join('%s: [%s]'%(k,', '.join('%.2f'%x for x in v)) for k,v in d.items())+' }'
p=os.path.join(R,'coach.js'); s=open(p).read()
s=re.sub(r"C\.TABLE = \{.*?\};", "C.TABLE = "+js(t)+";", s, count=1, flags=re.S)
s=re.sub(r"var KTAB = \{.*?\};", "var KTAB = "+js(kt)+";", s, count=1, flags=re.S)
s=re.sub(r"var BASE = \[.*?\];", "var BASE = [%s];"%', '.join('%.2f'%x for x in avg), s, count=1)
open(p,'w').write(s); print(avg)
