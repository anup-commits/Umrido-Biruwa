import sys,os,zipfile,json
sys.path.insert(0,'parquet')
import duckdb
labels=next(iter(json.load(open('tiny.json')).values()))['features']['label']['names']
with zipfile.ZipFile('neg.zip','w') as z:
 for src in ['tiny','imagenette']:
  rows=duckdb.sql(f"select image.bytes, label from '{src}.parquet'").fetchall()
  count={}
  for data,c in rows:
   if src=='tiny' and not ('n02000000'<=labels[c]<'n04700000' or labels[c]<'n01768000'):continue
   j=count.get(c,0)
   count[c]=j+1
   limit=20 if src=='tiny' else 110
   if j>=limit:continue
   split='test' if (j>=limit*.8 or (src=='tiny' and c%5==0)) else 'train'
   z.writestr(f'{split}/{src}-{c}-{j}.jpg',data)
 print(len(z.filelist))
