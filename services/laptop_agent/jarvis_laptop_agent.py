"""J.A.R.V.I.S. 2.0 (Mark III Ultra) — Windows 11 OS Engine & Modular Automation Hub."""

from __future__ import annotations

import base64
from contextlib import asynccontextmanager
import hmac
import io
import os
import subprocess
import time
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import mss
import psutil
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
REPO_ROOT = BASE_DIR.parent.parent
# Load root .env first, then allow services/laptop_agent/.env overrides
load_dotenv(REPO_ROOT / ".env", override=False)
load_dotenv(BASE_DIR / ".env", override=True)

from browser_engine import handle_browser_automate, handle_youtube_play
from dual_camera_engine import capture_camera_payload, list_cameras
from desktop_automation import (
    adjust_brightness,
    auth_headers,
    enum_visible_windows,
    find_chrome_exe,
    find_desktop_shortcut,
    find_vision_studio_launcher,
    get_active_window_title,
    get_agent_token,
    get_clipboard_text,
    get_vision_relay_url,
    handle_desktop_automate,
    open_url_reliably,
    probe_vision_studio,
    save_fullscreen_screenshot,
    send_combo,
    send_vk,
    set_clipboard_text,
)
from pw_engine import handle_pw_control
from spotify_engine import get_now_playing, handle_spotify_control
from fast_trigger_engine import match_and_dispatch
from study_engine import (
    get_next_upcoming_exam,
    launch_exam_youtube,
    load_syllabus,
    start_study_sprint,
    update_syllabus_cache,
)
from focus_guardian_engine import focus_guardian

# ============================================================
# CONFIGURATION & PATH RESOLUTION
# ============================================================
HUD_DIST_DIR = REPO_ROOT / "apps" / "hud" / "dist"
LEGACY_HUD_FILE = REPO_ROOT / "JARVIS_2.0_Mark_II" / "Jarvis.html"

KEYS_FILE = BASE_DIR / "elevenlabs_keys.txt"
WAKE_CACHE = BASE_DIR / "wake_greeting.mp3"

DEFAULT_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "JBFqnCBsd6RMkjVDRZzb").strip()
ELEVENLABS_MODEL = "eleven_flash_v2_5"
WAKE_PHRASE = "Yes Sir, how can I help you today?"

exhausted_keys: set[str] = set()
BOOT_TS = time.time()

def _graceful_exit() -> None:
    focus_guardian.stop()
    os._exit(0)


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    focus_guardian.set_shutdown_callback(_graceful_exit)
    focus_guardian.start()
    try:
        yield
    finally:
        focus_guardian.stop()


app = FastAPI(
    title="J.A.R.V.I.S. 2.0 (Mark V.1) — Focus Guardian & Windows 11 OS Engine",
    version="5.1.0",
    lifespan=_lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def verify_token(token: Optional[str]) -> None:
    expected = get_agent_token()
    if not expected:
        return
    if not token or not hmac.compare_digest(token.strip(), expected):
        raise HTTPException(status_code=401, detail="Invalid X-Jarvis-PC-Token")


# ============================================================
# ELEVENLABS MULTI-KEY POOL & ZERO-CREDIT WAKE GREETING
# ============================================================
def load_elevenlabs_keys() -> List[str]:
    if not KEYS_FILE.exists():
        KEYS_FILE.write_text(
            "# Optional: Paste one ElevenLabs API key per line (lines starting with # are ignored)\n",
            encoding="utf-8",
        )
        return []
    keys: List[str] = []
    for line in KEYS_FILE.read_text(encoding="utf-8").splitlines():
        k = line.strip()
        if k and not k.startswith("#") and k not in exhausted_keys:
            keys.append(k)
    return keys


def synthesize_elevenlabs(text: str, voice_id: str = DEFAULT_VOICE_ID) -> Optional[bytes]:
    keys = load_elevenlabs_keys()
    if not keys:
        return None
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
    payload = {
        "text": text[:1200],
        "model_id": ELEVENLABS_MODEL,
        "voice_settings": {
            "stability": 0.55,
            "similarity_boost": 0.78,
            "style": 0.15,
            "use_speaker_boost": True,
        },
    }
    for api_key in keys:
        try:
            r = requests.post(
                url,
                headers={
                    "xi-api-key": api_key,
                    "Content-Type": "application/json",
                    "Accept": "audio/mpeg",
                },
                json=payload,
                timeout=20,
            )
            if r.status_code == 200 and len(r.content) > 200:
                return r.content
            if r.status_code in (401, 402, 429) or "quota_exceeded" in r.text.lower():
                exhausted_keys.add(api_key)
                continue
        except Exception:
            continue
    return None


# ============================================================
# ALLOWLISTED WINDOWS APP LAUNCHER (30+ APPS & WEB PORTALS)
# ============================================================
WEB_PORTALS = {
    "youtube": ("YouTube", "https://www.youtube.com"),
    "notion": ("Notion", "https://www.notion.so"),
    "github": ("GitHub", "https://github.com/Aarav-Keyal"),
    "gmail": ("Gmail", "https://mail.google.com"),
    "drive": ("Google Drive", "https://drive.google.com"),
    "calendar": ("Google Calendar", "https://calendar.google.com"),
    "canva": ("Canva", "https://www.canva.com"),
    "chatgpt": ("ChatGPT", "https://chatgpt.com"),
    "gemini": ("Gemini", "https://gemini.google.com"),
    "notebooklm": ("NotebookLM", "https://notebooklm.google.com"),
    "chess": ("Chess.com", "https://www.chess.com/play"),
    "roblox": ("Roblox", "https://www.roblox.com/home"),
    "n8n": ("n8n Cloud", "https://jarvis261213.app.n8n.cloud"),
    "wolfram": ("WolframAlpha", "https://www.wolframalpha.com"),
}


def launch_windows_app(
    app_name: str, url: Optional[str] = None, query: Optional[str] = None
) -> str:
    key = (app_name or "").strip().lower()
    safe_url = url.strip() if (url and url.strip().startswith(("http://", "https://"))) else None
    q = (query or "").strip()

    if key in ("chrome", "google chrome", "browser"):
        target = safe_url
        if not target and q:
            target = "https://www.google.com/search?q=" + urllib.parse.quote_plus(q)
        exe = find_chrome_exe()
        if exe:
            subprocess.Popen([exe, target] if target else [exe])
        else:
            os.startfile(target or "https://www.google.com")
        return (
            f"Opened Google Chrome"
            f"{f' for {q}' if q else (f' at {safe_url}' if safe_url else '')} on your laptop, Sir."
        )

    if key in ("edge", "microsoft edge"):
        subprocess.Popen(["cmd", "/c", "start", "", "msedge", safe_url or ""], shell=False)
        return "Opened Microsoft Edge on your laptop, Sir."

    if key in ("spotify", "spotify app"):
        return handle_spotify_control({"action": "play_song" if q else "open", "query": q})

    if key in ("pw", "physics wallah", "physicswallah"):
        return handle_pw_control({"action": "open", "query": q, "url": safe_url or ""})

    if key in ("vscode", "vs code", "code"):
        subprocess.Popen(["cmd", "/c", "start", "", "code"], shell=False)
        return "Opened Visual Studio Code on your laptop, Sir."

    if key == "notepad":
        subprocess.Popen(["notepad.exe"])
        return "Opened Notepad on your laptop, Sir."

    if key in ("calculator", "calc"):
        subprocess.Popen(["calc.exe"])
        return "Opened Calculator on your laptop, Sir."

    if key in ("explorer", "file explorer", "files"):
        subprocess.Popen(["explorer.exe"])
        return "Opened File Explorer on your laptop, Sir."

    if key in ("terminal", "wt", "windows terminal"):
        subprocess.Popen(["cmd", "/c", "start", "", "wt"], shell=False)
        return "Opened Windows Terminal on your laptop, Sir."

    if key == "settings":
        os.startfile("ms-settings:")
        return "Opened Windows Settings on your laptop, Sir."

    if key in ("paint", "mspaint"):
        subprocess.Popen(["mspaint.exe"])
        return "Opened Paint on your laptop, Sir."

    if key in ("webcam", "camera", "vision_studio", "vision studio", "jarvis vision"):
        relay = get_vision_relay_url()
        try:
            trig = requests.post(
                f"{relay}/api/remote-trigger",
                headers=auth_headers(),
                json={"action": "open_hud", "payload": {}},
                timeout=1.0,
            )
            if trig.status_code == 200 and trig.json().get("delivered_clients", 0) > 0:
                return "Vision Studio HUD is already live and focused on your screen, Sir."
        except Exception:
            pass

        launcher_bat = find_vision_studio_launcher()
        if launcher_bat:
            subprocess.Popen(["cmd", "/c", str(launcher_bat)], cwd=str(launcher_bat.parent))
            return "Launched J.A.R.V.I.S. Vision Studio (Mark II) live viewfinder, Sir."
        raise HTTPException(
            status_code=404,
            detail="Start_JARVIS_Vision_Studio.bat not found on this machine.",
        )

    if key in ("snipping", "snipping tool"):
        try:
            os.startfile("ms-screenclip:")
        except Exception:
            subprocess.Popen(["snippingtool.exe"])
        return "Opened Snipping Tool on your laptop, Sir."

    if key in ("task_manager", "taskmgr", "task manager"):
        subprocess.Popen(["taskmgr.exe"])
        return "Opened Task Manager on your laptop, Sir."

    if key == "vlc":
        for p in (
            r"C:\Program Files\VideoLAN\VLC\vlc.exe",
            r"C:\Program Files (x86)\VideoLAN\VLC\vlc.exe",
        ):
            if os.path.exists(p):
                subprocess.Popen([p])
                return "Opened VLC Media Player on your laptop, Sir."
        shortcut = find_desktop_shortcut(["vlc"])
        if shortcut:
            os.startfile(shortcut)
            return "Opened VLC on your laptop, Sir."
        raise HTTPException(status_code=404, detail="VLC Media Player not found on this laptop.")

    if key in ("pdfgear", "filmora", "shapr3d"):
        shortcut = find_desktop_shortcut([key, "shapr"] if key == "shapr3d" else [key])
        if shortcut:
            os.startfile(shortcut)
            return f"Opened {key.upper()} on your laptop, Sir."
        if key == "shapr3d":
            try:
                os.startfile("shapr3d:")
                return "Opened Shapr3D on your laptop, Sir."
            except Exception:
                pass
        raise HTTPException(status_code=404, detail=f"{key} shortcut not found on Desktop.")

    if key == "discord":
        try:
            os.startfile("discord:")
        except Exception:
            open_url_reliably("https://discord.com/app")
        return "Opened Discord on your laptop, Sir."

    if key == "zoom":
        zoom_exe = os.path.expandvars(r"%APPDATA%\Zoom\bin\Zoom.exe")
        if os.path.exists(zoom_exe):
            subprocess.Popen([zoom_exe])
        else:
            try:
                os.startfile("zoommtg:")
            except Exception:
                open_url_reliably("https://zoom.us")
        return "Opened Zoom on your laptop, Sir."

    if key == "whatsapp":
        try:
            os.startfile("whatsapp:")
        except Exception:
            open_url_reliably("https://web.whatsapp.com")
        return "Opened WhatsApp on your laptop, Sir."

    if key == "youtube" and q:
        return handle_youtube_play({"query": q})

    if key in WEB_PORTALS:
        label, default_url = WEB_PORTALS[key]
        open_url_reliably(safe_url or default_url)
        return f"Opened {label} in Chrome on your laptop, Sir."

    if safe_url:
        open_url_reliably(safe_url)
        return f"Opened {safe_url} on your laptop, Sir."

    raise HTTPException(status_code=400, detail=f"App '{app_name}' is not in the laptop allowlist.")


# ============================================================
# SYSTEM CONTROLS & ONE-COMMAND WORKSPACE ROUTINES
# ============================================================
def run_system_control(
    action: str, query: Optional[str] = None, text: Optional[str] = None
) -> str:
    act = (action or "").strip().lower()
    if act == "volume_up":
        send_vk(0xAF, 5)
        return "Turned laptop volume up, Sir."
    if act == "volume_down":
        send_vk(0xAE, 5)
        return "Turned laptop volume down, Sir."
    if act == "mute":
        send_vk(0xAD, 1)
        return "Toggled laptop mute, Sir."
    if act == "media_play_pause":
        send_vk(0xB3, 1)
        return "Toggled media playback on your laptop, Sir."
    if act == "media_next":
        send_vk(0xB0, 1)
        return "Skipped to the next track, Sir."
    if act == "media_prev":
        send_vk(0xB1, 1)
        return "Returned to the previous track, Sir."
    if act == "brightness_up":
        return adjust_brightness(15)
    if act == "brightness_down":
        return adjust_brightness(-15)
    if act == "lock_screen":
        import ctypes

        ctypes.windll.user32.LockWorkStation()
        return "Locked your Windows laptop, Sir."
    if act == "minimize_all":
        send_combo(0x5B, 0x4D)
        return "Minimized open windows on your laptop, Sir."
    if act == "switch_window":
        send_combo(0x12, 0x09)
        return "Switched to the previous window, Sir."
    if act == "open_jarvis_folder":
        os.startfile(str(REPO_ROOT))
        return "Opened your J.A.R.V.I.S. 2.0 folder, Sir."
    if act == "screenshot_save":
        return save_fullscreen_screenshot()
    if act == "google_search" and query:
        open_url_reliably(
            "https://www.google.com/search?q=" + urllib.parse.quote_plus(query.strip())
        )
        return f"Opened Google search for '{query.strip()}', Sir."
    if act == "youtube_search" and query:
        return handle_youtube_play({"query": query.strip()})
    if act == "clipboard_write" and text is not None:
        ok = set_clipboard_text(text)
        return "Copied to your laptop clipboard, Sir." if ok else "Could not write to clipboard, Sir."
    if act == "system_stats":
        cpu = psutil.cpu_percent(interval=0.35)
        ram = psutil.virtual_memory().percent
        disk = psutil.disk_usage(str(Path.home().anchor or "C:\\")).percent
        batt = psutil.sensors_battery()
        b_txt = (
            f"{round(batt.percent)}% ({'charging' if batt.power_plugged else 'on battery'})"
            if batt
            else "AC power"
        )
        return f"Laptop vitals, Sir: CPU {cpu}%, RAM {ram}%, Disk {disk}%, Battery {b_txt}."
    raise HTTPException(status_code=400, detail=f"Unsupported system action: {action}")


def run_workspace_routine(routine: str) -> str:
    r = (routine or "").strip().lower().replace(" ", "_")
    if r == "study_mode":
        launch_windows_app("pw")
        open_url_reliably("https://notebooklm.google.com")
        return "Study Mode activated, Sir: Physics Wallah and NotebookLM are open."
    if r == "coding_mode":
        launch_windows_app("vscode")
        launch_windows_app("terminal")
        open_url_reliably("https://github.com/Aarav-Keyal")
        return "Coding Mode activated, Sir: VS Code, Windows Terminal, and GitHub are live."
    if r == "focus_mode":
        send_combo(0x5B, 0x4D)
        time.sleep(0.25)
        launch_windows_app("pw")
        return "Deep Focus Mode activated, Sir: distractions minimized and study workspace ready."
    if r == "chill_mode":
        handle_spotify_control({"action": "play"})
        open_url_reliably("https://www.chess.com/play")
        return "Chill Mode activated, Sir: Spotify and Chess.com are ready."
    if r == "exam_sprint":
        launch_windows_app("pw")
        launch_windows_app("calculator")
        launch_windows_app("notepad")
        return "Exam Sprint Mode activated, Sir: Physics Wallah, Calculator, and Notepad are up."
    raise HTTPException(status_code=400, detail=f"Unknown routine: {routine}")


def find_local_files(query: str) -> str:
    q = (query or "").strip().lower()
    if not q:
        return "Please tell me a filename keyword to search for, Sir."
    roots = [
        Path.home() / "Desktop",
        Path.home() / "Documents",
        Path.home() / "Downloads",
        Path.home() / "OneDrive" / "Desktop",
    ]
    matches = []
    seen = set()
    for root in roots:
        if not root.exists():
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [
                d
                for d in dirnames
                if not d.startswith(".")
                and d.lower() not in ("node_modules", "__pycache__", ".git", "venv")
            ]
            for fn in filenames:
                if q in fn.lower():
                    full = Path(dirpath) / fn
                    key = str(full).lower()
                    if key not in seen:
                        seen.add(key)
                        try:
                            st = full.stat()
                            kb = max(1, round(st.st_size / 1024))
                            matches.append((st.st_mtime, f"{fn} ({kb} KB) — {full.parent.name}"))
                        except Exception:
                            matches.append((0, f"{fn} — {full.parent.name}"))
                    if len(matches) >= 25:
                        break
            if len(matches) >= 25:
                break
    if not matches:
        return f"No files matching '{query}' found in Desktop, Documents, or Downloads, Sir."
    matches.sort(key=lambda x: x[0], reverse=True)
    top = [m[1] for m in matches[:8]]
    return f"Found {len(matches)} file(s) matching '{query}', Sir:\n- " + "\n- ".join(top)


# ============================================================
# CAPTURE HELPERS (FULL SCREEN, VISION STUDIO BRIDGE, WEBCAM)
# ============================================================
def capture_screen_b64(max_width: int = 1280) -> str:
    with mss.mss() as sct:
        mon = sct.monitors[1]
        raw = sct.grab(mon)
        img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")
        if img.width > max_width:
            ratio = max_width / float(img.width)
            img = img.resize((max_width, int(img.height * ratio)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=80)
        return base64.b64encode(buf.getvalue()).decode("ascii")


def capture_webcam_b64(max_width: int = 960) -> str:
    b64, _, _ = capture_webcam_bundle("front", None, None, max_width=max_width)
    return b64


def capture_webcam_bundle(
    mode: str = "single",
    front_index: Optional[int] = None,
    side_index: Optional[int] = None,
    camera_index: Optional[int] = None,
    max_width: int = 960,
) -> tuple[str, str, List[Dict[str, Any]]]:
    try:
        return capture_camera_payload(
            camera_index=camera_index,
            mode=mode,
            front_index=front_index,
            side_index=side_index,
        )
    except Exception:
        relay = get_vision_relay_url()
        try:
            r = requests.get(
                f"{relay}/api/latest-frame",
                headers=auth_headers(),
                timeout=1.5,
            )
            if r.status_code == 200:
                data = r.json()
                if data.get("ok") and data.get("image_base64"):
                    return data["image_base64"], "camera", []
        except Exception:
            pass
        raise HTTPException(status_code=500, detail="Webcam could not be opened.")


# ============================================================
# API ROUTES (MARK II + MARK III ULTRA AUTOMATION)
# ============================================================
class ExecuteReq(BaseModel):
    tool_name: str
    parameters: Dict[str, Any] = {}
    owner_command: str = ""


class FastCommandReq(BaseModel):
    text: str
    dry_run: bool = False


class TTSReq(BaseModel):
    text: str
    voice_id: Optional[str] = None


class ConfigureCloudReq(BaseModel):
    ntfy_topic: str = ""
    dashboard_url: str = ""
    app_token: str = ""


class GuardianOverrideReq(BaseModel):
    action: str
    dry_run: bool = False


@app.get("/api/health")
def health() -> Dict[str, Any]:
    vs = probe_vision_studio()
    return {
        "ok": True,
        "version": "5.1",
        "service": "jarvis_laptop_agent_5.1_guardian",
        "hud_dist_ready": (HUD_DIST_DIR / "index.html").exists(),
        "active_elevenlabs_keys": len(load_elevenlabs_keys()),
        "exhausted_elevenlabs_keys": len(exhausted_keys),
        "vision_studio_online": bool(vs.get("ok")),
    }


@app.get("/api/vitals")
def vitals() -> Dict[str, Any]:
    cpu = round(psutil.cpu_percent(interval=0.1))
    ram = round(psutil.virtual_memory().percent)
    disk = round(psutil.disk_usage(str(Path.home().anchor or "C:\\")).percent)
    batt = psutil.sensors_battery()
    vs = probe_vision_studio()
    return {
        "ok": True,
        "version": "5.0",
        "cpu": cpu,
        "ram": ram,
        "disk": disk,
        "battery": round(batt.percent) if batt else None,
        "plugged": bool(batt.power_plugged) if batt else True,
        "active_window": get_active_window_title(),
        "uptime_mins": int((time.time() - BOOT_TS) // 60),
        "active_elevenlabs_keys": len(load_elevenlabs_keys()),
        "vision_studio_live": bool(vs.get("ok")),
    }


@app.get("/api/now-playing")
def api_now_playing() -> Dict[str, Any]:
    return get_now_playing()


@app.get("/api/windows")
def api_windows() -> Dict[str, Any]:
    wins = enum_visible_windows()[:20]
    return {"ok": True, "windows": wins}


def _dispatch_tool(tool_name: str, parameters: Dict[str, Any]) -> Dict[str, Any]:
    tool = tool_name.strip().lower()
    params = parameters or {}

    if tool == "laptop_open_app":
        return {
            "ok": True,
            "output": launch_windows_app(
                str(params.get("app", "")), params.get("url"), params.get("query")
            ),
        }
    if tool == "laptop_system_control":
        return {
            "ok": True,
            "output": run_system_control(
                str(params.get("action", "")), params.get("query"), params.get("text")
            ),
        }
    if tool == "laptop_run_routine":
        return {"ok": True, "output": run_workspace_routine(str(params.get("routine", "")))}
    if tool == "laptop_spotify_control":
        return {"ok": True, "output": handle_spotify_control(params)}
    if tool == "laptop_pw_control":
        return {"ok": True, "output": handle_pw_control(params)}
    if tool == "laptop_youtube_play":
        return {"ok": True, "output": handle_youtube_play(params)}
    if tool == "laptop_exam_youtube":
        res = launch_exam_youtube(
            subject=params.get("subject"),
            chapter_hint=params.get("chapter"),
            prefer_pw=bool(params.get("prefer_pw", True)),
        )
        return {"ok": True, "output": res.get("browser_output", "Opened exam video."), "meta": res}
    if tool == "laptop_study_sprint":
        res = start_study_sprint(subject=params.get("subject"))
        return {"ok": True, "output": res.get("browser_output", "Started study sprint."), "meta": res}
    if tool == "laptop_syllabus_info":
        return {"ok": True, "syllabus": load_syllabus(), "next_upcoming": get_next_upcoming_exam()}
    if tool == "laptop_browser_automate":
        return {"ok": True, "output": handle_browser_automate(params)}
    if tool == "laptop_desktop_automate":
        return {"ok": True, "output": handle_desktop_automate(params)}
    if tool == "laptop_clipboard":
        act = str(params.get("action", "read")).lower()
        if act == "write":
            ok = set_clipboard_text(str(params.get("text", "")))
            return {
                "ok": ok,
                "output": "Copied text to your laptop clipboard, Sir."
                if ok
                else "Clipboard write failed.",
            }
        txt = get_clipboard_text()
        return {
            "ok": True,
            "output": f"Clipboard content, Sir:\n{txt}"
            if txt
            else "Your laptop clipboard is currently empty, Sir.",
        }
    if tool == "laptop_find_files":
        return {"ok": True, "output": find_local_files(str(params.get("query", "")))}
    if tool == "laptop_read_screen":
        return {
            "ok": True,
            "image_base64": capture_screen_b64(),
            "image_mime": "image/jpeg",
            "image_source": "screen",
        }
    if tool == "laptop_capture_camera":
        cam_mode = str(params.get("mode", "single")).lower()
        cam_idx = int(params["camera_index"]) if params.get("camera_index") is not None else None
        fi = int(params["front_index"]) if params.get("front_index") is not None else None
        si = int(params["side_index"]) if params.get("side_index") is not None else None
        b64, src, used = capture_webcam_bundle(
            mode=cam_mode, front_index=fi, side_index=si, camera_index=cam_idx
        )
        return {
            "ok": True,
            "image_base64": b64,
            "image_mime": "image/jpeg",
            "image_source": src,
            "cameras": used,
        }
    raise HTTPException(status_code=400, detail=f"Unknown tool: {tool}")


@app.post("/api/fast-command")
def api_fast_command(
    req: FastCommandReq, x_jarvis_pc_token: Optional[str] = Header(default=None)
) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    focus_guardian.record_execution()
    return match_and_dispatch(req.text, _dispatch_tool, dry_run=bool(req.dry_run))


@app.get("/api/guardian/status")
def api_guardian_status(x_jarvis_pc_token: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    return focus_guardian.get_mentor_guidance()


@app.post("/api/guardian/configure-cloud")
def api_guardian_configure_cloud(
    req: ConfigureCloudReq, x_jarvis_pc_token: Optional[str] = Header(default=None)
) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    return focus_guardian.configure_cloud(
        ntfy_topic=req.ntfy_topic,
        dashboard_url=req.dashboard_url,
        app_token=req.app_token,
    )


@app.post("/api/guardian/ping-exec")
def api_guardian_ping_exec(x_jarvis_pc_token: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    cnt = focus_guardian.record_execution()
    return {"ok": True, "execution_counter": cnt}


@app.post("/api/guardian/override")
def api_guardian_override(
    req: GuardianOverrideReq,
    x_jarvis_pc_token: Optional[str] = Header(default=None),
    x_jarvis_remote_source: Optional[str] = Header(default=None),
) -> Any:
    verify_token(x_jarvis_pc_token)
    src = (x_jarvis_remote_source or "").strip().lower()
    if src != "android_apk":
        return JSONResponse(
            status_code=403,
            content={"ok": False, "error": "Guardian overrides are restricted to the Android APK remote."},
        )
    try:
        return focus_guardian.apply_override(req.action, source=src, dry_run=bool(req.dry_run))
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err))


@app.get("/api/syllabus")
def api_get_syllabus() -> Dict[str, Any]:
    return {
        "ok": True,
        "syllabus": load_syllabus(),
        "next_upcoming": get_next_upcoming_exam(),
    }


@app.post("/api/syllabus")
def api_update_syllabus(
    payload: Dict[str, Any], x_jarvis_pc_token: Optional[str] = Header(default=None)
) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    updated = update_syllabus_cache(payload)
    return {
        "ok": True,
        "syllabus": updated,
        "next_upcoming": get_next_upcoming_exam(),
    }


@app.post("/api/execute")
def execute_action(
    req: ExecuteReq, x_jarvis_pc_token: Optional[str] = Header(default=None)
) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    return _dispatch_tool(req.tool_name, req.parameters or {})


@app.get("/api/cameras")
def api_list_cameras() -> Dict[str, Any]:
    cams = list_cameras()
    return {"ok": True, "cameras": cams}


@app.post("/api/screen")
def api_screen(x_jarvis_pc_token: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    return {
        "ok": True,
        "image_base64": capture_screen_b64(),
        "image_mime": "image/jpeg",
        "image_source": "screen",
    }


@app.get("/api/camera")
@app.post("/api/camera")
def api_camera(
    mode: str = "single",
    camera_index: Optional[int] = None,
    front_index: Optional[int] = None,
    side_index: Optional[int] = None,
    x_jarvis_pc_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    verify_token(x_jarvis_pc_token)
    b64, src, used = capture_webcam_bundle(
        mode=mode, front_index=front_index, side_index=side_index, camera_index=camera_index
    )
    return {
        "ok": True,
        "image_base64": b64,
        "image_mime": "image/jpeg",
        "image_source": src,
        "cameras": used,
    }


@app.post("/api/tts")
def api_tts(
    req: TTSReq, x_jarvis_pc_token: Optional[str] = Header(default=None)
) -> Response:
    verify_token(x_jarvis_pc_token)
    audio = synthesize_elevenlabs(req.text, req.voice_id or DEFAULT_VOICE_ID)
    if not audio:
        return JSONResponse(
            {
                "ok": False,
                "fallback_browser_tts": True,
                "remaining_keys": len(load_elevenlabs_keys()),
            }
        )
    return Response(content=audio, media_type="audio/mpeg")


@app.get("/api/wake-audio")
def api_wake_audio() -> Response:
    if not WAKE_CACHE.exists():
        audio = synthesize_elevenlabs(WAKE_PHRASE, DEFAULT_VOICE_ID)
        if audio:
            WAKE_CACHE.write_bytes(audio)
    if WAKE_CACHE.exists():
        return FileResponse(WAKE_CACHE, media_type="audio/mpeg")
    return JSONResponse({"ok": False, "fallback_browser_tts": True, "phrase": WAKE_PHRASE})


# ============================================================
# STATIC HUD SERVER (apps/hud/dist + SPA fallback)
# ============================================================
if (HUD_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=HUD_DIST_DIR / "assets"), name="assets")


@app.get("/{full_path:path}")
def serve_hud_spa(full_path: str) -> Any:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    if HUD_DIST_DIR.exists():
        if full_path:
            candidate = (HUD_DIST_DIR / full_path).resolve()
            if candidate.is_file() and HUD_DIST_DIR.resolve() in candidate.parents:
                media = None
                if candidate.name == "manifest.json":
                    media = "application/manifest+json"
                elif candidate.name == "sw.js":
                    media = "application/javascript"
                return FileResponse(candidate, media_type=media)
        index_file = HUD_DIST_DIR / "index.html"
        if index_file.exists():
            return FileResponse(index_file)

    if not full_path and LEGACY_HUD_FILE.exists():
        return FileResponse(LEGACY_HUD_FILE)

    return JSONResponse(
        {
            "ok": True,
            "service": "jarvis_laptop_agent_3.0_mark_iii",
            "message": "Built HUD not found at apps/hud/dist. Run 'npm run build' in apps/hud.",
        }
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
