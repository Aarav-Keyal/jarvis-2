"""J.A.R.V.I.S. 2.0 (Mark V.1) — Primary Always-On Watchdog (Supervises Agent, Sentinel & HUD)."""

from __future__ import annotations

import ctypes
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import List

import psutil
import requests

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "guardian_state.json"
AGENT_SCRIPT = BASE_DIR / "jarvis_laptop_agent.py"
SENTINEL_SCRIPT = BASE_DIR / "jarvis_guardian_sentinel.py"
AGENT_URL = "http://127.0.0.1:8000"
CREATE_NO_WINDOW = 0x08000000

USER32 = ctypes.windll.user32
EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)


def _read_state() -> dict:
    if not STATE_FILE.exists():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _pythonw_exe() -> str:
    pyw = Path(sys.executable).with_name("pythonw.exe")
    return str(pyw) if pyw.exists() else sys.executable


def _is_script_running(script_name: str) -> bool:
    target = script_name.lower()
    try:
        for proc in psutil.process_iter(["cmdline"]):
            cmd = " ".join(proc.info.get("cmdline") or []).lower()
            if target in cmd:
                return True
    except Exception:
        pass
    return False


def _launch_hidden(script: Path) -> None:
    if not script.exists():
        return
    try:
        subprocess.Popen(
            [_pythonw_exe(), str(script)],
            cwd=str(BASE_DIR),
            creationflags=CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def _find_visible_titles() -> List[str]:
    titles: List[str] = []

    def _cb(hwnd: int, _lparam: int) -> bool:
        if USER32.IsWindowVisible(hwnd):
            n = USER32.GetWindowTextLengthW(hwnd)
            if n > 0:
                buf = ctypes.create_unicode_buffer(n + 1)
                USER32.GetWindowTextW(hwnd, buf, n + 1)
                if buf.value:
                    titles.append(buf.value)
        return True

    try:
        USER32.EnumWindows(EnumWindowsProc(_cb), 0)
    except Exception:
        pass
    return titles


def _hud_window_open() -> bool:
    for t in _find_visible_titles():
        if "j.a.r.v.i.s. 2.0" in t.lower():
            return True
    return False


def _open_hud_app_window() -> None:
    candidates = [
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(os.environ.get("LOCALAPPDATA", "")) / r"Google\Chrome\Application\chrome.exe",
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
    ]
    for exe in candidates:
        if exe.is_file():
            try:
                subprocess.Popen(
                    [str(exe), f"--app={AGENT_URL}", "--window-size=1360,860"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
            except Exception:
                continue


def _agent_healthy() -> bool:
    try:
        r = requests.get(f"{AGENT_URL}/api/health", timeout=1.5)
        return r.status_code == 200
    except Exception:
        return False


def main() -> int:
    consecutive_agent_misses = 0
    last_hud_launch_ts = 0.0
    last_hud_seen_ts = time.time()

    while True:
        st = _read_state()
        if st.get("watchdog_stop_requested") or st.get("shutdown_all_requested"):
            return 0

        # 1. Supervise jarvis_laptop_agent.py on port 8000
        healthy = _agent_healthy()
        if healthy:
            consecutive_agent_misses = 0
        else:
            consecutive_agent_misses += 1
            if consecutive_agent_misses >= 2:
                if not _is_script_running("jarvis_laptop_agent.py"):
                    _launch_hidden(AGENT_SCRIPT)
                consecutive_agent_misses = 0

        # 2. Supervise twin sentinel process
        if not _is_script_running("jarvis_guardian_sentinel.py"):
            _launch_hidden(SENTINEL_SCRIPT)

        # 3. Always-On HUD window protection (reopen if closed while locked)
        always_on = bool(st.get("always_on_lock", True))
        override_mode = str(st.get("override_mode", "ACTIVE")).upper()
        if always_on and override_mode == "ACTIVE" and healthy:
            now = time.time()
            if _hud_window_open():
                last_hud_seen_ts = now
            else:
                if (now - last_hud_seen_ts >= 3.0) and (now - last_hud_launch_ts >= 6.0):
                    _open_hud_app_window()
                    last_hud_launch_ts = now

        time.sleep(2.5)


if __name__ == "__main__":
    raise SystemExit(main())
