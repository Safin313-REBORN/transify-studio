# Transify Assistive Studio (2-Feature Hardened Edition)

Official, institutional assistive web platform scoped strictly to two modules:
1. **Hand Gesture Translator** — Real-time **1- & 2-hand Sign Language recognition** (**62 trained signs**: 40 single-hand ASL/BdSL/HaGRID + 22 two-hand signs), **42-point dual-hand MediaPipe landmark tracking**, A–Z fingerspelling keypad, interactive **Signs (62)** catalog tab, per-session state isolation, and sentence transcript smoothing with TTS.
2. **Braille Scanner & Translation Studio** — Pre-flight Laplacian IQA, optical Braille OCR, real-time bilingual Text-to-Braille, interactive 6-dot tactile explorer, UEB Grade 1/2 & Bengali Bharati reference, and TXT/BRF export.

## Live Production URLs
- **Frontend (Vercel):** https://transify-studio.vercel.app
- **Backend API (Render Docker):** https://transify-studio-api.onrender.com
- **Health Endpoint:** https://transify-studio-api.onrender.com/api/health
- **Model Status:** https://transify-studio-api.onrender.com/api/models/status
- **GitHub Repository:** https://github.com/Safin313-REBORN/transify-studio

## Sign Language Engine (62 Trained Signs + A–Z)
- **Single-Hand Model (40 classes, 50% L/R mirrored):** `src/sign/hagrid_recognizer.py` + `src/sign/train_hagrid_model.py` (`models/sign/hagrid_gesture_classifier.joblib`, `2.34 MB`)
- **Two-Hand Model (22 classes, 92D canonical dual-hand + relational features, 99.95% test accuracy):** `src/sign/two_hand_recognizer.py` + `src/sign/train_two_hand_model.py` (`models/sign/two_hand_gesture_classifier.joblib`, `398 KB`)
- **Per-Session Isolation:** Thread-safe LRU per-`session_id` tracking state for `stabilizer`, `composer`, `fingerspelling_assembler`, and `sentence_builder` so concurrent tabs/users never wipe each other's consensus votes.

## Key API Endpoints
- **Hand Gesture:** `POST /api/sign/process_frame`, `POST /api/sign/reset`, `POST /api/sign/fingerspell`, `POST /api/sign/fingerspell/reset`, `POST /api/sign/sentence/smooth`, `POST /api/sign/sentence/reset`, `GET /api/sign/classes`, `GET /api/sign/hagrid/classes`, `GET /api/sign/two-hand/classes`, `GET /api/sign/categories`
- **Braille:** `POST /api/braille/iqa`, `POST /api/braille/translate`, `GET /api/samples/braille`, `GET /api/samples/braille/{filename}`
- **Shared Audio & System:** `POST /api/tts`, `GET /api/health`, `GET /api/models/status`

## Local Development
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run_server.py --host 127.0.0.1 --port 8000
```
Open `http://127.0.0.1:8000/` (`/#sign`, `/#braille`, `/docs`).

## Run API & Security Tests
```bash
pytest -v tests/test_api.py
```

## Security Controls
- Strict CORS allowlist (exact production origin `https://transify-studio.vercel.app` + localhost in dev; never wildcard `*` with credentials)
- Upload validation on `/api/braille/iqa` and `/api/braille/translate`: 8 MB max size (`413`), strict MIME/extension/signature allowlist (`image/jpeg`, `image/png`, `image/webp` -> `415`), PIL decompression-bomb cap (`25 MP`, max `6000×6000`)
- Strict filename regex & path-traversal guard on `GET /api/samples/braille/{filename}`
- Per-route sliding-window rate limiting (`/api/braille/translate`, `/api/braille/iqa`, `/api/tts`, `/api/sign/process_frame`)
- Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, CSP, HSTS on HTTPS) and zero stack-trace leakage
