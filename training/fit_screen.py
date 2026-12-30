"""Train the domain gate and field classifier using only training rows."""
import os
os.environ['OPENBLAS_NUM_THREADS']='4'
from pathlib import Path
import numpy as np, csv, zlib
rng=np.random.default_rng(37)
rows=list(csv.DictReader(open('manifest.csv',encoding='utf8')))
train=[rows[i] for i in np.load('indices.npz')['train']]
reserved={(zlib.crc32(p.read_bytes()),p.stat().st_size) for p in Path('.').glob('fresh-*.jpg')}
print("cross-source duplicates",sum((int(r['crc']),int(r['size'])) in reserved for r in train))
sets=[]
for src in ['pv','doc','rice','ip','neg']:
 keys={r['file']:r['code'] for r in train if r['dataset']==src}
 if len(keys)>6000:keys={n:keys[n] for n in rng.choice(list(keys),6000,replace=False)}
 feats=[];labels=[]
 for f in sorted(Path('features',src).glob('*.npz')):
  data=np.load(f);x=data['x']
  for j,n in enumerate(data['names'].tolist()):
   if n in keys or (src=='neg' and n.startswith('train/')):
    feats.append(x[j]);labels.append(keys.get(n))
 print(src,len(feats),flush=True)
 x=np.array(feats,'f')
 if src=='doc':
  Y=np.eye(38,dtype='f')[[int(c[2:])-1 for c in labels]]
  center=x.mean(0)
  F=x-center
  F/=np.maximum(np.linalg.norm(F,axis=1,keepdims=True),1e-6)
  K=F@F.T
  A=np.linalg.solve(K+K**2+np.eye(len(x),dtype='f')*.35,Y)
  Z=K+K**2
 sets.append(x)
X=np.vstack(sets)
mu=X.mean(0);sd=X.std(0).clip(.12)
X=(X-mu)/sd
Y=np.repeat(np.eye(4,dtype='f')[[0,1,0,2,3]],[len(x) for x in sets],axis=0)
W=np.zeros((1280,4),'f');b=np.zeros(4,'f')
for epoch in range(25):
 order=rng.permutation(len(X))
 for j in range(0,len(X),256):
  ix=order[j:j+256];x=X[ix];z=x@W+b
  p=np.exp(z-z.max(1,keepdims=True))
  err=(p/p.sum(1,keepdims=True)-Y[ix])/len(x)
  W-=.025*(x.T@err+.001*W)
  b-=.025*err.sum(0)
np.savez_compressed('improved/screen.npz',mu=mu,sd=sd,w=W,b=b,center=center,F=F.astype('f2'),A=A)

