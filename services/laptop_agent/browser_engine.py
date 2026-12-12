"""Smart Chrome Controller, Real YouTube First-Video Autoplay & Web Automation."""

from __future__ import annotations

import re
import time
import urllib.parse
from typing import Any, Dict, Optional

import requests

from desktop_automation import (
    find_window_by_query,
    focus_hwnd,
    open_url_reliably,
    press_safe_hotkey,
)

try:
    import pyautogui
except ImportError:
    pyautogui = None  # type: ignore

YOUTUBE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}


def resolve_first_youtube_video_url(query: str) -> Optional[str]:
    try:
        search_url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote_plus(query)
        resp = requests.get(search_url, headers=YOUTUBE_HEADERS, timeout=4.5)
        if resp.status_code != 200:
            return None
        match = re.search(r'"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"', resp.text)
        if match:
            vid = match.group(1)
            return f"https://www.youtube.com/watch?v={vid}&autoplay=1"
    except Exception:
        pass
    return None


def handle_youtube_play(params: Dict[str, Any]) -> str:
    query = str(params.get("query") or params.get("video") or params.get("song") or "").strip()
    explicit_url = str(params.get("url") or "").strip()

    if explicit_url.startswith(("http://", "https://")) and (
        "youtube.com" in explicit_url or "youtu.be" in explicit_url
    ):
        open_url_reliably(explicit_url)
        return f"Playing YouTube video on your laptop, Sir."

    if not query:
        open_url_reliably("https://www.youtube.com")
        return "Opened YouTube in Chrome, Sir."

    direct_video = resolve_first_youtube_video_url(query)
    if direct_video:
        open_url_reliably(direct_video)
        return f"Auto-playing '{query}' on YouTube, Sir."

    search_url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote_plus(query)
    open_url_reliably(search_url)
    return f"Opened YouTube search for '{query}', Sir."


def _focus_browser() -> bool:
    win = find_window_by_query("chrome") or find_window_by_query("edge")
    if win:
        focus_hwnd(win["hwnd"])
        time.sleep(0.15)
        return True
    return False


def handle_browser_automate(params: Dict[str, Any]) -> str:
    act = str(params.get("action") or "open_url").strip().lower()
    query = str(params.get("query") or "").strip()
    url = str(params.get("url") or "").strip()

    if act == "open_url" and url.startswith(("http://", "https://")):
        open_url_reliably(url)
        return f"Opened {url} in Chrome, Sir."

    if act in ("google_search", "search") and query:
        open_url_reliably("https://www.google.com/search?q=" + urllib.parse.quote_plus(query))
        return f"Opened Google search for '{query}', Sir."

    if act == "youtube_search" and query:
        open_url_reliably("https://www.youtube.com/results?search_query=" + urllib.parse.quote_plus(query))
        return f"Opened YouTube search for '{query}', Sir."

    if act == "wolfram" and query:
        open_url_reliably("https://www.wolframalpha.com/input?i=" + urllib.parse.quote_plus(query))
        return f"Queried WolframAlpha for '{query}', Sir."

    if act == "wikipedia" and query:
        open_url_reliably("https://en.wikipedia.org/wiki/Special:Search?search=" + urllib.parse.quote_plus(query))
        return f"Searched Wikipedia for '{query}', Sir."

    if act == "github_search" and query:
        open_url_reliably("https://github.com/search?q=" + urllib.parse.quote_plus(query))
        return f"Searched GitHub for '{query}', Sir."

    if act == "new_tab":
        _focus_browser()
        press_safe_hotkey("ctrl+t")
        return "Opened a new browser tab, Sir."

    if act == "close_tab":
        _focus_browser()
        press_safe_hotkey("ctrl+w")
        return "Closed the active browser tab, Sir."

    if act == "next_tab":
        _focus_browser()
        press_safe_hotkey("ctrl+tab")
        return "Switched to the next browser tab, Sir."

    if act == "prev_tab":
        _focus_browser()
        press_safe_hotkey("ctrl+shift+tab")
        return "Switched to the previous browser tab, Sir."

    if act == "reopen_tab":
        _focus_browser()
        press_safe_hotkey("ctrl+shift+t")
        return "Reopened the closed browser tab, Sir."

    if act == "refresh":
        _focus_browser()
        press_safe_hotkey("ctrl+r")
        return "Refreshed the active browser page, Sir."

    if act == "fullscreen":
        _focus_browser()
        press_safe_hotkey("f11")
        return "Toggled browser fullscreen, Sir."

    if act in ("scroll_down", "scroll_up") and pyautogui is not None:
        _focus_browser()
        pyautogui.scroll(-550 if act == "scroll_down" else 550)
        return f"Scrolled {'down' if act == 'scroll_down' else 'up'} in Chrome, Sir."

    if url.startswith(("http://", "https://")):
        open_url_reliably(url)
        return f"Opened {url} in Chrome, Sir."

    return f"Browser command '{act}' completed, Sir."
