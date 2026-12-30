"""Local transfer classifier. The score ranks predictions, not diagnostic certainty."""
from pathlib import Path
import logging
from time import monotonic
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
options = ort.SessionOptions()
options.intra_op_num_threads = 3
encoder = ort.InferenceSession(str(ROOT / "encoder.onnx"), options, providers=["CPUExecutionProvider"])
with np.load(ROOT / "head.npz", allow_pickle=False) as weights:
    model = dict(weights)
with np.load(ROOT / "imagenet.npz", allow_pickle=False) as weights:
    guard = dict(weights)

def scores(x):
    h = np.maximum(((x-model["mu"])/model["sd"]) @ model["w"] + model["b"], 0)
    logits = (h @ model["v"] + model["d"]) / float(model["temp"])
    exp = np.exp(logits - logits.max(axis=1, keepdims=True))
    return exp / exp.sum(axis=1, keepdims=True)

def unrelated(x):
    # ImageNet animal/vehicle guard. It cannot reject every out-of-scope object.
    logits = x @ guard["w"].T + guard["b"]
    best = logits.argmax(axis=1)
    prob = 1 / np.exp(logits-logits.max(axis=1,keepdims=True)).sum(axis=1)
    return ((best <= 115) | ((best >= 147) & (best <= 268)) |
            np.isin(best,[407,436,468,511,609,627,656,661,705,717,751,817])) & (prob>.25)

def accepted(probs):
    top = np.partition(probs,-2,axis=1)[:,-2:]
    return (top[:,1]>=.50) & ((top[:,1]-top[:,0])>=.12)

with np.load(ROOT/'screen.npz',allow_pickle=False) as data:
    screen={k:data[k].astype('f') for k in data.files}

CROPS={'squash':('PV26',), 'rice':('RI1','RI2','RI3'),'maize':('PV8','PV9','PV10','PV11'),
       'tomato':tuple(f'PV{i}' for i in range(29,39)),
       'potato':('PV21','PV22','PV23'),'pepper':('PV19','PV20'),
       'apple':('PV1','PV2','PV3','PV4'),'grape':('PV12','PV13','PV14','PV15')}

def softmax(x):
    v=np.exp(x-x.max(axis=-1,keepdims=True))
    return v/v.sum(axis=-1,keepdims=True)

def domains(x):
    return softmax(((x-screen['mu'])/screen['sd'])@screen['w']+screen['b'])

def field_scores(x):
    f=x-screen['center']
    f/=np.maximum(np.linalg.norm(f,axis=1,keepdims=True),1e-6)
    k=f@screen['F'].T
    return softmax(((k+k*k)@screen['A'])*12)

def features_for(image):
    im = ImageOps.fit(image.convert("RGB"), (224,224), Image.Resampling.BILINEAR)
    x = np.asarray(im,dtype=np.float32)
    if min(image.size)<48 or x.std(axis=(0,1)).max()<5:
        return None
    x -= np.array([123.675,116.28,103.53],np.float32)
    x /= np.array([58.395,57.12,57.375],np.float32)
    x = np.ascontiguousarray(x.transpose(2,0,1)[None])
    return encoder.run(None,{"input":x})[0].reshape(1,-1)

def reject(features):
    return features is None or domains(features)[0,3] >= .65

def decide(features,crop='', details=None):
    details = {} if details is None else details
    if reject(features):
        details["reason"] = "image_quality" if features is None else "background_gate"
        return "invalid",None,None
    p=scores(features)[0]
    _,field,pest,_=domains(features)[0]
    if field>.35 and pest<.4:
        extra=field_scores(features)[0]
        weight=.55*float(field)
        p*=1-weight
        p[:38]+=weight*extra
    details["top"] = [(str(model["codes"][i]), round(float(p[i]), 4)) for i in np.argsort(p)[-3:][::-1]]
    # A leaf can match several conditions of the same crop. Pool only direct crop labels.
    crop_scores = {name: float(p[np.isin(model["codes"], codes)].sum()) for name, codes in CROPS.items()}
    best = max(crop_scores, key=crop_scores.get)
    if crop_scores[best] >= .65 and (not crop or crop == best):
        details["plant"] = best
    if crop and crop!='other' and not (pest>.55 and 38<=p.argmax()<140):
        if crop not in CROPS:
            details['reason'] = 'crop_outside_head'
            return 'uncertain','NONE',None
        mask=np.isin(model['codes'],CROPS[crop])
        if mask.sum()==1 and (not mask[p.argmax()] or not accepted(p[None])[0]):
            details['reason']='single_class_without_visual_match'
            return 'uncertain','NONE',None
        support=p[mask].sum()
        if support<.10 or (p[~mask].max()>.80 and support<.18):
            details['reason'] = 'crop_mismatch'
            return 'uncertain','NONE',None
        # Retain a penalty when the selected crop has little visual support.
        p=np.where(mask,p/(support+.10*(1-support)),0)
    i=p.argmax()
    return ('possible' if accepted(p[None])[0] else 'uncertain'),str(model['codes'][i]),round(float(p[i]),4)

def predict(image,crop='',details=None):
    start = monotonic()
    details = {} if details is None else details
    result = decide(features_for(image), crop, details)
    if result[0] == 'uncertain':
        details.setdefault('reason', 'score_or_margin')
    logging.getLogger('uvicorn.error').info('provider=local model=MobileNetV2 status=%s details=%s latency_ms=%d',
        result[0], details, (monotonic()-start)*1000)
    return result
