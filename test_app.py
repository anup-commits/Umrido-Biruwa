import unittest, os, tempfile, json, subprocess, sys
from unittest.mock import patch
from pathlib import Path
from io import BytesIO
from PIL import Image
from fastapi.testclient import TestClient
import httpx
import main

class TestApp(unittest.TestCase):
    def test_guidance_catalog(self):
        supported={c for c,name in main.LABELS.items() if c.startswith(("PV","RI")) and "healthy" not in name.lower()}
        self.assertEqual(set(main.GUIDES),supported)
        for code in supported:
            g=main.with_guidance(dict(code=code,status='possible'))['guidance']
            self.assertTrue(g['sources'] and all(s['url'].startswith('https://') for s in g['sources']))
            for key in ('cause','symptoms','prevention','management'):
                self.assertTrue(g['en'][key].strip())
                self.assertRegex(g['ne'][key],'[ऀ-ॿ]')
        for code,status in [('PV23','uncertain'),('PV22','no_visible_signs'),('IP25','possible'),('NONE','possible')]:
            self.assertIsNone(main.with_guidance(dict(code=code,status=status))['guidance'])
    def setUp(self):
        tmp=self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(main,"DB",Path(tmp)/"test.db"))
        main.initialize()
        self.enterContext(patch.dict(os.environ,GEMINI_API_KEY="",GEMINT_API_KEY="",OPENROUTER_API_KEY="",PLANTNET_API_KEY="",GROQ_API_KEY="",
            GEMINI_ENABLED="true",GROQ_ENABLED="true",OPENROUTER_ENABLED="true",
            PLANTNET_ENABLED="true",CROP_ENABLED="false",CROP_API_KEY="",CROP_API_URL="https://crop.kindwise.com/api/v1",
            VISION_PROVIDER_ORDER="gemini,groq,openrouter"))
        self.enterContext(patch.object(main,"account_retry_at",0))
        self.enterContext(patch.dict(main.provider_retry_at,clear=True))
        self.c=TestClient(main.app)
        buf=BytesIO()
        Image.new("RGB",(50,50)).save(buf,"PNG")
        self.png=buf.getvalue()

    def upload(self,data=None):
        return self.c.post("/api/v1/detect?cloud=true",files={"file":("a.png",data or self.png,"image/png")})

    def test_site(self):
        for path in ["/","/scan","/history","/help","/report/test","/health"]:
            self.assertEqual(self.c.get(path).status_code,200)
        self.assertEqual(self.c.get("/.env").status_code,404)
        self.assertEqual(len(main.LABELS),143)
        if main.local_model:
            self.assertEqual(set(main.LABELS),set(main.local_model.model["codes"]))

    @patch("main.httpx.post")
    def test_offline(self,post):
        import local_model
        self.enterContext(patch.object(main,"AI_MODE","local"))
        self.enterContext(patch.object(main,"local_model",local_model))
        with patch("local_model.predict",return_value=("possible","PV30",.87)):
            r=self.c.post("/api/v1/detect?cloud=false",files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"local")
        self.assertEqual(r["code"],"PV30")
        self.assertIn("Alternaria",r["guidance"]["en"]["cause"])
        self.assertEqual(self.c.get('/api/v1/analysis/'+r['id']).json(),r)
        self.assertEqual(self.c.get("/api/v1/history").json(),[r])
        post.assert_not_called()

    def test_errors(self):
        self.assertEqual(self.upload().status_code,503)
        self.assertEqual(self.upload(b"fake").status_code,415)
        self.assertEqual(self.upload(b"x"*10500000).status_code,413)

    @patch("main.httpx.post")
    def test_history(self,post):
        self.enterContext(patch("local_model.reject",return_value=False))
        os.environ["GROQ_API_KEY"]=""
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["OPENROUTER_ENABLED"]="true"
        data=dict(status="possible",code="PV1",ne=dict(title="स्याउ",evidence="दाग देखिन्छ।"),en=dict(title="Apple",evidence="Spots visible",disease="Apple scab"))
        post.return_value=httpx.Response(200,request=httpx.Request("POST","https://example.org"),json={"choices":[{"message":{"content":json.dumps(data)}}]})
        r=self.upload().json()
        self.assertEqual(r["reference"],main.LABELS["PV1"])
        path="/api/v1/analysis/"+r["id"]
        self.assertEqual(self.c.get(path).json(),r)
        self.assertEqual(self.c.get("/api/v1/history").json(),[r])
        self.assertEqual(TestClient(main.app).get(path).status_code,404)
        self.assertEqual(post.call_args_list[0].kwargs["json"]["model"],main.OPENROUTER_MODEL)
        self.assertEqual(post.call_args.kwargs["json"]["messages"][0]["content"][1]["type"],"image_url")
        ok=post.return_value
        post.side_effect=[httpx.Response(503),ok]
        self.assertEqual(self.upload().json()['provider'],main.MODELS[main.AUTO_MODELS[1]])
        self.assertEqual(post.call_args.kwargs['json']['model'],main.MODELS[main.AUTO_MODELS[1]])
        post.side_effect=[httpx.Response(429,json={'error':{'message':'Rate limit'}})]
        with patch('local_model.predict',return_value=('possible','PV30',.8)):
            fallback=self.upload()
            self.assertEqual(fallback.status_code,503)
        calls=post.call_count
        with patch("local_model.predict",return_value=("possible","PV30",.8)):
            self.upload()
        self.assertEqual(post.call_count,calls)
        main.account_retry_at=0
        post.side_effect=httpx.ReadTimeout("slow")
        self.assertEqual(self.c.post('/api/v1/detect?cloud=true&model=26b',files={'file':('a.png',self.png,'image/png')}).status_code,503)

    @patch("main.httpx.post")
    def test_unlisted_crop_and_closeup(self, post):
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["OPENROUTER_ENABLED"]="true"
        en=dict(title="Cucumber",evidence="Angular leaf spots visible.",plant="Cucumber",
                disease=None,pest=None,symptoms=["Angular spots"],uncertainty="Cause unclear.")
        ne=dict(title="काँक्रो",evidence="पातमा दाग देखिन्छ।",plant="काँक्रो")
        data=dict(status="uncertain",code="NONE",plant_status="identified",en=en,ne=ne)
        post.return_value=httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(data)}}]})
        files={"file":("main.png",self.png,"image/png"),"closeup":("detail.png",self.png,"image/png")}
        with patch("local_model.reject",return_value=True):
            r=self.c.post("/api/v1/detect?cloud=true",files=files).json()
        self.assertEqual(r["identified_crop"],"Cucumber")
        self.assertEqual(r["en"]["symptoms"],["Angular spots"])
        self.assertEqual(len(post.call_args.kwargs["json"]["messages"][0]["content"]),3)
        self.assertIsNone(r["guidance"])
        self.assertEqual(self.c.post("/api/v1/detect?cloud=false",files=files).status_code,422)
        self.assertEqual(post.call_count,1)

    @patch("main.httpx.post")
    def test_manual_crop_confirmation_skips_cloud(self,post):
        r=self.c.post("/api/v1/detect?cloud=true&task=crop",
                      data={"crop_type":"cauliflower","confirm_crop":"true"},
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"manual")
        self.assertEqual(r["identified_crop"],"cauliflower")
        self.assertEqual(r["plant_status"],"possible")
        post.assert_not_called()

    @patch("main.httpx.post")
    def test_manual_crop_confirmation_keeps_disease_analysis(self,post):
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_API_KEY"]=""
        os.environ["PLANTNET_API_KEY"]=""
        data=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular brown lesions are visible.",
                plant="Tomato",disease="Early blight",pest=None,disease_certainty="Moderate",
                symptoms=["Circular brown lesions"],possible_causes=["Alternaria fungi"],
                alternatives=["Septoria leaf spot"],damage="Leaf tissue damaged.",
                prevention="Rotate crops.",management="Consult local expert.",uncertainty="Close-up would confirm."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो खैरा दाग देखिन्छ।",
                plant="गोलभेडा",disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",
                symptoms=["गोलो खैरा दाग"],possible_causes=["Alternaria फफुन्द"],
                alternatives=["सेप्टोरिया थोप्ले"],damage="पातमा क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="स्थानीय विशेषज्ञसँग कुरा गर्नुहोस्।",
                uncertainty="नजिकको फोटोले पुष्टि गर्छ।"))
        post.return_value=httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(data)}}]})
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      data={"crop_type":"cauliflower","confirm_crop":"true"},
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(r["user_confirmed_crop"],"cauliflower")
        self.assertIn("Farmer-confirmed crop context: cauliflower",post.call_args.kwargs["json"]["messages"][0]["content"][0]["text"])

    @patch("main.httpx.post")
    def test_openrouter_disabled_uses_only_groq(self,post):
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["PLANTNET_API_KEY"]=""
        data=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.return_value=httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(data)}}]})
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],main.GROQ_MODEL)
        self.assertEqual(post.call_count,1)
        self.assertEqual(post.call_args.args[0],"https://api.groq.com/openai/v1/chat/completions")

    @patch("main.httpx.post")
    def test_gemini_success(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.return_value=httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(complete)}}]})
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"gemini-3.5-flash-lite")
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(post.call_count,1)
        self.assertIn("generativelanguage.googleapis.com",post.call_args.args[0])

    @patch("main.httpx.post")
    def test_gemini_normalizes_arrays_and_status(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        data=dict(status="success",code=200,plant_status="diseased",scientific_name="Solanum lycopersicum",
            expert_referral=False,
            en=dict(title="Tomato disease",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="high",pest_certainty=None,
                symptoms="Circular lesions",possible_causes="Alternaria fungi",alternatives="Septoria",
                damage="Leaf tissue damaged.",prevention=["Rotate crops.","Inspect leaves."],
                management=["Remove affected leaves.","Consult expert."],uncertainty=None),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="उच्च",pest_certainty=None,
                symptoms="गोलो दाग",possible_causes="Alternaria",alternatives="सेप्टोरिया",
                damage="पात क्षति।",prevention=["बाली घुमाउनुहोस्।","पात जाँच्नुहोस्।"],
                management=["प्रभावित पात हटाउनुहोस्।","विशेषज्ञसँग कुरा।"],uncertainty=None))
        post.return_value=httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(data)}}]})
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["status"],"possible")
        self.assertEqual(r["code"],"NONE")
        self.assertEqual(r["plant_status"],"identified")
        self.assertEqual(r["en"]["symptoms"],["Circular lesions"])
        self.assertEqual(r["en"]["possible_causes"],["Alternaria fungi"])
        self.assertEqual(r["en"]["alternatives"],["Septoria"])
        self.assertEqual(r["en"]["prevention"],"Rotate crops. Inspect leaves.")
        self.assertEqual(r["en"]["management"],"Remove affected leaves. Consult expert.")

    @patch("main.httpx.post")
    def test_disabled_groq_openrouter_not_called(self,post):
        os.environ["GEMINI_ENABLED"]="false"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")})
        self.assertEqual(r.status_code,503)
        post.assert_not_called()

    @patch("main.httpx.post")
    def test_gemini_failure_preserves_plantnet(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="true"
        os.environ["PLANTNET_API_KEY"]="test"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        post.side_effect=[
            httpx.Response(200,json={"results":[{"score":.91,"species":{"scientificNameWithoutAuthor":"Solanum lycopersicum","commonNames":["Tomato"]}}]}),
            httpx.Response(429,json={"error":{"message":"quota"}}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"plantnet")
        self.assertEqual(r["identified_crop"],"Tomato")
        self.assertEqual(r["provider_failures"][0]["reason"],"gemini_quota")
        self.assertEqual(r["status"],"uncertain")

    @patch("main.httpx.post")
    def test_gemini_429_falls_back_to_groq(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="true"
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.side_effect=[
            httpx.Response(429,headers={"Retry-After":"30"},json={"error":{"message":"quota"}}),
            httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(complete)}}]}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],main.GROQ_MODEL)
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(post.call_count,2)
        self.assertIn("generativelanguage.googleapis.com",post.call_args_list[0].args[0])
        self.assertEqual(post.call_args_list[1].args[0],"https://api.groq.com/openai/v1/chat/completions")

    @patch("main.httpx.post")
    def test_gemini_and_groq_both_failing(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="true"
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        post.side_effect=[
            httpx.Response(429,json={"error":{"message":"quota"}}),
            httpx.Response(503,json={"error":{"message":"unavailable"}}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")})
        self.assertEqual(r.status_code,503)
        self.assertIn("groq_http_503",r.json()["detail"])

    @patch("main.httpx.post")
    def test_gemini_invalid_json_falls_back_to_groq(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="true"
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.side_effect=[
            httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":"not json"}}]}),
            httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(complete)}}]}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],main.GROQ_MODEL)
        self.assertEqual(r["en"]["disease"],"Early blight")

    @patch("main.httpx.post")
    def test_kindwise_success_agrees_with_vision(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["CROP_ENABLED"]="true"
        os.environ["CROP_API_KEY"]="crop_test"
        os.environ["CROP_API_URL"]="https://crop.kindwise.com/api/v1"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        kindwise={"result":{"crop":{"suggestions":[{"name":"Tomato","scientific_name":"Solanum lycopersicum","probability":.91}]},
                            "disease":{"suggestions":[{"name":"Early blight","scientific_name":"Alternaria solani","probability":.82,"details":{"type":"Fungi"}}]}}}
        post.side_effect=[
            httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(complete)}}]}),
            httpx.Response(200,json=kindwise),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(post.call_count,2)
        self.assertIn("/identification",post.call_args_list[1].args[0])

    @patch("main.httpx.post")
    def test_kindwise_failure_does_not_affect_vision(self,post):
        os.environ["GEMINI_ENABLED"]="true"
        os.environ["GEMINI_API_KEY"]="gemini_test"
        os.environ["GROQ_ENABLED"]="false"
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["PLANTNET_ENABLED"]="false"
        os.environ["CROP_ENABLED"]="true"
        os.environ["KINDWISE_ENABLED"]="true"
        os.environ["CROP_API_KEY"]="crop_test"
        os.environ["CROP_API_URL"]="https://crop.kindwise.com/api/v1"
        os.environ["VISION_PROVIDER_ORDER"]="gemini,groq,openrouter"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.side_effect=[
            httpx.Response(200,json={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(complete)}}]}),
            httpx.Response(503,json={"error":{"message":"unavailable"}}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"gemini-3.5-flash-lite")
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(r["provider_failures"],[])

    @patch("main.httpx.post")
    def test_groq_failure_preserves_plantnet_identity(self,post):
        os.environ["OPENROUTER_ENABLED"]="false"
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["PLANTNET_API_KEY"]="test"
        post.side_effect=[
            httpx.Response(200,json={"results":[{"score":.91,"species":{"scientificNameWithoutAuthor":"Solanum lycopersicum","commonNames":["Tomato"]}}]}),
            httpx.Response(429,json={"error":{"message":"quota"}}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"plantnet")
        self.assertEqual(r["identified_crop"],"Tomato")
        self.assertEqual(r["provider_failures"][0]["reason"],"groq_quota")
        self.assertEqual(r["status"],"uncertain")

    @patch("main.httpx.post")
    def test_low_score_plantnet_does_not_override_manual_crop(self,post):
        os.environ["GROQ_API_KEY"]=""
        os.environ["OPENROUTER_API_KEY"]=""
        os.environ["PLANTNET_API_KEY"]="test"
        post.return_value=httpx.Response(200,json={"results":[{"score":.002,"species":{"scientificNameWithoutAuthor":"Solanum melongena","commonNames":["Eggplant"]}}]})
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      data={"crop_type":"cauliflower","confirm_crop":"true"},
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["provider"],"manual")
        self.assertEqual(r["identified_crop"],"cauliflower")
        self.assertEqual(r["plant_status"],"possible")

    def test_api_only_startup_without_local_model(self):
        code="import sys,main; print(main.AI_MODE); print('local_model' in sys.modules); print('onnxruntime' in sys.modules)"
        out=subprocess.check_output([sys.executable,"-c",code],cwd=Path(__file__).resolve().parent,text=True)
        self.assertIn("api_only",out)
        self.assertIn("False",out)

    @patch("main.httpx.post")
    def test_plantnet_failed_groq_successful_openrouter(self,post):
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["OPENROUTER_ENABLED"]="true"
        os.environ["PLANTNET_API_KEY"]="test"
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato early blight",evidence="Circular lesions visible.",plant="Tomato",
                disease="Early blight",pest=None,disease_certainty="Moderate",symptoms=["Circular lesions"],
                possible_causes=["Alternaria fungi"],alternatives=["Septoria"],damage="Leaf tissue damaged.",
                prevention="Rotate.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा अगौटे डढुवा",evidence="गोलो दाग देखिन्छ।",plant="गोलभेडा",
                disease="अगौटे डढुवा",pest=None,disease_certainty="Moderate",symptoms=["गोलो दाग"],
                possible_causes=["Alternaria"],alternatives=["सेप्टोरिया"],damage="पात क्षति।",
                prevention="बाली घुमाउनुहोस्।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.side_effect=[
            httpx.Response(503),
            httpx.Response(429),
            httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(complete)}}]}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=disease",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["en"]["disease"],"Early blight")
        self.assertEqual(r["provider"],main.OPENROUTER_MODEL)
        self.assertEqual(post.call_count,3)

    @patch("main.httpx.post")
    def test_incomplete_groq_uses_openrouter_fallback(self,post):
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_API_KEY"]="sk-or-test"
        os.environ["OPENROUTER_ENABLED"]="true"
        os.environ["PLANTNET_API_KEY"]=""
        incomplete=dict(status="possible",code="NONE",plant_status="unknown",
            en=dict(title="Incomplete",evidence="Visible damage.",plant=None,disease=None,pest=None,
                symptoms=[],possible_causes=[],alternatives=[],damage=None,uncertainty=None),
            ne=dict(title="अपूर्ण",evidence="क्षति देखिन्छ।",plant=None,disease=None,pest=None,
                symptoms=[],possible_causes=[],alternatives=[],damage=None,uncertainty=None))
        complete=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato aphid damage",evidence="Aphids and curling visible.",plant="Tomato",
                disease=None,pest="Aphid",pest_certainty="High",symptoms=["Insect clusters","Leaf curling"],
                possible_causes=["Aphid feeding"],alternatives=["Whitefly"],damage="Sap feeding.",
                prevention="Inspect undersides.",management="Consult expert.",uncertainty="Close-up helps."),
            ne=dict(title="गोलभेडामा लाही",evidence="लाही र दोब्रिएको पात।",plant="गोलभेडा",
                disease=None,pest="लाही",pest_certainty="High",symptoms=["लाहीको समूह","दुब्रिएको पात"],
                possible_causes=["लाहीको खाने"],alternatives=["सेतो उडुस"],damage="रस खाने।",
                prevention="तलपट्टि जाँच।",management="विशेषज्ञसँग कुरा।",uncertainty="नजिकको फोटो।"))
        post.side_effect=[
            httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(incomplete)}}]}),
            httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(complete)}}]}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=pest",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["en"]["pest"],"Aphid")
        self.assertEqual(r["provider"],main.OPENROUTER_MODEL)

    def test_structured_disease_pest_fields_survive_schema(self):
        data=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            expert_referral=True,
            en=dict(title="Tomato screening",evidence="Brown lesions and insect damage are visible.",
                plant="Tomato",disease="Early blight",pest="Aphid",
                disease_certainty="Moderate",pest_certainty="High",
                symptoms=["Brown circular lesions","Insect clusters"],
                possible_causes=["Alternaria fungi","Aphid feeding"],
                alternatives=["Septoria leaf spot","Nutrient deficiency"],
                damage="Leaf damage and feeding marks.",
                prevention="Rotate crops and inspect leaves.",
                management="Remove severely affected leaves and consult a local expert.",
                uncertainty="Exact disease needs close-up confirmation."),
            ne=dict(title="गोलभेडा जाँच",evidence="खैरो दाग र कीराको क्षति देखिन्छ।",
                plant="गोलभेडा",disease="अगौटे डढुवा",pest="लाही",
                disease_certainty="Moderate",pest_certainty="High",
                symptoms=["खैरो गोलो दाग","कीराको समूह"],
                possible_causes=["Alternaria फफुन्द","लाहीको खाने क्षति"],
                alternatives=["सेप्टोरिया थोप्ले","पोषक तत्वको कमी"],
                damage="पातमा क्षति र खाने चिन्ह।",
                prevention="बाली घुमाउनुहोस् र पात निरीक्षण गर्नुहोस्।",
                management="अत्यन्त प्रभावित पात हटाउनुहोस् र स्थानीय विशेषज्ञसँग कुरा गर्नुहोस्।",
                uncertainty="निश्चित रोगका लागि नजिकको फोटो चाहिन्छ।"))
        result=main.Finding.model_validate(data)
        self.assertEqual(result.en.disease_certainty,"Moderate")
        self.assertEqual(result.en.pest_certainty,"High")
        self.assertEqual(result.en.possible_causes[0],"Alternaria fungi")
        self.assertEqual(result.en.alternatives[0],"Septoria leaf spot")
        self.assertEqual(result.en.prevention,"Rotate crops and inspect leaves.")
        self.assertEqual(result.en.management,"Remove severely affected leaves and consult a local expert.")
        ne_result=main.Finding.model_validate(dict(
            status="invalid",code="NONE",plant_status="unknown",
            en=dict(title="Invalid",evidence="No visible plant data.",disease_certainty="Unknown"),
            ne=dict(title="अमान्य",evidence="कुनै बोटको डेटा देखिँदैन।",disease_certainty="अज्ञात",
                    pest_certainty="अज्ञात")))
        self.assertEqual(ne_result.ne.disease_certainty,"अज्ञात")
        self.assertEqual(ne_result.ne.pest_certainty,"अज्ञात")

    @patch("main.httpx.post")
    def test_plantnet_context_reruns_vision(self,post):
        os.environ["GROQ_API_KEY"]="gsk_test"
        os.environ["OPENROUTER_API_KEY"]=""
        os.environ["PLANTNET_API_KEY"]="test"
        second=dict(status="possible",code="NONE",plant_status="identified",scientific_name="Solanum lycopersicum",
            en=dict(title="Tomato aphid damage",evidence="Aphids and leaf curling are visible.",
                plant="Tomato",disease=None,pest="Aphid",pest_certainty="High",
                symptoms=["Insect clusters","Leaf curling"],possible_causes=["Aphid feeding"],
                alternatives=["Whitefly feeding"],damage="Leaf curling and sap feeding.",
                prevention="Inspect leaf undersides.",management="Consult local expert.",
                uncertainty="Exact aphid species needs close-up."),
            ne=dict(title="गोलभेडामा लाहीको क्षति",evidence="लाही र पात दोब्रिएको देखिन्छ।",
                plant="गोलभेडा",disease=None,pest="लाही",pest_certainty="High",
                symptoms=["लाहीको समूह","पात दोब्रिएको"],possible_causes=["लाहीको खाने क्षति"],
                alternatives=["सेतो उडुसको खाने क्षति"],damage="पात दोब्रिने र रस खाने क्षति।",
                prevention="पातको तलपट्टि निरीक्षण गर्नुहोस्।",management="स्थानीय विशेषज्ञसँग कुरा गर्नुहोस्।",
                uncertainty="निश्चित लाही प्रजातिका लागि नजिकको फोटो चाहिन्छ।"))
        post.side_effect=[
            httpx.Response(200,json={"results":[{"score":.91,"species":{"scientificNameWithoutAuthor":"Solanum lycopersicum","commonNames":["Tomato"]}}]}),
            httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(second)}}]}),
        ]
        r=self.c.post("/api/v1/detect?cloud=true&task=auto",
                      files={"file":("a.png",self.png,"image/png")}).json()
        self.assertEqual(r["identified_crop"],"Tomato")
        self.assertEqual(r["en"]["pest"],"Aphid")
        self.assertEqual(r["en"]["pest_certainty"],"High")
        self.assertGreaterEqual(post.call_count,2)

    @patch("main.httpx.post")
    def test_plantnet_species_only(self,post):
        os.environ["PLANTNET_API_KEY"]="test"
        candidates=[{"score":.91,"species":{"scientificNameWithoutAuthor":"Brassica oleracea","commonNames":["Cabbage"]}}]
        post.return_value=httpx.Response(200,json={"results":candidates})
        with patch("local_model.predict",return_value=("uncertain","NONE",None)):
            r=self.upload().json()
        self.assertTrue(r["confirm_variety"])
        self.assertEqual(r["plant_source"],"plantnet")
        self.assertEqual(r["scientific_name"],"Brassica oleracea")
        self.assertEqual(len(r["plant_candidates"]),1)
        self.assertEqual(r["status"],"uncertain")
        self.assertIsNone(r["en"]["disease"])

    @patch("main.httpx.post")
    def test_hint_does_not_identify_nonplant(self,post):
        r=self.c.post("/api/v1/detect?task=crop",data={"crop_type":"cabbage"},
                      files={"file":("a.png",self.png,"image/png")})
        self.assertEqual(r.status_code,503)
        post.assert_not_called()

    @patch("main.httpx.post")
    def test_plantnet_failure_preserves_pest(self,post):
        import local_model
        self.enterContext(patch.object(main,"AI_MODE","local"))
        self.enterContext(patch.object(main,"local_model",local_model))
        os.environ["GROQ_API_KEY"]=""
        os.environ["PLANTNET_API_KEY"]="test"
        post.side_effect=httpx.ReadTimeout("slow")
        with patch("local_model.predict",return_value=("possible","IP25",.8)):
            r=self.upload().json()
        self.assertEqual(r["code"],"IP25")
        self.assertTrue(r["en"]["pest"])
        self.assertFalse(r["identified_crop"])
        self.assertEqual(r["provider_failures"][0]["reason"],"plantnet_timeout")

    def test_species_conflict_keeps_disease_evidence_without_guidance(self):
        result=main.Finding(status='possible',code='PV26',plant_status='possible',
            en=main.Summary(title='Squash mildew',evidence='Local visual match.',plant='Squash',disease='Powdery mildew'),
            ne=main.Summary(title='सम्भावित रोग',evidence='स्थानीय पहिचान।',plant='फर्सी',disease='धुले ढुसी'))
        source,conflict=main.apply_species_candidate(result,{'name':'Cucumber','scientific_name':'Cucumis sativus','score':.9},'local')
        self.assertTrue(conflict)
        self.assertEqual(source,'plantnet')
        self.assertEqual(result.en.disease,'Powdery mildew')
        self.assertEqual(result.en.plant,'Cucumber')
        self.assertIsNone(main.with_guidance(result.model_dump())['guidance'])
