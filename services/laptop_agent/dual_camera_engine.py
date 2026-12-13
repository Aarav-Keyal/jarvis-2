"""J.A.R.V.I.S. 2.0 (Mark V) — Clean Single-Camera Engine (Logitech Preferred)."""

from __future__ import annotations

import base64
import io
import json
import subprocess
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
from PIL import Image

PREFERRED_EXTERNAL_KEYWORDS = (
    "logitech",
    "c920",
    "c922",
    "c270",
    "c310",
    "brio",
    "usb video",
    "external",
)
BUILTIN_KEYWORDS = (
    "integrated",
    "built-in",
    "hd user",
    "front",
    "truevision",
    "easycamera",
    "laptop",
)


def _get_windows_camera_names() -> List[str]:
    """Query active Windows camera friendly names via PowerShell CIM."""
    try:
        cmd = [
            "powershell",
            "-NoProfile",
            "-Command",
            "Get-CimInstance Win32_PnPEntity | Where-Object { ($_.PNPClass -eq 'Camera' -or $_.PNPClass -eq 'Image') -and $_.Status -eq 'OK' } | Select-Object -ExpandProperty Name | ConvertTo-Json",
        ]
        out = subprocess.check_output(cmd, timeout=2.8, text=True, stderr=subprocess.DEVNULL).strip()
        if not out:
            return []
        parsed = json.loads(out)
        if isinstance(parsed, str):
            return [parsed]
        if isinstance(parsed, list):
            return [str(x) for x in parsed if x]
    except Exception:
        pass
    return []


def _classify_cam_role(name: str) -> str:
    low = name.lower()
    if any(k in low for k in PREFERRED_EXTERNAL_KEYWORDS):
        return "logitech"
    if any(k in low for k in BUILTIN_KEYWORDS):
        return "builtin"
    return "camera"


def list_cameras(max_probe: int = 4) -> List[Dict[str, Any]]:
    """Scan local Windows camera indices safely, preferring Logitech external cameras."""
    win_names = _get_windows_camera_names()
    found: List[Dict[str, Any]] = []

    for idx in range(max_probe):
        cap = cv2.VideoCapture(idx, cv2.CAP_DSHOW)
        if not cap.isOpened():
            cap.release()
            cap = cv2.VideoCapture(idx)
        try:
            if not cap.isOpened():
                continue
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            label = win_names[len(found)] if len(found) < len(win_names) else f"Camera {idx}"
            role = _classify_cam_role(label)
            found.append(
                {
                    "index": idx,
                    "label": label,
                    "role": role,
                    "preferred": role == "logitech",
                    "resolution": f"{frame.shape[1]}x{frame.shape[0]}",
                }
            )
        finally:
            cap.release()

    # Ensure exactly one preferred flag is set (Logitech first, else first camera)
    if found and not any(c["preferred"] for c in found):
        found[0]["preferred"] = True

    return found


def _grab_single_frame(cam_index: int) -> Optional[Image.Image]:
    cap = cv2.VideoCapture(cam_index, cv2.CAP_DSHOW)
    if not cap.isOpened():
        cap.release()
        cap = cv2.VideoCapture(cam_index)
    if not cap.isOpened():
        cap.release()
        return None
    try:
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        frame = None
        for _ in range(5):
            ok, f = cap.read()
            if ok and f is not None:
                frame = f
            time.sleep(0.03)
        if frame is None:
            return None
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        return Image.fromarray(rgb)
    finally:
        cap.release()


def capture_camera_payload(
    camera_index: Optional[int] = None,
    mode: str = "single",
    front_index: Optional[int] = None,
    side_index: Optional[int] = None,
) -> Tuple[str, str, List[Dict[str, Any]]]:
    """
    Capture a single crisp JPEG frame, preferring Logitech external camera when available.
    Accepts optional camera_index (or legacy front/side parameters cleanly for backwards compatibility).
    Returns (base64_jpeg, "camera", [camera_info]).
    """
    cams = list_cameras()
    if not cams:
        raise RuntimeError("No active webcam detected on laptop.")

    requested_idx = camera_index
    if requested_idx is None:
        m = (mode or "single").strip().lower()
        if m == "front" and front_index is not None:
            requested_idx = front_index
        elif m == "side" and side_index is not None:
            requested_idx = side_index

    target = None
    if requested_idx is not None:
        target = next((c for c in cams if c["index"] == requested_idx), None)
    if target is None:
        target = next((c for c in cams if c.get("preferred")), cams[0])

    img = _grab_single_frame(int(target["index"]))
    if img is None:
        raise RuntimeError(f"Failed to grab frame from camera index {target['index']}.")

    if img.width > 960:
        nh = int(img.height * (960.0 / img.width))
        img = img.resize((960, nh), Image.Resampling.BILINEAR)

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=84)
    return base64.b64encode(buf.getvalue()).decode("ascii"), "camera", [target]
