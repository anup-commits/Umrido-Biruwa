# उम्रिदो बिरुवा | Umrido Biruwa

**A bilingual crop health screening web app for farmers in Sudurpashchim, Nepal.** It helps users photograph a crop, review possible visible problems, and find agricultural expert contacts. The interface supports English and Nepali.

> This is a screening aid, not a confirmed diagnosis. Farmers should consult a local agricultural technician when results are unclear or symptoms spread.

## What the website does

1. **Choose a crop photo:** upload from a phone or computer, or use the camera when the browser allows it.
2. **Select crop context (optional):** a crop choice helps the screening service interpret the photo.
3. **Review a screening report:** see the identified crop, possible disease or pest, symptoms, confidence details, and available guidance.
4. **Keep and revisit reports:** reports are stored in SQLite and are available through the same browser session.
5. **Find expert resources:** the Help page lists public agricultural contacts and official links.
6. **Switch languages:** use the language control to change the interface between English and Nepali.

## Technology and where it is used

| Part | Technology | What it does |
| --- | --- | --- |
| User interface | React 19, TypeScript | Pages, forms, camera/upload flow, reports, history, and expert directory |
| Styling and icons | Tailwind CSS 4, Lucide React | Responsive layout, visual states, and interface icons |
| Frontend build | Vite 6 | Local development and production bundle |
| API server | FastAPI, Pydantic | Image screening endpoints, response validation, health status, and report/history access |
| Local image model | ONNX Runtime with the project model files | Offline crop and condition screening without sending photos to a cloud provider |
| Optional cloud screening | Provider integrations configured on the server | Additional plant or vision analysis when the user consents and a provider is configured |
| Data storage | SQLite | Report history associated with the browser session |
| Image handling | Pillow (server), browser image preparation (frontend) | Validate and prepare uploaded photos for screening |

The frontend source is in `frontend/src`. The FastAPI application is `main.py`; the local model code is in `local_model.py`. Bilingual reference guidance is in `guidance.json`, crop labels are in `frontend/src/data/crops.ts`, and public expert contacts are in `frontend/src/data/agricultural_contacts.json`.

## Main screens

- **Home:** introduces the service and links to scanning, previous reports, and expert help.
- **Scan:** accepts an upload or camera photo, offers optional crop selection, and displays preparation and analysis states.
- **Report:** shows screening results, possible symptoms, recommendations/reference notes, and actions to share, print, contact experts, or scan again.
- **History:** lists reports saved for the current browser session.
- **Help / Expert Directory:** filters public agriculture contacts by district and links to official contact sources.

## Run locally

### Windows quick start

1. Install Python and the project dependencies listed in `requirements.txt`.
2. Run `start.cmd` from the project folder.
3. Open <http://127.0.0.1:8000>.

For a first setup, installing dependencies needs an internet connection. The application server serves the built frontend from `public/`.

### Frontend development

```bash
cd frontend
npm ci
npm run dev
```

The Vite development server proxies API requests to the local FastAPI server at `127.0.0.1:8000`. To create the production frontend, run `npm run build` in `frontend`, then copy the contents of `frontend/dist/` into `public/`.

### Backend development

Install `requirements.txt`, then start the API from the project root:

```bash
python -m uvicorn main:app --reload
```

FastAPI interactive endpoint documentation is available at <http://127.0.0.1:8000/docs>.

## Analysis modes and privacy

- **Offline/local screening** runs with the local model and does not send the photo to an external analysis provider.
- **Cloud screening** is optional. The user must opt in on the Scan screen. Provider keys belong in the backend environment, never in frontend files.
- Keep `.env` private. Use `.env.example` as the configuration reference; do not commit API keys.
- Uploaded images are validated by file type, file size, and image dimensions. See `frontend/src/lib/image.ts` and the backend validation in `main.py` for the current limits.
- History is associated with a browser session cookie. The local SQLite database is created by the server and should not be shared as a public artifact.

## Crop coverage and limitations

The local classifier currently contains 143 categories. Screening coverage varies by crop and image quality; some crop choices are limited to pest screening, and some crops need user confirmation. A crop selection is context, not proof of identity. Mixed backgrounds, poor lighting, early symptoms, or unfamiliar pests can make results uncertain. The app should be used for an initial review, followed by local expert confirmation when needed.

Reference guidance is educational and may not fit every farm, season, or locality. Check advice with an agricultural technician. Do not treat a model score as certainty.

## Checks for contributors

From `frontend/`:

```bash
npm test
npm run typecheck
npm run build
```

From the project root, with the backend environment activated:

```bash
python -m unittest -v
```

Backend tests that exercise provider integrations should mock provider HTTP requests and use dummy credentials. Never use a real provider key for automated tests.

## Project structure

```text
main.py                         FastAPI app and API routes
local_model.py                  Offline inference and crop screening
guidance.json                   English and Nepali reference guidance
frontend/src/App.tsx            Routes and shared app shell
frontend/src/pages/             Home, Scan, Report, History, Help pages
frontend/src/components/        Shared interface components
frontend/src/i18n/              English and Nepali translations
frontend/src/lib/               API calls, image handling, normalization
frontend/src/data/              Crop categories and expert contacts
test_app.py                     Backend tests
frontend/src/**/*.test.ts       Frontend unit tests
```

## परियोजनाको छोटो परिचय

उम्रिदो बिरुवा सुदूरपश्चिमका किसानका लागि बनाइएको नेपाली र अंग्रेजीमा चल्ने बाली स्वास्थ्य जाँच वेबसाइट हो। किसानले फोटो खिचेर वा अपलोड गरेर बालीमा देखिएका सम्भावित समस्या हेर्न सक्छन्, पुराना रिपोर्ट फेरि खोल्न सक्छन् र कृषि विज्ञको सम्पर्क पाउन सक्छन्। इन्टरनेटमा फोटो पठाउने क्लाउड जाँच प्रयोगकर्ताको सहमतिमा मात्र चल्छ; स्थानीय जाँचले फोटो बाहिर पठाउँदैन। यो उपकरण प्रारम्भिक जाँचका लागि हो, पक्का रोग निदान होइन। शंका भए कृषि प्राविधिकसँग सल्लाह लिनुहोस्।
