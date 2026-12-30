"""Fit a small neural classifier on frozen MobileNetV2 features."""
import os
os.environ['OPENBLAS_NUM_THREADS']='4'
import numpy as np, zipfile, json, csv, time, sys
import zlib
from pathlib import Path
os.chdir(Path(__file__).parent)
rng=np.random.default_rng(2503)
plants=Path('plant.txt').read_text().splitlines()
codes=['PV'+str(i+1) for i in range(38)]+['IP'+str(i+1) for i in range(102)]
rice=['Bacterial leaf blight','Brown spot','Leaf smut']
codes += ['RI1','RI2','RI3']
doc_labels={'Corn leaf blight':11,'Tomato Septoria leaf spot':34,'Squash Powdery mildew leaf':26,
 'Raspberry leaf':24,'Potato leaf early blight':21,'Blueberry leaf':5,'Corn rust leaf':9,'Peach leaf':18,
 'Tomato leaf bacterial spot':29,'Tomato leaf late blight':32,'Potato leaf late blight':23,
 'Strawberry leaf':27,'Tomato mold leaf':33,'Apple Scab Leaf':1,'Apple leaf':4,'Apple rust leaf':3,
 'Tomato Early blight leaf':30,'Tomato leaf yellow virus':38,'Corn Gray leaf spot':8,
 'Bell_pepper leaf spot':19,'Soyabean leaf':25,'grape leaf':14,'grape leaf black rot':12,
 'Tomato leaf':31,'Bell_pepper leaf':20,'Cherry leaf':6,'Tomato leaf mosaic virus':37,
 'Tomato two spotted spider mites leaf':35}
def dataset():
 splits={n:s for s in ['train','test'] for n in Path(s+'.txt').read_text().splitlines()}
 rows=[]
 protected=set()
 for pattern in ['wild-*.jpg','seg-*.jpg']:
  for f in Path('.').glob(pattern):
   data=f.read_bytes();protected.add((zlib.crc32(data),len(data)))
 with zipfile.ZipFile('doc.zip') as dz:
  protected.update((i.CRC,i.file_size) for i in dz.filelist if '/test/' in i.filename)
 for k in ['pv','ip','rice','doc']:
  with zipfile.ZipFile(k+'.zip') as z:
   if k=='rice':
    for label in rice:
     ns=sorted(n for n in z.namelist() if label.lower() in n.lower() and n.lower().endswith('.jpg'))
     assert len(ns)==40,(label,len(ns))
     for i,n in enumerate(rng.permutation(ns)):splits[n]='test' if i<8 else 'train'
   for p in sorted((Path('features')/k).glob('*.npz')):
    with np.load(p) as f:
     x=f['x']
     for n,row in zip(f['names'].tolist(),x):
      if k=='doc':
       if '/train/' not in n:continue
       s='train'
       y=doc_labels[Path(n).parent.name]-1
      elif k=='ip':
       _,s,num,_=n.split('/')
       y=38+int(num)
      else:
       s=splits[n]
       y=plants.index(n.split('/')[2]) if k=='pv' else 140+next(i for i,label in enumerate(rice) if label.lower() in n.lower())
      info=z.getinfo(n)
      rows.append((s,k,n,y,(info.CRC,info.file_size),row))
   print(k,len(rows),flush=True)
 assert len(rows)>=129500, 'Run extraction first'
 seen=protected.copy()
 keep=[]
 for s in ('train','val','test'):
  for r in rows:
   if r[0]==s and r[4] not in seen:
    keep.append(r)
    seen.add(r[4])
 with open('manifest.csv','w',newline='',encoding='utf8') as f:
  w=csv.writer(f);w.writerow(['split','dataset','file','code','crc','size'])
  for s,k,n,y,(crc,size),_ in keep:w.writerow([s,k,n,codes[y],crc,size])
 return np.stack([r[-1] for r in keep]).astype('f'),np.array([r[3] for r in keep]),np.array([r[0] for r in keep]),np.array([r[1]=='doc' for r in keep])

def fit(x,y,split,field):
 # Class-balanced validation holdout for early stopping, no test examples used.
 tr=np.flatnonzero(split=='train')
 va=np.flatnonzero(split=='val')
 extra=np.concatenate([rng.permutation(tr[y[tr]==c])[:max(2,int(.05*sum(y[tr]==c)))] for c in list(range(38))+[140,141,142]])
 tr=np.setdiff1d(tr,extra)
 va=np.r_[va,extra]
 np.savez('indices.npz',train=tr,val=va,test=np.flatnonzero(split=='test'))
 mu=x[tr].mean(0);sd=x[tr].std(0).clip(.075)
 x-=mu;x/=sd
 n=len(codes)
 w=rng.normal(0,.038,(1280,384)).astype('f')
 b=np.zeros(384,'f')
 v=rng.normal(0,.05,(384,n)).astype('f')
 d=np.zeros(n,'f')
 params=[w,b,v,d]
 m=[np.zeros_like(p) for p in params]
 u=[np.zeros_like(p) for p in params]
 counts=np.bincount(y[tr],minlength=n)
 assert counts.min()>0
 weights=(np.median(counts)/counts)**.27
 best=-1;step=0
 for epoch in range(14):
  order=rng.permutation(np.r_[tr,np.tile(tr[field[tr]],4)])
  lr=.0013*(.12+.88*(1+np.cos(epoch*np.pi/14))/2)
  for start in range(0,len(tr),512):
   ix=order[start:start+512]
   xx=x[ix];yy=y[ix]
   h=np.maximum(xx@w+b,0)
   h*=((rng.random(h.shape,dtype='f')>.35)/.65).astype('f')
   logits=h@v+d
   g=np.exp(logits-logits.max(1,keepdims=True))
   g/=g.sum(1,keepdims=True)
   g[np.arange(len(ix)),yy]-=1
   g*=weights[yy,None]/len(ix)
   dh=(g@v.T)*(h>0)/.65
   step+=1
   for j,grad in enumerate([xx.T@dh,dh.sum(0),h.T@g,g.sum(0)]):
    m[j]*=.9;m[j]+=.1*grad
    u[j]*=.999;u[j]+=.001*grad**2
    params[j]-=lr*((m[j]/(1-.9**step))/(np.sqrt(u[j]/(1-.999**step))+1e-8)+.01*params[j])
  logits=np.maximum(x[va]@w+b,0)@v+d
  acc=logits.argmax(1)==y[va]
  score=np.mean([acc[y[va]==i].mean() for i in range(n)])
  print('epoch',epoch+1,'validation macro recall',round(score,5),time.strftime('%H:%M:%S'),flush=True)
  if score>best:
   best=score
   # Temperature selected on validation negative log likelihood.
   def loss(t):
    a=logits/t;a-=a.max(1,keepdims=True)
    return (np.log(np.exp(a).sum(1))-a[np.arange(len(va)),y[va]]).mean()
   temp=min(np.arange(.5,4,.05),key=loss)
   np.savez('head.npz',mu=mu,sd=sd,w=w,b=b,v=v,d=d,temp=temp,codes=codes,epoch=epoch+1)
 print('sizes',len(tr),len(va),sum(split=='test'),flush=True)
if __name__=='__main__':fit(*dataset())
