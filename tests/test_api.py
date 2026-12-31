"""
Comprehensive API test suite for Transify Assistive Studio (2-Feature Backend).
Covers system health, model status, frontend hosting, Hand Gesture endpoints,
Braille IQA/OCR/samples (including path traversal guard), and TTS synthesis.
"""

import base64
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from src.api.server import app

client = TestClient(app)
RAW_DIR = ROOT / "data" / "braille" / "raw"


def _make_jpeg_b64(img: np.ndarray) -> str:
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def _make_png_bytes(img: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_health_and_models():
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "healthy"
    assert body["modules"] == ["hand_gesture", "braille", "tts"]

    ms = client.get("/api/models/status")
    assert ms.status_code == 200
    mbody = ms.json()
    assert mbody["sign"]["hagrid_classes"] == 40
    assert mbody["sign"]["two_hand_classes"] == 22
    assert mbody["sign"]["total_sign_classes"] == 62
    assert mbody["sign"]["hagrid_model_loaded"] is True
    assert mbody["sign"]["two_hand_model_loaded"] is True
    assert mbody["sign"]["bdsl_classes"] >= 10
    assert mbody["sign"]["mediapipe_ready"] is True
    assert mbody["braille"]["pipeline_ready"] is True
    assert mbody["braille"]["model_bundle"] is True


def test_frontend_routes_and_assets():
    for route in ("/", "/sign", "/braille"):
        r = client.get(route)
        assert r.status_code == 200
        assert "Transify" in r.text
    for asset in ("/css/tokens.css", "/js/main.js", "/assets/samples/DOC001_L1.png"):
        r = client.get(asset)
        assert r.status_code == 200
    # Security headers present on plain HTTP without forcing HSTS
    r = client.get("/api/health")
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("x-frame-options") == "DENY"
    assert "strict-transport-security" not in r.headers


def test_sign_metadata_endpoints():
    c = client.get("/api/sign/classes")
    assert c.status_code == 200
    assert c.json()["vocabulary_count"] >= 10

    h = client.get("/api/sign/hagrid/classes")
    assert h.status_code == 200
    assert h.json()["gesture_count"] == 40

    th = client.get("/api/sign/two-hand/classes")
    assert th.status_code == 200
    assert th.json()["gesture_count"] == 22

    cat = client.get("/api/sign/categories")
    assert cat.status_code == 200
    assert "categories" in cat.json()


def test_two_hand_recognition_and_dual_landmarks():
    from src.sign.two_hand_recognizer import TwoHandRecognizer
    from src.sign.train_two_hand_model import generate_two_hand_pose

    rec = TwoHandRecognizer()
    assert rec.model is not None

    for label in ("NAMASTE", "HELP_TWO_HAND", "PAIN", "GREAT", "MORE", "HOUSE", "WORK", "DOCTOR"):
        la, lb = generate_two_hand_pose(label)
        res = rec.classify(la, lb)
        assert res is not None, f"Failed to recognize two-hand sign: {label}"
        assert res["label"] == label, f"Expected {label}, got {res['label']}"
        assert res["two_handed"] is True
        assert res["confidence"] >= 0.90


def test_sign_process_frame_and_reset():
    # Blank frame
    blank = np.zeros((240, 320, 3), dtype=np.uint8)
    r = client.post("/api/sign/process_frame", json={
        "image_b64": _make_jpeg_b64(blank),
        "mode": "expressions",
        "language_mode": "asl",
        "roi": [0.1, 0.1, 0.9, 0.9],
    })
    assert r.status_code == 200
    body = r.json()
    assert "success" in body
    assert body["hand_detected"] is False

    # Bad base64 should return clean error payload without 500
    r_bad = client.post("/api/sign/process_frame", json={
        "image_b64": "not-valid-base64!!!",
        "mode": "expressions",
        "language_mode": "asl",
    })
    assert r_bad.status_code == 200
    assert r_bad.json().get("success") is False

    # Empty base64 rejected with 400
    r_empty = client.post("/api/sign/process_frame", json={"image_b64": ""})
    assert r_empty.status_code == 400

    # Reset
    r_rst = client.post("/api/sign/reset")
    assert r_rst.status_code == 200
    assert r_rst.json()["success"] is True


def test_sign_per_session_isolation():
    hand_path = ROOT / "src" / "frontend" / "assets" / "images" / "module-sign-official.webp"
    assert hand_path.exists()
    hand_img = cv2.resize(cv2.imread(str(hand_path)), (640, 480))
    hand_b64 = _make_jpeg_b64(hand_img)
    blank_b64 = _make_jpeg_b64(np.zeros((240, 320, 3), dtype=np.uint8))

    client.post("/api/sign/reset", json={"session_id": "user-a"})
    client.post("/api/sign/reset", json={"session_id": "user-b"})

    statuses_a = []
    for _ in range(3):
        ra = client.post("/api/sign/process_frame", json={
            "image_b64": hand_b64,
            "mode": "expressions",
            "language_mode": "asl",
            "roi": [0.06, 0.04, 0.94, 0.96],
            "session_id": "user-a",
        })
        assert ra.status_code == 200
        statuses_a.append(ra.json())

        # Interleave empty frame from a DIFFERENT session — must NEVER reset user-a!
        rb = client.post("/api/sign/process_frame", json={
            "image_b64": blank_b64,
            "mode": "expressions",
            "language_mode": "asl",
            "session_id": "user-b",
        })
        assert rb.status_code == 200
        assert rb.json()["hand_detected"] is False

    assert statuses_a[0]["status"] == "ANALYZING" and statuses_a[0]["votes"] == 1
    assert statuses_a[1]["status"] == "ANALYZING" and statuses_a[1]["votes"] == 2
    assert statuses_a[2]["status"] == "CONFIRMED"
    assert statuses_a[2]["votes"] == 3
    assert statuses_a[2]["required_votes"] == 3
    assert len(statuses_a[2]["landmarks"]) == 21


def test_sign_fingerspell_and_sentence():
    client.post("/api/sign/fingerspell/reset")
    for ch in ("H", "I", "X"):
        r = client.post("/api/sign/fingerspell", json={"direct_letter": ch})
        assert r.status_code == 200
        assert r.json()["success"] is True
    # Backspace removes X
    r_del = client.post("/api/sign/fingerspell", json={"direct_letter": "DELETE"})
    assert r_del.status_code == 200
    assert r_del.json()["assembler_state"]["current_word"] == "HI"
    # Commit via SPACE
    r_sp = client.post("/api/sign/fingerspell", json={"direct_letter": "SPACE"})
    assert r_sp.status_code == 200
    assert "HI" in r_sp.json()["assembler_state"]["committed_words"]

    assert client.post("/api/sign/fingerspell/reset").status_code == 200

    # Sentence smooth: words & single letters
    s1 = client.post("/api/sign/sentence/smooth", json={"tokens": ["HELLO", "WATER"]})
    assert s1.status_code == 200
    assert s1.json()["sentence"]

    s2 = client.post("/api/sign/sentence/smooth", json={"tokens": ["H", "I"]})
    assert s2.status_code == 200
    assert s2.json()["sentence"]

    s_empty = client.post("/api/sign/sentence/smooth", json={"tokens": []})
    assert s_empty.status_code == 400

    assert client.post("/api/sign/sentence/reset").status_code == 200


def test_braille_samples_and_traversal_guard():
    r = client.get("/api/samples/braille")
    assert r.status_code == 200
    samples = r.json()["samples"]
    assert len(samples) >= 4
    filenames = {s["filename"] for s in samples}
    assert {"DOC001_L1.png", "DOC001_L2.png", "DOC001_P1.png", "DOC001_R1.png"}.issubset(filenames)

    img_r = client.get("/api/samples/braille/DOC001_L1.png")
    assert img_r.status_code == 200
    assert img_r.headers["content-type"] == "image/png"

    # Path traversal must fail safely with 404
    for bad in ("..%2F..%2FREADME.md", "nonexistent.png", "..\\secret.png"):
        br = client.get(f"/api/samples/braille/{bad}")
        assert br.status_code == 404


def test_braille_iqa_and_translate():
    # Valid L1 sample
    l1_bytes = (RAW_DIR / "DOC001_L1.png").read_bytes()
    r_iqa = client.post("/api/braille/iqa", files={"file": ("DOC001_L1.png", l1_bytes, "image/png")})
    assert r_iqa.status_code == 200
    assert r_iqa.json()["accepted"] is True

    # Blank white image should fail IQA cleanly
    blank_png = _make_png_bytes(np.full((240, 320, 3), 255, dtype=np.uint8))
    r_bad_iqa = client.post("/api/braille/iqa", files={"file": ("blank.png", blank_png, "image/png")})
    assert r_bad_iqa.status_code == 200
    assert r_bad_iqa.json()["accepted"] is False

    # Corrupt bytes rejected with 400
    r_corrupt = client.post("/api/braille/iqa", files={"file": ("corrupt.png", b"not-an-image", "image/png")})
    assert r_corrupt.status_code == 400

    # Empty file rejected with 400
    r_empty = client.post("/api/braille/translate", files={"file": ("empty.png", b"", "image/png")})
    assert r_empty.status_code == 400

    # Translate DOC001_L1, L2, P1, R1
    for name in ("DOC001_L1.png", "DOC001_L2.png", "DOC001_P1.png", "DOC001_R1.png"):
        b = (RAW_DIR / name).read_bytes()
        rt = client.post(
            "/api/braille/translate",
            files={"file": (name, b, "image/png")},
            data={"standard": "ueb1", "invert_contrast": "false"},
        )
        assert rt.status_code == 200, f"{name} failed: {rt.text}"
        data = rt.json()["data"]
        assert "hello" in data["text"].lower(), f"Unexpected text for {name}: {data['text']!r}"
        assert data["cell_count"] > 0
        assert data["line_count"] == len([ln for ln in data["text"].splitlines() if ln.strip()])
        assert data["mean_confidence"] > 0.5

    # Invert contrast flag accepted
    r_inv = client.post(
        "/api/braille/translate",
        files={"file": ("DOC001_L1.png", l1_bytes, "image/png")},
        data={"standard": "ueb1", "invert_contrast": "true"},
    )
    assert r_inv.status_code in (200, 422)


def test_tts_english_and_bengali():
    r_en = client.post("/api/tts", json={"text": "Hello from Transify.", "voice": "en-US", "speed": 1.0})
    assert r_en.status_code == 200
    assert r_en.json()["success"] is True
    assert r_en.json()["audio_data_uri"].startswith("data:audio/")

    r_bn = client.post("/api/tts", json={"text": "স্বাগতম", "voice": "bn-BD", "speed": 1.0})
    assert r_bn.status_code == 200
    assert r_bn.json()["success"] is True
    assert r_bn.json()["audio_data_uri"].startswith("data:audio/")

    r_empty = client.post("/api/tts", json={"text": "   "})
    assert r_empty.status_code == 400


def test_security_upload_validation_and_headers():
    # Disallowed MIME/extension (.svg)
    r_svg = client.post(
        "/api/braille/iqa",
        files={"file": ("evil.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert r_svg.status_code == 415

    # Disallowed file signature disguised as .png
    r_fake = client.post(
        "/api/braille/translate",
        files={"file": ("fake.png", b"not-a-real-png-header", "image/png")},
    )
    assert r_fake.status_code in (400, 415)

    # Oversized upload (> 8 MB) rejected with 413
    oversized = b"\x89PNG\r\n\x1a\n" + (b"\x00" * (8 * 1024 * 1024 + 1024))
    r_big = client.post(
        "/api/braille/translate",
        files={"file": ("huge.png", oversized, "image/png")},
    )
    assert r_big.status_code == 413

    # Security headers present
    r_hdr = client.get("/api/health")
    assert r_hdr.headers.get("x-content-type-options") == "nosniff"
    assert "object-src 'none'" in (r_hdr.headers.get("content-security-policy") or "")

    # Malformed fingerspelling landmarks rejected with 400
    r_lm = client.post("/api/sign/fingerspell", json={"landmarks": [[0.1, 0.2]] * 5})
    assert r_lm.status_code == 400
    assert r_hdr.headers.get("x-frame-options") == "DENY"
    assert r_hdr.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "permissions-policy" in r_hdr.headers

    # Error payload on invalid base64 never leaks stack trace
    r_bad = client.post("/api/sign/process_frame", json={"image_b64": "!!invalid!!"})
    assert r_bad.status_code == 200
    assert "Traceback" not in r_bad.text
    assert "error" not in r_bad.json()
