"""Safe Win32 Window Manager, Clipboard, Hotkeys & Hardware Control Helpers."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import glob
import os
import subprocess
import time
import webbrowser
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import mss
import psutil
import requests
from fastapi import HTTPException
from PIL import Image

try:
    import pyautogui

    pyautogui.FAILSAFE = False
    pyautogui.PAUSE = 0.04
except ImportError:
    pyautogui = None  # type: ignore

try:
    import pyperclip
except ImportError:
    pyperclip = None  # type: ignore

BASE_DIR = Path(__file__).resolve().parent
REPO_ROOT = BASE_DIR.parent.parent
SCREENSHOT_DIR = Path.home() / "Desktop" / "Jarvis_Screenshots"

USER32 = ctypes.windll.user32
KERNEL32 = ctypes.windll.kernel32

SW_RESTORE = 9
SW_MINIMIZE = 6
SW_MAXIMIZE = 3
WM_CLOSE = 0x0010

ALLOWED_HOTKEYS: Dict[str, List[str]] = {
    "ctrl+c": ["ctrl", "c"],
    "ctrl+v": ["ctrl", "v"],
    "ctrl+x": ["ctrl", "x"],
    "ctrl+z": ["ctrl", "z"],
    "ctrl+y": ["ctrl", "y"],
    "ctrl+s": ["ctrl", "s"],
    "ctrl+a": ["ctrl", "a"],
    "ctrl+f": ["ctrl", "f"],
    "ctrl+t": ["ctrl", "t"],
    "ctrl+w": ["ctrl", "w"],
    "ctrl+l": ["ctrl", "l"],
    "ctrl+k": ["ctrl", "k"],
    "ctrl+r": ["ctrl", "r"],
    "ctrl+tab": ["ctrl", "tab"],
    "ctrl+shift+t": ["ctrl", "shift", "t"],
    "ctrl+shift+tab": ["ctrl", "shift", "tab"],
    "alt+tab": ["alt", "tab"],
    "alt+f4": ["alt", "f4"],
    "win+d": ["win", "d"],
    "win+m": ["win", "m"],
    "win+left": ["win", "left"],
    "win+right": ["win", "right"],
    "space": ["space"],
    "enter": ["enter"],
    "escape": ["esc"],
    "esc": ["esc"],
    "tab": ["tab"],
    "f5": ["f5"],
    "f11": ["f11"],
}


def get_agent_token() -> str:
    return os.getenv("JARVIS_PC_TOKEN", "").strip()


def get_vision_relay_url() -> str:
    return os.getenv("VISION_RELAY_URL", "http://127.0.0.1:8010").strip().rstrip("/")


def auth_headers() -> Dict[str, str]:
    tok = get_agent_token()
    return {"X-Jarvis-PC-Token": tok} if tok else {}


def find_chrome_exe() -> Optional[str]:
    chrome_paths = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
    ]
    return next((p for p in chrome_paths if os.path.exists(p)), None)


def open_url_reliably(url: str) -> None:
    exe = find_chrome_exe()
    if exe:
        subprocess.Popen([exe, url])
        return
    try:
        os.startfile(url)
    except Exception:
        webbrowser.open(url)


def find_desktop_shortcut(keywords: List[str]) -> Optional[str]:
    desktop_dirs = [
        os.path.expanduser(r"~\Desktop"),
        os.path.expanduser(r"~\OneDrive\Desktop"),
        r"C:\Users\Public\Desktop",
    ]
    for d in desktop_dirs:
        if not os.path.isdir(d):
            continue
        for ext in ("*.lnk", "*.url"):
            for path in glob.glob(os.path.join(d, ext)):
                stem = Path(path).stem.lower()
                if any(k in stem for k in keywords):
                    return path
    return None


def find_vision_studio_launcher() -> Optional[Path]:
    candidates = [
        REPO_ROOT / "vision_studio" / "Start_JARVIS_Vision_Studio.bat",
        Path.home() / "Desktop" / "vision_studio" / "Start_JARVIS_Vision_Studio.bat",
        Path.home() / "Desktop" / "JARVIS_2.0_Mark_II" / "Start_JARVIS_Vision_Studio.bat",
        BASE_DIR / "Start_JARVIS_Vision_Studio.bat",
    ]
    for path in candidates:
        if path.exists():
            return path
    return None


def probe_vision_studio() -> Dict[str, Any]:
    relay = get_vision_relay_url()
    try:
        r = requests.get(f"{relay}/api/health", timeout=0.45)
        if r.status_code == 200:
            return r.json()
    except Exception:
        pass
    return {"ok": False, "camera_live": False}


def get_active_window_title() -> str:
    try:
        hwnd = USER32.GetForegroundWindow()
        length = USER32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(length + 1)
        USER32.GetWindowTextW(hwnd, buf, length + 1)
        return buf.value.strip()[:120]
    except Exception:
        return ""


def get_clipboard_text() -> str:
    if pyperclip is not None:
        try:
            return str(pyperclip.paste() or "")[:3000]
        except Exception:
            pass
    try:
        import tkinter as tk

        r = tk.Tk()
        r.withdraw()
        txt = r.clipboard_get()
        r.destroy()
        return str(txt)[:3000]
    except Exception:
        try:
            out = subprocess.check_output(
                ["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                timeout=4,
                text=True,
            )
            return out.strip()[:3000]
        except Exception:
            return ""


def set_clipboard_text(text: str) -> bool:
    if pyperclip is not None:
        try:
            pyperclip.copy(text)
            return True
        except Exception:
            pass
    try:
        import tkinter as tk

        r = tk.Tk()
        r.withdraw()
        r.clipboard_clear()
        r.clipboard_append(text)
        r.update()
        r.destroy()
        return True
    except Exception:
        try:
            p = subprocess.Popen(["clip"], stdin=subprocess.PIPE)
            p.communicate(input=text.encode("utf-16le"))
            return p.returncode == 0
        except Exception:
            return False


def send_vk(vk_code: int, times: int = 1) -> None:
    for _ in range(times):
        USER32.keybd_event(vk_code, 0, 0, 0)
        USER32.keybd_event(vk_code, 0, 2, 0)
        time.sleep(0.03)


def send_combo(vk1: int, vk2: int) -> None:
    USER32.keybd_event(vk1, 0, 0, 0)
    USER32.keybd_event(vk2, 0, 0, 0)
    USER32.keybd_event(vk2, 0, 2, 0)
    USER32.keybd_event(vk1, 0, 2, 0)


def adjust_brightness(delta: int) -> str:
    try:
        ps = (
            "$b=(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness).CurrentBrightness;"
            f"$n=[Math]::Max(10,[Math]::Min(100,$b+{int(delta)}));"
            "(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,$n);"
            "Write-Output $n"
        )
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command", ps], timeout=5, text=True
        ).strip()
        return f"Adjusted screen brightness to {out}%, Sir."
    except Exception:
        return "Display brightness control is managed by your monitor hardware, Sir."


# ============================================================
# WIN32 WINDOW ENUMERATION & FOREGROUND FOCUS
# ============================================================
def enum_visible_windows() -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    proc_cache: Dict[int, str] = {}

    def get_proc_name(pid: int) -> str:
        if pid in proc_cache:
            return proc_cache[pid]
        try:
            name = psutil.Process(pid).name()
        except Exception:
            name = ""
        proc_cache[pid] = name
        return name

    EnumWindowsProc = ctypes.WINFUNCTYPE(
        ctypes.wintypes.BOOL, ctypes.wintypes.HWND, ctypes.wintypes.LPARAM
    )

    def callback(hwnd: int, _lparam: int) -> bool:
        if not USER32.IsWindowVisible(hwnd):
            return True
        length = USER32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        USER32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip()
        if not title:
            return True
        pid = ctypes.wintypes.DWORD()
        USER32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        rect = ctypes.wintypes.RECT()
        USER32.GetWindowRect(hwnd, ctypes.byref(rect))
        results.append(
            {
                "hwnd": hwnd,
                "title": title,
                "pid": pid.value,
                "process": get_proc_name(pid.value),
                "width": rect.right - rect.left,
                "height": rect.bottom - rect.top,
            }
        )
        return True

    USER32.EnumWindows(EnumWindowsProc(callback), 0)
    return results


def find_window_by_query(query: str) -> Optional[Dict[str, Any]]:
    q = (query or "").strip().lower()
    if not q:
        return None
    windows = enum_visible_windows()
    for w in windows:
        if q in w["title"].lower() or q in w["process"].lower():
            return w
    return None


def focus_hwnd(hwnd: int) -> bool:
    try:
        if USER32.IsIconic(hwnd):
            USER32.ShowWindow(hwnd, SW_RESTORE)
        fg = USER32.GetForegroundWindow()
        cur_tid = KERNEL32.GetCurrentThreadId()
        fg_tid = USER32.GetWindowThreadProcessId(fg, None) if fg else 0
        if fg_tid and fg_tid != cur_tid:
            USER32.AttachThreadInput(cur_tid, fg_tid, True)
        # Brief Alt pulse unlocks Windows SetForegroundWindow restriction cleanly
        USER32.keybd_event(0x12, 0, 0, 0)
        USER32.keybd_event(0x12, 0, 2, 0)
        USER32.SetForegroundWindow(hwnd)
        USER32.BringWindowToTop(hwnd)
        if fg_tid and fg_tid != cur_tid:
            USER32.AttachThreadInput(cur_tid, fg_tid, False)
        return True
    except Exception:
        return False


def get_work_area() -> tuple[int, int, int, int]:
    rect = ctypes.wintypes.RECT()
    SPI_GETWORKAREA = 0x0030
    USER32.SystemParametersInfoW(SPI_GETWORKAREA, 0, ctypes.byref(rect), 0)
    return rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top


def press_safe_hotkey(combo: str) -> bool:
    norm = "+".join(part.strip().lower() for part in combo.split("+") if part.strip())
    keys = ALLOWED_HOTKEYS.get(norm)
    if not keys:
        raise HTTPException(status_code=400, detail=f"Hotkey '{combo}' is not in the safe allowlist.")
    if pyautogui is not None:
        pyautogui.hotkey(*keys)
        return True
    return False


def type_text_safely(text: str) -> bool:
    if not text:
        return False
    prev = get_clipboard_text()
    ok = set_clipboard_text(text)
    if ok and pyautogui is not None:
        time.sleep(0.05)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(0.08)
        if prev:
            set_clipboard_text(prev)
        return True
    if pyautogui is not None and text.isascii():
        pyautogui.write(text, interval=0.01)
        return True
    return False


def save_fullscreen_screenshot() -> str:
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    fname = f"jarvis_screen_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png"
    fpath = SCREENSHOT_DIR / fname
    with mss.mss() as sct:
        raw = sct.grab(sct.monitors[1])
        img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")
        img.save(str(fpath), format="PNG")
    return f"Saved full-resolution screenshot to Desktop\\Jarvis_Screenshots\\{fname}, Sir."


def handle_desktop_automate(params: Dict[str, Any]) -> str:
    act = str(params.get("action") or "").strip().lower()
    target = str(params.get("target") or params.get("app") or params.get("window") or "").strip()

    if act == "list_windows":
        wins = [w["title"] for w in enum_visible_windows()[:12]]
        return "Active desktop windows, Sir:\n- " + "\n- ".join(wins) if wins else "No visible windows found, Sir."

    if act in ("focus_window", "focus", "switch_to"):
        win = find_window_by_query(target)
        if not win:
            raise HTTPException(status_code=404, detail=f"No open window matching '{target}'.")
        focus_hwnd(win["hwnd"])
        return f"Focused '{win['title']}' on your laptop, Sir."

    if act in ("minimize_window", "minimize"):
        win = find_window_by_query(target) if target else None
        hwnd = win["hwnd"] if win else USER32.GetForegroundWindow()
        if not hwnd:
            raise HTTPException(status_code=404, detail=f"No open window matching '{target}'.")
        USER32.ShowWindow(hwnd, SW_MINIMIZE)
        return f"Minimized '{win['title'] if win else 'active window'}', Sir."

    if act in ("maximize_window", "maximize"):
        win = find_window_by_query(target) if target else None
        hwnd = win["hwnd"] if win else USER32.GetForegroundWindow()
        if not hwnd:
            raise HTTPException(status_code=404, detail=f"No open window matching '{target}'.")
        focus_hwnd(hwnd)
        USER32.ShowWindow(hwnd, SW_MAXIMIZE)
        return f"Maximized '{win['title'] if win else 'active window'}', Sir."

    if act in ("restore_window", "restore"):
        win = find_window_by_query(target)
        if not win:
            raise HTTPException(status_code=404, detail=f"No open window matching '{target}'.")
        USER32.ShowWindow(win["hwnd"], SW_RESTORE)
        focus_hwnd(win["hwnd"])
        return f"Restored '{win['title']}', Sir."

    if act in ("close_window", "close"):
        win = find_window_by_query(target)
        if not win:
            raise HTTPException(status_code=404, detail=f"No open window matching '{target}'.")
        USER32.PostMessageW(win["hwnd"], WM_CLOSE, 0, 0)
        return f"Closed '{win['title']}', Sir."

    if act in ("snap_left", "snap_right"):
        hwnd = find_window_by_query(target)["hwnd"] if target and find_window_by_query(target) else USER32.GetForegroundWindow()
        if not hwnd:
            raise HTTPException(status_code=404, detail="No active window to snap.")
        focus_hwnd(hwnd)
        USER32.ShowWindow(hwnd, SW_RESTORE)
        wl, wt, ww, wh = get_work_area()
        half_w = ww // 2
        x = wl if act == "snap_left" else wl + half_w
        USER32.MoveWindow(hwnd, x, wt, half_w, wh, True)
        return f"Snapped window to the {'left' if act == 'snap_left' else 'right'} half of your screen, Sir."

    if act == "type_text":
        txt = str(params.get("text") or "")
        if target:
            win = find_window_by_query(target)
            if win:
                focus_hwnd(win["hwnd"])
                time.sleep(0.15)
        ok = type_text_safely(txt)
        return "Typed text on your laptop, Sir." if ok else "Could not type text (pyautogui unavailable)."

    if act == "press_hotkey":
        combo = str(params.get("hotkey") or params.get("combo") or "").strip()
        if target:
            win = find_window_by_query(target)
            if win:
                focus_hwnd(win["hwnd"])
                time.sleep(0.12)
        ok = press_safe_hotkey(combo)
        return f"Executed hotkey {combo}, Sir." if ok else "Hotkey execution requires pyautogui."

    if act in ("screenshot_save", "screenshot"):
        return save_fullscreen_screenshot()

    raise HTTPException(status_code=400, detail=f"Unsupported desktop automation action: {act}")
