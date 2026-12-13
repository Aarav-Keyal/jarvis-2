"""J.A.R.V.I.S. 2.0 (Mark V.1) — Unclosable Focus Guardian & Best-Friend Mentor Engine."""

from __future__ import annotations

import copy
import ctypes
from ctypes import wintypes
import json
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import psutil
import requests

from study_engine import get_next_upcoming_exam
from syllabus_watcher import run_silent_syllabus_check

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "guardian_state.json"
STATE_TMP_FILE = BASE_DIR / "guardian_state.json.tmp"
CLOUD_CONFIG_FILE = BASE_DIR / "guardian_cloud_config.json"
CLOUD_CONFIG_TMP_FILE = BASE_DIR / "guardian_cloud_config.json.tmp"
IST = timezone(timedelta(hours=5, minutes=30))

USER32 = ctypes.windll.user32

IS_BROWSER_PROCS = {
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "firefox.exe",
    "opera.exe",
    "vivaldi.exe",
    "arc.exe",
}

YT_STUDY_KEYWORDS = (
    "pw",
    "physics wallah",
    "class 8",
    "class 9",
    "ncert",
    "cbse",
    "olympiad",
    "imo",
    "iom",
    "ios",
    "math",
    "mathematics",
    "algebra",
    "geometry",
    "mensuration",
    "exponent",
    "percentage",
    "proportion",
    "science",
    "physics",
    "chemistry",
    "biology",
    "social science",
    "sst",
    "history",
    "geography",
    "colonial era",
    "world geography",
    "hindi",
    "vyakaran",
    "french",
    "lecon",
    "english grammar",
    "one shot",
    "oneshot",
    "lecture",
    "revision",
    "chapter",
    "exam",
    "syllabus",
    "python",
    "javascript",
    "typescript",
    "react",
    "n8n",
    "fastapi",
    "html",
    "css",
    "coding",
    "programming",
    "tutorial",
    "course",
    "khan academy",
    "3blue1brown",
    "chess opening",
    "study with me",
    "pomodoro",
    "jarvis",
)

STUDY_WORK_PROCS = {
    "code.exe",
    "pycharm64.exe",
    "windowsterminal.exe",
    "powershell.exe",
    "pwsh.exe",
    "cmd.exe",
    "python.exe",
    "shapr3d.exe",
    "anki.exe",
    "obsidian.exe",
    "notion.exe",
    "pdfgear.exe",
    "acrord32.exe",
    "acrobat.exe",
}

WORK_ONLY_PROCS = {
    "code.exe",
    "pycharm64.exe",
    "windowsterminal.exe",
    "powershell.exe",
    "pwsh.exe",
    "cmd.exe",
    "python.exe",
    "shapr3d.exe",
}

WORK_ONLY_TITLE_HINTS = (
    "visual studio code",
    "antigravity",
    "github",
    "n8n",
    "terminal",
    "powershell",
    "shapr3d",
    "jarvis 2.0",
)

STUDY_WORK_TITLE_KEYWORDS = (
    "pw.live",
    "physics wallah",
    "visual studio code",
    "antigravity",
    "wolfram",
    "notebooklm",
    "chatgpt",
    "gemini",
    "github",
    "docs.google",
    "google docs",
    "slides",
    "khan academy",
    "duolingo",
    "leetcode",
    "gfg",
    "geeksforgeeks",
    "coursera",
    "jarvis 2.0",
    "study",
    "exam",
    "syllabus",
    "ncert",
    "class 8",
)


def _ist_today_str() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def _new_today_block(date_str: str) -> Dict[str, Any]:
    return {
        "date": date_str,
        "study_seconds": 0,
        "work_seconds": 0,
        "yt_study_seconds": 0,
        "yt_entertainment_seconds": 0,
        "yt_shorts_seconds": 0,
        "continuous_focus_seconds": 0,
        "break_seconds": 0,
        "blocked_attempts": 0,
        "subjects_completed": [],
        "last_block_reason": "",
        "last_block_ts": 0,
    }


def _default_state() -> Dict[str, Any]:
    today = _ist_today_str()
    return {
        "schema_version": 1,
        "enabled": True,
        "always_on_lock": True,
        "override_mode": "ACTIVE",
        "paused_until_ts": 0,
        "bonus_yt_minutes_today": 0,
        "study_sprint_until_ts": 0,
        "watchdog_stop_requested": False,
        "shutdown_all_requested": False,
        "last_cloud_command_ts": 0,
        "execution_counter": 0,
        "last_silent_syllabus_check_ts": 0,
        "today": _new_today_block(today),
        "history": [],
    }


def classify_window(title: str, process_name: str) -> str:
    """
    Classify the active foreground window into:
    YT_SHORTS | YT_STUDY | YT_ENTERTAINMENT | STUDY_WORK | OTHER
    """
    t = (title or "").lower().strip()
    p = (process_name or "").lower().strip()

    is_youtube = ("youtube" in t) or ("youtu.be" in t)
    if is_youtube:
        if ("shorts" in t) or ("#shorts" in t) or ("/shorts/" in t):
            return "YT_SHORTS"
        if any(kw in t for kw in YT_STUDY_KEYWORDS):
            return "YT_STUDY"
        return "YT_ENTERTAINMENT"

    if p in STUDY_WORK_PROCS or any(kw in t for kw in STUDY_WORK_TITLE_KEYWORDS):
        return "STUDY_WORK"

    return "OTHER"


def _is_coding_work(title: str, process_name: str) -> bool:
    t = (title or "").lower()
    p = (process_name or "").lower()
    if p in WORK_ONLY_PROCS:
        return True
    return any(h in t for h in WORK_ONLY_TITLE_HINTS)


def _get_foreground_window_info() -> Tuple[str, str]:
    try:
        hwnd = USER32.GetForegroundWindow()
        if not hwnd:
            return "", ""
        length = USER32.GetWindowTextLengthW(hwnd)
        buf = ctypes.create_unicode_buffer(max(1, length + 1))
        USER32.GetWindowTextW(hwnd, buf, len(buf))
        title = buf.value or ""

        pid = wintypes.DWORD(0)
        USER32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        proc_name = ""
        if pid.value:
            try:
                proc_name = psutil.Process(pid.value).name()
            except Exception:
                proc_name = ""
        return title, proc_name
    except Exception:
        return "", ""


def _send_ctrl_w() -> None:
    """Send Ctrl+W to close ONLY the active browser YouTube/Shorts tab cleanly."""
    vk_ctrl = 0x11
    vk_w = 0x57
    keyeventf_keyup = 0x0002
    USER32.keybd_event(vk_ctrl, 0, 0, 0)
    USER32.keybd_event(vk_w, 0, 0, 0)
    time.sleep(0.03)
    USER32.keybd_event(vk_w, 0, keyeventf_keyup, 0)
    USER32.keybd_event(vk_ctrl, 0, keyeventf_keyup, 0)


class FocusGuardianEngine:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._state: Dict[str, Any] = self._load_state_from_disk()
        self._running = False
        self._last_save_ts = time.time()
        self._last_cut_ts = 0.0
        self._other_idle_acc = 0.0
        self._watchdog_alive = False
        self._watchdog_check_ts = 0.0
        self._shutdown_cb: Optional[Callable[[], None]] = None

    def set_shutdown_callback(self, cb: Callable[[], None]) -> None:
        self._shutdown_cb = cb

    def _load_state_from_disk(self) -> Dict[str, Any]:
        if not STATE_FILE.exists():
            st = _default_state()
            self._write_state_atomic(st)
            return st
        try:
            loaded = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            base = _default_state()
            for k, v in base.items():
                if k not in loaded:
                    loaded[k] = v
            if not isinstance(loaded.get("today"), dict):
                loaded["today"] = _new_today_block(_ist_today_str())
            else:
                tb = _new_today_block(str(loaded["today"].get("date") or _ist_today_str()))
                for k, v in tb.items():
                    loaded["today"].setdefault(k, v)
            if not isinstance(loaded.get("history"), list):
                loaded["history"] = []
            return loaded
        except Exception:
            st = _default_state()
            self._write_state_atomic(st)
            return st

    def reload_from_disk(self) -> Dict[str, Any]:
        with self._lock:
            self._state = self._load_state_from_disk()
            self._rollover_if_needed_locked()
            return copy.deepcopy(self._state)

    def _write_state_atomic(self, state_dict: Dict[str, Any]) -> None:
        STATE_TMP_FILE.write_text(
            json.dumps(state_dict, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        os.replace(STATE_TMP_FILE, STATE_FILE)

    def save_now(self) -> None:
        with self._lock:
            self._write_state_atomic(self._state)
            self._last_save_ts = time.time()

    def _rollover_if_needed_locked(self) -> bool:
        today_str = _ist_today_str()
        cur_today = self._state.get("today") or {}
        if cur_today.get("date") == today_str:
            return False

        archive = {
            "date": cur_today.get("date", ""),
            "study_seconds": int(cur_today.get("study_seconds", 0)),
            "work_seconds": int(cur_today.get("work_seconds", 0)),
            "yt_study_seconds": int(cur_today.get("yt_study_seconds", 0)),
            "yt_entertainment_seconds": int(cur_today.get("yt_entertainment_seconds", 0)),
            "yt_shorts_seconds": int(cur_today.get("yt_shorts_seconds", 0)),
            "subjects_completed": list(cur_today.get("subjects_completed") or []),
        }
        hist = [h for h in (self._state.get("history") or []) if h.get("date") != archive["date"]]
        if archive["date"]:
            hist.append(archive)
        self._state["history"] = hist[-14:]
        self._state["today"] = _new_today_block(today_str)
        self._state["bonus_yt_minutes_today"] = 0
        self._other_idle_acc = 0.0
        self._write_state_atomic(self._state)
        self._last_save_ts = time.time()
        return True

    def _hard_work_seconds(self, rec: Dict[str, Any]) -> int:
        return (
            int(rec.get("study_seconds", 0))
            + int(rec.get("work_seconds", 0))
            + int(rec.get("yt_study_seconds", 0))
        )

    def is_merit_reward_unlocked(self) -> Dict[str, Any]:
        with self._lock:
            self._rollover_if_needed_locked()
            hist = list(self._state.get("history") or [])
            last_3 = hist[-3:]
            qual_last_3 = sum(1 for d in last_3 if self._hard_work_seconds(d) >= 7200)

            today_qual = self._hard_work_seconds(self._state["today"]) >= 7200
            prev_qual = bool(hist and self._hard_work_seconds(hist[-1]) >= 7200)
            consecutive = 0
            for d in reversed(hist):
                if self._hard_work_seconds(d) >= 7200:
                    consecutive += 1
                else:
                    break
            if today_qual:
                consecutive += 1

            unlocked = (qual_last_3 >= 2) or (today_qual and prev_qual)
            streak_days = max(qual_last_3, consecutive)
            bonus = int(self._state.get("bonus_yt_minutes_today", 0))
            in_sprint = time.time() < float(self._state.get("study_sprint_until_ts", 0))

            yt_limit_mins = (210 if unlocked else 120) + bonus
            shorts_limit_mins = 0 if in_sprint else (40 if unlocked else 20)

            return {
                "reward_unlocked": unlocked,
                "streak_days": streak_days,
                "qualifying_recent_days": qual_last_3,
                "yt_limit_minutes": yt_limit_mins,
                "shorts_limit_minutes": shorts_limit_mins,
                "in_study_sprint": in_sprint,
            }

    def should_rest_now(self) -> Dict[str, Any]:
        with self._lock:
            self._rollover_if_needed_locked()
            today = self._state["today"]
            cont = int(today.get("continuous_focus_seconds", 0))
            total = self._hard_work_seconds(today)
            done_subj = list(today.get("subjects_completed") or [])

            if cont >= 7200:
                return {
                    "should_rest": True,
                    "reason": f"You've been locked in continuously for {cont // 60} minutes without a break.",
                }
            if total >= 10800:
                return {
                    "should_rest": True,
                    "reason": f"You've logged {total // 60} minutes (3+ hrs) of deep study/work today.",
                }
            if len(done_subj) >= 3:
                return {
                    "should_rest": True,
                    "reason": f"You already finished {len(done_subj)} subjects today ({', '.join(done_subj)}).",
                }
            return {"should_rest": False, "reason": ""}

    def _refresh_pause_expiry_locked(self) -> None:
        if self._state.get("override_mode") == "PAUSED":
            until = float(self._state.get("paused_until_ts", 0))
            if until > 0 and time.time() >= until:
                self._state["override_mode"] = "ACTIVE"
                self._state["paused_until_ts"] = 0
                self._write_state_atomic(self._state)

    def is_entertainment_yt_locked(self) -> bool:
        with self._lock:
            self._rollover_if_needed_locked()
            self._refresh_pause_expiry_locked()
            if not self._state.get("enabled", True):
                return False
            mode = self._state.get("override_mode", "ACTIVE")
            if mode == "STOPPED" or mode == "PAUSED":
                return False

            now = time.time()
            if now < float(self._state.get("study_sprint_until_ts", 0)):
                return True

            merit = self.is_merit_reward_unlocked()
            used_sec = int(self._state["today"].get("yt_entertainment_seconds", 0))
            return used_sec >= merit["yt_limit_minutes"] * 60

    def is_shorts_locked(self) -> bool:
        with self._lock:
            self._rollover_if_needed_locked()
            self._refresh_pause_expiry_locked()
            if not self._state.get("enabled", True):
                return False
            mode = self._state.get("override_mode", "ACTIVE")
            if mode == "STOPPED" or mode == "PAUSED":
                return False

            merit = self.is_merit_reward_unlocked()
            used_sec = int(self._state["today"].get("yt_shorts_seconds", 0))
            return used_sec >= merit["shorts_limit_minutes"] * 60

    def get_mentor_guidance(self) -> Dict[str, Any]:
        status = self.get_status()
        nxt = get_next_upcoming_exam() or {}
        subj_name = nxt.get("name") or "Social Science"
        date_str = str(nxt.get("date") or "2026-12-22")
        chapters = nxt.get("chapters") or []
        ch_first = chapters[0].get("title") if chapters else "The Colonial Era in India"

        yt_used = status["yt_entertainment_minutes"]
        yt_lim = status["yt_limit_minutes"]
        shorts_used = status["yt_shorts_minutes"]
        shorts_lim = status["shorts_limit_minutes"]
        study_min = status["study_minutes"]
        work_min = status["work_minutes"]
        yt_study_min = status["yt_study_minutes"]
        total_focus = study_min + work_min + yt_study_min

        if status["should_rest"]:
            advice = (
                f"Take a real 20–30 minute break right now, Aarav. {status['rest_reason']} "
                f"Step away from screens, grab water, and come back fresh."
            )
            action_tag = "REST"
        elif status["yt_locked"] or status["shorts_locked"]:
            advice = (
                f"You've already watched {yt_used}m of entertainment YouTube (limit {yt_lim}m) and {shorts_used}m Shorts today, "
                f"and your {subj_name} exam is on {date_str}. Let's knock out 25 mins of {ch_first} or take a real screen-free break."
            )
            action_tag = "STUDY"
        elif status["reward_unlocked"]:
            rem = max(0, yt_lim - yt_used)
            advice = (
                f"Respect—{status['streak_days']}-day hard-work streak unlocked your expanded {yt_lim}m YouTube reward ({rem}m left today)! "
                f"Balance it with a quick {subj_name} ({ch_first}) sprint before Dec 22."
            )
            action_tag = "REWARD"
        else:
            rem = max(0, yt_lim - yt_used)
            next_move = (
                f"Start with 25 minutes on {subj_name} ({ch_first}) for {date_str}"
                if study_min < 60
                else "Keep pushing project work or quiz yourself for 20 minutes"
            )
            advice = (
                f"Today: {total_focus}m focus ({study_min}m study, {work_min}m project work, {yt_study_min}m study YT) "
                f"and {rem}m entertainment YT budget left ({shorts_used}/{shorts_lim}m Shorts). Best move next: {next_move}."
            )
            action_tag = "STUDY"

        return {
            **status,
            "recommended_action": action_tag,
            "mentor_advice": advice,
            "next_exam_subject": subj_name,
            "next_exam_date": date_str,
            "next_exam_chapter": ch_first,
        }

    def get_status(self) -> Dict[str, Any]:
        with self._lock:
            self._rollover_if_needed_locked()
            self._refresh_pause_expiry_locked()
            t = self._state["today"]
            merit = self.is_merit_reward_unlocked()
            rest = self.should_rest_now()
            yt_locked = self.is_entertainment_yt_locked()
            shorts_locked = self.is_shorts_locked()

            study_m = round(int(t.get("study_seconds", 0)) / 60)
            work_m = round(int(t.get("work_seconds", 0)) / 60)
            yt_study_m = round(int(t.get("yt_study_seconds", 0)) / 60)
            yt_ent_m = round(int(t.get("yt_entertainment_seconds", 0)) / 60)
            yt_shorts_m = round(int(t.get("yt_shorts_seconds", 0)) / 60)

            return {
                "ok": True,
                "enabled": bool(self._state.get("enabled", True)),
                "always_on_lock": bool(self._state.get("always_on_lock", True)),
                "override_mode": self._state.get("override_mode", "ACTIVE"),
                "paused_until_ts": self._state.get("paused_until_ts", 0),
                "bonus_yt_minutes_today": int(self._state.get("bonus_yt_minutes_today", 0)),
                "study_minutes": study_m,
                "work_minutes": work_m,
                "yt_study_minutes": yt_study_m,
                "yt_entertainment_minutes": yt_ent_m,
                "yt_shorts_minutes": yt_shorts_m,
                "continuous_focus_minutes": round(int(t.get("continuous_focus_seconds", 0)) / 60),
                "break_minutes": round(int(t.get("break_seconds", 0)) / 60),
                "blocked_attempts": int(t.get("blocked_attempts", 0)),
                "subjects_completed": list(t.get("subjects_completed") or []),
                "last_block_reason": t.get("last_block_reason", ""),
                "yt_limit_minutes": merit["yt_limit_minutes"],
                "shorts_limit_minutes": merit["shorts_limit_minutes"],
                "reward_unlocked": merit["reward_unlocked"],
                "streak_days": merit["streak_days"],
                "in_study_sprint": merit["in_study_sprint"],
                "yt_locked": yt_locked,
                "shorts_locked": shorts_locked,
                "should_rest": rest["should_rest"],
                "rest_reason": rest["reason"],
                "execution_counter": int(self._state.get("execution_counter", 0)),
                "watchdog_alive": self._watchdog_alive,
                "cloud_relay_configured": bool(self._get_ntfy_topic()),
                "watchdog_stop_requested": bool(self._state.get("watchdog_stop_requested", False)),
                "shutdown_all_requested": bool(self._state.get("shutdown_all_requested", False)),
            }

    def _is_process_running(self, script_name: str) -> bool:
        try:
            for proc in psutil.process_iter(["cmdline"]):
                cmd = " ".join(proc.info.get("cmdline") or []).lower()
                if script_name.lower() in cmd:
                    return True
        except Exception:
            pass
        return False

    def start_study_sprint(self, minutes: int = 25) -> None:
        with self._lock:
            self._state["study_sprint_until_ts"] = time.time() + max(1, minutes) * 60
            self.save_now()

    def mark_subject_completed(self, subject: str) -> Dict[str, Any]:
        clean = (subject or "").strip().title()
        if not clean:
            return self.get_mentor_guidance()
        with self._lock:
            self._rollover_if_needed_locked()
            done = list(self._state["today"].get("subjects_completed") or [])
            if not any(s.lower() == clean.lower() for s in done):
                done.append(clean)
                self._state["today"]["subjects_completed"] = done
                self.save_now()
        return self.get_mentor_guidance()

    def _sanitize_ntfy_topic(self, raw: str) -> str:
        return re.sub(r"[^a-zA-Z0-9_-]", "", (raw or "").strip())

    def _get_ntfy_topic(self) -> str:
        env_topic = self._sanitize_ntfy_topic(os.getenv("GUARDIAN_NTFY_TOPIC", ""))
        if env_topic:
            return env_topic
        if not CLOUD_CONFIG_FILE.exists():
            return ""
        try:
            cfg = json.loads(CLOUD_CONFIG_FILE.read_text(encoding="utf-8"))
            return self._sanitize_ntfy_topic(str(cfg.get("ntfy_topic") or ""))
        except Exception:
            return ""

    def configure_cloud(
        self,
        ntfy_topic: str = "",
        dashboard_url: str = "",
        app_token: str = "",
    ) -> Dict[str, Any]:
        """Configure optional zero-quota ntfy.sh SSE remote topic (never polls n8n)."""
        _ = (dashboard_url, app_token)  # Explicitly unused: zero n8n polling allowed
        clean_topic = self._sanitize_ntfy_topic(ntfy_topic)
        payload = {
            "ntfy_topic": clean_topic,
            "updated_at": time.time(),
        }
        CLOUD_CONFIG_TMP_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(CLOUD_CONFIG_TMP_FILE, CLOUD_CONFIG_FILE)
        return {
            "ok": True,
            "cloud_relay_configured": bool(self._get_ntfy_topic()),
            "ntfy_topic_configured": bool(clean_topic),
        }

    def record_execution(self, force_watcher: bool = False) -> int:
        should_spawn = False
        now = time.time()
        with self._lock:
            self._rollover_if_needed_locked()
            cnt = int(self._state.get("execution_counter", 0)) + 1
            self._state["execution_counter"] = cnt
            last_chk = float(self._state.get("last_silent_syllabus_check_ts", 0))
            if (cnt % 11 == 0 and (now - last_chk >= 21600 or force_watcher)) or force_watcher:
                self._state["last_silent_syllabus_check_ts"] = now
                should_spawn = True
            self._write_state_atomic(self._state)

        if should_spawn:
            threading.Thread(
                target=run_silent_syllabus_check,
                daemon=True,
                name="jarvis-silent-syllabus-watcher",
            ).start()
        return cnt

    def clear_stop_flags_on_boot(self) -> None:
        with self._lock:
            self._state["watchdog_stop_requested"] = False
            self._state["shutdown_all_requested"] = False
            self.save_now()

    def _spawn_watchdog(self) -> None:
        if self._is_process_running("jarvis_watchdog.py"):
            return
        wd_script = BASE_DIR / "jarvis_watchdog.py"
        if not wd_script.exists():
            return
        pyw = Path(sys.executable).with_name("pythonw.exe")
        exe = str(pyw) if pyw.exists() else sys.executable
        flags = 0x08000000  # CREATE_NO_WINDOW
        try:
            subprocess.Popen(
                [exe, str(wd_script)],
                cwd=str(BASE_DIR),
                creationflags=flags,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception:
            pass

    def apply_override(
        self,
        action: str,
        source: str,
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        if source != "android_apk":
            raise PermissionError("Guardian overrides are restricted to the Android APK remote.")

        act = (action or "").strip().upper()
        with self._lock:
            self._rollover_if_needed_locked()
            now = time.time()

            if act == "EMERGENCY_STOP":
                self._state["enabled"] = False
                self._state["always_on_lock"] = False
                self._state["override_mode"] = "STOPPED"
                self._state["paused_until_ts"] = 0
                self._state["watchdog_stop_requested"] = True
                self._state["shutdown_all_requested"] = True
                self.save_now()
                if not dry_run and self._shutdown_cb:
                    threading.Timer(1.5, self._shutdown_cb).start()
                return {
                    "ok": True,
                    "action": act,
                    "dry_run": dry_run,
                    "status": self.get_status(),
                }

            if act == "PAUSE_30M":
                self._state["override_mode"] = "PAUSED"
                self._state["paused_until_ts"] = now + 1800
                self.save_now()
                return {"ok": True, "action": act, "status": self.get_status()}

            if act == "BONUS_30M":
                self._state["bonus_yt_minutes_today"] = (
                    int(self._state.get("bonus_yt_minutes_today", 0)) + 30
                )
                self.save_now()
                return {"ok": True, "action": act, "status": self.get_status()}

            if act == "RESUME":
                self._state["enabled"] = True
                self._state["always_on_lock"] = True
                self._state["override_mode"] = "ACTIVE"
                self._state["paused_until_ts"] = 0
                self._state["watchdog_stop_requested"] = False
                self._state["shutdown_all_requested"] = False
                self.save_now()
                if not dry_run:
                    self._spawn_watchdog()
                return {"ok": True, "action": act, "status": self.get_status()}

        raise ValueError(f"Unknown Guardian override action: {action}")

    def apply_remote_control_payload(
        self,
        payload: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        """Validate and idempotently execute an Android APK remote control JSON payload."""
        if not isinstance(payload, dict):
            return {"ok": False, "ignored": True, "reason": "Malformed JSON"}

        action = str(payload.get("action") or "").strip().upper()
        ts = float(payload.get("ts") or 0)
        source = str(payload.get("source") or "").strip()

        if source != "android_apk":
            return {"ok": False, "ignored": True, "reason": "Source is not android_apk"}

        with self._lock:
            last_ts = float(self._state.get("last_cloud_command_ts", 0))
            if ts <= last_ts:
                return {"ok": True, "ignored": True, "reason": "Already applied"}
            self._state["last_cloud_command_ts"] = ts
            self.save_now()

        res = self.apply_override(action=action, source=source, dry_run=dry_run)
        return {**res, "ignored": False, "ts": ts}

    def apply_cloud_control_record(
        self,
        note_record: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        """Parse and idempotently execute a local __JARVIS_GUARDIAN_CONTROL__ payload."""
        if not isinstance(note_record, dict) or note_record.get("title") != "__JARVIS_GUARDIAN_CONTROL__":
            return {"ok": False, "ignored": True, "reason": "Not a control record"}

        try:
            payload = json.loads(str(note_record.get("content") or "{}"))
        except Exception:
            return {"ok": False, "ignored": True, "reason": "Malformed JSON"}

        return self.apply_remote_control_payload(payload, dry_run=dry_run)

    def _ntfy_sse_loop(self) -> None:
        """Zero-quota optional ntfy.sh SSE listener (disabled by default unless topic is set)."""
        while self._running:
            topic = self._get_ntfy_topic()
            if not topic:
                # Disabled by default — ZERO outbound network requests!
                for _ in range(15):
                    if not self._running:
                        return
                    time.sleep(2.0)
                continue

            sse_url = f"https://ntfy.sh/{topic}/sse"
            try:
                with requests.get(
                    sse_url,
                    headers={"Accept": "text/event-stream"},
                    stream=True,
                    timeout=(10.0, 75.0),
                ) as resp:
                    if resp.status_code != 200:
                        time.sleep(5.0)
                        continue
                    for raw_line in resp.iter_lines(decode_unicode=True):
                        if not self._running:
                            return
                        if self._get_ntfy_topic() != topic:
                            break
                        if not raw_line or not raw_line.startswith("data:"):
                            continue
                        data_str = raw_line[5:].strip()
                        if not data_str or data_str.startswith(":"):
                            continue
                        try:
                            evt = json.loads(data_str)
                        except Exception:
                            continue
                        if evt.get("event") != "message":
                            continue
                        raw_msg = str(evt.get("message") or "").strip()
                        if not raw_msg:
                            continue
                        try:
                            cmd_payload = json.loads(raw_msg)
                        except Exception:
                            continue
                        try:
                            self.apply_remote_control_payload(cmd_payload)
                        except Exception:
                            pass
            except Exception:
                for _ in range(5):
                    if not self._running:
                        return
                    time.sleep(1.0)

    def _tick_monitor(self, dt_sec: float = 1.5) -> None:
        title, proc_name = _get_foreground_window_info()
        cat = classify_window(title, proc_name)
        inc = max(1, int(round(dt_sec)))

        should_cut = False
        cut_reason = ""

        with self._lock:
            self._rollover_if_needed_locked()
            self._refresh_pause_expiry_locked()
            t = self._state["today"]

            if cat == "YT_SHORTS":
                t["yt_shorts_seconds"] = int(t.get("yt_shorts_seconds", 0)) + inc
                self._other_idle_acc += dt_sec
                if self.is_shorts_locked():
                    should_cut = True
                    cut_reason = "Blocked YouTube Shorts over limit"
            elif cat == "YT_STUDY":
                t["yt_study_seconds"] = int(t.get("yt_study_seconds", 0)) + inc
                t["continuous_focus_seconds"] = int(t.get("continuous_focus_seconds", 0)) + inc
                self._other_idle_acc = 0.0
            elif cat == "YT_ENTERTAINMENT":
                t["yt_entertainment_seconds"] = int(t.get("yt_entertainment_seconds", 0)) + inc
                self._other_idle_acc += dt_sec
                if self.is_entertainment_yt_locked():
                    should_cut = True
                    cut_reason = "Blocked entertainment YouTube over limit"
            elif cat == "STUDY_WORK":
                if _is_coding_work(title, proc_name):
                    t["work_seconds"] = int(t.get("work_seconds", 0)) + inc
                else:
                    t["study_seconds"] = int(t.get("study_seconds", 0)) + inc
                t["continuous_focus_seconds"] = int(t.get("continuous_focus_seconds", 0)) + inc
                self._other_idle_acc = 0.0
            else:
                self._other_idle_acc += dt_sec
                if self._other_idle_acc >= 300.0:
                    t["continuous_focus_seconds"] = 0
                    t["break_seconds"] = int(t.get("break_seconds", 0)) + inc

            mode = self._state.get("override_mode", "ACTIVE")
            enabled = bool(self._state.get("enabled", True))

        if should_cut and enabled and mode == "ACTIVE":
            now = time.time()
            if now - self._last_cut_ts >= 3.0:
                # Double-Check Safety Guard right before Ctrl+W
                re_title, re_proc = _get_foreground_window_info()
                re_cat = classify_window(re_title, re_proc)
                is_browser = (re_proc or "").lower().strip() in IS_BROWSER_PROCS
                if is_browser and re_cat in ("YT_SHORTS", "YT_ENTERTAINMENT"):
                    self._last_cut_ts = now
                    _send_ctrl_w()
                    with self._lock:
                        self._state["today"]["blocked_attempts"] = (
                            int(self._state["today"].get("blocked_attempts", 0)) + 1
                        )
                        self._state["today"]["last_block_reason"] = cut_reason
                        self._state["today"]["last_block_ts"] = int(now)
                        self.save_now()

        if time.time() - self._last_save_ts >= 15.0:
            self.save_now()

    def _monitor_loop(self) -> None:
        while self._running:
            try:
                now = time.time()
                if now - self._watchdog_check_ts >= 3.0:
                    self._watchdog_check_ts = now
                    self._watchdog_alive = self._is_process_running("jarvis_watchdog.py")
                self._tick_monitor(1.5)
            except Exception:
                pass
            time.sleep(1.5)

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        threading.Thread(
            target=self._monitor_loop, daemon=True, name="jarvis-focus-guardian"
        ).start()
        threading.Thread(
            target=self._ntfy_sse_loop, daemon=True, name="jarvis-guardian-ntfy-sse"
        ).start()

    def stop(self) -> None:
        self._running = False
        try:
            self.save_now()
        except Exception:
            pass


focus_guardian = FocusGuardianEngine()
