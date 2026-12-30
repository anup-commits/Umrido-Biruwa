from pathlib import Path
import os,zipfile,subprocess,sys,struct,zlib,concurrent.futures
os.chdir(Path(__file__).parent)
k=sys.argv[1]
url,offset,index=('https://huggingface.co/datasets/uqtwei2/PlantWild/resolve/main/plantwild.zip',2702493416,'wild.tail') if k=='wild' else ('https://zenodo.org/records/17719108/files/plantseg.zip',1051281724,'seg.complete')
z=zipfile.ZipFile(index)
targets={'potato early blight':'PV21','potato late blight':'PV23','tomato early blight':'PV30','tomato late blight':'PV32'}
def sample(item):
 label,code=item
 files=[i for i in z.filelist if label in i.filename.lower().replace('_',' ').replace('-',' ') and i.filename.lower().endswith(('.jpg','.jpeg','.png')) and 'mask' not in i.filename.lower()][-25:]
 if k=='seg':
  files=[i for i in z.filelist if '/images/test/' in i.filename and label in i.filename.lower().replace('_',' ')][:1]
 if not files:return
 a=files[0].header_offset+offset
 b=files[-1].header_offset+offset+files[-1].compress_size+512
 print(code,a,b-a,flush=True)
 if b-a>12000000:return
 data=subprocess.check_output(['curl.exe','-fsSL','--max-time','220','--retry','2','-r',f'{a}-{b}',url])
 for j,i in enumerate(files):
  pos=i.header_offset+offset-a
  assert data[pos:pos+4]==b'PK\x03\x04'
  p=pos+30+sum(struct.unpack_from('<HH',data,pos+26))
  raw=data[p:p+i.compress_size]
  if i.compress_type==8:raw=zlib.decompress(raw,-15)
  assert zlib.crc32(raw)==i.CRC
  Path(f'fresh-{code}-{j}.jpg').write_bytes(raw)
with concurrent.futures.ThreadPoolExecutor(3) as pool:list(pool.map(sample,targets.items()))

