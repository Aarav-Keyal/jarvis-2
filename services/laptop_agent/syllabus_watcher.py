"""J.A.R.V.I.S. 2.0 (Mark V.1) — Silent Periodic Syllabus Watcher (WhatsApp & Cloud Ready)."""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

from study_engine import load_syllabus, update_syllabus_cache

BASE_DIR = Path(__file__).resolve().parent
WHATSAPP_INBOX_FILE = BASE_DIR / "whatsapp_syllabus_inbox.json"
CLOUD_CONFIG_FILE = BASE_DIR / "guardian_cloud_config.json"
IST = timezone(timedelta(hours=5, minutes=30))

SYLLABUS_TRIGGER_RE = re.compile(
    r"\b(syllabus|date\s*sheet|datesheet|final\s*exam|annual\s*exam|march)\b",
    re.IGNORECASE,
)
SANSKRIT_RE = re.compile(r"\bsanskrit\b", re.IGNORECASE)

KNOWN_SUBJECTS = [
    ("Social Science", "SST", ["social science", "sst", "history", "geography", "civics"]),
    ("Science", "Science", ["science", "physics", "chemistry", "biology"]),
    ("Mathematics", "Math", ["mathematics", "maths", "math"]),
    ("English", "English", ["english", "literature"]),
    ("Hindi", "Hindi", ["hindi", "vyakaran"]),
    ("French", "French", ["french", "francais"]),
]


def _strip_sanskrit_lines(raw_text: str) -> str:
    kept: List[str] = []
    for line in (raw_text or "").splitlines():
        if SANSKRIT_RE.search(line):
            continue
        kept.append(line)
    return "\n".join(kept)


def _strip_sanskrit_from_subjects(subjects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    cleaned: List[Dict[str, Any]] = []
    for s in subjects:
        name = str(s.get("name", ""))
        short = str(s.get("short", ""))
        if SANSKRIT_RE.search(name) or SANSKRIT_RE.search(short):
            continue
        chapters = [
            ch
            for ch in (s.get("chapters") or [])
            if not SANSKRIT_RE.search(str(ch.get("title", "")))
            and not SANSKRIT_RE.search(str(ch.get("branch", "")))
        ]
        cleaned.append({**s, "chapters": chapters})
    return cleaned


def _parse_text_to_subjects(raw_text: str) -> List[Dict[str, Any]]:
    sanitized = _strip_sanskrit_lines(raw_text)
    if not sanitized.strip():
        return []

    found_subjects: Dict[str, Dict[str, Any]] = {}
    lines = [ln.strip(" \t-*•") for ln in sanitized.splitlines() if ln.strip()]

    for line in lines:
        if SANSKRIT_RE.search(line):
            continue
        matched_subj = None
        for cname, cshort, keys in KNOWN_SUBJECTS:
            if any(re.search(rf"\b{re.escape(k)}\b", line, re.IGNORECASE) for k in keys):
                matched_subj = (cname, cshort, keys)
                break
        if not matched_subj:
            continue

        cname, cshort, keys = matched_subj
        date_m = re.search(r"\b(202[6-9]-\d{2}-\d{2})\b", line)
        date_val = date_m.group(1) if date_m else ""

        # Extract chapters portion after colon or dash if present
        detail = line
        if ":" in line:
            detail = line.split(":", 1)[1].strip()
        detail = re.sub(r"\b202[6-9]-\d{2}-\d{2}\b", "", detail).strip(" -|")

        if cname not in found_subjects:
            found_subjects[cname] = {
                "name": cname,
                "short": cshort,
                "date": date_val,
                "aliases": keys,
                "chapters": [],
            }
        elif date_val and not found_subjects[cname]["date"]:
            found_subjects[cname]["date"] = date_val

        if detail and len(detail) >= 3:
            for part in re.split(r"\s*[;,]\s*", detail):
                ch_clean = part.strip()
                if not ch_clean or SANSKRIT_RE.search(ch_clean):
                    continue
                if any(
                    ch["title"].lower() == ch_clean.lower()
                    for ch in found_subjects[cname]["chapters"]
                ):
                    continue
                found_subjects[cname]["chapters"].append(
                    {
                        "branch": cshort,
                        "title": ch_clean,
                        "youtube_query": f"PW Class 8 {ch_clean} one shot",
                    }
                )

    return [s for s in found_subjects.values() if s.get("chapters") or s.get("date")]


def _merge_subjects(
    existing: List[Dict[str, Any]], incoming: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    by_name: Dict[str, Dict[str, Any]] = {}
    order: List[str] = []

    for s in _strip_sanskrit_from_subjects(existing):
        k = str(s.get("name", "")).lower()
        if k:
            by_name[k] = s
            order.append(k)

    for s in _strip_sanskrit_from_subjects(incoming):
        k = str(s.get("name", "")).lower()
        if not k:
            continue
        if k not in by_name:
            by_name[k] = s
            order.append(k)
        else:
            prev = by_name[k]
            prev_ch = list(prev.get("chapters") or [])
            seen_titles = {str(c.get("title", "")).lower() for c in prev_ch}
            for ch in s.get("chapters") or []:
                tlow = str(ch.get("title", "")).lower()
                if tlow and tlow not in seen_titles:
                    prev_ch.append(ch)
                    seen_titles.add(tlow)
            by_name[k] = {
                **prev,
                "date": s.get("date") or prev.get("date", ""),
                "chapters": prev_ch,
            }

    return [by_name[k] for k in order]


def _apply_syllabus_update(
    incoming_subjects: List[Dict[str, Any]],
    exam_name: Optional[str] = None,
) -> bool:
    cleaned = _strip_sanskrit_from_subjects(incoming_subjects)
    if not cleaned:
        return False

    current = load_syllabus()
    merged = _merge_subjects(current.get("subjects") or [], cleaned)
    payload: Dict[str, Any] = {
        "school": current.get("school", "Neerja Modi School (NMS)"),
        "grade": current.get("grade", "Class 8"),
        "exam_name": exam_name or current.get("exam_name", "Periodic Test-II (PT-II)"),
        "subjects": merged,
    }
    update_syllabus_cache(payload)
    return True


def _check_whatsapp_inbox() -> bool:
    if not WHATSAPP_INBOX_FILE.exists():
        return False
    try:
        raw = json.loads(WHATSAPP_INBOX_FILE.read_text(encoding="utf-8"))
    except Exception:
        return False

    items: List[Any] = []
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, dict):
        items = raw.get("messages") or ([raw] if raw.get("text") or raw.get("subjects") else [])

    changed = False
    for item in items:
        if isinstance(item, str):
            text = item
            explicit_subjects = None
            exam_hint = None
        elif isinstance(item, dict):
            text = str(item.get("text") or item.get("body") or item.get("content") or "")
            explicit_subjects = item.get("subjects") if isinstance(item.get("subjects"), list) else None
            exam_hint = str(item.get("exam_name") or "").strip() or None
        else:
            continue

        if explicit_subjects:
            if _apply_syllabus_update(explicit_subjects, exam_name=exam_hint or "March Annual Exam"):
                changed = True
            continue

        if text and SYLLABUS_TRIGGER_RE.search(text):
            parsed = _parse_text_to_subjects(text)
            hint = exam_hint or (
                "Annual Exam (March)"
                if re.search(r"\b(?:march|annual|final)\b", text, re.IGNORECASE)
                else None
            )
            if parsed and _apply_syllabus_update(parsed, exam_name=hint):
                changed = True

    return changed


def _check_cloud_vault() -> bool:
    if os.getenv("GUARDIAN_ALLOW_CLOUD_SYLLABUS", "").strip().lower() != "true":
        return False
    if not CLOUD_CONFIG_FILE.exists():
        return False
    try:
        cfg = json.loads(CLOUD_CONFIG_FILE.read_text(encoding="utf-8"))
    except Exception:
        return False

    dashboard_url = str(cfg.get("dashboard_url") or "").strip()
    app_token = str(cfg.get("app_token") or "").strip()
    if not dashboard_url or not app_token:
        return False

    try:
        resp = requests.post(
            dashboard_url,
            headers={"Content-Type": "application/json", "X-Jarvis-Token": app_token},
            json={"action": "get"},
            timeout=6.0,
        )
        if resp.status_code != 200:
            return False
        data = resp.json()
    except Exception:
        return False

    notes = data.get("notes") or []
    current = load_syllabus()
    cur_updated = str(current.get("updated_at") or "")
    changed = False

    for note in notes:
        if not isinstance(note, dict):
            continue
        title = str(note.get("title") or "")
        cat = str(note.get("category") or "")
        content = str(note.get("content") or "")
        updated_at = str(note.get("updated_at") or "")[:10]

        if title == "__JARVIS_GUARDIAN_CONTROL__":
            continue

        combined = f"{title} {cat} {content}"
        is_syllabus_note = (
            "syllabus_update" in title.lower()
            or "syllabus_update" in cat.lower()
            or (
                re.search(r"\b(?:march|annual\s*exam|final\s*exam)\b", combined, re.IGNORECASE)
                and re.search(r"\bsyllabus\b", combined, re.IGNORECASE)
            )
        )
        if not is_syllabus_note:
            continue
        if updated_at and cur_updated and updated_at <= cur_updated:
            continue

        # Support JSON payload inside content or free-form text
        try:
            obj = json.loads(content)
            if isinstance(obj, dict) and isinstance(obj.get("subjects"), list):
                if _apply_syllabus_update(
                    obj["subjects"],
                    exam_name=str(obj.get("exam_name") or "Annual Exam (March)"),
                ):
                    changed = True
                continue
        except Exception:
            pass

        parsed = _parse_text_to_subjects(f"{title}\n{content}")
        if parsed and _apply_syllabus_update(parsed, exam_name="Annual Exam (March)"):
            changed = True

    return changed


def run_silent_syllabus_check() -> bool:
    """Silently check WhatsApp inbox & Cloud Vault for March syllabus updates (Sanskrit stripped)."""
    changed = False
    try:
        if _check_whatsapp_inbox():
            changed = True
    except Exception:
        pass
    try:
        if _check_cloud_vault():
            changed = True
    except Exception:
        pass
    return changed
