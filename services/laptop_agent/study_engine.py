"""J.A.R.V.I.S. 2.0 (Mark V) — Syllabus-Aware Instant Study Engine."""

from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from browser_engine import handle_youtube_play

BASE_DIR = Path(__file__).resolve().parent
SYLLABUS_FILE = BASE_DIR / "syllabus_cache.json"
IST = timezone(timedelta(hours=5, minutes=30))


def _today_ist(today_iso: Optional[str] = None) -> date:
    if today_iso:
        try:
            return date.fromisoformat(today_iso[:10])
        except ValueError:
            pass
    return datetime.now(IST).date()


def load_syllabus() -> Dict[str, Any]:
    if not SYLLABUS_FILE.exists():
        return {"school": "NMS", "grade": "Class 8", "exam_name": "PT-II", "subjects": []}
    return json.loads(SYLLABUS_FILE.read_text(encoding="utf-8"))


def update_syllabus_cache(payload: Dict[str, Any]) -> Dict[str, Any]:
    current = load_syllabus()
    if not isinstance(payload, dict):
        raise ValueError("Invalid syllabus payload")
    merged = {
        "school": payload.get("school", current.get("school", "NMS")),
        "grade": payload.get("grade", current.get("grade", "Class 8")),
        "exam_name": payload.get("exam_name", current.get("exam_name", "PT-II")),
        "updated_at": _today_ist().isoformat(),
        "subjects": payload.get("subjects", current.get("subjects", [])),
    }
    SYLLABUS_FILE.write_text(json.dumps(merged, indent=2, ensure_ascii=False), encoding="utf-8")
    return merged


def get_next_upcoming_exam(today_iso: Optional[str] = None) -> Optional[Dict[str, Any]]:
    data = load_syllabus()
    subjects = data.get("subjects") or []
    if not subjects:
        return None

    today_dt = _today_ist(today_iso)
    dated_upcoming: List[tuple[int, Dict[str, Any]]] = []
    dated_past: List[tuple[int, Dict[str, Any]]] = []

    for subj in subjects:
        raw_d = str(subj.get("date") or "").strip()
        if not raw_d:
            continue
        try:
            d = date.fromisoformat(raw_d[:10])
        except ValueError:
            continue
        delta = (d - today_dt).days
        if delta >= 0:
            dated_upcoming.append((delta, subj))
        else:
            dated_past.append((delta, subj))

    if dated_upcoming:
        dated_upcoming.sort(key=lambda pair: pair[0])
        days_left, chosen = dated_upcoming[0]
        return {**chosen, "days_left": days_left}

    if dated_past:
        dated_past.sort(key=lambda pair: pair[0], reverse=True)
        days_left, chosen = dated_past[0]
        return {**chosen, "days_left": days_left}

    first = subjects[0]
    return {**first, "days_left": None}


def get_subject_chapters(subject_keyword: str) -> Optional[Dict[str, Any]]:
    q = (subject_keyword or "").strip().lower()
    if not q:
        return get_next_upcoming_exam()

    data = load_syllabus()
    subjects = data.get("subjects") or []

    # 1. Exact subject name or alias match
    for subj in subjects:
        name = str(subj.get("name", "")).lower()
        short = str(subj.get("short", "")).lower()
        aliases = [str(a).lower() for a in subj.get("aliases", [])]
        if q == name or q == short or q in aliases or any(re.search(rf"\b{re.escape(a)}\b", q) for a in aliases):
            chapters = list(subj.get("chapters") or [])
            # Prioritize matching branch (e.g. "physics" -> Physics chapter first)
            matched_branch = [
                ch for ch in chapters if q in str(ch.get("branch", "")).lower() or q in str(ch.get("title", "")).lower()
            ]
            if matched_branch:
                rest = [ch for ch in chapters if ch not in matched_branch]
                chapters = matched_branch + rest
            return {**subj, "chapters": chapters}

    # 2. Chapter keyword match across all subjects
    for subj in subjects:
        for ch in subj.get("chapters") or []:
            if q in str(ch.get("title", "")).lower() or q in str(ch.get("branch", "")).lower():
                rest = [c for c in (subj.get("chapters") or []) if c != ch]
                return {**subj, "chapters": [ch] + rest}

    return None


def launch_exam_youtube(
    subject: Optional[str] = None,
    chapter_hint: Optional[str] = None,
    prefer_pw: bool = True,
) -> Dict[str, Any]:
    target_subj = get_subject_chapters(subject) if subject else get_next_upcoming_exam()
    if not target_subj:
        query = f"PW Class 8 {chapter_hint or 'revision'} one shot"
        browser_out = handle_youtube_play({"query": query})
        return {
            "ok": True,
            "subject": subject or "Class 8",
            "chapter": chapter_hint or "Revision One Shot",
            "query": query,
            "browser_output": browser_out,
        }

    chapters = target_subj.get("chapters") or []
    chosen_ch = chapters[0] if chapters else None
    if chapter_hint and chapters:
        hint_low = chapter_hint.lower()
        for ch in chapters:
            if hint_low in str(ch.get("title", "")).lower() or hint_low in str(ch.get("branch", "")).lower():
                chosen_ch = ch
                break

    if chosen_ch and chosen_ch.get("youtube_query"):
        query = str(chosen_ch["youtube_query"])
    else:
        ch_title = (chosen_ch or {}).get("title") or target_subj.get("name", "Exam Revision")
        prefix = "PW Class 8" if prefer_pw else "Class 8"
        query = f"{prefix} {ch_title} one shot"

    browser_out = handle_youtube_play({"query": query})
    return {
        "ok": True,
        "subject": target_subj.get("name"),
        "date": target_subj.get("date"),
        "chapter": (chosen_ch or {}).get("title", target_subj.get("name")),
        "query": query,
        "browser_output": browser_out,
    }


def start_study_sprint(subject: Optional[str] = None) -> Dict[str, Any]:
    launch_info = launch_exam_youtube(subject=subject, prefer_pw=True)
    subj_name = launch_info.get("subject") or "Exam"
    return {
        **launch_info,
        "duration_seconds": 1500,
        "timer_label": f"{subj_name} Sprint",
    }


def format_next_exam_summary(today_iso: Optional[str] = None, subject: Optional[str] = None) -> str:
    subj = get_subject_chapters(subject) if subject else get_next_upcoming_exam(today_iso)
    if not subj:
        return "I don't see any saved exam syllabus yet. Tell me your chapters and I'll cache them."

    name = subj.get("name", "Exam")
    date_str = str(subj.get("date") or "").strip()
    days_left = subj.get("days_left")
    chapters = subj.get("chapters") or []
    ch_text = ", ".join(f"{c.get('branch')}: {c.get('title')}" for c in chapters)

    when_part = ""
    if date_str:
        try:
            d = date.fromisoformat(date_str[:10])
            nice_date = d.strftime("%b %d").replace(" 0", " ")
        except ValueError:
            nice_date = date_str
        if isinstance(days_left, int):
            if days_left > 0:
                when_part = f" on {nice_date} ({days_left} days left)"
            elif days_left == 0:
                when_part = f" today ({nice_date})"
            else:
                when_part = f" ({nice_date})"
        else:
            when_part = f" on {nice_date}"

    return f"Next up is {name}{when_part} — {ch_text}. Want me to launch the lecture or quiz you?"
