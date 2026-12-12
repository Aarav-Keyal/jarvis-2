"""J.A.R.V.I.S. 2.0 (Mark IV.1) — Windows 11 Dual-Camera Stereo Engine."""

from __future__ import annotations

import base64
import io
import json
import subprocess
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
from PIL import Image, ImageDraw

SIDE_KEYWORDS = ("logitech", "c920", "c922", "c270", "c310", "brio", "usb video", "external")
FRONT_KEYWORDS = ("integrated", "built-in", "hd user", "front", "truevision", "easycamera", "laptop")


def _get_windows_camera_names() -> List[str]:
    """Query active Windows camera friendly names via PowerShell CIM."""
    try:
        cmd = [
            "powershell",
            "-NoProfile",
            "-Command",
            "Get-CimInstance Win32_PnPEntity | Where-Object { ($_.PNPClass -eq 'Camera' -or $_.PNPClass -eq 'Image') -and $_.Status -eq 'OK' } | Select-Object -ExpandProperty Name | ConvertTo-Json",
        ]
        out = subprocess.check_output(cmd, timeout=3.0, text=True, stderr=subprocess.DEVNULL).strip()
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
    if any(k in low for k in SIDE_KEYWORDS):
        return "side"
    if any(k in low for k in FRONT_KEYWORDS):
        return "front"
    return "unknown"


def list_cameras(max_probe: int = 4) -> List[Dict[str, Any]]:
    """Scan local Windows camera indices safely and assign front/side roles."""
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
            found.append(
                {
                    "index": idx,
                    "label": label,
                    "role": _classify_cam_role(label),
                    "resolution": f"{frame.shape[1]}x{frame.shape[0]}",
                }
            )
        finally:
            cap.release()

    # Guarantee distinct front/side mapping when 2+ cameras exist
    if len(found) >= 2:
        has_front = any(c["role"] == "front" for c in found)
        has_side = any(c["role"] == "side" for c in found)
        if not has_side:
            for c in reversed(found):
                if c["role"] != "front":
                    c["role"] = "side"
                    break
        if not has_front:
            for c in found:
                if c["role"] != "side":
                    c["role"] = "front"
                    break
    elif len(found) == 1 and found[0]["role"] == "unknown":
        found[0]["role"] = "front"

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
        for _ in range(6):
            ok, f = cap.read()
            if ok and f is not None:
                frame = f
            time.sleep(0.04)
        if frame is None:
            return None
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        return Image.fromarray(rgb)
    finally:
        cap.release()


def _annotate_panel(img: Image.Image, label: str) -> Image.Image:
    resized = img.resize((640, 480), Image.Resampling.BILINEAR)
    draw = ImageDraw.Draw(resized, "RGBA")
    draw.rectangle([(0, 0), (640, 28)], fill=(4, 9, 20, 210))
    draw.text((12, 8), label, fill=(56, 232, 255, 255))
    return resized


def capture_camera_payload(
    mode: str = "both",
    front_index: Optional[int] = None,
    side_index: Optional[int] = None,
) -> Tuple[str, str, List[Dict[str, Any]]]:
    """
    Capture front, side (Logitech), or side-by-side dual_camera stereo JPEG.
    Returns (base64_jpeg, image_source, cameras_used).
    """
    req_mode = (mode or "both").strip().lower()
    if req_mode not in ("both", "front", "side"):
        req_mode = "both"

    cams = list_cameras()
    if not cams:
        raise RuntimeError("No active webcam detected on laptop.")

    front_cam = next((c for c in cams if front_index is not None and c["index"] == front_index), None)
    if not front_cam:
        front_cam = next((c for c in cams if c["role"] == "front"), cams[0])

    side_cam = next((c for c in cams if side_index is not None and c["index"] == side_index), None)
    if not side_cam:
        side_cam = next(
            (c for c in cams if c["role"] == "side" and c["index"] != front_cam["index"]),
            None,
        )
    if not side_cam and len(cams) >= 2:
        side_cam = next((c for c in cams if c["index"] != front_cam["index"]), None)

    if req_mode == "both" and side_cam and side_cam["index"] != front_cam["index"]:
        img_front = _grab_single_frame(int(front_cam["index"]))
        img_side = _grab_single_frame(int(side_cam["index"]))
        if img_front is not None and img_side is not None:
            canvas = Image.new("RGB", (1280, 480), (2, 4, 10))
            canvas.paste(_annotate_panel(img_front, "FRONT VIEW"), (0, 0))
            canvas.paste(_annotate_panel(img_side, "SIDE VIEW · LOGITECH"), (640, 0))
            draw = ImageDraw.Draw(canvas)
            draw.line([(639, 0), (639, 480)], fill=(56, 232, 255), width=2)
            buf = io.BytesIO()
            canvas.save(buf, format="JPEG", quality=84)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return b64, "dual_camera", [front_cam, side_cam]

        # Graceful fallback if only one camera succeeded
        single = img_front if img_front is not None else img_side
        used = front_cam if img_front is not None else side_cam
        if single is not None:
            buf = io.BytesIO()
            single.resize((960, 720), Image.Resampling.BILINEAR).save(buf, format="JPEG", quality=84)
            return base64.b64encode(buf.getvalue()).decode("ascii"), "camera", [used]

    target = side_cam if (req_mode == "side" and side_cam is not None) else front_cam
    single_img = _grab_single_frame(int(target["index"]))
    if single_img is None:
        raise RuntimeError(f"Failed to grab frame from camera index {target['index']}.")

    if single_img.width > 960:
        nh = int(single_img.height * (960.0 / single_img.width))
        single_img = single_img.resize((960, nh), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    single_img.save(buf, format="JPEG", quality=84)
    return base64.b64encode(buf.getvalue()).decode("ascii"), "camera", [target]
