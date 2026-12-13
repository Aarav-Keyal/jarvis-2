# J.A.R.V.I.S. 2.0 (Mark V — Instant Fast-Trigger Edition) — Cross-Platform AI Operating System Suite

> **10-Layer Cinema 3D Holographic Sphere** + **Sub-Second Python Fast-Trigger (Spotify / PW / Apps / Media)** + **Continuous `"Jarvis"` → `"End"` Voice Loop** + **Logitech-First Single-Camera Vision** + **Badassium 3D CAD Lab** + **Hologram Forge Physics/AI Studio** + **15 Holographic Widgets** across **Windows 11 Desktop**, **Worldwide iPadOS PWA**, and **Native Installable Android APK**.

---

## Architecture Overview

```text
JARVIS_2.0_MASTER/
├── apps/hud/                 # React 19 + TypeScript + Vite + Three.js GLSL + Tailwind v4 + Capacitor 6 Android
├── services/laptop_agent/    # Modular FastAPI Windows 11 OS Engine (port 8000): fast_trigger_engine, spotify_engine, pw_engine, browser_engine, desktop_automation
├── launchers/                # 1-Click Windows 11 Launcher, Cloudflare Tunnel & Local APK Builder
└── .github/workflows/        # Automated GitHub Pages PWA deploy + GitHub Actions Android APK builder
```

### Key Features
- **10-Layer Cinema 3D Holographic Sphere (`Three.js` + Custom GLSL + `UnrealBloomPass`)**:
  - 4-octave domain-warped liquid plasma core, refractive chromatic Fresnel containment glass shell, dual counter-rotating geodesic neural webs with 64 traveling synapse pulses, 36 FFT-reactive volumetric light rays, 4 brushed-scanline holographic arc ribbons, 3 bracketed telemetry compass rings, and 9,000 depth-bokeh stardust particles.
  - Real-time Web Audio API FFT spectrum reactivity for **both** Microphone input (`LISTENING`) and TTS speech playback (`SPEAKING`), plus cadence envelope fallback for British system voices.
  - Smooth GPU color morphing across **5 Themes**: `Molten Gold`, `Emerald Matrix`, `Arc Cyan`, `Neural Violet`, and `Crimson Protocol`.
  - Automatic 2D Canvas Fibonacci fallback if WebGL is unavailable.
- **Zero-Clutter Zen Viewport & `✨ Features` Matrix**: Clean open-sky holographic screen by default with whisper-thin Liquid Glass Top Bar & bottom capsule. Click **`✨ Features`** (or say *"open features"*) to browse, search, and 1-click activate 30+ capabilities and natural voice phrases.
- **12 Draggable Holographic Widgets (`apps/hud/src/widgets/`)**: Scientific Calculator, Live Optics Webcam (guaranteed hardware LED-off close), Focus Sprint Timer, Millisecond Stopwatch, Spotify Media Deck (with live `/api/now-playing`), Laptop Vitals Gauges, Scratchpad (syncs to Cloud Vault), STEM Unit & Base Converter, Searchable 118-Element Periodic Table, Interactive 2D Math Grapher, Apple Pencil/Mouse Holographic Whiteboard (`Ask J.A.R.V.I.S.`), and IST Clock & Countdown Radar.
- **Continuous `"Jarvis"` → `"End"` Voice Loop + Sub-Second Python Fast-Trigger (`<30ms`)**: Say `"Jarvis"` once to talk continuously turn-by-turn with zero wakeup repetition (and say `"End"` anytime to return silently to Wake Standby). On Windows 11 (`127.0.0.1:8000`), `fast_trigger_engine.py` executes Spotify playlists/songs, Physics Wallah portals, YouTube autoplay, apps, and volume immediately in parallel threads—bypassing cloud latency completely.
- **Modular Windows 11 Automation Suite (`services/laptop_agent/`)**: Dedicated `spotify_engine.py`, `pw_engine.py`, `browser_engine.py`, and `desktop_automation.py` modules powering Spotify playlist/song playback, Physics Wallah section navigation, Chrome/YouTube autoplay, Win32 window management, and Vision Studio (`port 8010`) bridging.
- **6 Persona Modes**: `Auto`, `Executive`, `Math Olympiad` (KaTeX math rendering), `Exam Hack`, `Architect`, and `Deep Focus`.
- **Tri-Tier Voice Engine**: Local ElevenLabs key-rotation pool (`:8000/api/tts`) → Cloud n8n TTS (`/jarvis-tts`) → British System Speech (`en-GB`).
- **Smart 3-Tier Vision Cortex, Command Vault Drawer & Offline Queue**: Stores chat history in IndexedDB, queues offline text commands for replay, and exports Markdown (`.md`) transcripts.
- **Zero Hardcoded Secrets**: No access tokens or API keys are embedded in cloud or APK bundles. Pair any device once via **Onboarding Gate**, **1-Tap `#token=` Link**, or **Live QR Code**.

---

## 1. Windows 11 Desktop Suite

1. **Optional Secrets Setup** (stay gitignored):
   - Copy `services/laptop_agent/.env.example` → `services/laptop_agent/.env` and set `JARVIS_PC_TOKEN` if you want authenticated local/tunnel access.
   - Copy `services/laptop_agent/elevenlabs_keys.example.txt` → `services/laptop_agent/elevenlabs_keys.txt` and paste one ElevenLabs key per line.
2. **Launch Everything in 1 Click**:
   - Double-click **`launchers\Start_JARVIS_2.0_Complete.bat`**.
   - Automatically verifies Python packages, builds `apps\hud\dist` if missing, detects optional Vision Studio (`port 8010`), launches `jarvis_laptop_agent.py` (`port 8000`), and opens the HUD in sleek **Chrome App Mode**.

### Worldwide Remote Laptop Control (Cloudflare Tunnel)
1. Keep `Start_JARVIS_2.0_Complete.bat` running on your Windows 11 laptop.
2. Double-click **`launchers\Start_JARVIS_Remote_Tunnel.bat`**.
3. Copy the temporary `https://....trycloudflare.com` URL into **Settings → Windows Laptop Agent URL** (or generate a new **1-Tap Pairing QR** from your laptop).

---

## 2. Worldwide iPad Air (M3) & Web PWA

Live URL: **[https://aarav-keyal.github.io/jarvis-2/](https://aarav-keyal.github.io/jarvis-2/)**

1. On your Windows Laptop HUD, open **Settings (⚙️)** → enter your `X-Jarvis-Token` → click **QR** (or **Copy Link**).
2. Scan the QR code with your iPad Air Camera (or open the `#token=...` link in Safari). The token is saved locally and instantly scrubbed from the URL bar.
3. In iPadOS Safari, tap **Share → Add to Home Screen** to install J.A.R.V.I.S. 2.0 as a full-screen standalone app with the Arc Reactor icon.

> Note: Enable **GitHub Pages → Source: GitHub Actions** in your repository Settings (`Settings → Pages`) so `.github/workflows/deploy-pages.yml` deploys automatically on every push to `main`.

---

## 3. Native Installable Android APK

### Option A: Automated GitHub Actions Build (Recommended)
1. Push to `main` (or trigger **Build J.A.R.V.I.S. 2.0 Android APK** in the **Actions** tab).
2. Download **`JARVIS-2.0-Mark-II.apk`** from **GitHub Releases** or the workflow **Artifacts** section.
3. Install the APK on your Android device, allow Microphone & Camera permissions when prompted, and pair once via your `X-Jarvis-Token` or 1-Tap Pairing Link.

### Option B: Local Build (When JDK 17 + Android SDK are installed)
Double-click **`launchers\Build_Android_APK_Local.bat`** to compile `launchers\JARVIS-2.0-Mark-II.apk` directly on Windows.
