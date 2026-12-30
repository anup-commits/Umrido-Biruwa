from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess,zipfile,os
os.chdir(Path(__file__).parent)
urls={'ip':('https://www.kaggle.com/api/v1/datasets/download/rtlmhjbn/ip02-dataset',3158499040),'pv':('https://huggingface.co/datasets/mohanty/PlantVillage/resolve/main/data.zip',2184723441)}
def get(job):
 k,a,b=job
 p=Path(f'{k}.{a}.chunk')
 if not p.exists() or p.stat().st_size!=b-a:
  subprocess.run(['curl.exe','-fsSL','--retry','3','--max-time','160','-r',f'{a}-{b-1}',urls[k][0],'-o',str(p)],check=True)
 assert p.stat().st_size==b-a
 with open(k+'.zip','r+b') as f:
  f.seek(a);f.write(p.read_bytes())
 print(k,a,flush=True)
jobs=[]
for k,(url,size) in urls.items():
 with open(k+'.zip','wb') as f:f.truncate(size)
 get((k,size-35000000,size))
 z=zipfile.ZipFile(k+'.zip')
 print(k,len(z.filelist),z.namelist()[:3],z.namelist()[-3:],flush=True)
 end=size-35000000 if k=='ip' else max(x.header_offset+x.compress_size+500 for x in z.filelist if 'raw/color/' in x.filename)
 step=32000000
 jobs.extend((k,a,min(a+step,end)) for a in range(0,end,step))
with ThreadPoolExecutor(6) as pool:list(pool.map(get,sorted(jobs,key=lambda x:x[1])))
