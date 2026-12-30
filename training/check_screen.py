import os,sys,csv,zlib,zipfile,io,time
os.environ['OPENBLAS_NUM_THREADS']='1'
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,'improved')
import local_model as m
rows=list(csv.DictReader(open('manifest.csv',encoding='utf8')))
known={(int(r['crc']),int(r['size'])) for r in rows}
seen=known.copy()
cases=[]
for name in ['PlantDoc','wild','seg']:
 with zipfile.ZipFile('doc.zip') as z:
  for r in csv.DictReader(open('metrics/api-tests.csv',encoding='utf-8-sig')):
   if r['dataset']==name:
    cases.append((name,r['sample'],r['expected'],z.read(r['sample']) if name=='PlantDoc' else Path(r['sample']).read_bytes()))
for f in sorted(Path('.').glob('fresh-*.jpg')):
 cases.append(('fresh',f.name,f.name.split('-')[1],f.read_bytes()))
out=[]
for name,n,y,raw in cases:
 key=zlib.crc32(raw),len(raw)
 if key in seen:continue
 seen.add(key)
 x=m.features_for(Image.open(io.BytesIO(raw)))
 p=m.scores(x)
 old='invalid' if m.unrelated(x)[0] else (m.model['codes'][p.argmax()] if m.accepted(p)[0] else 'uncertain')
 crop='potato' if y in ('PV21','PV23') else 'tomato'
 def run(c):
  status,code,s=m.decide(x,c)
  return code if status=='possible' else status
 out.append([name,n,y,old,run(''),run(crop)])
with open('field-test.csv','w',newline='',encoding='utf-8-sig') as f:
 w=csv.writer(f);w.writerow(['dataset','photo','expected','old','auto','selected']);w.writerows(out)
for name in ['prior','fresh']:
 a=[r for r in out if (r[0]=='fresh')==(name=='fresh')]
 print(name,len(a),[(sum(r[i]==r[2] for r in a),sum(r[i]=='uncertain' for r in a),sum(r[i]=='invalid' for r in a)) for i in (3,4,5)],flush=True)
for k in ('neg','doc','ip','pv','rice'):
 tests={r['file'] for r in rows if r['dataset']==k and r['split']=='test'}
 old=new=total=0
 for path in Path('features',k).glob('*.npz'):
  data=np.load(path);ids=[j for j,n in enumerate(data['names']) if n in tests or (k=='doc' and '/test/' in n) or n.startswith('test/')]
  if not ids:continue
  x=data['x'][ids].astype('f')
  old+=m.unrelated(x).sum();new+=(m.domains(x)[:,3]>=.65).sum();total+=len(ids)
 print(k,total,old,new,flush=True)

