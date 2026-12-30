"""Paired evaluation. Pass the path to a CSV of public photos and an output file.
Columns: file (relative to CSV), plant, code, url, source. --cloud authorizes
upload of these photos to the configured services. Predictions and failures
are recorded without image bytes or credentials.
"""
import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
import tempfile
from contextvars import ContextVar
from time import monotonic
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main
from fastapi import HTTPException
from fastapi.testclient import TestClient

def run(manifest, output, cloud, species_only=False):
    with manifest.open() as source:
        rows = list(csv.DictReader(source))
    state = ContextVar("observation")
    if species_only:
        # Explicit benchmark arm for an OpenRouter outage. Never contact the router.
        assert not main.router_key(), 'Unset the OpenRouter credentials for this arm'
    classify = main.classify

    def observe(*args):
        start = monotonic()
        model = main.MODELS[args[3]]
        try:
            result = classify(*args)
            state.get().update(provider=model, plant=result.en.plant, disease=result.en.disease,
                               pest=result.en.pest, code=result.code, status=result.status)
            return result
        except HTTPException as error:
            state.get()['failures'].append(model + '/' + error.detail)
            if error.status_code == 422:
                state.get().update(provider=model, status='invalid')
            raise
        finally:
            state.get()['seconds'] += monotonic() - start

    def evaluate(row):
        photo = (manifest.parent / row['file']).read_bytes()
        common = {k:row[k] for k in ('file','plant','code','source','url')}
        common['expected_plant'] = common.pop('plant')
        common['expected_code'] = common.pop('code')
        results = []
        with TestClient(main.app) as client:
            for mode in (['offline','hybrid'] if cloud or species_only else ['offline']):
                state.set(dict(mode='cloud', status='failure', seconds=0., failures=[]))
                start = monotonic()
                response = client.post('/api/v1/detect', params={'cloud':mode=='hybrid'},
                    files={'file':('photo.jpg',photo,'image/jpeg')})
                duration = monotonic() - start
                data = response.json()
                if mode=='hybrid' and not species_only:
                    results.append({**common, **state.get(), 'failures':'|'.join(state.get()['failures'])})
                en = data.get('en',{})
                results.append(dict(common, mode="species_fallback" if species_only and mode=="hybrid" else mode, provider=data.get('provider'), status=data.get('status',
                    'invalid' if response.status_code==422 else 'failure'), code=data.get('code'),
                    plant=data.get('identified_crop'), disease=en.get('disease'), pest=en.get('pest'),
                    seconds=round(duration,4), failures='|'.join(f['reason'] for f in data.get('provider_failures',[]))
                    or data.get('detail','')))
        return results

    with tempfile.TemporaryDirectory() as tmp, patch.object(main,'DB',Path(tmp)/'test.db'), patch.object(main,'classify',observe):
        main.initialize()
        with output.open('w') as target, ThreadPoolExecutor(2) as pool:
            writer=csv.DictWriter(target,fieldnames='file source url expected_plant expected_code mode provider status code plant disease pest seconds failures'.split())
            writer.writeheader()
            for group in pool.map(evaluate,rows):
                writer.writerows(group)
                target.flush()

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--cloud',action='store_true')
    parser.add_argument('--species-only',action='store_true',help='Benchmark authorized Pl@ntNet fallback with OpenRouter disabled')
    args=parser.parse_args()
    run(args.manifest,args.output,args.cloud,args.species_only)
