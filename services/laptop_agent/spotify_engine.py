"""Complete Windows Spotify Automation, Now-Playing Detector & Playlist/Song Autoplay."""

from __future__ import annotations

import os
import time
import urllib.parse
from typing import Any, Dict, Optional

import psutil

from desktop_automation import (
    enum_visible_windows,
    find_desktop_shortcut,
    focus_hwnd,
    open_url_reliably,
    press_safe_hotkey,
    send_vk,
    set_clipboard_text,
    type_text_safely,
)

try:
    import pyautogui
except ImportError:
    pyautogui = None  # type: ignore

DEFAULT_PLAYLIST_NAME = "Pending Work Completion @261213.8"
IDLE_TITLES = {"spotify", "spotify free", "spotify premium", "drag", ""}


def find_spotify_window() -> Optional[Dict[str, Any]]:
    spotify_pids = set()
    for proc in psutil.process_iter(["pid", "name"]):
        try:
            if (proc.info.get("name") or "").lower() == "spotify.exe":
                spotify_pids.add(proc.info["pid"])
        except Exception:
            continue

    if not spotify_pids:
        return None

    for w in enum_visible_windows():
        if w["pid"] in spotify_pids and w["width"] > 200:
            return w
    return None


def get_now_playing() -> Dict[str, Any]:
    win = find_spotify_window()
    if not win:
        return {
            "ok": True,
            "spotify_running": False,
            "playing": False,
            "artist": "",
            "title": "",
            "raw_title": "",
        }

    raw = win["title"].strip()
    lower = raw.lower()
    if lower in IDLE_TITLES or " - " not in raw:
        return {
            "ok": True,
            "spotify_running": True,
            "playing": False,
            "artist": "",
            "title": "",
            "raw_title": raw,
        }

    artist, track = raw.split(" - ", 1)
    return {
        "ok": True,
        "spotify_running": True,
        "playing": True,
        "artist": artist.strip(),
        "title": track.strip(),
        "raw_title": raw,
    }


def launch_and_focus_spotify() -> Optional[Dict[str, Any]]:
    win = find_spotify_window()
    if win:
        focus_hwnd(win["hwnd"])
        time.sleep(0.12)
        return win

    spotify_exe = os.path.expandvars(r"%APPDATA%\Spotify\Spotify.exe")
    if os.path.exists(spotify_exe):
        import subprocess

        subprocess.Popen([spotify_exe])
    else:
        try:
            os.startfile("spotify:")
        except Exception:
            shortcut = find_desktop_shortcut(["spotify"])
            if shortcut:
                os.startfile(shortcut)
            else:
                open_url_reliably("https://open.spotify.com")
                return None

    for _ in range(25):
        time.sleep(0.2)
        win = find_spotify_window()
        if win:
            focus_hwnd(win["hwnd"])
            time.sleep(0.22)
            return win
    return None


def _normalize_spotify_uri(raw: str) -> Optional[str]:
    s = (raw or "").strip()
    if not s:
        return None
    if s.startswith("spotify:"):
        return s
    if "open.spotify.com/" in s:
        # https://open.spotify.com/playlist/XYZ?si=... -> spotify:playlist:XYZ
        parts = s.split("open.spotify.com/", 1)[1].split("?", 1)[0].strip("/").split("/")
        if len(parts) >= 2:
            return f"spotify:{parts[0]}:{parts[1]}"
    return None


def open_spotify_only() -> str:
    """Open or focus Spotify desktop immediately without altering playback queue."""
    win = find_spotify_window()
    if win:
        focus_hwnd(win["hwnd"])
        return "Focused Spotify on your laptop, Sir."
    win = launch_and_focus_spotify()
    return "Opened Spotify on your laptop, Sir." if win else "Opened Spotify Web Player, Sir."


def _search_and_autoplay_in_spotify(query: str) -> str:
    win = launch_and_focus_spotify()
    if not win:
        return f"Opened Spotify Web Player for '{query}', Sir."

    focus_hwnd(win["hwnd"])
    time.sleep(0.15)

    if pyautogui is not None:
        # Spotify Quick Search palette (Ctrl+K) reliably jumps to & plays top playlists/tracks
        press_safe_hotkey("ctrl+k")
        time.sleep(0.24)
        press_safe_hotkey("ctrl+a")
        time.sleep(0.04)
        type_text_safely(query)
        time.sleep(0.55)
        pyautogui.press("enter")
        time.sleep(0.55)
        # If navigating into a playlist page didn't auto-start audio, press Enter or Play VK
        state = get_now_playing()
        if not state["playing"]:
            pyautogui.press("enter")
            time.sleep(0.35)
            state = get_now_playing()
            if not state["playing"]:
                send_vk(0xB3, 1)
                time.sleep(0.22)
                state = get_now_playing()

        if state["playing"] and state["title"]:
            return f"Playing '{state['title']}' by {state['artist']} on Spotify, Sir."
        return f"Opened and started '{query}' on Spotify, Sir."

    # Fallback via Spotify URI search if pyautogui unavailable
    os.startfile("spotify:search:" + urllib.parse.quote(query))
    return f"Opened Spotify search for '{query}', Sir."


def handle_spotify_control(params: Dict[str, Any]) -> str:
    act = str(params.get("action") or "play").strip().lower()
    query = str(
        params.get("query") or params.get("song") or params.get("track") or params.get("playlist") or ""
    ).strip()

    if act in ("now_playing", "status", "current"):
        np = get_now_playing()
        if np["playing"]:
            return f"Currently playing on Spotify, Sir: '{np['title']}' by {np['artist']}."
        if np["spotify_running"]:
            return "Spotify is open on your laptop, currently paused, Sir."
        return "Spotify is not currently running on your laptop, Sir."

    if act in ("play_my_playlist", "my_playlist", "play_playlist", "playlist"):
        playlist_name = query or DEFAULT_PLAYLIST_NAME
        env_uri = _normalize_spotify_uri(str(params.get("uri") or os.getenv("SPOTIFY_MY_PLAYLIST_URI", "")))
        if env_uri:
            os.startfile(env_uri)
            time.sleep(1.5)
            win = find_spotify_window()
            if win:
                focus_hwnd(win["hwnd"])
            state = get_now_playing()
            if not state["playing"] and pyautogui is not None:
                pyautogui.press("enter")
                time.sleep(0.4)
                if not get_now_playing()["playing"]:
                    send_vk(0xB3, 1)
            return f"Started your playlist '{playlist_name}' on Spotify, Sir."
        return _search_and_autoplay_in_spotify(playlist_name)

    if act in ("open", "launch", "focus") and not query:
        return open_spotify_only()

    if act in ("play_song", "play_track", "search_play", "search") or (act == "play" and query):
        if not query:
            return _search_and_autoplay_in_spotify(DEFAULT_PLAYLIST_NAME)
        return _search_and_autoplay_in_spotify(query)

    if act in ("play", "resume"):
        launch_and_focus_spotify()
        state = get_now_playing()
        if not state["playing"]:
            send_vk(0xB3, 1)
        return "Resumed Spotify playback, Sir."

    if act in ("pause", "stop"):
        state = get_now_playing()
        if state["playing"]:
            send_vk(0xB3, 1)
            return "Paused Spotify playback, Sir."
        return "Spotify is already paused, Sir."

    if act in ("play_pause", "toggle"):
        send_vk(0xB3, 1)
        return "Toggled Spotify playback, Sir."

    if act in ("next", "skip", "next_track"):
        send_vk(0xB0, 1)
        time.sleep(0.45)
        np = get_now_playing()
        if np["playing"]:
            return f"Skipped to '{np['title']}' by {np['artist']}, Sir."
        return "Skipped to the next track on Spotify, Sir."

    if act in ("previous", "prev", "back", "previous_track"):
        send_vk(0xB1, 1)
        time.sleep(0.45)
        np = get_now_playing()
        if np["playing"]:
            return f"Returned to '{np['title']}' by {np['artist']}, Sir."
        return "Returned to the previous track on Spotify, Sir."

    if act == "shuffle":
        win = launch_and_focus_spotify()
        if win:
            press_safe_hotkey("ctrl+s")
        return "Toggled Spotify shuffle, Sir."

    if act == "repeat":
        win = launch_and_focus_spotify()
        if win:
            press_safe_hotkey("ctrl+r")
        return "Toggled Spotify repeat mode, Sir."

    if act in ("like", "save", "favorite"):
        win = launch_and_focus_spotify()
        if win and pyautogui is not None:
            pyautogui.hotkey("alt", "shift", "b")
        return "Toggled Spotify Liked Songs, Sir."

    if act == "volume_up":
        send_vk(0xAF, 5)
        return "Turned volume up, Sir."

    if act == "volume_down":
        send_vk(0xAE, 5)
        return "Turned volume down, Sir."

    if act == "mute":
        send_vk(0xAD, 1)
        return "Toggled mute, Sir."

    set_clipboard_text(query)
    return launch_and_focus_spotify() and "Opened Spotify on your laptop, Sir." or "Opened Spotify Web Player, Sir."
