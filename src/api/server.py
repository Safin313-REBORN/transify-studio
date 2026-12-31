"""
Transify Assistive Diagnostic Studio — Hardened 2-Feature FastAPI Backend.
Modules included:
  1. Hand Gesture / Sign Language Translator (ASL, BdSL, HaGRID 24, A-Z Fingerspelling, Sentence Smoothing)
  2. Braille Scanner & Translation Studio (IQA, OBR Translation, Calibration Samples)
  3. Shared Text-to-Speech (TTS) audio synthesis (English & Bengali bn-BD)
"""

import io
import os
import re
import sys
import time
import glob
import json
import logging
from pathlib import Path
from typing import List, Dict, Optional
from datetime import datetime, timezone

from dotenv import load_dotenv

load_dotenv()

import cv2
import numpy as np
from PIL import Image
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse
from pydantic import BaseModel, Field

# Decompression bomb protection (25 megapixels max)
Image.MAX_IMAGE_PIXELS = 25_000_000
MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB
MAX_IMAGE_DIM = 6000
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9_.-]+$")

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
FRONTEND_DIR = REPO_ROOT / "src" / "frontend"
BRAILLE_RAW_DIR = (REPO_ROOT / "data" / "braille" / "raw").resolve()
BRAILLE_ANN_DIR = (REPO_ROOT / "data" / "braille" / "annotations").resolve()

sys.path.insert(0, str(REPO_ROOT))

from src.api.sign_adapter import SignLanguageAdapter, BDSL_CLASSES
from src.api.braille_adapter import BrailleRecognitionAdapter
from src.api.tts_engine import tts_service
from src.sign.fingerspelling import FingerspellingRecognizer, FingerspellingWordAssembler
from src.sign.sentence_builder import SentenceBuilder
from src.sign.vocabulary_registry import get_all_categories
from src.sign.live_frame_processor import LiveSignFrameProcessor
from src.sign.hagrid_recognizer import HAGRID_GESTURES
from src.sign.two_hand_recognizer import TWO_HAND_GESTURES

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("transify.studio")


def is_production_env() -> bool:
    env_name = os.getenv("ENV", os.getenv("ENVIRONMENT", "")).strip().lower()
    if env_name in ("production", "prod"):
        return True
    return bool(os.getenv("RAILWAY_ENVIRONMENT") or os.getenv("RENDER"))


app = FastAPI(
    title="Transify Assistive Diagnostic Studio API",
    description="Hardened 2-Feature API: Hand Gesture / Sign Language Translator & Braille Scanner Studio",
    version="2.0.0",
    docs_url=None if is_production_env() and os.getenv("ENABLE_DOCS") != "1" else "/docs",
    redoc_url=None,
)

# Strict CORS: never allow wildcard '*' with allow_credentials=True
raw_cors = os.getenv("CORS_ORIGINS", "https://transify-studio.vercel.app")
configured_origins = [
    o.strip().rstrip("/")
    for o in raw_cors.split(",")
    if o.strip() and o.strip() != "*"
]

if is_production_env():
    app.add_middleware(
        CORSMiddleware,
        allow_origins=configured_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS", "HEAD"],
        allow_headers=["Content-Type", "Accept", "Origin"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=configured_origins,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?$",
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS", "HEAD"],
        allow_headers=["Content-Type", "Accept", "Origin"],
    )

app.add_middleware(GZipMiddleware, minimum_size=500)

# Per-route sliding-window rate limits (requests per 60 seconds per client IP)
_RATE_BUCKETS: Dict[str, List[float]] = {}
_RATE_WINDOW = 60.0
_MAX_RATE_BUCKETS = 2000
_ROUTE_LIMITS: Dict[str, int] = {
    "/api/braille/translate": 30,
    "/api/braille/iqa": 60,
    "/api/tts": 60,
    "/api/sign/process_frame": 900,
}
_DEFAULT_API_LIMIT = 180


def _client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        return cf_ip
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    ip = _client_ip(request)
    t0 = time.perf_counter()

    if path.startswith("/api/") and path not in ("/api/health", "/api/models/status") and ip != "testclient":
        now = time.time()
        if len(_RATE_BUCKETS) > _MAX_RATE_BUCKETS:
            stale_keys = [
                k for k, vals in _RATE_BUCKETS.items()
                if not vals or (now - vals[-1]) >= _RATE_WINDOW
            ]
            for k in stale_keys:
                _RATE_BUCKETS.pop(k, None)
        limit = _ROUTE_LIMITS.get(path, _DEFAULT_API_LIMIT)
        bucket_key = f"{ip}:{path if path in _ROUTE_LIMITS else 'default'}"
        recent = [ts for ts in _RATE_BUCKETS.get(bucket_key, []) if now - ts < _RATE_WINDOW]
        if len(recent) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please wait before retrying."},
                headers={"Retry-After": "60"},
            )
        recent.append(now)
        _RATE_BUCKETS[bucket_key] = recent

    try:
        response = await call_next(request)
    except Exception as exc:
        logger.error("Unhandled exception on %s %s: %s", request.method, path, exc, exc_info=True)
        response = JSONResponse(status_code=500, content={"detail": "Internal server error."})

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if path.startswith("/api/") and path != "/api/sign/process_frame":
        logger.info("%s %s -> %s (%.1fms)", request.method, path, response.status_code, elapsed_ms)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"

    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "").lower() == "https"
    upgrade_directive = "upgrade-insecure-requests;" if is_https else ""
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob:; "
        "media-src 'self' blob: data:; "
        "connect-src 'self'; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "object-src 'none'; "
        f"{upgrade_directive}"
    ).strip()

    if is_https:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    elif path.startswith(("/css/", "/js/", "/assets/")):
        response.headers["Cache-Control"] = "public, max-age=3600"

    return response


def validate_braille_upload(contents: bytes, filename: Optional[str], content_type: Optional[str]) -> np.ndarray:
    """Strictly validates uploaded Braille images (size, MIME/extension, safe decode, dimensions)."""
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded image exceeds the 8 MB maximum size limit.")

    safe_name = os.path.basename(filename or "upload.png")
    ext = os.path.splitext(safe_name)[1].lower()
    mime = (content_type or "").split(";")[0].strip().lower()

    if mime and mime not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported media type. Upload JPEG, PNG, or WebP.")
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Unsupported file extension. Upload .jpg, .jpeg, .png, or .webp.")

    # Safe decode with PIL decompression-bomb check
    try:
        with Image.open(io.BytesIO(contents)) as pil_img:
            pil_img.verify()
        with Image.open(io.BytesIO(contents)) as pil_img:
            fmt = (pil_img.format or "").upper()
            if fmt not in ("JPEG", "PNG", "WEBP"):
                raise HTTPException(status_code=415, detail="File signature is not JPEG, PNG, or WebP.")
            w, h = pil_img.size
            if w <= 0 or h <= 0 or w > MAX_IMAGE_DIM or h > MAX_IMAGE_DIM:
                raise HTTPException(status_code=400, detail=f"Image dimensions exceed {MAX_IMAGE_DIM}x{MAX_IMAGE_DIM}.")
    except Image.DecompressionBombError:
        raise HTTPException(status_code=400, detail="Image exceeds safe pixel decompression limit.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid or corrupted image file.")

    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None or img.size == 0:
        raise HTTPException(status_code=400, detail="Could not decode uploaded image.")
    return img


# Initialize AI Engines
sign_adapter = SignLanguageAdapter()
braille_adapter = BrailleRecognitionAdapter()
fingerspelling_recognizer = FingerspellingRecognizer()
fingerspelling_assembler = FingerspellingWordAssembler()
sentence_builder = SentenceBuilder()
live_sign_processor = LiveSignFrameProcessor()

from collections import OrderedDict
import threading

_AUX_LOCK = threading.Lock()
_FS_ASSEMBLERS: "OrderedDict[str, FingerspellingWordAssembler]" = OrderedDict({"default": fingerspelling_assembler})
_SENTENCE_BUILDERS: "OrderedDict[str, SentenceBuilder]" = OrderedDict({"default": sentence_builder})
_MAX_AUX_SESSIONS = 128


def _get_fs_assembler(session_id: Optional[str] = "default") -> FingerspellingWordAssembler:
    sid = (session_id or "default").strip()[:64] or "default"
    with _AUX_LOCK:
        inst = _FS_ASSEMBLERS.get(sid)
        if inst is None:
            inst = FingerspellingWordAssembler()
            _FS_ASSEMBLERS[sid] = inst
            while len(_FS_ASSEMBLERS) > _MAX_AUX_SESSIONS:
                evict = next(iter(_FS_ASSEMBLERS))
                if evict == "default" and len(_FS_ASSEMBLERS) > 1:
                    _FS_ASSEMBLERS.move_to_end("default")
                    evict = next(iter(_FS_ASSEMBLERS))
                _FS_ASSEMBLERS.pop(evict, None)
        else:
            _FS_ASSEMBLERS.move_to_end(sid)
        return inst


def _get_sentence_builder(session_id: Optional[str] = "default") -> SentenceBuilder:
    sid = (session_id or "default").strip()[:64] or "default"
    with _AUX_LOCK:
        inst = _SENTENCE_BUILDERS.get(sid)
        if inst is None:
            inst = SentenceBuilder()
            _SENTENCE_BUILDERS[sid] = inst
            while len(_SENTENCE_BUILDERS) > _MAX_AUX_SESSIONS:
                evict = next(iter(_SENTENCE_BUILDERS))
                if evict == "default" and len(_SENTENCE_BUILDERS) > 1:
                    _SENTENCE_BUILDERS.move_to_end("default")
                    evict = next(iter(_SENTENCE_BUILDERS))
                _SENTENCE_BUILDERS.pop(evict, None)
        else:
            _SENTENCE_BUILDERS.move_to_end(sid)
        return inst


# --- Request Models ---

class ProcessFrameRequest(BaseModel):
    image_b64: str = Field(..., max_length=2_500_000, description="Base64 encoded JPEG/PNG webcam frame")
    mode: Optional[str] = Field("expressions", description="expressions or fingerspell")
    language_mode: Optional[str] = Field("asl", description="asl or bdsl")
    roi: Optional[List[float]] = Field(None, description="Normalized ROI [x1, y1, x2, y2]")
    session_id: Optional[str] = Field("default", max_length=64)


class ResetRequest(BaseModel):
    session_id: Optional[str] = Field("default", max_length=64)


class FingerspellRequest(BaseModel):
    landmarks: Optional[List[List[float]]] = Field(None, max_length=42)
    direct_letter: Optional[str] = Field(None, max_length=16)
    session_id: Optional[str] = Field("default", max_length=64)


class SmoothSentenceRequest(BaseModel):
    tokens: List[str] = Field(..., max_length=64)
    speak_tts: Optional[bool] = False
    session_id: Optional[str] = Field("default", max_length=64)


class SignPredictRequest(BaseModel):
    sequence: List[List[float]] = Field(..., max_length=120)
    signer_id: Optional[str] = Field("web_user", max_length=64)
    language_mode: Optional[str] = Field("asl", max_length=16)


class TTSRequest(BaseModel):
    text: str = Field(..., max_length=500)
    speed: Optional[float] = Field(1.0, ge=0.5, le=2.0)
    voice: Optional[str] = Field("en-US", max_length=16)


# --- System Endpoints ---

@app.get("/api/health", tags=["System"])
def health_check():
    return {
        "status": "healthy",
        "platform": "Transify Assistive Diagnostic Studio",
        "version": "2.0.0",
        "modules": ["hand_gesture", "braille", "tts"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/models/status", tags=["System"])
def models_status():
    return {
        "sign": {
            "hagrid_classes": len(HAGRID_GESTURES),
            "two_hand_classes": len(TWO_HAND_GESTURES),
            "total_sign_classes": len(HAGRID_GESTURES) + len(TWO_HAND_GESTURES),
            "bdsl_classes": len(BDSL_CLASSES),
            "hagrid_model_loaded": bool(getattr(live_sign_processor.hagrid_recognizer, "model", None) is not None),
            "two_hand_model_loaded": bool(getattr(live_sign_processor.two_hand_recognizer, "model", None) is not None),
            "mediapipe_ready": bool(
                getattr(live_sign_processor.hand_tracker, "landmarker", None) is not None
                or getattr(live_sign_processor.hand_tracker, "detector", None) is not None
                or getattr(live_sign_processor.hand_tracker, "hands", None) is not None
            ),
        },
        "braille": {
            "pipeline_ready": braille_adapter.pipeline is not None,
            "model_bundle": (REPO_ROOT / "models" / "braille" / "exported" / "braille_model_bundle.pkl").exists(),
        },
        "tts": {
            "service_ready": True,
        },
    }


# --- Hand Gesture / Sign Language Endpoints ---

@app.get("/api/sign/classes", tags=["Hand Gesture"])
def get_sign_classes():
    return {
        "vocabulary_count": len(BDSL_CLASSES),
        "classes": [
            {
                "id": cid,
                "label": meta["label"],
                "display": meta["display"],
                "gloss": meta["gloss"],
                "description": meta["desc"],
            }
            for cid, meta in BDSL_CLASSES.items()
        ],
    }


@app.get("/api/sign/hagrid/classes", tags=["Hand Gesture"])
def get_hagrid_classes():
    return {
        "dataset": "HaGRID & ASL/BdSL Single-Hand",
        "gesture_count": len(HAGRID_GESTURES),
        "classes": [
            {
                "id": k,
                "label": meta["label"],
                "display": meta["display"],
                "meaning": meta["meaning"],
                "english": meta["english"],
                "description": meta["desc"],
                "two_handed": False,
            }
            for k, meta in HAGRID_GESTURES.items()
        ],
    }


@app.get("/api/sign/two-hand/classes", tags=["Hand Gesture"])
def get_two_hand_classes():
    return {
        "dataset": "Transify Two-Hand Sign Language",
        "gesture_count": len(TWO_HAND_GESTURES),
        "classes": [
            {
                "id": k,
                "label": meta["label"],
                "display": meta["display"],
                "meaning": meta["meaning"],
                "english": meta["english"],
                "description": meta["desc"],
                "two_handed": True,
            }
            for k, meta in TWO_HAND_GESTURES.items()
        ],
    }


@app.get("/api/sign/categories", tags=["Hand Gesture"])
def get_sign_categories():
    return get_all_categories()


@app.post("/api/sign/predict", tags=["Hand Gesture"])
def predict_sign_sequence(req: SignPredictRequest):
    try:
        seq_arr = np.array(req.sequence, dtype=np.float32)
        if seq_arr.ndim != 2 or seq_arr.shape[1] != 162:
            raise HTTPException(status_code=400, detail="Sequence must be 2D array with shape (T, 162).")
        result = sign_adapter.predict_sequence(seq_arr, language_mode=req.language_mode or "asl")
        result["rejected"] = result["status"] == "REJECTED"
        result["confirmed"] = result["is_committed"]
        return result
    except HTTPException:
        raise
    except Exception as ex:
        logger.error("Sign predict failure: %s", ex, exc_info=True)
        raise HTTPException(status_code=500, detail="Sign sequence inference failed.")


@app.post("/api/sign/process_frame", tags=["Hand Gesture"])
def process_webcam_frame(req: ProcessFrameRequest):
    if not req.image_b64 or not req.image_b64.strip():
        raise HTTPException(status_code=400, detail="image_b64 must not be empty.")
    try:
        res = live_sign_processor.process_frame(
            req.image_b64,
            mode=req.mode or "expressions",
            language_mode=req.language_mode or "asl",
            roi=req.roi,
            session_id=req.session_id or "default",
        )
        if isinstance(res, dict) and not res.get("success") and "error" in res:
            logger.warning("Frame processing rejected: %s", res.pop("error", None))
            res.setdefault("display_text", "Could not decode camera frame.")
        return res
    except Exception as ex:
        logger.warning("Frame processing failure: %s", ex)
        return {
            "success": False,
            "hand_detected": False,
            "in_roi": False,
            "status": "IDLE",
            "display_text": "Could not decode camera frame.",
        }


@app.post("/api/sign/reset", tags=["Hand Gesture"])
def reset_sign_buffer(req: Optional[ResetRequest] = None):
    sid = (req.session_id if req and req.session_id else "default")
    sign_adapter.reset_buffer()
    live_sign_processor.reset(session_id=sid)
    return {"success": True, "message": "Debounce buffer and tracking state reset."}


@app.post("/api/sign/fingerspell", tags=["Hand Gesture"])
def process_fingerspelling(req: FingerspellRequest):
    assembler = _get_fs_assembler(req.session_id)
    if req.direct_letter:
        token = req.direct_letter.upper().strip()
        state = assembler.add_direct_letter(token)
        meta = fingerspelling_recognizer.alphabet_meta.get(token, {})
        return {
            "success": True,
            "letter": token,
            "description": meta.get("desc", ""),
            "confidence": 1.0,
            "assembler_state": state,
        }

    if req.landmarks:
        arr = np.array(req.landmarks, dtype=np.float32)
        if arr.ndim != 2 or arr.shape != (21, 3):
            raise HTTPException(status_code=400, detail="Landmarks must be a 21x3 coordinate array.")
        rec = fingerspelling_recognizer.classify_hand(arr)
        if rec["status"] == "CONFIRMED" and rec["letter"] != "UNKNOWN":
            state = assembler.add_frame_prediction(rec["letter"])
        else:
            state = assembler.get_state()
        return {
            "success": True,
            "letter": rec["letter"],
            "description": rec.get("description", ""),
            "confidence": rec.get("confidence", 0.0),
            "finger_states": rec.get("finger_states", {}),
            "assembler_state": state,
        }

    raise HTTPException(status_code=400, detail="Provide either direct_letter or landmarks.")


@app.post("/api/sign/fingerspell/reset", tags=["Hand Gesture"])
def reset_fingerspelling(req: Optional[ResetRequest] = None):
    assembler = _get_fs_assembler(req.session_id if req else "default")
    assembler.clear()
    return {
        "success": True,
        "message": "Fingerspelling word buffer cleared.",
        "assembler_state": assembler.get_state(),
    }


@app.post("/api/sign/sentence/smooth", tags=["Hand Gesture"])
def smooth_sign_sentence(req: SmoothSentenceRequest):
    if not req.tokens:
        raise HTTPException(status_code=400, detail="Tokens list cannot be empty.")
    cleaned = [t.strip()[:48] for t in req.tokens if t and t.strip()]
    if not cleaned:
        raise HTTPException(status_code=400, detail="Tokens list cannot be empty.")
    builder = _get_sentence_builder(req.session_id)
    res = builder.smooth_sentence(cleaned)
    if req.speak_tts and res.get("sentence"):
        res["tts"] = tts_service.synthesize(res["sentence"])
    return res


@app.post("/api/sign/sentence/reset", tags=["Hand Gesture"])
def reset_sentence_tokens(req: Optional[ResetRequest] = None):
    builder = _get_sentence_builder(req.session_id if req else "default")
    builder.clear()
    return {"success": True, "message": "Sentence accumulator cleared."}


# --- Braille Endpoints ---

@app.post("/api/braille/iqa", tags=["Braille"])
async def check_image_quality(file: UploadFile = File(...)):
    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    img = validate_braille_upload(contents, file.filename, file.content_type)
    iqa_res = braille_adapter.assess_quality(contents, predecoded_img=img)
    iqa_res["is_usable"] = iqa_res["accepted"]
    return iqa_res


@app.post("/api/braille/translate", tags=["Braille"])
async def translate_braille_file(
    file: UploadFile = File(...),
    standard: str = Form("ueb1"),
    invert_contrast: bool = Form(False),
    speak_tts: bool = Form(False),
):
    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    img = validate_braille_upload(contents, file.filename, file.content_type)

    if standard not in ("ueb1", "ueb2", "bharati"):
        standard = "ueb1"

    safe_name = os.path.basename(file.filename or "upload.png")
    res = braille_adapter.translate_image_bytes(
        contents,
        filename=safe_name,
        standard=standard,
        invert_contrast=bool(invert_contrast),
        predecoded_img=img,
    )

    if not res["success"]:
        return JSONResponse(status_code=res.get("status_code", 422), content=res)

    if speak_tts and res["data"].get("text"):
        res["data"]["tts"] = tts_service.synthesize(res["data"]["text"])

    return res


@app.get("/api/samples/braille", tags=["Braille"])
def list_braille_samples():
    samples = []
    if BRAILLE_ANN_DIR.exists():
        for json_path in sorted(glob.glob(str(BRAILLE_ANN_DIR / "DOC*.json"))):
            try:
                with open(json_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                img_name = meta.get("image_filename")
                if img_name and SAFE_FILENAME_RE.match(img_name) and (BRAILLE_RAW_DIR / img_name).is_file():
                    samples.append({
                        "filename": img_name,
                        "document_id": meta.get("document_id"),
                        "variation": meta.get("variation"),
                        "description": meta.get("variation_description"),
                        "ground_truth": meta.get("linguistic_metadata", {}).get("ground_truth_text", ""),
                        "url": f"/api/samples/braille/{img_name}",
                    })
            except Exception:
                continue
    return {"samples": samples}


@app.get("/api/samples/braille/{filename}", tags=["Braille"])
def get_braille_sample_image(filename: str):
    if not SAFE_FILENAME_RE.match(filename) or ".." in filename:
        raise HTTPException(status_code=404, detail="Braille sample image not found.")
    target = (BRAILLE_RAW_DIR / filename).resolve()
    try:
        if not target.is_relative_to(BRAILLE_RAW_DIR) or not target.is_file():
            raise HTTPException(status_code=404, detail="Braille sample image not found.")
    except (ValueError, RuntimeError):
        raise HTTPException(status_code=404, detail="Braille sample image not found.")
    return FileResponse(str(target), media_type="image/png")


# --- Shared TTS Endpoint ---

@app.post("/api/tts", tags=["Audio"])
def synthesize_speech(req: TTSRequest):
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="Text must not be empty.")
    res = tts_service.synthesize(req.text.strip(), voice=req.voice, speed=req.speed or 1.0)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "TTS synthesis failed."))
    return res


# --- Static Frontend Assets & SPA Routes ---

app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")
app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIR / "assets")), name="assets")


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
@app.get("/sign", response_class=HTMLResponse, include_in_schema=False)
@app.get("/braille", response_class=HTMLResponse, include_in_schema=False)
def serve_frontend():
    return FileResponse(str(FRONTEND_DIR / "index.html"), media_type="text/html")
