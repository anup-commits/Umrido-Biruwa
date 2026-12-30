import numpy as np, zipfile, io, time, os, sys
from PIL import Image, ImageOps
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import onnxruntime as ort
os.chdir(Path(__file__).parent)
B=32
opt=ort.SessionOptions()
opt.enable_mem_pattern=False
opt.add_free_dimension_override_by_name('batch_size',B)
opt.intra_op_num_threads=2
session=ort.InferenceSession('encoder.onnx',opt,providers=[('DmlExecutionProvider',{'device_id':int(os.getenv('GPU_INDEX','1'))})])
print(session.get_providers(),flush=True)
pool=ThreadPoolExecutor(5)
def decode(data):
 try:
  im=Image.open(io.BytesIO(data))
  im.draft('RGB',(224,224))
  return np.asarray(ImageOps.exif_transpose(im).convert('RGB').resize((224,224),Image.Resampling.BILINEAR))
 except Exception as e:
  print('decode error',str(e),flush=True)
  return None
def process(k,z,names):
 dest=Path('features')/k
 dest.mkdir(parents=True,exist_ok=True)
 for start in range(0,len(names),1024):
  target=dest/f'{start:06}.npz'
  if target.exists():continue
  files=names[start:start+1024]
  feats=[];good=[]
  for j in range(0,len(files),B):
   part=files[j:j+B]
   wait=0
   while True:
    try:
     raw=[z.read(n) for n in part]
     break
    except (zipfile.BadZipFile,EOFError) as e:
     wait+=1
     if wait%12==1:print('waiting',k,part[0],e,flush=True)
     if wait>400:raise
     time.sleep(5)
   ims=[]
   for n,im in zip(part,pool.map(decode,raw)):
    if im is not None:good.append(n);ims.append(im)
   if not ims:continue
   x=np.zeros((B,224,224,3),np.float32)
   x[:len(ims)]=ims
   x-=np.array([123.675,116.28,103.53],np.float32)
   x/=np.array([58.395,57.12,57.375],np.float32)
   out=session.run(None,{'input':np.ascontiguousarray(x.transpose(0,3,1,2))})[0]
   feats.append(out.reshape(B,-1)[:len(ims)].copy())
  np.savez(target,x=np.vstack(feats).astype('f2'),names=good)
  print(k,start+len(files),len(names),time.strftime('%H:%M:%S'),flush=True)
for k in sys.argv[1:]:
 with zipfile.ZipFile(k+'.zip') as z:
  names=[n for n in z.namelist() if not n.endswith('/') and (n.startswith('raw/color/') if k=='pv' else n.lower().endswith(('.jpg','.jpeg','.png')))]
  process(k,z,names)
