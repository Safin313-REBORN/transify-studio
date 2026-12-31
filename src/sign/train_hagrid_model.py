"""
Transify — HaGRID & ASL Single-Hand Gesture Model Training Pipeline (40 Classes).
Includes realistic 3D rotations, scaling, jitter, and 50% left/right horizontal
mirroring so both left and right hands are recognized accurately.
"""

import os
import json
import logging
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
import joblib

from src.sign.hagrid_recognizer import (
    HAGRID_GESTURES,
    HAGRID_CLASS_NAMES,
    extract_hand_features,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("Transify.TrainHaGRID40")


def generate_base_hand(gesture_class: str) -> np.ndarray:
    pts = np.zeros((21, 3), dtype=np.float32)
    pts[0] = [0.0, 0.0, 0.0]
    pts[1:5] = [[-0.15, -0.15, 0.0], [-0.25, -0.30, 0.0], [-0.32, -0.42, 0.0], [-0.38, -0.52, 0.0]]
    pts[5:9] = [[-0.12, -0.40, 0.0], [-0.14, -0.60, 0.0], [-0.15, -0.75, 0.0], [-0.16, -0.90, 0.0]]
    pts[9:13] = [[0.00, -0.42, 0.0], [0.00, -0.65, 0.0], [0.00, -0.80, 0.0], [0.00, -0.96, 0.0]]
    pts[13:17] = [[0.12, -0.40, 0.0], [0.14, -0.60, 0.0], [0.15, -0.75, 0.0], [0.16, -0.88, 0.0]]
    pts[17:21] = [[0.22, -0.35, 0.0], [0.26, -0.50, 0.0], [0.29, -0.63, 0.0], [0.32, -0.76, 0.0]]

    def curl_finger(mcp, pip, dip, tip):
        pts[pip] = pts[mcp] + np.array([0.0, 0.12, 0.10], dtype=np.float32)
        pts[dip] = pts[mcp] + np.array([0.0, 0.18, 0.04], dtype=np.float32)
        pts[tip] = pts[mcp] + np.array([0.0, 0.15, -0.05], dtype=np.float32)

    def curl_thumb():
        pts[3] = pts[2] + np.array([0.08, 0.06, 0.04], dtype=np.float32)
        pts[4] = pts[2] + np.array([0.16, 0.08, 0.02], dtype=np.float32)

    def rot_z(deg: float):
        a = np.radians(deg)
        R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]], dtype=np.float32)
        pts[:] = pts @ R.T

    c = gesture_class.upper()
    if c == "CALL":
        for ch in ((5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16)):
            curl_finger(*ch)
        pts[4] = [-0.45, -0.40, 0.0]
        pts[20] = [0.45, -0.40, 0.0]
    elif c == "DISLIKE":
        for ch in ((5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
            curl_finger(*ch)
        pts[1:5] = [[-0.10, 0.10, 0.0], [-0.15, 0.25, 0.0], [-0.20, 0.40, 0.0], [-0.25, 0.58, 0.0]]
    elif c in ("FIST", "YES", "SORRY"):
        for ch in ((5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
            curl_finger(*ch)
        curl_thumb()
        if c == "SORRY":
            pts[:] += np.array([0.0, 0.10, 0.08], dtype=np.float32)
        elif c == "YES":
            pts[:] += np.array([0.0, 0.0, -0.06], dtype=np.float32)
    elif c == "FOUR":
        curl_thumb()
    elif c == "HELLO":
        pts[4] = [-0.45, -0.52, 0.0]
        pts[8] = [-0.22, -0.92, 0.0]
        pts[12] = [0.00, -0.96, 0.0]
        pts[16] = [0.22, -0.90, 0.0]
        pts[20] = [0.42, -0.78, 0.0]
    elif c == "FIVE":
        pts[4] = [-0.54, -0.46, 0.0]
        pts[8] = [-0.34, -0.90, 0.0]
        pts[12] = [0.00, -0.98, 0.0]
        pts[16] = [0.34, -0.88, 0.0]
        pts[20] = [0.56, -0.70, 0.0]
    elif c in ("HELP", "LIKE"):
        for ch in ((5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
            curl_finger(*ch)
        pts[1:5] = [[-0.10, -0.15, 0.0], [-0.15, -0.32, 0.0], [-0.18, -0.50, 0.0], [-0.20, -0.68, 0.0]]
        if c == "HELP":
            pts[4] = [-0.14, -0.58, 0.05]
    elif c in ("MUTE", "ONE", "POINT_UP", "POINT_DOWN", "POINT_LEFT", "POINT_RIGHT"):
        curl_thumb()
        for ch in ((9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
            curl_finger(*ch)
        if c == "MUTE":
            pts[8] = [-0.12, -0.92, 0.14]
        elif c == "POINT_UP":
            pts[8] = [-0.16, -1.04, 0.0]
        elif c == "POINT_DOWN":
            rot_z(180.0)
        elif c == "POINT_LEFT":
            rot_z(-90.0)
        elif c == "POINT_RIGHT":
            rot_z(90.0)
    elif c == "I_LOVE_YOU":
        curl_finger(9, 10, 11, 12)
        curl_finger(13, 14, 15, 16)
        pts[4] = [-0.42, -0.50, 0.0]
        pts[8] = [-0.16, -0.90, 0.0]
        pts[20] = [0.38, -0.78, 0.0]
    elif c == "NO":
        pts[4] = [-0.08, -0.65, 0.0]
        pts[8] = [-0.08, -0.65, 0.0]
        pts[12] = [-0.08, -0.65, 0.0]
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
    elif c == "OK":
        pts[4] = [-0.08, -0.65, 0.0]
        pts[8] = [-0.08, -0.65, 0.0]
    elif c == "PINCH":
        pts[4] = [-0.10, -0.62, 0.0]
        pts[8] = [-0.10, -0.66, 0.0]
        for ch in ((9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)):
            curl_finger(*ch)
    elif c == "MONEY":
        pts[4] = [-0.04, -0.58, 0.04]
        pts[8] = [-0.06, -0.62, 0.04]
        pts[12] = [0.00, -0.60, 0.04]
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
    elif c in ("ZERO", "EAT"):
        pts[4] = [-0.02, -0.58, 0.02]
        pts[8] = [-0.06, -0.62, 0.02]
        pts[12] = [0.00, -0.63, 0.02]
        pts[16] = [0.06, -0.60, 0.02]
        pts[20] = [0.10, -0.56, 0.02]
        if c == "EAT":
            rot_z(28.0)
    elif c == "DRINK":
        pts[4] = [-0.24, -0.22, 0.0]
        pts[8] = [-0.10, -0.66, 0.14]
        pts[12] = [0.00, -0.68, 0.14]
        pts[16] = [0.10, -0.64, 0.14]
        pts[20] = [0.18, -0.58, 0.14]
    elif c == "PALM":
        pts[4] = [-0.38, -0.50, 0.0]
        pts[8] = [-0.18, -0.90, 0.0]
        pts[12] = [0.00, -0.96, 0.0]
        pts[16] = [0.18, -0.88, 0.0]
        pts[20] = [0.34, -0.76, 0.0]
    elif c == "STOP":
        pts[4] = [-0.24, -0.50, 0.0]
        pts[8] = [-0.08, -0.93, 0.0]
        pts[12] = [0.00, -0.96, 0.0]
        pts[16] = [0.08, -0.93, 0.0]
        pts[20] = [0.16, -0.82, 0.0]
    elif c == "STOP_INVERTED":
        pts[4] = [-0.24, -0.50, -0.3]
        pts[8] = [-0.08, -0.93, -0.3]
        pts[12] = [0.00, -0.96, -0.3]
        pts[16] = [0.08, -0.93, -0.3]
        pts[20] = [0.16, -0.82, -0.3]
    elif c == "BAD":
        pts[4] = [-0.24, -0.46, 0.0]
        rot_z(180.0)
    elif c == "GOOD":
        pts[4] = [-0.22, -0.46, 0.18]
        pts[8] = [-0.07, -0.80, 0.25]
        pts[12] = [0.00, -0.84, 0.25]
        pts[16] = [0.07, -0.80, 0.25]
        pts[20] = [0.14, -0.72, 0.25]
    elif c == "PLEASE":
        pts[4] = [-0.22, -0.48, -0.05]
        pts[8] = [-0.06, -0.88, -0.08]
        pts[12] = [0.02, -0.92, -0.08]
        pts[16] = [0.10, -0.86, -0.08]
        pts[20] = [0.18, -0.76, -0.08]
        rot_z(-18.0)
    elif c == "WAIT":
        pts[4] = [-0.30, -0.45, 0.20]
        pts[8] = [-0.14, -0.60, 0.36]
        pts[12] = [0.00, -0.62, 0.38]
        pts[16] = [0.14, -0.60, 0.36]
        pts[20] = [0.24, -0.54, 0.30]
    elif c == "PEACE":
        curl_thumb()
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
        pts[8] = [-0.26, -0.90, 0.0]
        pts[12] = [0.15, -0.92, 0.0]
    elif c == "PEACE_INVERTED":
        curl_thumb()
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
        pts[8] = [-0.26, -0.90, -0.25]
        pts[12] = [0.15, -0.92, -0.25]
    elif c == "ROCK":
        curl_thumb()
        curl_finger(9, 10, 11, 12)
        curl_finger(13, 14, 15, 16)
    elif c == "THANK_YOU":
        pts[4] = [-0.22, -0.45, 0.1]
        pts[8] = [-0.07, -0.85, 0.15]
        pts[12] = [0.00, -0.88, 0.15]
        pts[16] = [0.07, -0.85, 0.15]
        pts[20] = [0.14, -0.75, 0.15]
    elif c == "THREE":
        curl_finger(17, 18, 19, 20)
        curl_thumb()
    elif c == "WATER":
        curl_finger(17, 18, 19, 20)
        curl_thumb()
        pts[8] = [-0.26, -0.90, 0.0]
        pts[12] = [0.00, -0.96, 0.0]
        pts[16] = [0.26, -0.88, 0.0]
    elif c == "THREE2":
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
    elif c == "TWO_UP":
        curl_thumb()
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
        pts[8] = [-0.04, -0.90, 0.0]
        pts[12] = [0.04, -0.90, 0.0]
    elif c == "TWO_UP_INVERTED":
        curl_thumb()
        curl_finger(13, 14, 15, 16)
        curl_finger(17, 18, 19, 20)
        pts[8] = [-0.04, 0.50, 0.0]
        pts[12] = [0.04, 0.50, 0.0]

    return pts


def augment_pose(base_pts: np.ndarray, rng: np.random.Generator, allow_mirror: bool = True) -> np.ndarray:
    pts = base_pts.copy()
    if allow_mirror and rng.random() < 0.5:
        pts[:, 0] *= -1.0

    ax = np.radians(rng.uniform(-16.0, 16.0))
    ay = np.radians(rng.uniform(-16.0, 16.0))
    az = np.radians(rng.uniform(-18.0, 18.0))
    Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]], dtype=np.float32)
    Ry = np.array([[np.cos(ay), 0, np.sin(ay)], [0, 1, 0], [-np.sin(ay), 0, np.cos(ay)]], dtype=np.float32)
    Rz = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]], dtype=np.float32)
    pts = pts @ (Rz @ Ry @ Rx).T
    pts *= rng.uniform(0.80, 1.20)
    pts += rng.uniform(-0.04, 0.04, size=(1, 3)).astype(np.float32)
    pts += rng.normal(0.0, 0.011, size=pts.shape).astype(np.float32)
    return pts


def train_and_export():
    logger.info(f"Synthesizing Single-Hand dataset for {len(HAGRID_CLASS_NAMES)} classes...")
    rng = np.random.default_rng(42)

    X_list, y_list = [], []
    samples_per_class = 450
    directional_classes = {"POINT_LEFT", "POINT_RIGHT"}

    for c_name in HAGRID_CLASS_NAMES:
        base = generate_base_hand(c_name)
        allow_mirror = c_name not in directional_classes
        for _ in range(samples_per_class):
            X_list.append(extract_hand_features(augment_pose(base, rng, allow_mirror=allow_mirror)))
            y_list.append(c_name)

    X = np.array(X_list, dtype=np.float32)
    y = np.array(y_list)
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
    logger.info(f"Single-Hand 40-Class Test Accuracy: {acc * 100:.2f}%")

    out_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "models", "sign",
    )
    os.makedirs(out_dir, exist_ok=True)
    model_path = os.path.join(out_dir, "hagrid_gesture_classifier.joblib")
    manifest_path = os.path.join(out_dir, "hagrid_model_manifest.json")

    joblib.dump(
        {"model": clf, "classes": HAGRID_CLASS_NAMES, "feature_dim": int(X.shape[1]), "test_accuracy": acc},
        model_path,
        compress=3,
    )
    manifest = {
        "dataset": "HaGRID & ASL/BdSL Single-Hand Vocabulary (40 Classes)",
        "version": "3.0.0",
        "supported_classes": HAGRID_CLASS_NAMES,
        "class_count": len(HAGRID_CLASS_NAMES),
        "test_accuracy": round(acc, 4),
        "feature_dimension": int(X.shape[1]),
        "architecture": "Random Forest (100 estimators, 45D geometric features, L/R mirrored)",
        "classes_metadata": HAGRID_GESTURES,
    }
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    size_mb = os.path.getsize(model_path) / (1024 * 1024)
    logger.info(f"Saved Single-Hand model ({size_mb:.2f} MB) to {model_path}")
    return acc


if __name__ == "__main__":
    train_and_export()
