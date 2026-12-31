"""
Transify — Two-Hand Sign Language Classifier Training & Export Pipeline.
Synthesizes biomechanically realistic dual-hand 3D landmark pairs (42 landmarks)
for all 22 two-hand signs (with left/right role swaps for asymmetric signs),
trains a compressed Random Forest classifier, and exports artifacts.
"""

import os
import json
import logging
from typing import Tuple
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
import joblib

from src.sign.two_hand_recognizer import (
    TWO_HAND_GESTURES,
    TWO_HAND_CLASS_NAMES,
    extract_two_hand_features,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Transify.TrainTwoHand")


def _base_hand() -> np.ndarray:
    """Standard upright open right hand centered at wrist (0, 0, 0)."""
    pts = np.zeros((21, 3), dtype=np.float32)
    pts[0] = [0.0, 0.0, 0.0]
    pts[1:5] = [[-0.06, -0.05, 0.0], [-0.10, -0.10, 0.0], [-0.13, -0.14, 0.0], [-0.16, -0.18, 0.0]]
    pts[5:9] = [[-0.04, -0.14, 0.0], [-0.05, -0.21, 0.0], [-0.05, -0.27, 0.0], [-0.06, -0.32, 0.0]]
    pts[9:13] = [[0.00, -0.15, 0.0], [0.00, -0.23, 0.0], [0.00, -0.29, 0.0], [0.00, -0.35, 0.0]]
    pts[13:17] = [[0.04, -0.14, 0.0], [0.05, -0.21, 0.0], [0.05, -0.26, 0.0], [0.06, -0.31, 0.0]]
    pts[17:21] = [[0.08, -0.12, 0.0], [0.09, -0.18, 0.0], [0.10, -0.22, 0.0], [0.11, -0.27, 0.0]]
    return pts


def _curl(pts: np.ndarray, mcp: int, pip: int, dip: int, tip: int):
    pts[pip] = pts[mcp] + np.array([0.0, 0.04, 0.03], dtype=np.float32)
    pts[dip] = pts[mcp] + np.array([0.0, 0.06, 0.01], dtype=np.float32)
    pts[tip] = pts[mcp] + np.array([0.0, 0.05, -0.02], dtype=np.float32)


def _curl_thumb(pts: np.ndarray):
    pts[3] = pts[2] + np.array([0.03, 0.02, 0.01], dtype=np.float32)
    pts[4] = pts[2] + np.array([0.06, 0.03, 0.01], dtype=np.float32)


def _make_fist(thumb_up: bool = False) -> np.ndarray:
    p = _base_hand()
    for chain in ((5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
        _curl(p, *chain)
    if thumb_up:
        p[1:5] = [[-0.04, -0.05, 0.0], [-0.06, -0.11, 0.0], [-0.07, -0.17, 0.0], [-0.08, -0.24, 0.0]]
    else:
        _curl_thumb(p)
    return p


def _make_open(spread: float = 1.0) -> np.ndarray:
    p = _base_hand()
    if spread != 1.0:
        p[:, 0] *= spread
    return p


def _make_peace() -> np.ndarray:
    p = _base_hand()
    _curl_thumb(p)
    _curl(p, 13, 14, 15, 16)
    _curl(p, 17, 18, 19, 20)
    p[8] = [-0.09, -0.32, 0.0]
    p[12] = [0.06, -0.33, 0.0]
    return p


def _make_index() -> np.ndarray:
    p = _base_hand()
    _curl_thumb(p)
    for chain in ((9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
        _curl(p, *chain)
    return p


def _make_two_fingers() -> np.ndarray:
    p = _base_hand()
    _curl_thumb(p)
    _curl(p, 13, 14, 15, 16)
    _curl(p, 17, 18, 19, 20)
    p[8] = [-0.02, -0.32, 0.0]
    p[12] = [0.02, -0.32, 0.0]
    return p


def _make_ok() -> np.ndarray:
    p = _base_hand()
    p[4] = [-0.03, -0.22, 0.0]
    p[8] = [-0.03, -0.22, 0.0]
    return p


def _make_pinch() -> np.ndarray:
    p = _base_hand()
    p[4] = [0.0, -0.21, 0.01]
    p[8] = [-0.02, -0.22, 0.01]
    p[12] = [0.00, -0.22, 0.01]
    p[16] = [0.02, -0.21, 0.01]
    p[20] = [0.04, -0.19, 0.01]
    return p


def _make_c_curve() -> np.ndarray:
    p = _base_hand()
    p[4] = [-0.08, -0.10, 0.0]
    p[8] = [-0.02, -0.26, 0.0]
    p[12] = [0.02, -0.27, 0.0]
    p[16] = [0.05, -0.24, 0.0]
    p[20] = [0.08, -0.21, 0.0]
    return p


def _rot_z(pts: np.ndarray, deg: float) -> np.ndarray:
    a = np.radians(deg)
    R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]], dtype=np.float32)
    return pts @ R.T


def _mirror_x(pts: np.ndarray) -> np.ndarray:
    q = pts.copy()
    q[:, 0] *= -1.0
    return q


def generate_two_hand_pose(label: str) -> Tuple[np.ndarray, np.ndarray]:
    c = label.upper()
    # Canonical center around (0.5, 0.55)
    L_off = np.array([0.40, 0.65, 0.0], dtype=np.float32)
    R_off = np.array([0.60, 0.65, 0.0], dtype=np.float32)

    if c == "NAMASTE":
        l = _make_open(0.75) + np.array([0.48, 0.68, 0.0], dtype=np.float32)
        r = _mirror_x(_make_open(0.75)) + np.array([0.52, 0.68, 0.0], dtype=np.float32)
    elif c == "HOUSE":
        l = _rot_z(_make_open(0.85), 35) + np.array([0.36, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_open(0.85)), -35) + np.array([0.64, 0.68, 0.0], dtype=np.float32)
    elif c == "APPLAUSE":
        l = _rot_z(_make_open(0.9), 15) + np.array([0.45, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_open(0.9)), -15) + np.array([0.55, 0.68, 0.0], dtype=np.float32)
    elif c == "BIG":
        l = _make_open(1.0) + np.array([0.22, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_open(1.0)) + np.array([0.78, 0.66, 0.0], dtype=np.float32)
    elif c == "BOOK":
        l = _rot_z(_make_open(0.85), -10) + np.array([0.41, 0.72, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_open(0.85)), 10) + np.array([0.59, 0.72, 0.0], dtype=np.float32)
    elif c == "STOP_BOTH":
        l = _make_open(0.9) + np.array([0.35, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_open(0.9)) + np.array([0.65, 0.66, 0.0], dtype=np.float32)
    elif c == "FINISH":
        l = _make_open(1.45) + np.array([0.33, 0.64, 0.0], dtype=np.float32)
        r = _mirror_x(_make_open(1.45)) + np.array([0.67, 0.64, 0.0], dtype=np.float32)
    elif c == "THANK_YOU_BOTH":
        l = _rot_z(_make_open(0.95), -22) + np.array([0.38, 0.56, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_open(0.95)), 22) + np.array([0.62, 0.56, 0.0], dtype=np.float32)
    elif c == "WELCOME":
        l = _rot_z(_make_open(1.15), -40) + np.array([0.30, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_open(1.15)), 40) + np.array([0.70, 0.68, 0.0], dtype=np.float32)
    elif c == "HELP_TWO_HAND":
        l = _rot_z(_make_open(0.95), 85) + np.array([0.38, 0.68, 0.0], dtype=np.float32)
        r = _make_fist(thumb_up=True) + np.array([0.52, 0.66, 0.0], dtype=np.float32)
    elif c == "GREAT":
        l = _make_fist(thumb_up=True) + np.array([0.36, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_fist(thumb_up=True)) + np.array([0.64, 0.66, 0.0], dtype=np.float32)
    elif c == "DOUBLE_PEACE":
        l = _make_peace() + np.array([0.35, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_peace()) + np.array([0.65, 0.66, 0.0], dtype=np.float32)
    elif c == "FAMILY":
        l = _make_ok() + np.array([0.42, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_ok()) + np.array([0.58, 0.66, 0.0], dtype=np.float32)
    elif c == "WORK":
        l = _make_fist() + np.array([0.47, 0.72, 0.0], dtype=np.float32)
        r = _mirror_x(_make_fist()) + np.array([0.53, 0.56, 0.0], dtype=np.float32)
    elif c == "TOGETHER":
        l = _make_fist() + np.array([0.44, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_fist()) + np.array([0.56, 0.66, 0.0], dtype=np.float32)
    elif c == "PAIN":
        l = _rot_z(_make_index(), 85) + np.array([0.24, 0.62, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_index()), -85) + np.array([0.76, 0.62, 0.0], dtype=np.float32)
    elif c == "MEET":
        l = _make_index() + np.array([0.45, 0.66, 0.0], dtype=np.float32)
        r = _mirror_x(_make_index()) + np.array([0.55, 0.66, 0.0], dtype=np.float32)
    elif c == "MORE":
        l = _rot_z(_make_pinch(), 50) + np.array([0.33, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_pinch()), -50) + np.array([0.67, 0.68, 0.0], dtype=np.float32)
    elif c == "LOVE_HEART":
        l = _rot_z(_make_c_curve(), 25) + np.array([0.40, 0.66, 0.0], dtype=np.float32)
        r = _rot_z(_mirror_x(_make_c_curve()), -25) + np.array([0.60, 0.66, 0.0], dtype=np.float32)
    elif c == "TIME":
        l = _rot_z(_make_fist(), 80) + np.array([0.34, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_make_index(), -120) + np.array([0.52, 0.42, 0.0], dtype=np.float32)
    elif c == "DOCTOR":
        l = _rot_z(_make_open(0.85), 80) + np.array([0.32, 0.68, 0.0], dtype=np.float32)
        r = _rot_z(_make_two_fingers(), -120) + np.array([0.50, 0.42, 0.0], dtype=np.float32)
    elif c == "MEDICINE":
        l = _rot_z(_make_open(0.95), -20) + np.array([0.38, 0.72, 0.0], dtype=np.float32)
        r = _rot_z(_make_index(), -135) + np.array([0.58, 0.36, 0.0], dtype=np.float32)
    else:
        l = _make_open() + L_off
        r = _mirror_x(_make_open()) + R_off

    return l, r


def augment_pair(la: np.ndarray, lb: np.ndarray, rng: np.random.Generator) -> Tuple[np.ndarray, np.ndarray]:
    a = la.copy()
    b = lb.copy()

    # Occasional horizontal mirror (handles asymmetric left/right hand role swaps!)
    if rng.random() < 0.5:
        a[:, 0] = 1.0 - a[:, 0]
        b[:, 0] = 1.0 - b[:, 0]

    # Shared global scale & shift
    scale = rng.uniform(0.78, 1.24)
    center = np.array([0.5, 0.62, 0.0], dtype=np.float32)
    a = (a - center) * scale + center
    b = (b - center) * scale + center

    shift = rng.uniform(-0.10, 0.10, size=(1, 3)).astype(np.float32)
    shift[0, 2] = 0.0
    a += shift
    b += shift

    # Small independent rotation & joint jitter
    for pts in (a, b):
        ang = rng.uniform(-12.0, 12.0)
        w = pts[0].copy()
        pts[:] = _rot_z(pts - w, ang) + w
        pts += rng.normal(0.0, 0.0045, size=pts.shape).astype(np.float32)

    return a, b


def train_and_export():
    logger.info(f"Synthesizing Two-Hand Sign dataset for {len(TWO_HAND_CLASS_NAMES)} classes...")
    rng = np.random.default_rng(1337)

    X_list = []
    y_list = []
    samples_per_class = 450

    for c_name in TWO_HAND_CLASS_NAMES:
        la, lb = generate_two_hand_pose(c_name)
        for _ in range(samples_per_class):
            aa, ab = augment_pair(la, lb, rng)
            feat = extract_two_hand_features(aa, ab)
            X_list.append(feat)
            y_list.append(c_name)

    X = np.array(X_list, dtype=np.float32)
    y = np.array(y_list)
    logger.info(f"Dataset shape: X={X.shape}, classes={len(TWO_HAND_CLASS_NAMES)}")

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    clf = RandomForestClassifier(
        n_estimators=100,
        max_depth=18,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1,
    )
    clf.fit(X_train, y_train)
    acc = float(accuracy_score(y_test, clf.predict(X_test)))
    logger.info(f"Two-Hand Classifier Test Accuracy: {acc * 100:.2f}%")

    out_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "models", "sign",
    )
    os.makedirs(out_dir, exist_ok=True)
    model_path = os.path.join(out_dir, "two_hand_gesture_classifier.joblib")
    manifest_path = os.path.join(out_dir, "two_hand_model_manifest.json")

    joblib.dump(
        {"model": clf, "classes": TWO_HAND_CLASS_NAMES, "feature_dim": int(X.shape[1]), "test_accuracy": acc},
        model_path,
        compress=3,
    )
    manifest = {
        "dataset": "Transify Two-Hand Sign Language Dataset (ASL & BdSL Dual-Hand)",
        "version": "1.0.0",
        "supported_classes": TWO_HAND_CLASS_NAMES,
        "class_count": len(TWO_HAND_CLASS_NAMES),
        "test_accuracy": round(acc, 4),
        "feature_dimension": int(X.shape[1]),
        "architecture": "Random Forest (100 estimators, 106D dual-hand features)",
        "classes_metadata": TWO_HAND_GESTURES,
    }
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    size_mb = os.path.getsize(model_path) / (1024 * 1024)
    logger.info(f"Saved Two-Hand model ({size_mb:.2f} MB) to {model_path}")
    return acc


if __name__ == "__main__":
    train_and_export()
