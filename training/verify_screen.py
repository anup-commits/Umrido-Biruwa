from PIL import Image
from io import BytesIO
import os,sys,csv,time,zipfile,tempfile
os.environ['OPENBLAS_NUM_THREADS']='1'
sys.path.insert(0,'improved')
from pathlib import Path
from fastapi.testclient import TestClient
import main,numpy as np
from collections import Counter
rows=[]
with tempfile.TemporaryDirectory() as tmp,TestClient(main.app) as c:
 main.DB=Path(tmp)/'history.db'
 main.initialize()
 def check(raw,crop):
  start=time.perf_counter()
  r=c.post('/api/v1/detect',files={'file':('image.jpg',raw,Image.MIME[Image.open(BytesIO(raw)).format])},data={'crop_type':crop})
  assert r.status_code in (200,422,415),r.text
  return ('invalid' if r.status_code!=200 else 'uncertain' if r.json()['code']=='NONE' else r.json()['code']),round(time.perf_counter()-start,4)
 with zipfile.ZipFile('doc.zip') as doc:
  for r in csv.DictReader(open('field-test.csv',encoding='utf-8-sig')):
   n=r['photo'];y=r['expected']
   raw=doc.read(n) if r['dataset']=='PlantDoc' else Path(n).read_bytes()
   crop='potato' if y in ('PV21','PV23') else 'tomato'
   pred,t=check(raw,crop)
   rows.append([r['dataset'],n,crop,y,r['old'],r['auto'],pred,t])
 with zipfile.ZipFile('neg.zip') as z:
  nn=sorted(n for n in z.namelist() if n.startswith('test/'))
  for n in np.random.default_rng(42).choice(nn,100,replace=False):
   pred,t=check(z.read(n),'tomato')
   rows.append(['negative',n,'tomato','invalid','','',pred,t])
 for name,crop in [('dog','rice'),('aphid','tomato'),('Potato___Late_blight','tomato'),('Potato___Late_blight','potato'),('leaf','wheat')]:
  print(name,crop,check(Path(name+'.jpg').read_bytes(),crop))
with open('api-screen.csv','w',newline='',encoding='utf-8-sig') as f:
 w=csv.writer(f);w.writerow(['dataset','file','crop','expected','old','new_auto','new_selected_api','seconds']);w.writerows(rows)
for group in ['PlantDoc','wild','seg','fresh','negative']:
 sub=[r for r in rows if r[0]==group]
 print(group,len(sub),sum(r[3]==r[6] for r in sub),sum(r[6]=='uncertain' for r in sub),sum(r[6]=='invalid' for r in sub))
print(np.percentile([r[-1] for r in rows],[50,95,100]))

