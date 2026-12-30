# Transify Assistive Diagnostic Studio (2-Feature Hardened Edition)

Official, institutional, medical-grade assistive web workstation scoped strictly to two modules:
1. **Hand Gesture Translator** (ASL, BdSL, HaGRID 24 gestures, A–Z fingerspelling, sentence transcript smoothing)
2. **Braille Scanner & Translation Studio** (Pre-flight Laplacian IQA, optical Braille OCR, real-time bilingual Text-to-Braille, UEB & Bengali Bharati reference, TXT/BRF export)

## Live Production URLs
- **Frontend (Vercel):** https://transify-studio.vercel.app
- **Backend API (Render Docker):** https://transify-studio-api.onrender.com
- **Health Endpoint:** https://transify-studio-api.onrender.com/api/health
- **GitHub Repository:** https://github.com/Safin313-REBORN/transify-studio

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
