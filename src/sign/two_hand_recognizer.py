"""
Transify — Two-Hand Sign Language & Gesture Recognizer (22 Classes).
Simultaneously evaluates BOTH MediaPipe 21-point hands (42 landmarks total)
with canonical left/right ordering, 106D scale- and translation-invariant
geometric + inter-hand relational features, kinematic verification, and
a trained Random Forest classifier.
"""

import os
import math
import logging
from typing import Dict, Any, List, Optional, Tuple
import numpy as np

from src.sign.hagrid_recognizer import extract_hand_features

logger = logging.getLogger("Transify.TwoHandRecognizer")

TWO_HAND_GESTURES: Dict[str, Dict[str, Any]] = {
    "APPLAUSE": {
        "label": "APPLAUSE",
        "display": "Applause / Well Done",
        "meaning": "Clapping / Appreciation",
        "english": "Well done!",
        "desc": "Both open palms held close together facing each other at chest height.",
        "two_handed": True,
    },
    "BIG": {
        "label": "BIG",
        "display": "Big / Large",
        "meaning": "Large size / Big amount",
        "english": "It is big.",
        "desc": "Both open flat palms held far apart facing inward.",
        "two_handed": True,
    },
    "BOOK": {
        "label": "BOOK",
        "display": "Book / Read",
        "meaning": "Book / Reading",
        "english": "I want to read a book.",
        "desc": "Both open palms placed side-by-side facing upward like an open book.",
        "two_handed": True,
    },
    "DOCTOR": {
        "label": "DOCTOR",
        "display": "Doctor (Pulse Check)",
        "meaning": "Medical doctor needed",
        "english": "I need a doctor.",
        "desc": "Fingertips of one hand gently tap the inner wrist of the other hand.",
        "two_handed": True,
    },
    "DOUBLE_PEACE": {
        "label": "DOUBLE_PEACE",
        "display": "Double Peace / Celebrate",
        "meaning": "Joy / Victory / Happy",
        "english": "Happy and victorious!",
        "desc": "Both hands forming upright V peace signs side by side.",
        "two_handed": True,
    },
    "FAMILY": {
        "label": "FAMILY",
        "display": "Family",
        "meaning": "Family / Relatives",
        "english": "My family.",
        "desc": "Both hands forming OK rings held near each other in front of chest.",
        "two_handed": True,
    },
    "FINISH": {
        "label": "FINISH",
        "display": "Finish / Done",
        "meaning": "Finished / All done",
        "english": "I am finished.",
        "desc": "Both hands open wide with spread fingers facing forward and slightly apart.",
        "two_handed": True,
    },
    "GREAT": {
        "label": "GREAT",
        "display": "Great / Double Thumbs Up",
        "meaning": "Excellent / Very good",
        "english": "That is great!",
        "desc": "Both fists held up with both thumbs pointing straight upward.",
        "two_handed": True,
    },
    "HELP_TWO_HAND": {
        "label": "HELP_TWO_HAND",
        "display": "Help (Two-Hand ASL)",
        "meaning": "Please help me",
        "english": "Please help me.",
        "desc": "One closed fist with thumb up resting on the flat palm of the other hand.",
        "two_handed": True,
    },
    "HOUSE": {
        "label": "HOUSE",
        "display": "House / Home",
        "meaning": "Home / Shelter / Building",
        "english": "Home.",
        "desc": "Both open flat hands angled together with fingertips touching to form a roof.",
        "two_handed": True,
    },
    "LOVE_HEART": {
        "label": "LOVE_HEART",
        "display": "Heart / Care",
        "meaning": "Love / Care / Thankful",
        "english": "With love and care.",
        "desc": "Both curved C-shaped hands touching at thumbs and index tips to form a heart.",
        "two_handed": True,
    },
    "MEDICINE": {
        "label": "MEDICINE",
        "display": "Medicine",
        "meaning": "Medicine / Pharmacy",
        "english": "I need medicine.",
        "desc": "Middle or index fingertip of one hand touching the center palm of the other.",
        "two_handed": True,
    },
    "MEET": {
        "label": "MEET",
        "display": "Meet / Nice to Meet You",
        "meaning": "Meeting / Introduction",
        "english": "Nice to meet you.",
        "desc": "Both upright index fingers brought close together facing each other.",
        "two_handed": True,
    },
    "MORE": {
        "label": "MORE",
        "display": "More / Again",
        "meaning": "More / Please repeat",
        "english": "More, please.",
        "desc": "Both hands pinched with bunched fingertips tapping close together.",
        "two_handed": True,
    },
    "NAMASTE": {
        "label": "NAMASTE",
        "display": "Namaste / Respectful Greeting",
        "meaning": "Respectful hello / Prayer / Please",
        "english": "Hello, respectfully.",
        "desc": "Both flat palms pressed straight together vertically at chest center.",
        "two_handed": True,
    },
    "PAIN": {
        "label": "PAIN",
        "display": "Pain / Hurt",
        "meaning": "Physical pain",
        "english": "I am in pain.",
        "desc": "Both index fingers extended pointing inward toward each other.",
        "two_handed": True,
    },
    "STOP_BOTH": {
        "label": "STOP_BOTH",
        "display": "Stop (Both Hands)",
        "meaning": "Urgent stop / Wait",
        "english": "Please stop right now.",
        "desc": "Both flat upright palms facing forward held firmly in front of shoulders.",
        "two_handed": True,
    },
    "THANK_YOU_BOTH": {
        "label": "THANK_YOU_BOTH",
        "display": "Thank You (Sincere)",
        "meaning": "Deep gratitude / Thanks",
        "english": "Thank you very much.",
        "desc": "Both open hands flat facing upward angled slightly forward from chin/chest.",
        "two_handed": True,
    },
    "TIME": {
        "label": "TIME",
        "display": "Time / What Time?",
        "meaning": "Time / Clock / Schedule",
        "english": "What time is it?",
        "desc": "Index finger of one hand pointing/tapping directly onto the wrist of the other.",
        "two_handed": True,
    },
    "TOGETHER": {
        "label": "TOGETHER",
        "display": "Together",
        "meaning": "Together / United",
        "english": "Let us work together.",
        "desc": "Both clenched fists pressed closely side by side.",
        "two_handed": True,
    },
    "WELCOME": {
        "label": "WELCOME",
        "display": "Welcome",
        "meaning": "You are welcome / Greeting",
        "english": "You are welcome.",
        "desc": "Both open palms held wide and angled warmly upward facing the chest.",
        "two_handed": True,
    },
    "WORK": {
        "label": "WORK",
        "display": "Work / Job",
        "meaning": "Work / Task / Busy",
        "english": "I am working.",
        "desc": "One clenched fist stacked above the back of the other clenched fist.",
        "two_handed": True,
    },
}

TWO_HAND_CLASS_NAMES = sorted(list(TWO_HAND_GESTURES.keys()))


def _to_pts(landmarks: Any) -> np.ndarray:
    pts = np.zeros((21, 3), dtype=np.float32)
    for i in range(21):
        pt = landmarks[i]
        if hasattr(pt, "x"):
            pts[i, 0] = float(pt.x)
            pts[i, 1] = float(pt.y)
            pts[i, 2] = float(getattr(pt, "z", 0.0))
        else:
            pts[i, 0] = float(pt[0])
            pts[i, 1] = float(pt[1])
            pts[i, 2] = float(pt[2]) if len(pt) > 2 else 0.0
    return pts


def _canonical_order(pts_a: np.ndarray, pts_b: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """Always order left-most wrist first so frame-to-frame hand swaps never break features."""
    if pts_a[0, 0] <= pts_b[0, 0]:
        return pts_a, pts_b
    return pts_b, pts_a


def _finger_states_from_pts(pts: np.ndarray) -> Tuple[bool, bool, bool, bool, bool]:
    def d(i: int, j: int) -> float:
        return float(math.hypot(pts[i, 0] - pts[j, 0], pts[i, 1] - pts[j, 1]))

    palm_ref = max(d(0, 9), 0.05)
    is_thumbs_up = (pts[4, 1] < pts[0, 1] - 0.50 * palm_ref) and (d(4, 2) > 0.40 * palm_ref)
    is_thumbs_down = (pts[4, 1] > pts[0, 1] + 0.06 * palm_ref) and (d(4, 0) > 0.55 * palm_ref)
    thumb_wide = (d(4, 0) > 0.85 * palm_ref) and (d(4, 2) > 0.42 * palm_ref)

    def is_ext(mcp: int, pip: int, tip: int) -> bool:
        return (d(tip, 0) > d(pip, 0) * 1.06) and (d(tip, mcp) > d(pip, mcp) * 1.24)

    return (
        is_thumbs_up or is_thumbs_down or thumb_wide,
        is_ext(5, 6, 8),
        is_ext(9, 10, 12),
        is_ext(13, 14, 16),
        is_ext(17, 18, 20),
    )


def _palm_normal(pts: np.ndarray) -> np.ndarray:
    v1 = pts[5] - pts[0]
    v2 = pts[17] - pts[0]
    n = np.cross(v1, v2)
    mag = float(np.linalg.norm(n))
    return n / mag if mag > 1e-4 else np.array([0.0, 0.0, 1.0], dtype=np.float32)


def _palm_center(pts: np.ndarray) -> np.ndarray:
    return np.mean(pts[[0, 5, 9, 13, 17]], axis=0)


def extract_two_hand_features(lm_a: Any, lm_b: Any) -> np.ndarray:
    """
    Extracts a 106-dimensional dual-hand geometric feature vector:
      - 45D canonical left hand features
      - 45D canonical right hand features
      - 16D normalized inter-hand relational features
    """
    pa, pb = _canonical_order(_to_pts(lm_a), _to_pts(lm_b))
    fa = extract_hand_features(pa)
    fb = extract_hand_features(pb)

    scale_a = float(np.linalg.norm(pa[9, :2] - pa[0, :2]))
    scale_b = float(np.linalg.norm(pb[9, :2] - pb[0, :2]))
    scale = max((scale_a + scale_b) * 0.5, 0.04)

    ca = _palm_center(pa)
    cb = _palm_center(pb)
    tips = [4, 8, 12, 16, 20]
    tip_dists = [float(np.linalg.norm(pa[t, :2] - pb[t, :2])) / scale for t in tips]
    la_to_rb_idx = float(np.linalg.norm(pa[0, :2] - pb[8, :2])) / scale
    rb_to_la_idx = float(np.linalg.norm(pb[0, :2] - pa[8, :2])) / scale
    ca_to_rb_tips = float(np.mean([np.linalg.norm(ca[:2] - pb[t, :2]) for t in tips])) / scale
    cb_to_la_tips = float(np.mean([np.linalg.norm(cb[:2] - pa[t, :2]) for t in tips])) / scale

    wrist_dist = float(np.linalg.norm(pa[0, :2] - pb[0, :2])) / scale
    palm_dist = float(np.linalg.norm(ca[:2] - cb[:2])) / scale
    dx_wrists = float(pb[0, 0] - pa[0, 0]) / scale
    dy_wrists = float(pb[0, 1] - pa[0, 1]) / scale

    na = _palm_normal(pa)
    nb = _palm_normal(pb)
    normal_dot = float(np.clip(np.dot(na, nb), -1.0, 1.0))

    sa = _finger_states_from_pts(pa)
    sb = _finger_states_from_pts(pb)
    sym_ratio = 1.0 - (abs(sum(sa) - sum(sb)) / 5.0)

    rel = np.array([
        wrist_dist,
        palm_dist,
        tip_dists[1],  # index-index
        tip_dists[2],  # middle-middle
        tip_dists[0],  # thumb-thumb
        tip_dists[4],  # pinky-pinky
        float(np.mean(tip_dists)),
        float(np.min(tip_dists)),
        la_to_rb_idx,
        rb_to_la_idx,
        ca_to_rb_tips,
        cb_to_la_tips,
        dx_wrists,
        dy_wrists,
        normal_dot,
        sym_ratio,
    ], dtype=np.float32)

    return np.concatenate([fa, fb, rel]).astype(np.float32)


class TwoHandRecognizer:
    """
    Dedicated Dual-Hand Sign Recognizer supporting 22 two-hand ASL/BdSL/HaGRID signs.
    Gracefully returns None when two hands are merely incidental/unrelated so the
    caller falls back to the best single-hand gesture.
    """

    def __init__(self, model_path: Optional[str] = None):
        self.model = None
        self.classes = TWO_HAND_CLASS_NAMES

        if model_path is None:
            model_path = os.path.join(
                os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                "models", "sign", "two_hand_gesture_classifier.joblib",
            )
        self.model_path = model_path
        self._load_model()

    def _load_model(self):
        if os.path.exists(self.model_path):
            try:
                import joblib
                bundle = joblib.load(self.model_path)
                if isinstance(bundle, dict):
                    self.model = bundle.get("model")
                    self.classes = bundle.get("classes", TWO_HAND_CLASS_NAMES)
                else:
                    self.model = bundle
                logger.info(f"Loaded Two-Hand model from {self.model_path}")
            except Exception as ex:
                logger.warning(f"Could not load Two-Hand model from {self.model_path}: {ex}")
                self.model = None
        else:
            logger.info(f"Two-Hand model not found at {self.model_path}. Kinematic engine active.")

    def classify_kinematic(self, lm_a: Any, lm_b: Any) -> Optional[Tuple[str, float]]:
        """Physical geometric check for core unambiguous two-hand signs."""
        if lm_a is None or lm_b is None or len(lm_a) < 21 or len(lm_b) < 21:
            return None

        pa, pb = _canonical_order(_to_pts(lm_a), _to_pts(lm_b))
        sa = _finger_states_from_pts(pa)
        sb = _finger_states_from_pts(pb)
        ta, ia, ma, ra, pa_f = sa
        tb, ib, mb, rb, pb_f = sb

        scale = max((float(np.linalg.norm(pa[9, :2] - pa[0, :2])) + float(np.linalg.norm(pb[9, :2] - pb[0, :2]))) * 0.5, 0.04)
        ca = _palm_center(pa)
        cb = _palm_center(pb)

        def d2(p1: np.ndarray, p2: np.ndarray) -> float:
            return float(np.linalg.norm(p1[:2] - p2[:2])) / scale

        wrist_d = d2(pa[0], pb[0])
        palm_d = d2(ca, cb)
        idx_d = d2(pa[8], pb[8])
        mid_d = d2(pa[12], pb[12])
        thumb_d = d2(pa[4], pb[4])
        pinky_d = d2(pa[20], pb[20])
        avg_tip_d = (thumb_d + idx_d + mid_d + d2(pa[16], pb[16]) + pinky_d) / 5.0

        a_open = ia and ma and ra and pa_f
        b_open = ib and mb and rb and pb_f
        a_fist = not ia and not ma and not ra and not pa_f
        b_fist = not ib and not mb and not rb and not pb_f

        a_thumb_up = ta and a_fist and (pa[4, 1] < pa[0, 1] - 0.35 * scale)
        b_thumb_up = tb and b_fist and (pb[4, 1] < pb[0, 1] - 0.35 * scale)

        a_peace = ia and ma and not ra and not pa_f
        b_peace = ib and mb and not rb and not pb_f

        a_idx_only = ia and not ma and not ra and not pa_f
        b_idx_only = ib and not mb and not rb and not pb_f

        a_ok = (d2(pa[4], pa[8]) < 0.32) and (ma or ra or pa_f)
        b_ok = (d2(pb[4], pb[8]) < 0.32) and (mb or rb or pb_f)

        # 1. GREAT: Double thumbs up (ensure hands are NOT pinched together like MORE)
        if a_thumb_up and b_thumb_up and palm_d > 1.25 and avg_tip_d > 0.70:
            return "GREAT", 0.990

        # 2. DOUBLE_PEACE: Both hands making V peace sign
        if a_peace and b_peace and palm_d > 0.8:
            return "DOUBLE_PEACE", 0.989

        # 3. FAMILY: Both hands forming OK rings close together
        if a_ok and b_ok and palm_d < 2.2:
            return "FAMILY", 0.986

        # 4. HELP_TWO_HAND: One thumbs-up fist resting on the other flat palm
        if (a_thumb_up and b_open and d2(pa[0], cb) < 1.2) or (b_thumb_up and a_open and d2(pb[0], ca) < 1.2):
            return "HELP_TWO_HAND", 0.990

        # 5. TIME: Index finger touching the other hand's wrist
        if (a_idx_only and d2(pa[8], pb[0]) < 0.60) or (b_idx_only and d2(pb[8], pa[0]) < 0.60):
            return "TIME", 0.986

        # 6. DOCTOR: Two/three fingers tapping the other hand's wrist
        if ((ia and ma and not pa_f) and d2(pa[8], pb[0]) < 0.68) or ((ib and mb and not pb_f) and d2(pb[8], pa[0]) < 0.68):
            return "DOCTOR", 0.987

        # 7. MEDICINE: Index/middle finger touching the other open palm center
        if (a_idx_only and b_open and d2(pa[8], cb) < 0.65) or (b_idx_only and a_open and d2(pb[8], ca) < 0.65):
            return "MEDICINE", 0.985

        # 8. PAIN vs MEET: Both index fingers only
        if a_idx_only and b_idx_only and idx_d < 1.35:
            # Horizontal opposing index tips => PAIN; upright close => MEET
            horiz_a = abs(pa[8, 0] - pa[5, 0]) > abs(pa[8, 1] - pa[5, 1]) * 0.9
            horiz_b = abs(pb[8, 0] - pb[5, 0]) > abs(pb[8, 1] - pb[5, 1]) * 0.9
            if horiz_a and horiz_b:
                return "PAIN", 0.988
            return "MEET", 0.986

        # 9. WORK vs TOGETHER: Both fists close together
        if a_fist and b_fist and palm_d < 1.55:
            if abs(pa[0, 1] - pb[0, 1]) > 0.38 * scale:
                return "WORK", 0.987
            return "TOGETHER", 0.987

        # 10. Two open hands: NAMASTE / HOUSE / BOOK / APPLAUSE / BIG / STOP_BOTH / FINISH
        if a_open and b_open:
            if wrist_d < 0.45 and palm_d < 0.35:
                return "NAMASTE", 0.992
            if mid_d < 0.65 and idx_d < 0.75 and wrist_d > 1.05:
                return "HOUSE", 0.989
            if palm_d < 0.85 and wrist_d < 1.10:
                return "APPLAUSE", 0.984
            if palm_d > 2.65:
                return "BIG", 0.984
            if 1.15 <= palm_d <= 2.65 and abs(pa[0, 1] - pb[0, 1]) < 0.55 * scale:
                tips_spread = (d2(pa[8], pa[20]) + d2(pb[8], pb[20])) * 0.5
                if tips_spread > 1.20:
                    return "FINISH", 0.984
                return "STOP_BOTH", 0.985

        # 11. MORE: Both bunched hands touching at fingertips
        if avg_tip_d < 0.68 and palm_d < 1.65 and not (a_open and b_open):
            a_pinch = d2(pa[4], pa[8]) < 0.48
            b_pinch = d2(pb[4], pb[8]) < 0.48
            if a_pinch and b_pinch:
                return "MORE", 0.988

        # 12. LOVE_HEART: Curved hands touching at thumbs and index tips with open gap
        if idx_d < 0.60 and thumb_d < 0.60 and palm_d >= 0.70 and (not a_fist and not b_fist):
            return "LOVE_HEART", 0.986

        return None

    def classify(self, lm_a: Any, lm_b: Any, frame_shape: Optional[Tuple[int, int, Any]] = None) -> Optional[Dict[str, Any]]:
        """
        Combines kinematic verification + trained 22-class Random Forest.
        Returns None if the two hands do not clearly match a two-hand sign.
        """
        if lm_a is None or lm_b is None or len(lm_a) < 21 or len(lm_b) < 21:
            return None

        kin_res = self.classify_kinematic(lm_a, lm_b)

        ml_label = None
        ml_conf = 0.0
        ml_probs: Dict[str, float] = {}

        if self.model is not None:
            try:
                feat = extract_two_hand_features(lm_a, lm_b).reshape(1, -1)
                if hasattr(self.model, "predict_proba"):
                    probs = self.model.predict_proba(feat)[0]
                    max_idx = int(np.argmax(probs))
                    ml_label = str(self.classes[max_idx])
                    ml_conf = float(probs[max_idx])
                    ml_probs = {c: round(float(p), 4) for c, p in zip(self.classes, probs)}
            except Exception as ex:
                logger.debug(f"Two-hand ML error: {ex}")

        chosen_label = None
        final_conf = 0.0

        if kin_res and ml_label:
            kin_label, kin_conf = kin_res
            if kin_label == ml_label:
                chosen_label = kin_label
                final_conf = max(kin_conf, ml_conf, 0.990)
            elif ml_conf >= 0.85:
                chosen_label = ml_label
                final_conf = ml_conf
            else:
                chosen_label = kin_label if kin_conf >= 0.95 else ml_label
                final_conf = kin_conf if kin_conf >= 0.95 else ml_conf
        elif kin_res:
            chosen_label, final_conf = kin_res
        elif ml_label and ml_conf >= 0.78:
            # Accept confident ML-only match only when very clear
            chosen_label = ml_label
            final_conf = ml_conf

        if not chosen_label or chosen_label not in TWO_HAND_GESTURES:
            return None

        meta = TWO_HAND_GESTURES[chosen_label]
        if not ml_probs:
            ml_probs = {chosen_label: round(final_conf, 4)}

        return {
            "label": chosen_label,
            "display": meta["display"],
            "meaning": meta["meaning"],
            "english": meta["english"],
            "desc": meta["desc"],
            "two_handed": True,
            "confidence": round(final_conf, 4),
            "probabilities": ml_probs,
            "source": "TWO_HAND_MODEL" if (ml_label == chosen_label) else "TWO_HAND_KINEMATIC",
        }
