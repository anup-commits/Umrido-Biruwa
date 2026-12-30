"""Loopback benchmark with a fresh database, no cloud requests or user data."""
import os,sys,threading,socket,tempfile,time,csv,zlib,zipfile
from pathlib import Path
os.chdir(Path(__file__).parent)
sys.path.insert(0,str(Path('release').resolve()))
import uvicorn,httpx,numpy as np,main
from benchcases import cases
seen={(int(r['crc']),int(r['size'])):r['split'] for r in csv.DictReader(open('manifest.csv',encoding='utf8'))}
samples=[(k,v,Path(k+'.jpg').read_bytes()) for k,v in cases.items()]
with zipfile.ZipFile('doc.zip') as z:
 samples += [(n,'field',z.read(n)) for n in z.namelist() if '/test/' in n and n.lower().endswith('.jpg')][::10]
with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
 main.DB=Path(tmp)/'api.db'
 main.initialize()
 sock.bind(('127.0.0.1',0))
 server=uvicorn.Server(uvicorn.Config(main.app,log_level='error'))
 th=threading.Thread(target=server.run,kwargs={'sockets':[sock]},daemon=True)
 th.start()
 while not server.started:
  if not th.is_alive():raise RuntimeError('server stopped')
  time.sleep(.02)
 try:
  with httpx.Client(base_url='http://127.0.0.1:'+str(sock.getsockname()[1]),trust_env=False,timeout=30) as c:
   print(c.get('/health').json())
   times=[]
   with open('metrics/loopback.csv','w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['file','reference','split','http','code','seconds'])
    for name,label,raw in samples:
     t=time.perf_counter()
     r=c.post('/api/v1/detect',files={'file':('test.jpg',raw,'image/jpeg')})
     elapsed=time.perf_counter()-t
     data=r.json()
     code=data.get('code','invalid')
     split=seen.get((zlib.crc32(raw),len(raw)),'external')
     writer.writerow([name,label,split,r.status_code,code,round(elapsed,4)])
     if label!='field': print(name,label,split,r.status_code,code,round(elapsed,3))
     if r.status_code==200:
      assert data['provider']=='local'
      times.append(elapsed)
    assert c.get('/api/v1/history').json()
    print('Success count, median, p95, max',len(times),np.median(times),np.percentile(times,95),max(times))
 finally:
  server.should_exit=True
  th.join(timeout=8)
