"""Score the frozen test partitions and exercise the complete /detect route."""
import os, sys, csv, json, zipfile, time, tempfile, zlib
from pathlib import Path
os.environ['OPENBLAS_NUM_THREADS']='2'
import numpy as np
os.chdir(Path(__file__).parent)
sys.path.insert(0,str(Path('release').resolve()))
from fastapi.testclient import TestClient
import main, local_model as model
from PIL import Image
from io import BytesIO
from collections import Counter

out=Path('metrics');out.mkdir(exist_ok=True)
summary={}
codes=model.model['codes'].tolist()
def report(k,expected,actual,shown):
 n=len(expected)
 ok=sum(y==p for y,p in zip(expected,actual))
 final=sum(y==p for y,p in zip(expected,shown))
 attempts=sum(p in codes for p in shown)
 row=dict(n=n,correct=ok,top1=round(100*ok/n,2),returned=attempts,
          correct_returned=final,coverage=round(100*attempts/n,2),
          accuracy_when_returned=round(100*final/max(1,attempts),2))
 summary[k]=row;print(k,row,flush=True)
rows=list(csv.DictReader(open('manifest.csv',encoding='utf8')))
indices=np.load('indices.npz')
seen={(int(r['crc']),int(r['size'])) for r in rows}
examples=[]
with open(out/'per-class.csv','w',encoding='utf-8-sig',newline='') as f:
 writer=csv.writer(f)
 writer.writerow(['code','label','training','validation','test','top1 correct','top1 percent','correct after guard','abstain or reject'])
 counts={s:Counter(rows[i]['code'] for i in indices[s]) for s in ['train','val','test']}
 for k in ('pv','ip','rice'):
  lookup={r['file']:r['code'] for r in rows if r['split']=='test' and r['dataset']==k}
  expected=[];actual=[];shown=[]
  for path in sorted(Path('features',k).glob('*.npz')):
   with np.load(path) as g:
    names=g['names'].tolist()
    ids=[i for i,n in enumerate(names) if n in lookup]
    if not ids:continue
    x=g['x'][ids].astype('f')
    p=model.scores(x)
    predicted=model.model['codes'][p.argmax(1)]
    valid=model.accepted(p)&~model.unrelated(x)
    expected.extend(lookup[names[i]] for i in ids)
    actual.extend(predicted.tolist())
    shown.extend(np.where(valid,predicted,'NONE').tolist())
  assert len(expected)==len(lookup)
  report(k,expected,actual,shown)
  for code in sorted(set(expected),key=codes.index):
   a=[i for i,y in enumerate(expected) if y==code]
   c=sum(actual[i]==code for i in a)
   writer.writerow([code,main.LABELS[code],counts['train'][code],counts['val'][code],len(a),c,round(100*c/len(a),2),sum(shown[i]==code for i in a),sum(shown[i]=='NONE' for i in a)])
  with zipfile.ZipFile(k+'.zip') as z:
   names=sorted(lookup)
   for i in np.linspace(0,len(names)-1,12,dtype=int):
    n=names[i];examples.append((k,n,lookup[n],z.read(n)))
mapping={'Potato leaf early blight':'PV21','Potato leaf late blight':'PV23','Tomato Early blight leaf':'PV30','Tomato leaf late blight':'PV32'}
with zipfile.ZipFile('doc.zip') as z:
 for n in z.namelist():
  if '/test/' in n and Path(n).parent.name in mapping and not n.endswith('/'):
   examples.append(('PlantDoc',n,mapping[Path(n).parent.name],z.read(n)))
for k in ('wild','seg'):
 for p in sorted(Path('.').glob(k+'-PV*.jpg')):
  examples.append((k,p.name,p.name.split('-')[1],p.read_bytes()))
examples.append(('negative','dog.jpg','invalid',Path('dog.jpg').read_bytes()))
timings=[]
with tempfile.TemporaryDirectory() as tmp:
 main.DB=Path(tmp)/'test.db';main.initialize()
 with TestClient(main.app) as c:
  for dataset,n,y,raw in examples:
   fingerprint=zlib.crc32(raw),len(raw)
   if dataset not in ('pv','ip','rice') and fingerprint in seen:
    print('duplicate',n);continue
   seen.add(fingerprint)
   kind=Image.open(BytesIO(raw)).format
   t=time.perf_counter()
   r=c.post('/api/v1/detect',files={'file':('sample.jpg',raw,Image.MIME[kind])})
   seconds=time.perf_counter()-t
   body=r.json()
   code=body.get('code','invalid' if r.status_code==422 else 'error')
   timings.append((dataset,n,y,code,body.get('model_score'),r.status_code,round(seconds,4)))
  assert c.get('/api/v1/history').status_code==200
with open(out/'api-tests.csv','w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['dataset','sample','expected','response','score','http','seconds']);w.writerows(timings)
for name in sorted({r[0] for r in timings}):
 t=[r for r in timings if r[0]==name]
 summary['API '+name]={'n':len(t),'exact':sum(r[2]==r[3] for r in t),'uncertain':sum(r[3]=='NONE' for r in t),'rejected':sum(r[5]!=200 for r in t)}
secs=[r[-1] for r in timings]
summary['latency_seconds']={'n':len(secs),'median':float(np.median(secs)),'p95':float(np.percentile(secs,95)),'max':max(secs),'mean':float(np.mean(secs))}
summary['split_sizes']={k:len(indices[k]) for k in counts}
summary['chosen_epoch']=int(model.model['epoch'])
print(summary,flush=True)
(out/'results.json').write_text(json.dumps(summary,indent=2))
