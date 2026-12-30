"""Run a lightweight local/smart/hybrid benchmark from a CSV manifest."""
from pathlib import Path
import argparse, csv, json, time
import httpx

parser=argparse.ArgumentParser()
parser.add_argument("--manifest",required=True)
parser.add_argument("--folder",required=True)
parser.add_argument("--base",default="http://127.0.0.1:8000")
parser.add_argument("--allow-cloud",action="store_true")
args=parser.parse_args()

rows=[]
with open(args.manifest,encoding="utf-8-sig") as f:
    manifest=list(csv.DictReader(f))
for row in manifest:
    filename=row.get("file") or row["filename"]
    path=Path(args.folder)/filename
    expected_crop=(row.get("crop","") or row.get("expected_crop","")).strip().lower()
    expected_disease=(row.get("disease","") or row.get("expected_disease","")).strip().lower()
    expected_pest=(row.get("pest","") or row.get("expected_pest","")).strip().lower()
    for mode in ("local","smart","hybrid"):
        if mode!="local" and not args.allow_cloud:
            continue
        cloud=mode!="local"
        fallback=mode=="hybrid"
        started=time.perf_counter()
        try:
            with path.open("rb") as image:
                res=httpx.post(args.base+"/api/v1/detect",
                    params={"cloud":str(cloud).lower(),"fallback":str(fallback).lower(),"task":"auto"},
                    files={"file":(path.name,image,"image/jpeg")},
                    timeout=45)
            data=res.json()
            status=res.status_code
        except (httpx.RequestError,OSError,ValueError) as exc:
            data={"error":str(exc)}
            status=0
        elapsed=round((time.perf_counter()-started)*1000)
        plant=str(data.get("identified_crop","")).lower()
        disease=str(data.get("en",{}).get("disease","")).lower()
        pest=str(data.get("en",{}).get("pest","")).lower()
        actual_plant=str(data.get("identified_crop",""))
        actual_disease=str(data.get("en",{}).get("disease",""))
        actual_pest=str(data.get("en",{}).get("pest",""))
        required=("identified_crop","scientific_name","plant_identification_score","plant_status",
                  "status","code","en","ne","provider","ai_model","latency_ms","provider_failures")
        missing=[key for key in required if key not in data]
        failure_data=data.get("provider_failures",[])
        if status>=400 and not failure_data:
            failure_data=[{"status":status,"detail":data.get("detail","")}]
        rows.append({"file":filename,"mode":mode,"status":status,"latency_ms":elapsed,
                     "plant":plant,"disease":disease,"pest":pest,
                     "plant_ok":bool(expected_crop and expected_crop in plant),
                     "disease_ok":bool(expected_disease and expected_disease in disease),
                     "pest_ok":bool(expected_pest and expected_pest in pest),
                     "uncertain":data.get("status")== "uncertain" or data.get("plant_status")=="unknown",
                     "actual_plant":actual_plant,"actual_disease":actual_disease,"actual_pest":actual_pest,
                     "provider":data.get("provider",""),"model":data.get("ai_model",""),
                     "failures":json.dumps(failure_data),
                     "missing_fields":",".join(missing),
                     "expected_crop":expected_crop,"expected_disease":expected_disease,"expected_pest":expected_pest})

out=Path(args.manifest).with_suffix(".benchmark.csv")
with out.open("w",newline="",encoding="utf-8") as f:
    writer=csv.DictWriter(f,fieldnames=rows[0].keys() if rows else ["file"])
    writer.writeheader()
    writer.writerows(rows)
print(out)
