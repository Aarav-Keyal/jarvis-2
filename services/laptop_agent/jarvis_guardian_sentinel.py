"""J.A.R.V.I.S. 2.0 (Mark V.1) — Twin Guardian Sentinel (Backup Watchdog & Cloud Kill-Switch)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import psutil
import requests

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "guardian_state.json"
STATE_TMP_FILE = BASE_DIR / "guardian_state.json.tmp"
CLOUD_CONFIG_FILE = BASE_DIR / "guardian_cloud_config.json"
WATCHDOG_SCRIPT = BASE_DIR / "jarvis_watchdog.py"
CREATE_NO_WINDOW = 0x08000000


def _read_state() -> dict:
    if not STATE_FILE.exists():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _write_state_atomic(st: dict) -> None:
    STATE_TMP_FILE.write_text(json.dumps(st, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(STATE_TMP_FILE, STATE_FILE)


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


def _launch_watchdog() -> None:
    if not WATCHDOG_SCRIPT.exists():
        return
    try:
        subprocess.Popen(
            [_pythonw_exe(), str(WATCHDOG_SCRIPT)],
            cwd=str(BASE_DIR),
            creationflags=CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def _backup_cloud_kill_check(st: dict) -> bool:
    """Poll n8n Dashboard directly as backup in case laptop_agent died when APK hit STOP."""
    if not CLOUD_CONFIG_FILE.exists():
        return False
    try:
        cfg = json.loads(CLOUD_CONFIG_FILE.read_text(encoding="utf-8"))
        url = str(cfg.get("dashboard_url") or "").strip()
        tok = str(cfg.get("app_token") or "").strip()
        if not url or not tok:
            return False
        resp = requests.post(
            url,
            headers={"Content-Type": "application/json", "X-Jarvis-Token": tok},
            json={"action": "get"},
            timeout=6.0,
        )
        if resp.status_code != 200:
            return False
        notes = resp.json().get("notes") or []
    except Exception:
        return False

    last_ts = float(st.get("last_cloud_command_ts", 0))
    for n in notes:
        if not isinstance(n, dict) or n.get("title") != "__JARVIS_GUARDIAN_CONTROL__":
            continue
        try:
            payload = json.loads(str(n.get("content") or "{}"))
            ts = float(payload.get("ts") or 0)
            src = str(payload.get("source") or "")
            act = str(payload.get("action") or "").upper()
            if src == "android_apk" and ts > last_ts and act == "EMERGENCY_STOP":
                st["enabled"] = False
                st["always_on_lock"] = False
                st["override_mode"] = "STOPPED"
                st["watchdog_stop_requested"] = True
                st["shutdown_all_requested"] = True
                st["last_cloud_command_ts"] = ts
                _write_state_atomic(st)
                return True
        except Exception:
            continue
    return False


def main() -> int:
    last_cloud_check = 0.0

    while True:
        st = _read_state()
        if st.get("watchdog_stop_requested") or st.get("shutdown_all_requested"):
            return 0

        now = time.time()
        if now - last_cloud_check >= 12.0:
            last_cloud_check = now
            if _backup_cloud_kill_check(st):
                return 0

        if not _is_script_running("jarvis_watchdog.py"):
            _launch_watchdog()

        time.sleep(3.0)


if __name__ == "__main__":
    raise SystemExit(main())
