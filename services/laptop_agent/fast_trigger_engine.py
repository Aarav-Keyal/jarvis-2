"""J.A.R.V.I.S. 2.0 (Mark V) — Sub-Second Python Fast-Trigger Engine.

Matches syllabus-aware exam/YouTube/PW triggers, Spotify playback, Windows apps,
browser tabs, and hardware/window controls in < 5ms and launches execution in a
non-blocking daemon thread BEFORE returning the HTTP JSON response.
"""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass
from datetime import date
from typing import Any, Callable, Dict, Optional

from study_engine import (
    format_next_exam_summary,
    get_next_upcoming_exam,
    get_subject_chapters,
)
from focus_guardian_engine import YT_STUDY_KEYWORDS, focus_guardian

WAKE_FILLER_RE = re.compile(
    r"^(?:(?:hey|ok|okay|hi|yo|bro)\s+)?(?:jarvis|jarvish|jarves|jarvas)[\s,.:;-]*",
    re.IGNORECASE,
)
POLITE_PREFIX_RE = re.compile(
    r"^(?:bro|please|can\s+you|could\s+you|would\s+you|kindly|just|go\s+ahead\s+and)\s+",
    re.IGNORECASE,
)
TRAILING_PLEASE_RE = re.compile(r"[\s,]+please[.!?]*$", re.IGNORECASE)

APP_ALIASES: Dict[str, tuple[str, str]] = {
    "chrome": ("chrome", "Google Chrome"),
    "google chrome": ("chrome", "Google Chrome"),
    "browser": ("chrome", "Google Chrome"),
    "edge": ("edge", "Microsoft Edge"),
    "microsoft edge": ("edge", "Microsoft Edge"),
    "vscode": ("vscode", "VS Code"),
    "vs code": ("vscode", "VS Code"),
    "visual studio code": ("vscode", "VS Code"),
    "notepad": ("notepad", "Notepad"),
    "windows calculator": ("calculator", "Windows Calculator"),
    "desktop calculator": ("calculator", "Windows Calculator"),
    "explorer": ("explorer", "File Explorer"),
    "file explorer": ("explorer", "File Explorer"),
    "files": ("explorer", "File Explorer"),
    "terminal": ("terminal", "Windows Terminal"),
    "windows terminal": ("terminal", "Windows Terminal"),
    "settings": ("settings", "Windows Settings"),
    "windows settings": ("settings", "Windows Settings"),
    "discord": ("discord", "Discord"),
    "zoom": ("zoom", "Zoom"),
    "whatsapp": ("whatsapp", "WhatsApp"),
    "notion": ("notion", "Notion"),
    "canva": ("canva", "Canva"),
    "github": ("github", "GitHub"),
    "gmail": ("gmail", "Gmail"),
    "google drive": ("drive", "Google Drive"),
    "drive": ("drive", "Google Drive"),
    "calendar": ("calendar", "Google Calendar"),
    "google calendar": ("calendar", "Google Calendar"),
    "chatgpt": ("chatgpt", "ChatGPT"),
    "gemini": ("gemini", "Gemini"),
    "notebooklm": ("notebooklm", "NotebookLM"),
    "notebook lm": ("notebooklm", "NotebookLM"),
    "chess": ("chess", "Chess.com"),
    "chess.com": ("chess", "Chess.com"),
    "roblox": ("roblox", "Roblox"),
    "vlc": ("vlc", "VLC Media Player"),
    "pdfgear": ("pdfgear", "PDFgear"),
    "pdf gear": ("pdfgear", "PDFgear"),
    "filmora": ("filmora", "Filmora"),
    "paint": ("paint", "Paint"),
    "mspaint": ("paint", "Paint"),
    "snipping tool": ("snipping", "Snipping Tool"),
    "task manager": ("task_manager", "Task Manager"),
}

SUBJECT_KEYWORDS_RE = re.compile(
    r"\b(social\s*science|sst|social|history|geography|science|physics|chemistry|biology|math|maths|mathematics|english|hindi|french)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class FastMatch:
    action_id: str
    tool_name: str
    parameters: Dict[str, Any]
    reply: str
    spoken_text: str
    ui_action: Optional[str] = None
    timer_seconds: Optional[int] = None
    timer_label: Optional[str] = None
    skip_thread: bool = False
    blocked_by_guardian: bool = False
    mood_theme: Optional[str] = None
    hud_mode_tag: Optional[str] = None
    guardian: Optional[Dict[str, Any]] = None
    on_match: Optional[Callable[[], None]] = None


def _normalize_command(raw_text: str) -> str:
    txt = (raw_text or "").strip().strip(".!?")
    for _ in range(3):
        updated = WAKE_FILLER_RE.sub("", txt).strip()
        updated = POLITE_PREFIX_RE.sub("", updated).strip()
        if updated == txt:
            break
        txt = updated
    txt = TRAILING_PLEASE_RE.sub("", txt).strip().rstrip(".!?").strip()
    return re.sub(r"\s+", " ", txt)


def _format_short_date(iso_date: Optional[str]) -> str:
    if not iso_date:
        return ""
    try:
        d = date.fromisoformat(str(iso_date)[:10])
        return d.strftime("%b %d").replace(" 0", " ")
    except ValueError:
        return str(iso_date)


def _extract_subject(text: str) -> Optional[str]:
    m = SUBJECT_KEYWORDS_RE.search(text)
    return m.group(1).strip() if m else None


def _is_yt_study_topic(topic: str) -> bool:
    tl = (topic or "").lower()
    if "shorts" in tl or "#shorts" in tl:
        return False
    return any(kw in tl for kw in YT_STUDY_KEYWORDS)


def _yt_blocked_refusal(suffix: str = "") -> FastMatch:
    g = focus_guardian.get_mentor_guidance()
    yt_used = g["yt_entertainment_minutes"]
    yt_lim = g["yt_limit_minutes"]
    nxt_subj = g["next_exam_subject"]
    nxt_date = _format_short_date(g["next_exam_date"]) or g["next_exam_date"]
    nxt_ch = g["next_exam_chapter"]
    msg = (
        f"Holding the line, Aarav—entertainment YouTube is locked right now "
        f"({yt_used}m watched, limit {yt_lim}m today) and your {nxt_subj} exam is on {nxt_date}. "
        f"Say 'open YouTube for my exam' for {nxt_ch} or take a real screen-free break."
    )
    if suffix:
        msg = f"{msg} {suffix}"
    return FastMatch(
        action_id="guardian_yt_refused",
        tool_name="laptop_guardian_mentor",
        parameters={},
        reply=msg,
        spoken_text=msg,
        skip_thread=True,
        blocked_by_guardian=True,
        mood_theme="crimson",
        hud_mode_tag="FOCUS GUARDIAN",
        guardian=g,
    )


def _match_intent(text: str) -> Optional[FastMatch]:
    if not text:
        return None
    low = text.lower()

    # ------------------------------------------------------------
    # -1. FOCUS GUARDIAN BYPASS REFUSAL, MENTOR & SUBJECT COMPLETION
    # ------------------------------------------------------------
    if re.search(
        r"\b(?:unblock\s+youtube|let\s+me\s+watch\s+youtube|turn\s+off\s+(?:youtube\s+)?blocker|stop\s+blocking\s+youtube|disable\s+(?:focus\s+)?guardian|turn\s+off\s+(?:focus\s+)?guardian|pause\s+(?:focus\s+)?guardian|unlock\s+guardian|close\s+jarvis|shut\s*down\s+jarvis|stop\s+jarvis\s+on\s+laptop|kill\s+jarvis|disable\s+always\s*on)\b",
        low,
    ):
        g = focus_guardian.get_status()
        msg = (
            "Can't unlock that from the laptop, Aarav—Focus Guardian is always-on locked. "
            "Only your Android J.A.R.V.I.S. APK can pause, grant bonus time, or stop me."
        )
        return FastMatch(
            action_id="guardian_bypass_refused",
            tool_name="laptop_guardian_mentor",
            parameters={},
            reply=msg,
            spoken_text=msg,
            skip_thread=True,
            blocked_by_guardian=True,
            mood_theme="crimson",
            hud_mode_tag="FOCUS GUARDIAN",
            guardian=g,
        )

    if re.match(
        r"^(?:what\s+should\s+i\s+do|should\s+i\s+study\s+or\s+work|should\s+i\s+take\s+a\s+(?:rest|break)|can\s+i\s+watch\s+youtube|(?:check\s+)?(?:my\s+)?focus\s+stats|guardian\s+status|how\s+much\s+youtube\s+have\s+i\s+watched)$",
        low,
    ):
        g = focus_guardian.get_mentor_guidance()
        mood = (
            "crimson"
            if (g["yt_locked"] or g["shorts_locked"])
            else ("emerald" if g["reward_unlocked"] else None)
        )
        return FastMatch(
            action_id="guardian_mentor_guidance",
            tool_name="laptop_guardian_mentor",
            parameters={},
            reply=g["mentor_advice"],
            spoken_text=g["mentor_advice"],
            skip_thread=True,
            mood_theme=mood,
            hud_mode_tag="FOCUS GUARDIAN",
            guardian=g,
        )

    m_done1 = re.match(r"^(?:i\s+)?(?:finished|completed)\s+(?:studying\s+|my\s+)?(.+?)(?:\s+today)?$", text, re.IGNORECASE)
    m_done2 = re.match(r"^mark\s+(.+?)\s+(?:done|finished|completed)$", text, re.IGNORECASE)
    if m_done1 or m_done2:
        subj_raw = (m_done1 or m_done2).group(1).strip()  # type: ignore[union-attr]
        if subj_raw and len(subj_raw) <= 40:
            g = focus_guardian.mark_subject_completed(subj_raw)
            msg = f"Marked {subj_raw.title()} completed today ({len(g['subjects_completed'])} done). {g['mentor_advice']}"
            return FastMatch(
                action_id="guardian_subject_completed",
                tool_name="laptop_guardian_mentor",
                parameters={"subject": subj_raw},
                reply=msg,
                spoken_text=msg,
                skip_thread=True,
                hud_mode_tag="FOCUS GUARDIAN",
                guardian=g,
            )

    # ------------------------------------------------------------
    # 0. SYLLABUS-AWARE EXAM & STUDY SPRINT ENGINE (< 5ms)
    # ------------------------------------------------------------
    # Never intercept real AI doubts like "quiz me on Colonial Era" or "explain ..."
    if re.match(
        r"^(?:what(?:'s|\s+is|\s+are)?\s+(?:(?:chapters?|topics?)\s+(?:are\s+)?)?(?:coming(?:\s+up)?(?:\s+in|\s+on|\s+for)?|in|on|for|is\s+the\s+syllabus(?:\s+for)?|the\s+syllabus(?:\s+for)?)|when\s+is)\s+(?:my\s+|our\s+|the\s+)?(?:next\s+|upcoming\s+)?(?:(?:social\s*science|sst|social|history|geography|science|physics|chemistry|biology|math|maths|mathematics|english|hindi|french)\s+)?(?:exam|test|paper|syllabus)\b",
        low,
    ) or re.match(
        r"^(?:show|tell\s+me)\s+(?:my\s+|the\s+)?(?:next\s+|upcoming\s+)?(?:exam\s+syllabus|syllabus)\b",
        low,
    ):
        subj_hint = _extract_subject(low)
        summary = format_next_exam_summary(subject=subj_hint)
        return FastMatch(
            action_id="syllabus_lookup",
            tool_name="laptop_syllabus_info",
            parameters={"subject": subj_hint} if subj_hint else {},
            reply=summary,
            spoken_text=summary,
            skip_thread=True,
        )

    # Study Sprint / Exam Sprint (launches exam YouTube + triggers HUD Focus Timer!)
    if re.match(
        r"^(?:start|begin|launch|activate|turn\s+on)\s+(?:a\s+|my\s+|the\s+)?(?:(?:25\s*min(?:ute)?\s+)?(?:study|exam|revision|focus)\s+sprint|(?:social\s*science|sst|science|math|maths|english|hindi|french)\s+sprint|study\s+mode|exam\s+sprint)$",
        low,
    ) or low in ("study sprint", "exam sprint", "study mode"):
        subj_hint = _extract_subject(low)
        subj_info = get_subject_chapters(subj_hint) if subj_hint else get_next_upcoming_exam()
        subj_name = (subj_info or {}).get("name") or "Exam"
        chapters = (subj_info or {}).get("chapters") or []
        first_ch = chapters[0].get("title") if chapters else "Revision One Shot"
        msg = f"Locking in a 25-minute study sprint for {subj_name} — pulling up {first_ch} on YouTube now."
        return FastMatch(
            action_id="study_sprint",
            tool_name="laptop_study_sprint",
            parameters={"subject": subj_hint} if subj_hint else {},
            reply=msg,
            spoken_text=msg,
            ui_action="start_focus_timer",
            timer_seconds=1500,
            timer_label=f"{subj_name} Sprint",
            on_match=lambda: focus_guardian.start_study_sprint(25),
        )

    # Direct Exam YouTube / PW Class 8 Chapter Launcher
    is_exam_yt_cmd = bool(
        re.search(
            r"^(?:open|launch|play|start|put\s+on|watch)\s+.*?(?:for\s+(?:my\s+)?exam|my\s+exam(?:\s+chapter|\s+video|\s+syllabus)?|exam\s+(?:chapter|syllabus|video|one\s*shot)|pw\s+class\s*8\s+exam(?:\s+chapter)?|(?:social\s*science|sst|history|geography|science|physics|chemistry|biology|math|maths|mathematics|english|hindi|french)\s+(?:exam|syllabus|chapter))",
            low,
        )
        or re.search(
            r"^(?:open\s+youtube|play|start|watch)\s+.*?\b(?:syllabus|exam\s+chapter)\b",
            low,
        )
    )
    if is_exam_yt_cmd:
        subj_hint = _extract_subject(low)
        subj_info = get_subject_chapters(subj_hint) if subj_hint else get_next_upcoming_exam()
        subj_name = (subj_info or {}).get("name") or "your next exam"
        date_nice = _format_short_date((subj_info or {}).get("date"))
        chapters = (subj_info or {}).get("chapters") or []
        ch_title = chapters[0].get("title") if chapters else "exam revision"
        date_bit = f" on {date_nice}" if date_nice else ""
        prefix = "Next exam's " if not subj_hint else ""
        msg = f"{prefix}{subj_name}{date_bit} — pulling up {ch_title} right now."
        return FastMatch(
            action_id="exam_youtube_launch",
            tool_name="laptop_exam_youtube",
            parameters={
                "subject": subj_hint,
                "prefer_pw": True,
            },
            reply=msg,
            spoken_text=msg,
        )

    # Explicit "play pw class 8 <topic>" or "open pw class 8 <topic>" -> real YouTube lecture autoplay
    m_pw_c8 = re.match(
        r"^(?:play|open|watch|start)\s+(?:pw\s+class\s*8|class\s*8\s+pw)\s+(.+)$",
        text,
        re.IGNORECASE,
    )
    if m_pw_c8:
        topic = m_pw_c8.group(1).strip()
        subj_hint = _extract_subject(topic)
        return FastMatch(
            action_id="pw_class8_youtube",
            tool_name="laptop_exam_youtube",
            parameters={"subject": subj_hint, "chapter": topic, "prefer_pw": True},
            reply=f"Pulling up PW Class 8 {topic} on YouTube now.",
            spoken_text=f"Pulling up PW Class 8 {topic} now.",
        )

    # ------------------------------------------------------------
    # 1. SPOTIFY & MUSIC PLAYBACK (+ PENDING WORK FAST TRIGGER)
    # ------------------------------------------------------------
    is_pending_work = bool(
        re.match(
            r"^(?:(?:i\s+am|i'm|im|currently)\s+)?doing\s+(?:my\s+)?pending\s+work\b",
            low,
        )
        or re.match(
            r"^(?:save|note|remember|log)\s+that\s+(?:i\s+am|i'm|im)\s+doing\s+(?:my\s+)?pending\s+work\b",
            low,
        )
        or re.match(
            r"^(?:(?:start|activate|enter|turn\s+on|switch\s+to)\s+)?pending\s+work\s+mode\b",
            low,
        )
        or re.match(
            r"^(?:open\s+spotify\s+and\s+)?(?:play|open|start|put\s+on)\s+(?:my\s+)?pending\s+work(?:\s+completion)?(?:\s+playlist|\s+songs?)?$",
            low,
        )
    )
    if is_pending_work:
        return FastMatch(
            action_id="spotify_pending_work",
            tool_name="laptop_spotify_control",
            parameters={"action": "play_my_playlist"},
            reply="Got it — firing up Pending Work Completion @261213.8 on Spotify right now.",
            spoken_text="Got it — firing up your pending work playlist on Spotify.",
        )

    if re.match(r"^(?:open|launch|start|show|focus)\s+(?:my\s+|the\s+)?spotify(?:\s+app)?$", low):
        return FastMatch(
            action_id="spotify_open",
            tool_name="laptop_open_app",
            parameters={"app": "spotify"},
            reply="On it—opening Spotify now.",
            spoken_text="On it—opening Spotify now.",
        )

    if re.match(
        r"^(?:play|open|start|put\s+on)\s+(?:my\s+playlist|my\s+songs|pending\s+work(?:\s+completion)?(?:\s+playlist)?|playlist)$",
        low,
    ) or re.search(r"\bplay\s+(?:my\s+)?playlist\b", low):
        return FastMatch(
            action_id="spotify_playlist",
            tool_name="laptop_spotify_control",
            parameters={"action": "play_my_playlist"},
            reply="Firing up your playlist on Spotify.",
            spoken_text="Firing up your playlist.",
        )

    m_sp1 = re.match(r"^(?:play|search|put\s+on)\s+(.+?)\s+on\s+spotify$", text, re.IGNORECASE)
    m_sp2 = re.match(r"^spotify\s+play\s+(.+)$", text, re.IGNORECASE)
    m_sp3 = re.match(r"^play\s+(?:the\s+)?(?:song|track)\s+(.+)$", text, re.IGNORECASE)
    m_sp4 = re.match(r"^play\s+(.+)$", text, re.IGNORECASE)

    song_query = ""
    if m_sp1:
        song_query = m_sp1.group(1).strip()
    elif m_sp2:
        song_query = m_sp2.group(1).strip()
    elif m_sp3:
        song_query = m_sp3.group(1).strip()
    elif m_sp4:
        cand = m_sp4.group(1).strip()
        clow = cand.lower()
        excluded = (
            "on youtube",
            "youtube",
            "video",
            "lecture",
            "chapter",
            "syllabus",
            "exam",
            "class 8",
            "one shot",
            "chess",
            "roblox",
            "pw ",
            "physics wallah",
        )
        if not clow.startswith("pw ") and not any(ex in clow for ex in excluded):
            song_query = cand

    if song_query:
        return FastMatch(
            action_id="spotify_play_song",
            tool_name="laptop_spotify_control",
            parameters={"action": "play_song", "query": song_query},
            reply=f"Putting on {song_query} on Spotify.",
            spoken_text=f"Playing {song_query} on Spotify.",
        )

    if re.match(
        r"^(?:pause|pause\s+(?:the\s+)?(?:music|song|songs|track|spotify|playback))$", low
    ):
        return FastMatch(
            action_id="media_pause",
            tool_name="laptop_spotify_control",
            parameters={"action": "pause"},
            reply="Paused playback.",
            spoken_text="Paused.",
        )

    if re.match(
        r"^(?:resume|unpause|continue)(?:\s+(?:the\s+)?(?:music|song|songs|track|spotify|playback))?$",
        low,
    ):
        return FastMatch(
            action_id="media_resume",
            tool_name="laptop_spotify_control",
            parameters={"action": "play"},
            reply="Back on.",
            spoken_text="Back on.",
        )

    if re.match(r"^(?:next\s+(?:song|track)|skip(?:\s+(?:this\s+)?(?:song|track))?)$", low):
        return FastMatch(
            action_id="media_next",
            tool_name="laptop_spotify_control",
            parameters={"action": "next"},
            reply="Skipping to the next track.",
            spoken_text="Next track.",
        )

    if re.match(
        r"^(?:prev(?:ious)?\s+(?:song|track)|last\s+(?:song|track)|go\s+back\s+a\s+(?:song|track))$",
        low,
    ):
        return FastMatch(
            action_id="media_prev",
            tool_name="laptop_spotify_control",
            parameters={"action": "previous"},
            reply="Going back to the previous track.",
            spoken_text="Previous track.",
        )

    if re.match(
        r"^(?:shuffle|shuffle\s+(?:my\s+)?(?:spotify|music|playlist)|toggle\s+shuffle)$", low
    ):
        return FastMatch(
            action_id="spotify_shuffle",
            tool_name="laptop_spotify_control",
            parameters={"action": "shuffle"},
            reply="Toggled Spotify shuffle.",
            spoken_text="Shuffle toggled.",
        )

    # ------------------------------------------------------------
    # 2. PHYSICS WALLAH (PW) STUDY SHORTCUTS
    # ------------------------------------------------------------
    if re.match(
        r"^(?:(?:open|launch|start|show)\s+)?(?:pw|physics\s*wallah)(?:\s+study(?:\s+portal)?)?$",
        low,
    ):
        return FastMatch(
            action_id="pw_study",
            tool_name="laptop_pw_control",
            parameters={"action": "study"},
            reply="Opening Physics Wallah now.",
            spoken_text="Opening Physics Wallah.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+batches|my\s+batches|batches\s+on\s+pw)$", low):
        return FastMatch(
            action_id="pw_batches",
            tool_name="laptop_pw_control",
            parameters={"action": "batches"},
            reply="Opening your PW batches.",
            spoken_text="Opening PW batches.",
        )

    if re.match(
        r"^(?:open|show)\s+(?:pw\s+tests?|pw\s+test\s*series|test\s*series\s+on\s+pw)$", low
    ):
        return FastMatch(
            action_id="pw_tests",
            tool_name="laptop_pw_control",
            parameters={"action": "tests"},
            reply="Opening PW test series.",
            spoken_text="Opening PW tests.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+dpp|my\s+dpp|dpp)$", low):
        return FastMatch(
            action_id="pw_dpp",
            tool_name="laptop_pw_control",
            parameters={"action": "dpp"},
            reply="Opening your PW DPPs.",
            spoken_text="Opening PW DPP.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+library|pw\s+notes)$", low):
        return FastMatch(
            action_id="pw_library",
            tool_name="laptop_pw_control",
            parameters={"action": "library"},
            reply="Opening PW Library.",
            spoken_text="Opening PW library.",
        )

    m_pw = re.match(
        r"^(?:play|open|search|watch)\s+(?:pw|physics\s*wallah)\s+(.+?)(?:\s+lecture)?$",
        text,
        re.IGNORECASE,
    )
    if m_pw:
        topic = m_pw.group(1).strip()
        if topic and topic.lower() not in ("study", "batches", "tests", "test series", "dpp", "library"):
            return FastMatch(
                action_id="pw_lecture",
                tool_name="laptop_pw_control",
                parameters={"action": "search_lecture", "query": topic},
                reply=f"Pulling up {topic} on Physics Wallah.",
                spoken_text=f"Opening PW {topic}.",
            )

    # ------------------------------------------------------------
    # 3. YOUTUBE AUTOPLAY & INSTANT WEB SEARCH (GUARDIAN-GATED FOR ENTERTAINMENT)
    # ------------------------------------------------------------
    m_yt1 = re.match(r"^(?:play|watch|open)\s+(.+?)\s+on\s+youtube$", text, re.IGNORECASE)
    m_yt2 = re.match(r"^youtube\s+(?:play|watch)\s+(.+)$", text, re.IGNORECASE)
    m_yt3 = re.match(r"^search\s+youtube\s+for\s+(.+)$", text, re.IGNORECASE)
    m_yt4 = re.match(r"^open\s+youtube\s+for\s+(.+)$", text, re.IGNORECASE)
    if m_yt1 or m_yt2 or m_yt3 or m_yt4:
        yt_query = (m_yt1 or m_yt2 or m_yt3 or m_yt4).group(1).strip()  # type: ignore[union-attr]
        if not _is_yt_study_topic(yt_query) and focus_guardian.is_entertainment_yt_locked():
            return _yt_blocked_refusal()
        return FastMatch(
            action_id="youtube_play",
            tool_name="laptop_youtube_play",
            parameters={"query": yt_query},
            reply=f"Playing {yt_query} on YouTube.",
            spoken_text=f"Playing {yt_query} on YouTube.",
        )

    if re.match(r"^(?:open|launch|start)\s+youtube$", low):
        if focus_guardian.is_entertainment_yt_locked():
            return _yt_blocked_refusal()
        return FastMatch(
            action_id="youtube_open",
            tool_name="laptop_youtube_play",
            parameters={},
            reply="Opening YouTube.",
            spoken_text="Opening YouTube.",
        )

    m_google = re.match(r"^(?:google|search\s+google\s+for|search\s+for)\s+(.+)$", text, re.IGNORECASE)
    if m_google:
        gq = m_google.group(1).strip()
        return FastMatch(
            action_id="google_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "google_search", "query": gq},
            reply=f"Searching Google for {gq}.",
            spoken_text=f"Searching Google for {gq}.",
        )

    m_wolfram = re.match(r"^wolfram(?:\s+alpha)?\s+(.+)$", text, re.IGNORECASE)
    if m_wolfram:
        wq = m_wolfram.group(1).strip()
        return FastMatch(
            action_id="wolfram_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "wolfram", "query": wq},
            reply=f"Checking WolframAlpha for {wq}.",
            spoken_text="Checking WolframAlpha.",
        )

    m_wiki = re.match(r"^(?:wikipedia|wiki)\s+(.+)$", text, re.IGNORECASE)
    if m_wiki:
        wk = m_wiki.group(1).strip()
        return FastMatch(
            action_id="wikipedia_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "wikipedia", "query": wk},
            reply=f"Opening Wikipedia for {wk}.",
            spoken_text="Opening Wikipedia.",
        )

    # ------------------------------------------------------------
    # 4. INSTANT WORKSPACE ROUTINES
    # ------------------------------------------------------------
    routine_map = {
        "coding mode": ("coding_mode", "Spinning up Coding Mode now."),
        "focus mode": ("focus_mode", "Locking in Focus Mode."),
        "chill mode": ("chill_mode", "Switching to Chill Mode."),
    }
    clean_routine = re.sub(r"^(?:activate|start|enable|turn\s+on)\s+", "", low).strip()
    if clean_routine in routine_map:
        rid, msg = routine_map[clean_routine]
        return FastMatch(
            action_id=f"routine_{rid}",
            tool_name="laptop_run_routine",
            parameters={"routine": rid},
            reply=msg,
            spoken_text=msg,
        )

    # ------------------------------------------------------------
    # 5. VOLUME, BRIGHTNESS, BROWSER & WINDOWS CONTROLS
    # ------------------------------------------------------------
    if re.match(
        r"^(?:volume\s+up|louder|turn\s+up(?:\s+the)?\s+volume|turn\s+(?:the\s+)?volume\s+up|increase\s+volume)$",
        low,
    ):
        return FastMatch(
            action_id="volume_up",
            tool_name="laptop_system_control",
            parameters={"action": "volume_up"},
            reply="Turned volume up.",
            spoken_text="Volume up.",
        )

    if re.match(
        r"^(?:volume\s+down|quieter|lower(?:\s+the)?\s+volume|turn\s+down(?:\s+the)?\s+volume|turn\s+(?:the\s+)?volume\s+down|decrease\s+volume)$",
        low,
    ):
        return FastMatch(
            action_id="volume_down",
            tool_name="laptop_system_control",
            parameters={"action": "volume_down"},
            reply="Turned volume down.",
            spoken_text="Volume down.",
        )

    if re.match(r"^(?:un)?mute(?:\s+(?:the\s+)?(?:laptop|audio|sound|volume))?$", low):
        return FastMatch(
            action_id="mute",
            tool_name="laptop_system_control",
            parameters={"action": "mute"},
            reply="Toggled mute.",
            spoken_text="Toggled mute.",
        )

    if re.match(r"^(?:brightness\s+up|increase\s+brightness|screen\s+brighter|brighter)$", low):
        return FastMatch(
            action_id="brightness_up",
            tool_name="laptop_system_control",
            parameters={"action": "brightness_up"},
            reply="Brightness up.",
            spoken_text="Brightness up.",
        )

    if re.match(r"^(?:brightness\s+down|decrease\s+brightness|dim\s+(?:the\s+)?screen|dimmer)$", low):
        return FastMatch(
            action_id="brightness_down",
            tool_name="laptop_system_control",
            parameters={"action": "brightness_down"},
            reply="Brightness down.",
            spoken_text="Brightness down.",
        )

    browser_map = {
        "new tab": ("new_tab", "Opened a new tab."),
        "open a new tab": ("new_tab", "Opened a new tab."),
        "open new tab": ("new_tab", "Opened a new tab."),
        "close tab": ("close_tab", "Closed tab."),
        "close this tab": ("close_tab", "Closed tab."),
        "next tab": ("next_tab", "Next tab."),
        "previous tab": ("prev_tab", "Previous tab."),
        "prev tab": ("prev_tab", "Previous tab."),
        "fullscreen": ("fullscreen", "Toggled fullscreen."),
        "toggle fullscreen": ("fullscreen", "Toggled fullscreen."),
        "scroll down": ("scroll_down", "Scrolled down."),
        "scroll up": ("scroll_up", "Scrolled up."),
    }
    if low in browser_map:
        bact, bmsg = browser_map[low]
        return FastMatch(
            action_id=f"browser_{bact}",
            tool_name="laptop_browser_automate",
            parameters={"action": bact},
            reply=bmsg,
            spoken_text=bmsg,
        )

    if low in ("minimize all", "show desktop", "hide all windows"):
        return FastMatch(
            action_id="minimize_all",
            tool_name="laptop_system_control",
            parameters={"action": "minimize_all"},
            reply="Showing desktop.",
            spoken_text="Showing desktop.",
        )
    if low in ("snap left", "snap window left"):
        return FastMatch(
            action_id="snap_left",
            tool_name="laptop_desktop_automate",
            parameters={"action": "snap_left"},
            reply="Snapped window left.",
            spoken_text="Snapped left.",
        )
    if low in ("snap right", "snap window right"):
        return FastMatch(
            action_id="snap_right",
            tool_name="laptop_desktop_automate",
            parameters={"action": "snap_right"},
            reply="Snapped window right.",
            spoken_text="Snapped right.",
        )
    if low in ("maximize window", "maximize this window"):
        return FastMatch(
            action_id="maximize_window",
            tool_name="laptop_desktop_automate",
            parameters={"action": "maximize_window"},
            reply="Maximized window.",
            spoken_text="Maximized.",
        )
    if low in ("minimize window", "minimize this window"):
        return FastMatch(
            action_id="minimize_window",
            tool_name="laptop_desktop_automate",
            parameters={"action": "minimize_window"},
            reply="Minimized window.",
            spoken_text="Minimized.",
        )
    if low in ("switch window", "alt tab", "next window"):
        return FastMatch(
            action_id="switch_window",
            tool_name="laptop_system_control",
            parameters={"action": "switch_window"},
            reply="Switched window.",
            spoken_text="Switched.",
        )
    if low in ("lock screen", "lock laptop", "lock computer", "lock windows"):
        return FastMatch(
            action_id="lock_screen",
            tool_name="laptop_system_control",
            parameters={"action": "lock_screen"},
            reply="Locking laptop now.",
            spoken_text="Locking laptop.",
        )
    if low in ("take a screenshot", "screenshot", "save screenshot", "capture screenshot"):
        return FastMatch(
            action_id="screenshot_save",
            tool_name="laptop_system_control",
            parameters={"action": "screenshot_save"},
            reply="Saved screenshot to Desktop.",
            spoken_text="Saved screenshot.",
        )

    # ------------------------------------------------------------
    # 6. INSTANT APP LAUNCHER (30+ APPS)
    # ------------------------------------------------------------
    m_app = re.match(r"^(?:open|launch|start)\s+(?:the\s+|my\s+)?(.+)$", text, re.IGNORECASE)
    if m_app:
        raw_app = m_app.group(1).strip().lower()
        if raw_app in APP_ALIASES:
            app_key, app_label = APP_ALIASES[raw_app]
            return FastMatch(
                action_id=f"open_{app_key}",
                tool_name="laptop_open_app",
                parameters={"app": app_key},
                reply=f"On it—opening {app_label}.",
                spoken_text=f"Opening {app_label}.",
            )

    return None


def match_and_dispatch(
    raw_text: str,
    execute_fn: Callable[[str, Dict[str, Any]], Any],
    dry_run: bool = False,
) -> Dict[str, Any]:
    """
    Matches natural commands in < 5ms and launches local automation asynchronously
    in a daemon thread BEFORE returning HTTP JSON so Windows actions start immediately.
    """
    t0 = time.perf_counter()
    clean = _normalize_command(raw_text)
    matched = _match_intent(clean)

    if not matched:
        return {
            "ok": True,
            "matched": False,
            "normalized": clean,
            "dispatch_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

    if not dry_run:
        if matched.on_match:
            try:
                matched.on_match()
            except Exception:
                pass
        if not matched.skip_thread:
            def _run_bg() -> None:
                try:
                    execute_fn(matched.tool_name, matched.parameters)
                except Exception:
                    pass

            threading.Thread(
                target=_run_bg, daemon=True, name=f"jarvis-fast-{matched.action_id}"
            ).start()

    out: Dict[str, Any] = {
        "ok": True,
        "matched": True,
        "dry_run": dry_run,
        "blocked_by_guardian": matched.blocked_by_guardian,
        "action_id": matched.action_id,
        "tool_name": matched.tool_name,
        "parameters": matched.parameters,
        "reply": matched.reply,
        "spoken_text": matched.spoken_text,
        "dispatch_ms": round((time.perf_counter() - t0) * 1000, 2),
    }
    if matched.mood_theme:
        out["mood_theme"] = matched.mood_theme
    if matched.hud_mode_tag:
        out["hud_mode_tag"] = matched.hud_mode_tag
    if matched.guardian:
        out["guardian"] = matched.guardian
    if matched.ui_action:
        out["ui_action"] = matched.ui_action
    if matched.timer_seconds:
        out["timer_seconds"] = matched.timer_seconds
    if matched.timer_label:
        out["timer_label"] = matched.timer_label
    return out
