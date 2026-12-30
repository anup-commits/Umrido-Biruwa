import base64, json, os, sqlite3, secrets
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from io import BytesIO
from uuid import uuid4
import logging
from time import monotonic
from urllib.parse import parse_qs
import httpx
from dotenv import load_dotenv
from fastapi import Form, FastAPI, HTTPException, UploadFile, Request, Response, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ConfigDict
from typing import Literal

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
AI_MODE=os.getenv("AI_MODE","api_only").strip().lower()
API_TIMEOUT_SECONDS=float(os.getenv("API_TIMEOUT_SECONDS","30"))
ANALYSIS_DEADLINE_SECONDS=float(os.getenv("ANALYSIS_DEADLINE_SECONDS","60"))
VISION_PROVIDER_ORDER=[p.strip().lower() for p in os.getenv("VISION_PROVIDER_ORDER","gemini,groq,openrouter").split(",") if p.strip()]
if AI_MODE not in ("api_only","local"): AI_MODE="api_only"
local_model=None
if AI_MODE=="local":
    import local_model
DB = ROOT / "history.db"
app = FastAPI(title="उम्रिदो बिरुवा · Umrido Biruwa")
def connect():
    return closing(sqlite3.connect(DB))

def initialize():
    with connect() as db:
        db.executescript((ROOT/"schema.sql").read_text())
initialize()

def owner(request: Request, response: Response):
    token = request.cookies.get("mato")
    if not token or len(token)!=64:
        token = secrets.token_hex(32)
        response.set_cookie("mato", token, httponly=True, samesite="strict", max_age=2592000)
    response.headers["Cache-Control"]="no-store"
    return token

@app.exception_handler(sqlite3.Error)
async def storage_error(request, exc):
    return JSONResponse({"detail":"History unavailable / रेकर्ड खोल्न सकिएन।"}, status_code=503)

LABELS = {"PV"+str(i): x.strip() for i,x in enumerate((ROOT/"plant.txt").read_text().splitlines(),1)}
for line in (ROOT/"pests.txt").read_text().splitlines():
    number, name = line.split(maxsplit=1)
    LABELS["IP"+number]=name.strip()

class Summary(BaseModel):
    model_config=ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=2,max_length=140)
    evidence: str = Field(min_length=4,max_length=600)

    plant: str | None = Field(None,max_length=120)
    disease: str | None = Field(None,max_length=160)
    pest: str | None = Field(None,max_length=160)
    symptoms: list[str] = Field(default_factory=list,max_length=8)
    damage: str | None = Field(None,max_length=400)
    uncertainty: str | None = Field(None,max_length=400)
    health_status: str | None = Field(None,max_length=80)
    disease_certainty: Literal["High","Moderate","Low","Unknown","उच्च","मध्यम","कम","अज्ञात"] | None = None
    pest_certainty: Literal["High","Moderate","Low","Unknown","उच्च","मध्यम","कम","अज्ञात"] | None = None
    possible_causes: list[str] = Field(default_factory=list,max_length=8)
    alternatives: list[str] = Field(default_factory=list,max_length=8)
    prevention: str | None = Field(None,max_length=600)
    management: str | None = Field(None,max_length=600)
    actions: list[str] = Field(default_factory=list,max_length=8)

class Finding(BaseModel):
    plant_status: Literal["identified","possible","unknown"] = "unknown"
    scientific_name: str | None = Field(None,max_length=160)
    plant_identification_score: float | None = Field(None,ge=0,le=1)
    expert_referral: bool = False
    status: Literal["possible","uncertain","no_visible_signs","invalid"]
    code: str
    ne: Summary
    en: Summary

class VisionText(BaseModel):
    disease: str | None = None
    pest: str | None = None
    symptoms: list[str] = Field(default_factory=list,max_length=12)
    causes: list[str] = Field(default_factory=list,max_length=8)
    actions: list[str] = Field(default_factory=list,max_length=8)
    prevention: list[str] = Field(default_factory=list,max_length=8)
    certainty: Literal["low","medium","high"] = "low"
    health_status: str | None = None

class VisionResponse(BaseModel):
    en: VisionText
    ne: VisionText

LABELS.update(RI1="Rice - Bacterial leaf blight",RI2="Rice - Brown spot",RI3="Rice - Leaf smut")
GUIDES=json.loads((ROOT/"guidance.json").read_text(encoding="utf-8-sig"))

def with_guidance(report):
    # Resolve at read time so old reports also receive updated references.
    code=report.get("code")
    guide=GUIDES.get(code) if report.get("status")=="possible" else None
    if not guide and report.get("status")=="possible":
        en=report.get("en") or {}
        disease=str(en.get("disease") or "").lower()
        crop=str(en.get("plant") or report.get("identified_crop") or "").lower()
        normalized={
         ("tomato","early blight"): "PV30",
         ("potato","late blight"): "PV23",
         ("tomato","late blight"): "PV32",
         ("rice","brown spot"): "RI2",
         ("rice","bacterial leaf blight"): "RI1",
         ("rice","leaf smut"): "RI3",
         ("apple","apple scab"): "PV1",
        }
        code=normalized.get((crop,disease),"")
        guide=GUIDES.get(code)
    if guide and report.get("reference") not in (None,LABELS.get(code)):
        guide=None
    return {**report,"guidance":guide}
PROMPT = """Act as an agricultural image analysis assistant with plant pathology and entomology knowledge.
Examine the actual photograph carefully. Inspect leaves, stems, lesions, discolouration, holes, curling,
wilting, insect clusters, feeding damage and other abnormalities.
Analyze plant health, visible disease symptoms, possible disease names, visible agricultural pests,
pest-related damage, fungal/bacterial/viral symptoms where distinguishable, nutrient deficiencies,
environmental or physical damage, alternative explanations and visible severity.
Assess plant identity, disease and pest independently. Plant identification must not stop disease or pest analysis.
If an exact disease or pest cannot be identified, describe visible symptoms and plausible alternatives.
Do not invent a disease from damage. Distinguish directly visible insects from possible pest damage.
Do not infer pests from holes alone. Do not prescribe pesticides or dosages.
Return one JSON object only. status: possible, uncertain, no_visible_signs, or invalid.
code: NONE unless a listed condition or visible pest matches exactly.
plant_status: identified, possible, or unknown. scientific_name null if unsupported.
expert_referral boolean. health_status: Healthy, Possible disease, Possible pest, Mixed damage,
Unknown, or Invalid.
en and ne objects contain title, evidence, plant, disease, pest, disease_certainty, pest_certainty,
symptoms, possible_causes, alternatives, damage, prevention, management, uncertainty.
Certainty is High, Moderate, Low or Unknown. Use null for unsupported text and [] for missing lists.
Use natural Nepali Devanagari in ne. English in en.
Reference labels are optional code matching only, not mandatory output choices.
Use code NONE for all cloud-inferred conditions unless the exact listed code is strongly supported."""

def router_key():
    if os.getenv("OPENROUTER_ENABLED","false").strip().lower() not in ("1","true","yes","on"):
        return ""
    key = os.getenv("OPENROUTER_API_KEY", "").strip()
    # Support older installations where the user pasted an OpenRouter key here.
    if not key:
        key = os.getenv("GEMINI_API_KEY", "").strip()
    return key if key.startswith("sk-or-") else ""

def plantnet_key():
    return os.getenv("PLANTNET_API_KEY","").strip()

def groq_key():
    return os.getenv("GROQ_API_KEY","").strip()

def gemini_key():
    return (os.getenv("GEMINI_API_KEY","") or os.getenv("GEMINT_API_KEY","")).strip()

def openrouter_enabled():
    return os.getenv("OPENROUTER_ENABLED","false").strip().lower() in ("1","true","yes","on")

def enabled_value(name):
    return os.getenv(name,"false").strip().lower() in ("1","true","yes","on")

def provider_enabled(provider):
    if provider=="gemini":
        return enabled_value("GEMINI_ENABLED") and bool(gemini_key())
    if provider=="groq":
        return enabled_value("GROQ_ENABLED") and bool(groq_key())
    if provider=="openrouter":
        return openrouter_enabled() and bool(router_key())
    if provider=="plantnet":
        return enabled_value("PLANTNET_ENABLED") and bool(plantnet_key())
    return False

def kindwise_enabled():
    enabled=os.getenv("KINDWISE_ENABLED")
    if enabled is None:
        enabled=os.getenv("CROP_ENABLED","false")
    return enabled.strip().lower() in ("1","true","yes","on") and bool(os.getenv("CROP_API_KEY","").strip())

GROQ_MODEL=os.getenv("GROQ_MODEL","qwen/qwen3.8-27b").strip()
OPENROUTER_MODEL=os.getenv("OPENROUTER_MODEL","google/gemma-4-31b-it:free").strip()
OPENROUTER_FALLBACK_MODEL=os.getenv("OPENROUTER_FALLBACK_MODEL","google/gemma-4-26b-a4b-it:free").strip()
MODELS={"31b":OPENROUTER_MODEL,"26b":OPENROUTER_FALLBACK_MODEL}
AUTO_MODELS=("31b","26b")
VISION_PREFERENCE=(OPENROUTER_MODEL,OPENROUTER_FALLBACK_MODEL)
CROP_LIST={"rice","maize","tomato","potato","pepper","apple","grape","wheat","mustard","lentil",
           "cauliflower","cabbage","broccoli","squash","other"}
log=logging.getLogger("uvicorn.error")
account_retry_at=0.0
provider_retry_at={}
# Pl@ntNet authenticates via the URL. HTTPX and httpcore request logs can include it.
for name in ("httpx","httpcore.connection","httpcore.http11","httpcore.http2"):
    logging.getLogger(name).setLevel(logging.WARNING)

def jpeg(image, size):
    clean=image.copy()
    clean.thumbnail((size,size), Image.Resampling.LANCZOS)
    clean.info.clear()
    buf=BytesIO()
    clean.save(buf,"JPEG",quality=93)
    return buf.getvalue()

def extract_json(raw):
    raw=raw.strip()
    try:
        return json.loads(raw)
    except (ValueError,TypeError):
        pass
    start=raw.find("{")
    end=raw.rfind("}")
    if start>=0 and end>start:
        try:
            return json.loads(raw[start:end+1])
        except (ValueError,TypeError):
            pass
    raise ValueError("No JSON object")

def provider_log(provider,status,finish="",error=""):
    error=str(error).replace("\n"," ")[:300]
    log.info("provider=%s status=%s finish=%s error=%s",provider,status,finish,error)

def certainty_label(value,ne=False):
    value=str(value).lower()
    if ne:
        return {"low":"कम","medium":"मध्यम","high":"उच्च"}.get(value,"अज्ञात")
    return {"low":"Low","medium":"Moderate","high":"High"}.get(value,"Unknown")

def vision_to_finding(response):
    health=str(response.en.health_status or "").lower()
    status="no_visible_signs" if health in ("healthy","no_visible_signs","no visible signs") else "uncertain" if health in ("unknown","uncertain","incomplete") else "possible"
    en=response.en
    ne=response.ne
    disease=en.disease or ne.disease
    pest=en.pest or ne.pest
    title=disease or pest or "Crop health screening"
    evidence=" ".join(en.symptoms) or "No specific disease or pest identified."
    ne_evidence=" ".join(ne.symptoms) or "कुनै निश्चित रोग वा कीरा पहिचान भएन।"
    return Finding(status=status,code="NONE",plant_status="unknown",
        en=Summary(title=title,evidence=evidence,plant=None,disease=en.disease,pest=en.pest,
                   symptoms=en.symptoms,possible_causes=en.causes,actions=en.actions,
                   prevention=" ".join(en.prevention),management=" ".join(en.actions),
                   damage=None,uncertainty=None,health_status=en.health_status,
                   disease_certainty=certainty_label(en.certainty),pest_certainty=certainty_label(en.certainty)),
        ne=Summary(title=title,evidence=ne_evidence,plant=None,disease=ne.disease,pest=ne.pest,
                   symptoms=ne.symptoms,possible_causes=ne.causes,actions=ne.actions,
                   prevention=" ".join(ne.prevention),management=" ".join(ne.actions),
                   damage=None,uncertainty=None,health_status=ne.health_status,
                   disease_certainty=certainty_label(ne.certainty,True),pest_certainty=certainty_label(ne.certainty,True)))

def normalize_gemini_json(parsed):
    status=str(parsed.get("status","")).lower()
    parsed["status"]={"success":"possible","diseased":"possible","healthy":"no_visible_signs",
                      "unknown":"uncertain","possible":"possible","uncertain":"uncertain",
                      "no_visible_signs":"no_visible_signs","invalid":"invalid"}.get(status,"uncertain")
    code=parsed.get("code")
    parsed["code"]="NONE" if code in (None,"",200,"200") else str(code)
    plant_status=str(parsed.get("plant_status","")).lower()
    parsed["plant_status"]={"identified":"identified","diseased":"identified","possible":"possible",
                            "unknown":"unknown"}.get(plant_status,"unknown")
    for lang in ("en","ne"):
        summary=parsed.get(lang) or {}
        for key in ("symptoms","possible_causes","alternatives"):
            value=summary.get(key)
            if isinstance(value,str):
                summary[key]=[value] if value.strip() else []
            elif value is None:
                summary[key]=[]
        for key in ("prevention","management"):
            value=summary.get(key)
            if isinstance(value,list):
                summary[key]=" ".join(str(item).strip() for item in value if str(item).strip())
            elif value is None:
                summary[key]=None
        for key in ("disease_certainty","pest_certainty"):
            value=summary.get(key)
            if isinstance(value,(int,float)):
                summary[key]="Unknown"
            elif isinstance(value,str):
                summary[key]=({"high":"High","moderate":"Moderate","low":"Low","unknown":"Unknown",
                               "उच्च":"उच्च","मध्यम":"मध्यम","कम":"कम","अज्ञात":"अज्ञात"}).get(value.lower(),value)
        parsed[lang]=summary
    return parsed

def discover_free_vision_models():
    try:
        res=httpx.get("https://openrouter.ai/api/v1/models",timeout=httpx.Timeout(12,connect=4))
        res.raise_for_status()
        models=res.json().get("data",[])
        available=[]
        for item in models:
            model_id=item.get("id","")
            modalities=item.get("architecture",{}).get("input_modalities",[])
            if model_id.endswith(":free") and "image" in modalities:
                available.append(model_id)
        preferred=[model for model in VISION_PREFERENCE if model in available]
        others=sorted(model for model in available if model not in preferred and
                      ("qwen" in model.lower() or "gemma" in model.lower()))
        return preferred+others
    except (httpx.RequestError,httpx.HTTPStatusError,ValueError,KeyError,TypeError):
        return []

def classify(image, fast=False, crop="", model="31b", task="auto", closeup=None, plant_context=None):
    global account_retry_at
    if not router_key():
        raise HTTPException(503,"router_key_missing")
    if monotonic()<account_retry_at:
        raise HTTPException(429,"account_quota")
    if monotonic()<provider_retry_at.get(model,0):
        raise HTTPException(429,"provider_cooldown")
    model_id=MODELS.get(model,model)
    prompt=PROMPT + f" Focus: {task}. Farmer's unverified crop hint: {crop or 'none'}."
    if plant_context:
        prompt += " Plant identification context (evidence, not fact): " + plant_context
    content=[{"type":"text","text":prompt}]
    for photo in [image,closeup]:
        if photo is not None:
            encoded=base64.b64encode(jpeg(photo,1600)).decode()
            content.append({"type":"image_url","image_url":{"url":"data:image/jpeg;base64,"+encoded}})
    payload={"model":model_id,"messages":[{"role":"user","content":content}],"max_tokens":2200}
    try:
        res=httpx.post("https://openrouter.ai/api/v1/chat/completions",
            headers={"Authorization":"Bearer "+router_key()},json=payload,timeout=httpx.Timeout(30,connect=6))
        finish=""
        try:
            finish=res.json().get("choices",[{}])[0].get("finish_reason","")
        except (ValueError,AttributeError,IndexError):
            pass
        provider_log("groq",res.status_code,finish,res.text)
        finish=""
        try:
            finish=res.json().get("choices",[{}])[0].get("finish_reason","")
        except (ValueError,AttributeError,IndexError):
            pass
        provider_log("openrouter",res.status_code,finish,res.text)
        if res.status_code in (401,403):
            raise HTTPException(503,"router_auth")
        if res.status_code in (402,429):
            try:
                meta=(res.json().get("error") or {}).get("metadata") or {}
            except (ValueError, AttributeError):
                meta={}
            if res.status_code==429 and (meta.get("limit_source")=="upstream_provider_shared_pool" or
                    (meta.get("provider_name") and not meta.get("limit_source"))):
                provider_retry_at[model]=monotonic()+60
                raise HTTPException(429,"provider_quota")
            retry=res.headers.get("Retry-After","")
            account_retry_at=monotonic()+(min(86400,int(retry)) if retry.isdecimal() else 60)
            raise HTTPException(429,"account_quota")
        if res.status_code!=200:
            raise HTTPException(503 if res.status_code>=500 or res.status_code==404 else 502,
                                f"provider_http_{res.status_code}")
        choice=res.json()["choices"][0]
        if choice.get("finish_reason")=="length": raise HTTPException(502,"provider_truncated")
        raw=choice["message"]["content"]
        result=Finding.model_validate_json(raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip())
        if not any("ऀ"<=c<="ॿ" for c in result.ne.evidence): raise ValueError()
    except httpx.TimeoutException:
        raise HTTPException(504,"provider_timeout")
    except httpx.RequestError:
        raise HTTPException(502,"provider_network")
    except (ValueError,KeyError,IndexError,TypeError,AttributeError):
        raise HTTPException(502,"provider_response")
    if result.status=="invalid": raise HTTPException(422,"non_agricultural_or_unusable")
    label=LABELS.get(result.code)
    if not label or result.status=="uncertain" or ("healthy" in label.lower())!=(result.status=="no_visible_signs"):
        result.code="NONE"
    if result.code.startswith("IP") and not result.en.pest:
        result.code="NONE"
    if result.code.startswith(("PV","RI")) and result.status=="possible":
        if not (result.en.pest if result.code=="PV35" else result.en.disease):
            result.code="NONE"
    if local_model and result.en.plant:
        plant=result.en.plant.lower()
        allowed=local_model.CROPS.get({"corn":"maize","bell pepper":"pepper"}.get(plant,plant))
        if allowed and result.code.startswith(("PV","RI")) and result.code not in allowed:
            result.code="NONE"
    if not result.en.plant or result.plant_status=="unknown":
        result.plant_status="unknown"
        result.scientific_name=None
        result.en.plant=result.ne.plant=None
    return result

def classify_groq(image, crop="", task="auto", closeup=None, plant_context=None):
    if not groq_key():
        raise HTTPException(503,"groq_key_missing")
    if monotonic()<provider_retry_at.get("groq",0):
        raise HTTPException(429,"groq_cooldown")
    prompt=PROMPT + f" Focus: {task}. Farmer's unverified crop hint: {crop or 'none'}."
    if plant_context:
        prompt += " Plant identification context (evidence, not fact): " + plant_context
    content=[{"type":"text","text":prompt}]
    for photo in [image,closeup]:
        if photo is not None:
            encoded=base64.b64encode(jpeg(photo,1600)).decode()
            content.append({"type":"image_url","image_url":{"url":"data:image/jpeg;base64,"+encoded}})
    payload={"model":GROQ_MODEL,"messages":[{"role":"user","content":content}],
             "response_format":{"type":"json_object"},"temperature":0.2,
             "max_completion_tokens":2200}
    try:
        res=httpx.post("https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization":"Bearer "+groq_key(),"Content-Type":"application/json"},
            json=payload,timeout=httpx.Timeout(30,connect=6))
        if res.status_code in (401,403):
            raise HTTPException(503,"groq_auth")
        if res.status_code==429:
            retry=res.headers.get("Retry-After","")
            provider_retry_at["groq"]=monotonic()+((min(86400,int(retry)) if retry.isdecimal() else 60))
            raise HTTPException(429,"groq_quota")
        if res.status_code!=200:
            raise HTTPException(503 if res.status_code>=500 else 502,f"groq_http_{res.status_code}")
        raw=res.json()["choices"][0]["message"]["content"]
        parsed=extract_json(raw)
        try:
            result=vision_to_finding(VisionResponse.model_validate(parsed))
        except (ValueError,TypeError,KeyError,AttributeError):
            result=Finding.model_validate(normalize_gemini_json(parsed))
        if not any("ऀ"<=c<="ॿ" for c in result.ne.evidence):
            raise ValueError()
    except httpx.TimeoutException:
        raise HTTPException(504,"groq_timeout")
    except httpx.RequestError:
        raise HTTPException(502,"groq_network")
    except (ValueError,KeyError,IndexError,TypeError,AttributeError):
        raise HTTPException(502,"groq_response")
    if result.status=="invalid":
        raise HTTPException(422,"non_agricultural_or_unusable")
    label=LABELS.get(result.code)
    if not label or result.status=="uncertain" or ("healthy" in label.lower())!=(result.status=="no_visible_signs"):
        result.code="NONE"
    return result

def classify_gemini(image, crop="", task="auto", closeup=None, plant_context=None):
    if not provider_enabled("gemini"):
        raise HTTPException(503,"gemini_key_missing")
    if monotonic()<provider_retry_at.get("gemini",0):
        raise HTTPException(429,"gemini_cooldown")
    prompt=PROMPT + f" Focus: {task}. Farmer's unverified crop hint: {crop or 'none'}."
    if plant_context:
        prompt += " Plant identification context (evidence, not fact): " + plant_context
    model=os.getenv("GEMINI_MODEL","gemini-3.5-flash-lite").strip()
    content=[{"type":"text","text":prompt}]
    for photo in [image,closeup]:
        if photo is not None:
            content.append({"type":"image_url","image_url":{"url":"data:image/jpeg;base64,"+base64.b64encode(jpeg(photo,1600)).decode()}})
    payload={"model":model,"messages":[{"role":"user","content":content}],
             "response_format":{"type":"json_object"},"temperature":0.2,"max_tokens":2200}
    url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    try:
        res=httpx.post(url,headers={"Authorization":"Bearer "+gemini_key(),"Content-Type":"application/json"},
            json=payload,timeout=httpx.Timeout(API_TIMEOUT_SECONDS,connect=6))
        finish=""
        try:
            finish=res.json().get("choices",[{}])[0].get("finish_reason","")
        except (ValueError,AttributeError,IndexError):
            pass
        provider_log("gemini",res.status_code,finish,res.text)
        if res.status_code in (401,403):
            provider_retry_at["gemini"]=monotonic()+3600
            raise HTTPException(503,"gemini_auth")
        if res.status_code==429:
            retry=res.headers.get("Retry-After","")
            provider_retry_at["gemini"]=monotonic()+((min(86400,int(retry)) if retry.isdecimal() else 60))
            raise HTTPException(429,"gemini_quota")
        if res.status_code!=200:
            raise HTTPException(503 if res.status_code>=500 else 502,f"gemini_http_{res.status_code}")
        raw=res.json()["choices"][0]["message"]["content"]
        parsed=extract_json(raw)
        try:
            result=vision_to_finding(VisionResponse.model_validate(parsed))
        except (ValueError,TypeError,KeyError,AttributeError):
            result=Finding.model_validate(normalize_gemini_json(parsed))
        if not any("ऀ"<=c<="ॿ" for c in result.ne.evidence):
            raise ValueError()
    except httpx.TimeoutException:
        raise HTTPException(504,"gemini_timeout")
    except httpx.RequestError:
        raise HTTPException(502,"gemini_network")
    except (ValueError,KeyError,IndexError,TypeError,AttributeError):
        raise HTTPException(502,"gemini_response")
    if result.status=="invalid":
        raise HTTPException(422,"non_agricultural_or_unusable")
    return result

def identify_plantnet(image):
    if monotonic()<provider_retry_at.get("plantnet",0):
        raise HTTPException(429,"plantnet_cooldown")
    try:
        res=httpx.post("https://my-api.plantnet.org/v2/identify/all",
            params={"api-key":plantnet_key()}, files={"images":("plant.jpg",jpeg(image,1600),"image/jpeg")},
            data={"organs":"auto"},timeout=httpx.Timeout(15,connect=5))
        provider_log("plantnet",res.status_code,"",res.text)
        if res.status_code in (404,422): return []
        if res.status_code in (401,403,429):
            retry=res.headers.get("Retry-After","")
            provider_retry_at["plantnet"]=monotonic()+(min(86400,int(retry)) if retry.isdecimal() else 60)
        if res.status_code!=200: raise HTTPException(503,f"plantnet_http_{res.status_code}")
        candidates=[]
        for item in res.json()["results"][:3]:
            species=item["species"]
            name=species["scientificNameWithoutAuthor"]
            common=species.get("commonNames") or []
            score=float(item["score"])
            if not isinstance(name,str) or not name.strip() or not 0<=score<=1: raise ValueError()
            candidates.append({"scientific_name":name,"name":common[0] if common else name,"score":score})
        return candidates
    except httpx.TimeoutException: raise HTTPException(504,"plantnet_timeout")
    except httpx.RequestError: raise HTTPException(502,"plantnet_network")
    except (ValueError,KeyError,IndexError,TypeError): raise HTTPException(502,"plantnet_response")

def identify_kindwise(image):
    if not kindwise_enabled():
        raise HTTPException(503,"kindwise_disabled")
    if monotonic()<provider_retry_at.get("kindwise",0):
        raise HTTPException(429,"kindwise_cooldown")
    base=os.getenv("CROP_API_URL","https://crop.kindwise.com/api/v1").rstrip("/")
    url=base+"/identification"
    payload={"images":[base64.b64encode(jpeg(image,1600)).decode()]}
    try:
        res=httpx.post(url,headers={"Api-Key":os.getenv("CROP_API_KEY","").strip(),"Content-Type":"application/json"},
            json=payload,timeout=httpx.Timeout(30,connect=6))
        provider_log("kindwise",res.status_code,"",res.text)
        if res.status_code==429:
            retry=res.headers.get("Retry-After","")
            provider_retry_at["kindwise"]=monotonic()+((min(86400,int(retry)) if retry.isdecimal() else 60))
            raise HTTPException(429,"kindwise_quota")
        if res.status_code!=200:
            raise HTTPException(503 if res.status_code>=500 else 502,f"kindwise_http_{res.status_code}")
        result=res.json().get("result") or {}
        crop_suggestions=result.get("crop",{}).get("suggestions") or []
        disease_suggestions=result.get("disease",{}).get("suggestions") or []
        return crop_suggestions,disease_suggestions
    except httpx.TimeoutException:
        raise HTTPException(504,"kindwise_timeout")
    except httpx.RequestError:
        raise HTTPException(502,"kindwise_network")
    except (ValueError,KeyError,IndexError,TypeError,AttributeError):
        raise HTTPException(502,"kindwise_response")

def normalized_name(value):
    return " ".join(str(value or "").lower().replace("_"," ").replace("-"," ").split())

def crop_agrees(kindwise_crop,our_plant):
    kind_name=normalized_name(kindwise_crop.get("name"))
    kind_scientific=normalized_name(kindwise_crop.get("scientific_name"))
    our=normalized_name(our_plant)
    if kind_name==our or kind_scientific==our:
        return True
    if kind_name and kind_name in our:
        return True
    if kind_scientific and kind_scientific in our:
        return True
    if our and our in kind_name:
        return True
    return False

def kindwise_pest(suggestion):
    text=normalized_name(suggestion.get("name")+" "+suggestion.get("scientific_name")+" "+str((suggestion.get("details") or {}).get("type","")))
    return any(word in text for word in ("aphid","caterpillar","worm","mite","beetle","whitefly","thrips","armyworm","leafhopper","hopper","weevil","borer","moth","larva","insect","pest"))

def kindwise_healthy(suggestion):
    text=normalized_name(suggestion.get("name")+" "+suggestion.get("scientific_name"))
    return any(word in text for word in ("healthy","no disease","non-disease","normal"))

def probability_certainty(probability):
    try:
        value=float(probability)
    except (ValueError,TypeError):
        return "Unknown"
    if value>=.70:
        return "High"
    if value>=.40:
        return "Moderate"
    return "Low"

def apply_kindwise(result,kindwise,our_plant):
    if result is None or not kindwise:
        return result
    crop_suggestions,disease_suggestions=kindwise
    if not crop_suggestions:
        return result
    top_crop=crop_suggestions[0]
    if not crop_agrees(top_crop,our_plant):
        result.status="uncertain"
        result.code="NONE"
        result.en.uncertainty="Kindwise crop identification conflicts with the vision result."
        result.ne.uncertainty="Kindwise बाली पहिचान vision नतिजासँग मिलेन।"
        result.expert_referral=True
        return result
    if not disease_suggestions:
        return result
    top_disease=disease_suggestions[0]
    name=str(top_disease.get("name") or top_disease.get("scientific_name") or "").strip()
    if not name:
        return result
    if kindwise_healthy(top_disease):
        if result.en.disease or result.en.pest:
            result.status="uncertain"
            result.code="NONE"
            result.en.uncertainty="Kindwise healthy result conflicts with visible disease or pest evidence."
            result.ne.uncertainty="Kindwise स्वस्थ नतिजा देखिएको रोग वा कीरासँग मिलेन।"
            result.expert_referral=True
        else:
            result.status="no_visible_signs"
            result.code="NONE"
            result.en.health_status="No visible signs"
            result.ne.health_status="कुनै दृश्य लक्षण छैन"
        return result
    certainty=probability_certainty(top_disease.get("probability"))
    if kindwise_pest(top_disease):
        if result.en.pest and normalized_name(name) not in normalized_name(result.en.pest) and normalized_name(result.en.pest) not in normalized_name(name):
            result.status="uncertain"
            result.code="NONE"
            result.en.uncertainty="Kindwise pest result conflicts with the vision pest result."
            result.ne.uncertainty="Kindwise कीरा नतिजा vision कीरा नतिजासँग मिलेन।"
            result.expert_referral=True
        else:
            result.en.pest=name
            result.ne.pest=name
            result.en.pest_certainty=certainty
            result.ne.pest_certainty={"High":"उच्च","Moderate":"मध्यम","Low":"कम","Unknown":"अज्ञात"}.get(certainty,"अज्ञात")
    else:
        if result.en.disease and normalized_name(name) not in normalized_name(result.en.disease) and normalized_name(result.en.disease) not in normalized_name(name):
            result.status="uncertain"
            result.code="NONE"
            result.en.uncertainty="Kindwise disease result conflicts with the vision disease result."
            result.ne.uncertainty="Kindwise रोग नतिजा vision रोग नतिजासँग मिलेन।"
            result.expert_referral=True
        else:
            result.en.disease=name
            result.ne.disease=name
            result.en.disease_certainty=certainty
            result.ne.disease_certainty={"High":"उच्च","Moderate":"मध्यम","Low":"कम","Unknown":"अज्ञात"}.get(certainty,"अज्ञात")
    return result

def analysis_quality(result):
    if result is None or result.status=="invalid":
        return "incomplete"
    if result.status=="no_visible_signs":
        return "no_visible_signs"
    if result.status=="uncertain":
        if result.en.uncertainty or result.ne.uncertainty:
            return "uncertain"
        return "incomplete"
    if result.en.health_status and str(result.en.health_status).lower() in ("healthy","no visible signs","no specific disease identified","no visible pest"):
        return "complete"
    fields=[result.en.disease,result.en.pest,result.en.symptoms,result.en.damage,
            result.en.possible_causes,result.en.alternatives]
    if not any(fields):
        return "incomplete"
    if result.en.disease or result.en.pest:
        return "complete" if (result.en.symptoms or result.en.damage) else "partial"
    return "partial"

def merge_plant_and_vision(vision,plant_result,plant_source,manual_crop=""):
    if vision is None:
        return plant_result,plant_source
    if plant_result is not None:
        if plant_result.en.plant and (not vision.en.plant or vision.plant_status=="unknown"):
            vision.en.plant=vision.ne.plant=plant_result.en.plant
            vision.plant_status=plant_result.plant_status
        if plant_result.scientific_name and not vision.scientific_name:
            vision.scientific_name=plant_result.scientific_name
        if plant_result.plant_identification_score is not None and vision.plant_identification_score is None:
            vision.plant_identification_score=plant_result.plant_identification_score
    if manual_crop and (not vision.en.plant or vision.plant_status=="unknown"):
        vision.en.plant=vision.ne.plant=manual_crop
        vision.plant_status="possible"
    return vision,plant_source

@app.get("/health")
def health():
    key_configured=os.getenv("OPENROUTER_API_KEY","").strip().startswith("sk-or-")
    enabled_providers=[p for p in VISION_PROVIDER_ORDER if provider_enabled(p)]
    return {"configured":True,"provider":"api","ai_mode":AI_MODE,"cloud_models":MODELS,
            "cloud_configured":bool(enabled_providers),"vision_provider_order":VISION_PROVIDER_ORDER,
            "enabled_providers":enabled_providers,
            "gemini_configured":bool(gemini_key()),"gemini_enabled":enabled_value("GEMINI_ENABLED"),
            "kindwise_configured":bool(os.getenv("CROP_API_KEY","").strip()),
            "kindwise_enabled":kindwise_enabled(),
            "groq_enabled":enabled_value("GROQ_ENABLED"),
            "openrouter_enabled":openrouter_enabled(),"openrouter_configured":key_configured,
            "openrouter_ready":bool(router_key()),"plantnet_configured":bool(plantnet_key()),"crop_filter":True,
            "groq_configured":bool(groq_key()),"groq_model":GROQ_MODEL,
            "free_vision_models":discover_free_vision_models() if openrouter_enabled() else [],
            "references":len(LABELS),"classes":len(local_model.model["codes"]) if local_model else 0,
            "local_model_available":bool(local_model)}

NE_NAMES = [
    "स्याउमा स्क्याब","स्याउमा कालो कुहिने रोग","स्याउमा सिडर एप्पल रस्ट","स्याउमा स्पष्ट लक्षण छैन",
    "ब्लुबेरीमा स्पष्ट लक्षण छैन","चेरीमा स्पष्ट लक्षण छैन","चेरीमा धुले ढुसी",
    "मकैमा ग्रे लिफ स्पट","मकैमा सिन्दुरे रोग","मकैमा स्पष्ट लक्षण छैन","मकैमा उत्तरी पात डढुवा",
    "अङ्गुरमा कालो कुहिने रोग","अङ्गुरमा एस्का","अङ्गुरमा स्पष्ट लक्षण छैन","अङ्गुरमा पात डढुवा",
    "सुन्तलामा ग्रिनिङ रोग","आरुमा जीवाणुजन्य थोप्ले रोग","आरुमा स्पष्ट लक्षण छैन",
    "भेडे खुर्सानीमा जीवाणुजन्य थोप्ले रोग","भेडे खुर्सानीमा स्पष्ट लक्षण छैन",
    "आलुमा अगौटे डढुवा","आलुमा स्पष्ट लक्षण छैन","आलुमा पछौटे डढुवा","रास्पबेरीमा स्पष्ट लक्षण छैन",
    "भटमासमा स्पष्ट लक्षण छैन","फर्सीमा धुले ढुसी","स्ट्रबेरीमा स्पष्ट लक्षण छैन","स्ट्रबेरीमा पात डढ्ने रोग",
    "गोलभेँडामा जीवाणुजन्य थोप्ले रोग","गोलभेँडामा अगौटे डढुवा","गोलभेँडामा स्पष्ट लक्षण छैन",
    "गोलभेँडामा पछौटे डढुवा","गोलभेँडामा पातको ढुसी","गोलभेँडामा सेप्टोरिया थोप्ले रोग",
    "गोलभेँडामा दुईथोप्ले सुलसुले","गोलभेँडामा टार्गेट स्पट","गोलभेँडामा मोजाइक भाइरस",
    "गोलभेँडामा पात पहेँलो भई बटारिने भाइरस"
]
NE_TITLE = {f"PV{i}":name for i,name in enumerate(NE_NAMES,1)}
NE_TITLE.update(RI1="धानमा जीवाणुजन्य पात डढुवा",RI2="धानमा खैरो थोप्ले रोग",RI3="धानमा पातको स्मट")

def offline(image,crop="",task="auto",details=None):
    if local_model is None:
        raise HTTPException(503,"Local model unavailable in API-only mode")
    status,code,score=local_model.predict(image,crop,details)
    if status=="invalid":
        raise HTTPException(422,"Use a clear crop or pest photo / बाली वा कीराको स्पष्ट फोटो राख्नुहोस्।")
    if status=="uncertain":
        if crop and crop not in local_model.CROPS:
            return Finding(status=status,code="NONE",
                en=Summary(title="Crop not covered",evidence="The local model can check pests but has no disease classes for this crop."),
                ne=Summary(title="यो बालीको रोग पहिचान उपलब्ध छैन",evidence="स्थानीय मोडेलले कीरा जाँच्न सक्छ तर यो बालीका रोगको तालिम पाएको छैन।")),None
        if crop and code=="NONE":
            return Finding(status=status,code="NONE",
                en=Summary(title="Check the selected crop",evidence="The photo is not a clear match for this crop. Check your choice or retake the photo."),
                ne=Summary(title="छानेको बाली जाँच्नुहोस्",evidence="फोटो छानेको बालीसँग स्पष्ट मिलेन। बालीको नाम जाँच्नुहोस् वा अर्को फोटो राख्नुहोस्।")),None
        return Finding(status=status,code="NONE",
            en=Summary(title="Uncertain result",evidence="The image did not match one class clearly. Try a close photo of the affected area in daylight."),
            ne=Summary(title="पहिचान अनिश्चित",evidence="एउटा वर्गसँग स्पष्ट मेल खाएन। उज्यालोमा प्रभावित भागको नजिकबाट फेरि फोटो लिनुहोस्।")),score
    name=" ".join(LABELS[code].replace("___"," - ").replace("_"," ").split())
    if "healthy" in name.lower():
        status="no_visible_signs"
    return Finding(status=status,code=code,
        en=Summary(title=name,evidence="This is the closest visual match among the trained categories. A single photo cannot confirm plant health or identify a treatment."),
        ne=Summary(title=NE_TITLE.get(code,"सम्भावित कीरा · "+name),
                   evidence=f"तालिममा प्रयोग भएका वर्गमध्ये यो फोटो ‘{name}’ सँग बढी मिल्यो। एउटै फोटोबाट रोग वा बालीको स्वास्थ्य पुष्टि हुँदैन।")),score

def describe_local(result, details):
    code=result.code
    label=LABELS.get(code,"")
    plant=details.get("plant")
    if code.startswith("PV"): plant=label.split("___")[0].split("_(")[0].replace(",_bell","")
    if code.startswith("RI"): plant="rice"
    if plant:
        result.en.plant=result.ne.plant=plant
        result.plant_status="possible"
    if result.status=="possible":
        if code.startswith("IP") or code=="PV35":
            result.en.pest,result.ne.pest=result.en.title,result.ne.title
        elif code.startswith(("PV","RI")):
            result.en.disease,result.ne.disease=result.en.title,result.ne.title

def apply_species_candidate(result, best, provider):
    plant_source=provider
    conflict=False
    if provider=="local" and best["score"]>=.65 and result.en.plant:
        # Field species evidence can contradict a crop-specific local disease match.
        genera={"tomato":"solanum lycopersicum","potato":"solanum tuberosum","maize":"zea","corn":"zea",
                "rice":"oryza","apple":"malus","grape":"vitis","pepper":"capsicum","squash":"cucurbita",
                "cherry":"prunus","peach":"prunus","orange":"citrus","blueberry":"vaccinium",
                "raspberry":"rubus","strawberry":"fragaria","soybean":"glycine"}
        expected=genera.get(result.en.plant.lower())
        if expected and not best["scientific_name"].lower().startswith(expected):
            result.en.plant=result.ne.plant=None
            if result.code.startswith(("PV","RI")):
                result.status, result.code = "uncertain", "NONE"
                result.en.uncertainty = "The plant candidates disagree. Check the crop before relying on the local condition match."
                result.ne.uncertainty = "बालीको पहिचान मिलेन। स्थानीय रोगको अनुमान प्रयोग गर्नुअघि बाली पुष्टि गर्नुहोस्।"
                conflict=True
        elif expected:
            result.scientific_name=best["scientific_name"]
    if result.plant_status=="unknown" or not result.en.plant:
        result.en.plant=result.ne.plant=best["name"]
        result.plant_status="possible"
        plant_source="plantnet"
    result.scientific_name=best["scientific_name"]
    result.plant_identification_score=best["score"]
    return plant_source, conflict

@app.post("/api/v1/detect")
def detect(request: Request, file: UploadFile, fast: bool=False, cloud: bool=True, user=Depends(owner),
           model: Literal["auto","31b","26b"]="auto", closeup: UploadFile | None=None,
           task: Literal["auto","crop","disease","pest"]="auto",
           crop_type: str=Form("",max_length=70), confirm_crop: bool=Form(False), fallback: bool=True):
    model=parse_qs(request.scope.get("query_string",b"").decode()).get("model",[model])[0]
    crop_type=crop_type.strip().lower()
    crop_type={'corn':'maize','paddy':'rice','bell pepper':'pepper'}.get(crop_type,crop_type)
    crop='' if crop_type=='other' else crop_type
    if crop and crop not in CROP_LIST:
        raise HTTPException(422,'Unknown crop selection')
    image=decode(file)
    if closeup and not cloud:
        raise HTTPException(422,"Close-up analysis requires Smart Mode consent")
    detail_image=decode(closeup) if closeup else None
    failures=[]; candidates=[]; details={}; started=monotonic()
    if AI_MODE=="api_only" and not cloud:
        raise HTTPException(422,"API-only mode requires cloud-processing consent")
    if not cloud and AI_MODE=="local":
        result,score=offline(image,crop,task,details)
        provider="local"; plant_source="local"; ai_provider="local"; ai_model="MobileNetV2"
    else:
        plant_result=None; plant_source="unknown"; vision_result=None
        provider=""; ai_provider=""; ai_model=""
        manual_context=crop if confirm_crop else ""
        if provider_enabled("plantnet"):
            try:
                candidates=identify_plantnet(image)
            except HTTPException as exc:
                failures.append({"provider":"plantnet","reason":exc.detail})
            if candidates and candidates[0]["score"]>=.20:
                best=candidates[0]
                plant_result=Finding(plant_status="possible",status="uncertain",code="NONE",
                    plant_identification_score=best["score"],scientific_name=best["scientific_name"],
                    en=Summary(title="Possible plant",evidence="Plant candidate from Pl@ntNet.",plant=best["name"]),
                    ne=Summary(title="सम्भावित बाली",evidence="Pl@ntNet बाट बालीको सम्भावना।",plant=best["name"]))
                plant_source="plantnet"
        context=""
        if plant_result:
            context=f"{plant_result.en.plant} ({plant_result.scientific_name}), PlantNet score {plant_result.plant_identification_score:.2f}"
        if manual_context:
            context=(context+"; " if context else "")+"Farmer-confirmed crop context: "+manual_context
        primary=None
        deadline=monotonic()+ANALYSIS_DEADLINE_SECONDS
        for provider_name in VISION_PROVIDER_ORDER:
            if monotonic()>=deadline:
                failures.append({"provider":provider_name,"reason":"analysis_deadline"})
                break
            if not provider_enabled(provider_name):
                continue
            try:
                if provider_name=="gemini":
                    candidate=classify_gemini(image,crop,task,detail_image,context)
                    provider=os.getenv("GEMINI_MODEL","gemini-3.5-flash-lite").strip()
                    ai_provider="gemini"; ai_model=provider
                elif provider_name=="groq":
                    candidate=classify_groq(image,crop,task,detail_image,context)
                    provider=GROQ_MODEL; ai_provider="groq"; ai_model=GROQ_MODEL
                elif provider_name=="openrouter":
                    candidate=None
                    for choice in ("31b","26b"):
                        try:
                            candidate=classify(image,fast,crop,choice,task,detail_image,context)
                            provider=MODELS[choice]; ai_provider="openrouter"; ai_model=MODELS[choice]
                            break
                        except HTTPException as exc:
                            failures.append({"provider":MODELS[choice],"reason":exc.detail})
                    if candidate is None:
                        continue
                else:
                    continue
                quality=analysis_quality(candidate)
                if quality=="incomplete":
                    failures.append({"provider":provider,"reason":provider_name+"_incomplete"})
                    continue
                vision_result=candidate
                primary=candidate
                break
            except HTTPException as exc:
                failures.append({"provider":provider_name,"reason":exc.detail})
        if primary is None and vision_result is None:
            vision_result=None
        result,plant_source=merge_plant_and_vision(vision_result,plant_result,plant_source,manual_context)
        known_plant=(result.en.plant if result else None) or (plant_result.en.plant if plant_result else None) or manual_context
        if kindwise_enabled() and known_plant:
            try:
                kindwise=identify_kindwise(image)
                result=apply_kindwise(result,kindwise,known_plant)
            except HTTPException as exc:
                log.info("provider=kindwise status=failed error=%s",exc.detail)
        if result and analysis_quality(result)== "incomplete":
            plant_name=plant_result.en.plant if plant_result else manual_context
            sci=plant_result.scientific_name if plant_result else None
            score=plant_result.plant_identification_score if plant_result else None
            if plant_name:
                result=Finding(plant_status="possible",status="uncertain",code="NONE",
                    scientific_name=sci,plant_identification_score=score,
                    en=Summary(title="Possible plant",evidence="The vision provider returned an incomplete analysis. Disease and pest analysis is unavailable.",
                               plant=plant_name,uncertainty="Incomplete provider response."),
                    ne=Summary(title="सम्भावित बाली",evidence="vision provider ले अपूर्ण विश्लेषण फर्कायो। रोग र कीरा विश्लेषण उपलब्ध छैन।",
                               plant=plant_name,uncertainty="provider को प्रतिक्रिया अपूर्ण थियो।"))
                provider="plantnet" if plant_result else "manual"
                ai_provider=provider; ai_model="species" if plant_result else "crop_context"
            else:
                raise HTTPException(503,"Cloud vision returned an incomplete response")
        if result is None:
            if plant_result:
                result=Finding(plant_status="possible",status="uncertain",code="NONE",
                    plant_identification_score=plant_result.plant_identification_score,
                    scientific_name=plant_result.scientific_name,
                    en=Summary(title="Possible plant",evidence="Plant identification succeeded, but disease and pest analysis is temporarily unavailable.",
                               plant=plant_result.en.plant,uncertainty="Disease and pest analysis unavailable because all vision providers failed."),
                    ne=Summary(title="सम्भावित बाली",evidence="बाली पहिचान सफल भयो, तर रोग र कीरा विश्लेषण अस्थायी रूपमा उपलब्ध छैन।",
                               plant=plant_result.ne.plant,uncertainty="सबै vision provider असफल भएकाले रोग र कीरा विश्लेषण उपलब्ध छैन।"))
                provider="plantnet"; ai_provider="plantnet"; ai_model="species"
            elif manual_context:
                result=Finding(plant_status="possible",status="uncertain",code="NONE",
                    en=Summary(title=manual_context,evidence="The farmer confirmed this crop context, but disease and pest analysis is temporarily unavailable.",
                               plant=manual_context,uncertainty="Disease and pest analysis unavailable."),
                    ne=Summary(title=manual_context,evidence="किसानले यो बालीको संदर्भ पुष्टि गर्नुभयो, तर रोग र कीरा विश्लेषण अस्थायी रूपमा उपलब्ध छैन।",
                               plant=manual_context,uncertainty="रोग र कीरा विश्लेषण उपलब्ध छैन।"))
                provider="manual"; ai_provider="manual"; ai_model="crop_context"
            elif AI_MODE=="local":
                result,score=offline(image,crop,task,details)
                provider="local"; plant_source="local"; ai_provider="local"; ai_model="MobileNetV2"
                describe_local(result,details)
            else:
                reason=failures[-1]["reason"] if failures else "Cloud vision unavailable"
                raise HTTPException(503,reason)
        if AI_MODE=="local" and result is None:
            result,score=offline(image,crop,task,details)
            provider="local"; plant_source="local"; ai_provider="local"; ai_model="MobileNetV2"
            describe_local(result,details)
        if not cloud and AI_MODE=="local":
            result,score=offline(image,crop,task,details)
            provider="local"; ai_provider="local"; ai_model="MobileNetV2"
    score=None
    brassica=any(word in (str(result.en.plant)+" "+str(result.scientific_name)).lower()
                 for word in ("brassica oleracea","cabbage","cauliflower","broccoli"))
    if brassica and result.plant_status!="identified":
        result.plant_status="possible"
        if plant_source=="plantnet" and (result.scientific_name or "").lower()=="brassica oleracea":
            result.en.plant="Cabbage, cauliflower or broccoli"
            result.ne.plant="बन्दा, काउली वा ब्रोकाउली"
    result.expert_referral |= result.status=="uncertain" or brassica
    item=dict(id=str(uuid4()),created=datetime.now(timezone.utc).isoformat(),
              provider=provider,plant_source=plant_source,plant_candidates=candidates,confirm_variety=brassica,
              cloud_fallback=cloud and provider=="local",provider_failures=failures,model_score=score,
              crop_type=crop_type,user_confirmed_crop=crop if confirm_crop else None,identified_crop=result.en.plant or "",task=task,fast=fast,
              ai_provider=ai_provider,ai_model=ai_model,
              latency_ms=round((monotonic()-started)*1000),reference=LABELS.get(result.code),**result.model_dump())
    log.info("recognition provider=%s plant_source=%s code=%s latency_ms=%d failures=%s local_top=%s local_reason=%s",
             provider,plant_source,result.code,item["latency_ms"],failures,
             details.get("top",[]),details.get("reason",""))
    with connect() as db:
        db.execute("INSERT INTO analyses VALUES(?,?,?,?)",(item["id"],user,item["created"],json.dumps(item)))
        db.commit()
    return with_guidance(item)

@app.get("/api/v1/history")
def history(user=Depends(owner)):
    with connect() as db:
        return [with_guidance(json.loads(row[0])) for row in db.execute("SELECT report FROM analyses WHERE owner=? ORDER BY created DESC LIMIT 30",(user,))]

@app.get("/api/v1/analysis/{id}")
def analysis(id: str,user=Depends(owner)):
    with connect() as db:
        row=db.execute("SELECT report FROM analyses WHERE owner=? AND id=?",(user,id)).fetchone()
    if not row:
        raise HTTPException(404,"Not found")
    return with_guidance(json.loads(row[0]))

@app.get("/scan",include_in_schema=False)
@app.get("/history",include_in_schema=False)
@app.get("/help",include_in_schema=False)
@app.get("/report/{report_id}",include_in_schema=False)
def frontend(report_id: str=""):
    return FileResponse(ROOT/"public"/"index.html")

app.mount("/",StaticFiles(directory=ROOT/"public",html=True),name="site")
MAX_BYTES = 10 * 1024 * 1024

def decode(file):
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Maximum image size is 10 MiB")
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as img:
            if Image.MIME[img.format] != file.content_type:
                raise HTTPException(415, "File type does not match image")
            if img.width * img.height > 16000000 or getattr(img, "is_animated", False):
                raise HTTPException(422, "Use a still image up to 16 megapixels")
            img.verify()
        with Image.open(BytesIO(data)) as img:
            return ImageOps.exif_transpose(img).convert("RGB")
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise HTTPException(415, "Upload a valid JPEG, PNG or WebP") from exc




