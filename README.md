# Transify Assistive Studio (Hand Gesture + Braille Edition)

Focused full-stack assistive web platform containing **strictly two modules**:
1. **Hand Gesture / Sign Language Translator** (ASL, BdSL, HaGRID 24 gestures, A–Z fingerspelling, sentence smoothing)
2. **Braille Scanner & Translation Studio** (Pre-flight IQA, optical Braille OCR, real-time Text-to-Braille, UEB & Bengali Bharati reference, TXT/BRF export)

Built with a FastAPI + ML backend (`MediaPipe`, `OpenCV`, `scikit-learn`, `NumPy`) and a zero-build "Precision Assistive Editorial" frontend with Light, Dark, and WCAG AAA High-Contrast themes.

## Run Locally
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run_server.py --port 8000
```
Open `http://127.0.0.1:8000/` (`/#sign`, `/#braille`, `/docs`).

## Run API Tests
```bash
pytest -v tests/test_api.py
```
