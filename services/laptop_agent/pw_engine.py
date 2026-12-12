"""Physics Wallah (PW) Smart Launcher, Section Navigator & Lecture Helper."""

from __future__ import annotations

import os
import time
import urllib.parse
from typing import Any, Dict

from desktop_automation import (
    find_desktop_shortcut,
    find_window_by_query,
    focus_hwnd,
    open_url_reliably,
    press_safe_hotkey,
    set_clipboard_text,
    type_text_safely,
)

PW_SECTIONS = {
    "open": "https://www.pw.live/study",
    "study": "https://www.pw.live/study",
    "home": "https://www.pw.live/study",
    "batches": "https://www.pw.live/study/batches",
    "dpp": "https://www.pw.live/study/batches",
    "practice": "https://www.pw.live/study/batches",
    "library": "https://www.pw.live/study/library",
    "notes": "https://www.pw.live/study/library",
    "tests": "https://www.pw.live/study/test-series",
    "test_series": "https://www.pw.live/study/test-series",
    "khazana": "https://www.pw.live/study/batches",
}


def handle_pw_control(params: Dict[str, Any]) -> str:
    act = str(params.get("action") or "open").strip().lower()
    query = str(
        params.get("query") or params.get("chapter") or params.get("subject") or params.get("lecture") or ""
    ).strip()
    custom_url = str(params.get("url") or "").strip()

    if custom_url.startswith(("http://", "https://")):
        open_url_reliably(custom_url)
        return f"Opened Physics Wallah at {custom_url}, Sir."

    if act in ("open", "study", "home") and not query:
        shortcut = find_desktop_shortcut(["pw", "physics wallah", "physicswallah"])
        if shortcut:
            try:
                os.startfile(shortcut)
                return "Opened your Physics Wallah workspace on your laptop, Sir."
            except Exception:
                pass
        open_url_reliably(PW_SECTIONS["study"])
        return "Opened Physics Wallah Study Portal in Chrome, Sir."

    if act in ("search_lecture", "open_lecture", "search", "lecture") or query:
        target_url = PW_SECTIONS.get(act, PW_SECTIONS["batches"])
        existing = find_window_by_query("physics wallah") or find_window_by_query("pw.live")
        if existing:
            focus_hwnd(existing["hwnd"])
        else:
            open_url_reliably(target_url)
            time.sleep(2.2)

        if query:
            set_clipboard_text(query)
            # Trigger browser find or search shortcut and pre-populate query safely
            try:
                press_safe_hotkey("ctrl+k")
                time.sleep(0.25)
                type_text_safely(query)
            except Exception:
                pass
            return f"Opened Physics Wallah for '{query}' (also staged in clipboard for instant batch search), Sir."
        return "Opened Physics Wallah batches on your laptop, Sir."

    url = PW_SECTIONS.get(act, PW_SECTIONS["study"])
    open_url_reliably(url)
    label = act.replace("_", " ").title()
    return f"Opened Physics Wallah — {label} in Chrome, Sir."
