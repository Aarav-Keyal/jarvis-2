"""J.A.R.V.I.S. 2.0 (Mark V.1) — Twin Guardian Sentinel (Backup Watchdog & Cloud Kill-Switch)."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import threading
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


def _get_ntfy_topic() -> str:
    raw = os.getenv("GUARDIAN_NTFY_TOPIC", "").strip()
    if not raw and CLOUD_CONFIG_FILE.exists():
        try:
            cfg = json.loads(CLOUD_CONFIG_FILE.read_text(encoding="utf-8"))
            raw = str(cfg.get("ntfy_topic") or "").strip()
        except Exception:
            raw = ""
    return re.sub(r"[^a-zA-Z0-9_-]", "", raw)


def _ntfy_backup_sse_worker(stop_evt: threading.Event) -> None:
    """Optional zero-quota ntfy.sh SSE listener if topic is set; zero requests otherwise."""
    while not stop_evt.is_set():
        topic = _get_ntfy_topic()
        if not topic:
            stop_evt.wait(30.0)
            continue
        try:
            with requests.get(
                f"https://ntfy.sh/{topic}/sse",
                headers={"Accept": "text/event-stream"},
                stream=True,
                timeout=(10.0, 75.0),
            ) as resp:
                if resp.status_code != 200:
                    stop_evt.wait(5.0)
                    continue
                for raw_line in resp.iter_lines(decode_unicode=True):
                    if stop_evt.is_set() or _get_ntfy_topic() != topic:
                        break
                    if not raw_line or not raw_line.startswith("data:"):
                        continue
                    data_str = raw_line[5:].strip()
                    if not data_str or data_str.startswith(":"):
                        continue
                    try:
                        evt = json.loads(data_str)
                        if evt.get("event") != "message":
                            continue
                        payload = json.loads(str(evt.get("message") or "{}"))
                    except Exception:
                        continue
                    if payload.get("source") != "android_apk":
                        continue
                    action = str(payload.get("action") or "").upper()
                    ts = float(payload.get("ts") or 0)
                    st = _read_state()
                    if ts <= float(st.get("last_cloud_command_ts", 0)):
                        continue
                    if action == "EMERGENCY_STOP":
                        st["last_cloud_command_ts"] = ts
                        st["enabled"] = False
                        st["always_on_lock"] = False
                        st["override_mode"] = "STOPPED"
                        st["paused_until_ts"] = 0
                        st["watchdog_stop_requested"] = True
                        st["shutdown_all_requested"] = True
                        _write_state_atomic(st)
                        stop_evt.set()
                        return
        except Exception:
            stop_evt.wait(5.0)


def main() -> int:
    stop_evt = threading.Event()
    if _get_ntfy_topic():
        threading.Thread(
            target=_ntfy_backup_sse_worker,
            args=(stop_evt,),
            daemon=True,
            name="jarvis-sentinel-ntfy-sse",
        ).start()

    while True:
        st = _read_state()
        if st.get("watchdog_stop_requested") or st.get("shutdown_all_requested"):
            stop_evt.set()
            return 0

        if not _is_script_running("jarvis_watchdog.py"):
            _launch_watchdog()

        time.sleep(3.0)


if __name__ == "__main__":
    raise SystemExit(main())
