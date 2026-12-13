"""J.A.R.V.I.S. 2.0 (Mark V) — Sub-Second Python Fast-Trigger Engine.

Matches everyday Spotify, Physics Wallah, YouTube, Windows app, browser tab,
and hardware/window controls in < 5ms and launches execution immediately in
a non-blocking daemon thread BEFORE returning the HTTP JSON response.
"""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, Optional

WAKE_FILLER_RE = re.compile(
    r"^(?:(?:hey|ok|okay|hi|yo)\s+)?(?:jarvis|jarvish|jarves|jarvas)[\s,.:;-]*",
    re.IGNORECASE,
)
POLITE_PREFIX_RE = re.compile(
    r"^(?:please|can\s+you|could\s+you|would\s+you|kindly|just|go\s+ahead\s+and)\s+",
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
    "shapr3d": ("shapr3d", "Shapr3D"),
    "shapr 3d": ("shapr3d", "Shapr3D"),
    "shapr": ("shapr3d", "Shapr3D"),
}


@dataclass(frozen=True)
class FastMatch:
    action_id: str
    tool_name: str
    parameters: Dict[str, Any]
    reply: str
    spoken_text: str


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


def _match_intent(text: str) -> Optional[FastMatch]:
    if not text:
        return None
    low = text.lower()

    # ------------------------------------------------------------
    # 1. SPOTIFY & MUSIC PLAYBACK
    # ------------------------------------------------------------
    if re.match(r"^(?:open|launch|start|show|focus)\s+(?:my\s+|the\s+)?spotify(?:\s+app)?$", low):
        return FastMatch(
            action_id="spotify_open",
            tool_name="laptop_open_app",
            parameters={"app": "spotify"},
            reply="Opening Spotify, Sir.",
            spoken_text="Opening Spotify, Sir.",
        )

    if re.match(
        r"^(?:play|open|start|put\s+on)\s+(?:my\s+playlist|my\s+songs|pending\s+work(?:\s+completion)?(?:\s+playlist)?|playlist)$",
        low,
    ) or re.search(r"\bplay\s+(?:my\s+)?playlist\b", low):
        return FastMatch(
            action_id="spotify_playlist",
            tool_name="laptop_spotify_control",
            parameters={"action": "play_my_playlist"},
            reply="Playing your playlist on Spotify, Sir.",
            spoken_text="Playing your playlist on Spotify, Sir.",
        )

    # Play song on Spotify (explicit "on spotify", "spotify play", or generic "play <song>")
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
            reply=f"Playing {song_query} on Spotify, Sir.",
            spoken_text=f"Playing {song_query} on Spotify, Sir.",
        )

    if re.match(
        r"^(?:pause|pause\s+(?:the\s+)?(?:music|song|songs|track|spotify|playback))$", low
    ):
        return FastMatch(
            action_id="media_pause",
            tool_name="laptop_spotify_control",
            parameters={"action": "pause"},
            reply="Paused playback, Sir.",
            spoken_text="Paused, Sir.",
        )

    if re.match(
        r"^(?:resume|unpause|continue)(?:\s+(?:the\s+)?(?:music|song|songs|track|spotify|playback))?$",
        low,
    ):
        return FastMatch(
            action_id="media_resume",
            tool_name="laptop_spotify_control",
            parameters={"action": "play"},
            reply="Resuming music, Sir.",
            spoken_text="Resuming, Sir.",
        )

    if re.match(r"^(?:next\s+(?:song|track)|skip(?:\s+(?:this\s+)?(?:song|track))?)$", low):
        return FastMatch(
            action_id="media_next",
            tool_name="laptop_spotify_control",
            parameters={"action": "next"},
            reply="Next track, Sir.",
            spoken_text="Next track, Sir.",
        )

    if re.match(
        r"^(?:prev(?:ious)?\s+(?:song|track)|last\s+(?:song|track)|go\s+back\s+a\s+(?:song|track))$",
        low,
    ):
        return FastMatch(
            action_id="media_prev",
            tool_name="laptop_spotify_control",
            parameters={"action": "previous"},
            reply="Previous track, Sir.",
            spoken_text="Previous track, Sir.",
        )

    if re.match(
        r"^(?:shuffle|shuffle\s+(?:my\s+)?(?:spotify|music|playlist)|toggle\s+shuffle)$", low
    ):
        return FastMatch(
            action_id="spotify_shuffle",
            tool_name="laptop_spotify_control",
            parameters={"action": "shuffle"},
            reply="Toggled Spotify shuffle, Sir.",
            spoken_text="Toggled shuffle, Sir.",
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
            reply="Opening Physics Wallah, Sir.",
            spoken_text="Opening Physics Wallah, Sir.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+batches|my\s+batches|batches\s+on\s+pw)$", low):
        return FastMatch(
            action_id="pw_batches",
            tool_name="laptop_pw_control",
            parameters={"action": "batches"},
            reply="Opening Physics Wallah batches, Sir.",
            spoken_text="Opening PW batches, Sir.",
        )

    if re.match(
        r"^(?:open|show)\s+(?:pw\s+tests?|pw\s+test\s*series|test\s*series\s+on\s+pw)$", low
    ):
        return FastMatch(
            action_id="pw_tests",
            tool_name="laptop_pw_control",
            parameters={"action": "tests"},
            reply="Opening Physics Wallah test series, Sir.",
            spoken_text="Opening PW tests, Sir.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+dpp|my\s+dpp|dpp)$", low):
        return FastMatch(
            action_id="pw_dpp",
            tool_name="laptop_pw_control",
            parameters={"action": "dpp"},
            reply="Opening Physics Wallah DPP, Sir.",
            spoken_text="Opening PW DPP, Sir.",
        )

    if re.match(r"^(?:open|show)\s+(?:pw\s+library|pw\s+notes)$", low):
        return FastMatch(
            action_id="pw_library",
            tool_name="laptop_pw_control",
            parameters={"action": "library"},
            reply="Opening Physics Wallah library, Sir.",
            spoken_text="Opening PW library, Sir.",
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
                reply=f"Opening Physics Wallah for {topic}, Sir.",
                spoken_text=f"Opening PW {topic}, Sir.",
            )

    # ------------------------------------------------------------
    # 3. YOUTUBE AUTOPLAY & INSTANT WEB SEARCH
    # ------------------------------------------------------------
    m_yt1 = re.match(r"^(?:play|watch|open)\s+(.+?)\s+on\s+youtube$", text, re.IGNORECASE)
    m_yt2 = re.match(r"^youtube\s+(?:play|watch)\s+(.+)$", text, re.IGNORECASE)
    if m_yt1 or m_yt2:
        yt_query = (m_yt1 or m_yt2).group(1).strip()  # type: ignore[union-attr]
        return FastMatch(
            action_id="youtube_play",
            tool_name="laptop_youtube_play",
            parameters={"query": yt_query},
            reply=f"Playing {yt_query} on YouTube, Sir.",
            spoken_text=f"Playing {yt_query} on YouTube, Sir.",
        )

    if re.match(r"^(?:open|launch|start)\s+youtube$", low):
        return FastMatch(
            action_id="youtube_open",
            tool_name="laptop_youtube_play",
            parameters={},
            reply="Opening YouTube, Sir.",
            spoken_text="Opening YouTube, Sir.",
        )

    m_google = re.match(r"^(?:google|search\s+google\s+for|search\s+for)\s+(.+)$", text, re.IGNORECASE)
    if m_google:
        gq = m_google.group(1).strip()
        return FastMatch(
            action_id="google_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "google_search", "query": gq},
            reply=f"Searching Google for {gq}, Sir.",
            spoken_text=f"Searching Google for {gq}, Sir.",
        )

    m_wolfram = re.match(r"^wolfram(?:\s+alpha)?\s+(.+)$", text, re.IGNORECASE)
    if m_wolfram:
        wq = m_wolfram.group(1).strip()
        return FastMatch(
            action_id="wolfram_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "wolfram", "query": wq},
            reply=f"Querying WolframAlpha for {wq}, Sir.",
            spoken_text=f"Querying WolframAlpha, Sir.",
        )

    m_wiki = re.match(r"^(?:wikipedia|wiki)\s+(.+)$", text, re.IGNORECASE)
    if m_wiki:
        wk = m_wiki.group(1).strip()
        return FastMatch(
            action_id="wikipedia_search",
            tool_name="laptop_browser_automate",
            parameters={"action": "wikipedia", "query": wk},
            reply=f"Searching Wikipedia for {wk}, Sir.",
            spoken_text=f"Searching Wikipedia, Sir.",
        )

    # ------------------------------------------------------------
    # 4. INSTANT WORKSPACE ROUTINES
    # ------------------------------------------------------------
    routine_map = {
        "study mode": ("study_mode", "Activating Study Mode, Sir."),
        "coding mode": ("coding_mode", "Activating Coding Mode, Sir."),
        "focus mode": ("focus_mode", "Activating Focus Mode, Sir."),
        "chill mode": ("chill_mode", "Activating Chill Mode, Sir."),
        "exam sprint": ("exam_sprint", "Activating Exam Sprint, Sir."),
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
            reply="Volume up, Sir.",
            spoken_text="Volume up, Sir.",
        )

    if re.match(
        r"^(?:volume\s+down|quieter|lower(?:\s+the)?\s+volume|turn\s+down(?:\s+the)?\s+volume|turn\s+(?:the\s+)?volume\s+down|decrease\s+volume)$",
        low,
    ):
        return FastMatch(
            action_id="volume_down",
            tool_name="laptop_system_control",
            parameters={"action": "volume_down"},
            reply="Volume down, Sir.",
            spoken_text="Volume down, Sir.",
        )

    if re.match(r"^(?:un)?mute(?:\s+(?:the\s+)?(?:laptop|audio|sound|volume))?$", low):
        return FastMatch(
            action_id="mute",
            tool_name="laptop_system_control",
            parameters={"action": "mute"},
            reply="Toggled mute, Sir.",
            spoken_text="Toggled mute, Sir.",
        )

    if re.match(r"^(?:brightness\s+up|increase\s+brightness|screen\s+brighter|brighter)$", low):
        return FastMatch(
            action_id="brightness_up",
            tool_name="laptop_system_control",
            parameters={"action": "brightness_up"},
            reply="Brightness up, Sir.",
            spoken_text="Brightness up, Sir.",
        )

    if re.match(r"^(?:brightness\s+down|decrease\s+brightness|dim\s+(?:the\s+)?screen|dimmer)$", low):
        return FastMatch(
            action_id="brightness_down",
            tool_name="laptop_system_control",
            parameters={"action": "brightness_down"},
            reply="Brightness down, Sir.",
            spoken_text="Brightness down, Sir.",
        )

    browser_map = {
        "new tab": ("new_tab", "Opened new tab, Sir."),
        "open a new tab": ("new_tab", "Opened new tab, Sir."),
        "open new tab": ("new_tab", "Opened new tab, Sir."),
        "close tab": ("close_tab", "Closed tab, Sir."),
        "close this tab": ("close_tab", "Closed tab, Sir."),
        "next tab": ("next_tab", "Next tab, Sir."),
        "previous tab": ("prev_tab", "Previous tab, Sir."),
        "prev tab": ("prev_tab", "Previous tab, Sir."),
        "fullscreen": ("fullscreen", "Toggled fullscreen, Sir."),
        "toggle fullscreen": ("fullscreen", "Toggled fullscreen, Sir."),
        "scroll down": ("scroll_down", "Scrolled down, Sir."),
        "scroll up": ("scroll_up", "Scrolled up, Sir."),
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
            reply="Showing desktop, Sir.",
            spoken_text="Showing desktop, Sir.",
        )
    if low in ("snap left", "snap window left"):
        return FastMatch(
            action_id="snap_left",
            tool_name="laptop_desktop_automate",
            parameters={"action": "snap_left"},
            reply="Snapped window left, Sir.",
            spoken_text="Snapped left, Sir.",
        )
    if low in ("snap right", "snap window right"):
        return FastMatch(
            action_id="snap_right",
            tool_name="laptop_desktop_automate",
            parameters={"action": "snap_right"},
            reply="Snapped window right, Sir.",
            spoken_text="Snapped right, Sir.",
        )
    if low in ("maximize window", "maximize this window"):
        return FastMatch(
            action_id="maximize_window",
            tool_name="laptop_desktop_automate",
            parameters={"action": "maximize_window"},
            reply="Maximized window, Sir.",
            spoken_text="Maximized window, Sir.",
        )
    if low in ("minimize window", "minimize this window"):
        return FastMatch(
            action_id="minimize_window",
            tool_name="laptop_desktop_automate",
            parameters={"action": "minimize_window"},
            reply="Minimized window, Sir.",
            spoken_text="Minimized window, Sir.",
        )
    if low in ("switch window", "alt tab", "next window"):
        return FastMatch(
            action_id="switch_window",
            tool_name="laptop_system_control",
            parameters={"action": "switch_window"},
            reply="Switched window, Sir.",
            spoken_text="Switched window, Sir.",
        )
    if low in ("lock screen", "lock laptop", "lock computer", "lock windows"):
        return FastMatch(
            action_id="lock_screen",
            tool_name="laptop_system_control",
            parameters={"action": "lock_screen"},
            reply="Locking your laptop, Sir.",
            spoken_text="Locking laptop, Sir.",
        )
    if low in ("take a screenshot", "screenshot", "save screenshot", "capture screenshot"):
        return FastMatch(
            action_id="screenshot_save",
            tool_name="laptop_system_control",
            parameters={"action": "screenshot_save"},
            reply="Saved screenshot to Desktop, Sir.",
            spoken_text="Saved screenshot, Sir.",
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
                reply=f"Opening {app_label}, Sir.",
                spoken_text=f"Opening {app_label}, Sir.",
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
        def _run_bg() -> None:
            try:
                execute_fn(matched.tool_name, matched.parameters)
            except Exception:
                # Non-blocking background execution never crashes the API server
                pass

        threading.Thread(target=_run_bg, daemon=True, name=f"jarvis-fast-{matched.action_id}").start()

    return {
        "ok": True,
        "matched": True,
        "dry_run": dry_run,
        "action_id": matched.action_id,
        "tool_name": matched.tool_name,
        "parameters": matched.parameters,
        "reply": matched.reply,
        "spoken_text": matched.spoken_text,
        "dispatch_ms": round((time.perf_counter() - t0) * 1000, 2),
    }
