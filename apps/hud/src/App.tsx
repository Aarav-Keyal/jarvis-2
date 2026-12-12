import { useCallback, useEffect, useRef, useState } from 'react';
import { CommandDock } from './components/CommandDock';
import { CommandDrawer } from './components/CommandDrawer';
import { DiagnosticsOverlay } from './components/DiagnosticsOverlay';
import { FeaturesModal, type FeatureAction } from './components/FeaturesModal';
import { FocusTimerOverlay, formatTimerDigits } from './components/FocusTimerOverlay';
import { FollowupChips } from './components/FollowupChips';
import { HandTrackingOverlay } from './components/HandTrackingOverlay';
import { OnboardingGate } from './components/OnboardingGate';
import { SettingsModal } from './components/SettingsModal';
import { SpeakingStage } from './components/SpeakingStage';
import { TextingStage } from './components/TextingStage';
import { ToastHost } from './components/ToastHost';
import { TopBar } from './components/TopBar';
import { VisorHudOverlay } from './components/VisorHudOverlay';
import {
  isNativeCapacitor,
  loadStoredConfig,
  saveStoredConfig,
  STORAGE_KEYS,
} from './config/defaults';
import { applyDocumentTheme, PERSONA_MAP, THEME_IDS } from './config/themes';
import { audioAnalyzer } from './core/audioAnalyzer';
import { HolographicSphere } from './core/HolographicSphere';
import { checkLaptopHealth, executeLaptopAction, fetchLaptopVitals } from './services/laptopAgentClient';
import { cameraManager } from './services/cameraManager';
import { routeSpatialGesture } from './services/gestureGrammarRouter';
import { handTrackingEngine } from './services/handTrackingEngine';
import { matchLocalFastPath } from './services/localCommandRouter';
import {
  clearSavedMessages,
  enqueueOfflineCommand,
  exportChatAsMarkdown,
  listOfflineQueue,
  loadSavedMessages,
  persistMessage,
  removeOfflineCommand,
} from './services/localDb';
import { fetchN8nDashboard, pingN8nCloud, sendJarvisCommand } from './services/n8nClient';
import { consumeUrlPairing } from './services/pairing';
import { proactiveCopilot } from './services/proactiveCopilot';
import { speechController, type VoiceState } from './services/speechRecognition';
import {
  captureCameraFrame,
  captureDualCameraFrame,
  captureScreenFrame,
  compressImageFile,
} from './services/visionCapture';
import {
  checkVisionRelayHealth,
  triggerVisionStudioRemote,
} from './services/visionRelayClient';
import { voiceEngine } from './services/voiceEngine';
import type {
  AppUsageItem,
  ChatMessage,
  CoreState,
  DashboardResponse,
  DrawerTab,
  FocusTimerState,
  HandTelemetryFrame,
  HoloShaderMode,
  JarvisConfig,
  LaptopVitalsResponse,
  PersonaMode,
  ThemeId,
  ToastItem,
  TtsTier,
  UiMode,
  VisualCapture,
  WidgetId,
  WidgetState,
} from './types/jarvis';
import { getCornerSlotPosition, getSmartWidgetSlot, WidgetManager } from './widgets/WidgetManager';

const INITIAL_WELCOME =
  '**J.A.R.V.I.S. 2.0 (Mark IV — Stark Lab Edition)** online, Sir. All neural modules—**10-Layer 3D Core**, **Mid-Air Hand Tracking**, **Badassium 3D CAD Lab**, **Hologram Forge**, **Iron Man Diagnostics/AR/Visor**, and **15 Holographic Widgets**—are standing by.';

const WIDGET_DEFAULT_WIDTHS: Record<WidgetId, number> = {
  calculator: 300,
  webcam: 320,
  timer: 290,
  stopwatch: 290,
  music: 315,
  vitals: 295,
  scratchpad: 310,
  converter: 315,
  periodic_table: 340,
  grapher: 330,
  whiteboard: 350,
  clock: 295,
  holo_lab: 580,
  forge: 520,
  ar_telemetry: 390,
};

const ACTION_TO_WIDGET: Record<string, WidgetId> = {
  open_widget_calculator: 'calculator',
  open_widget_webcam: 'webcam',
  open_widget_timer: 'timer',
  open_widget_stopwatch: 'stopwatch',
  open_widget_music: 'music',
  open_widget_vitals: 'vitals',
  open_widget_scratchpad: 'scratchpad',
  open_widget_converter: 'converter',
  open_widget_periodic_table: 'periodic_table',
  open_widget_grapher: 'grapher',
  open_widget_whiteboard: 'whiteboard',
  open_widget_clock: 'clock',
  open_widget_holo_lab: 'holo_lab',
  open_widget_forge: 'forge',
  open_widget_ar_telemetry: 'ar_telemetry',
};

export function App() {
  const [config, setConfig] = useState<JarvisConfig>(() => {
    consumeUrlPairing();
    return loadStoredConfig();
  });

  const [uiMode, setUiMode] = useState<UiMode>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.uiMode);
    return saved === 'texting' ? 'texting' : 'speaking';
  });

  const [persona, setPersona] = useState<PersonaMode>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.persona) as PersonaMode | null;
    return saved && saved in PERSONA_MAP ? saved : 'auto';
  });

  const [theme, setTheme] = useState<ThemeId>(() => {
    const savedPersona = (localStorage.getItem(STORAGE_KEYS.persona) as PersonaMode | null) || 'auto';
    return PERSONA_MAP[savedPersona]?.theme ?? 'gold';
  });

  const [coreState, setCoreState] = useState<CoreState>('idle');
  const [coreSubOverride, setCoreSubOverride] = useState<string | null>(null);
  const [shockwaveKey, setShockwaveKey] = useState(0);
  const [hudTag, setHudTag] = useState<string>(() => PERSONA_MAP[persona].hudTag);

  const [cloudOnline, setCloudOnline] = useState(false);
  const [ownerMode, setOwnerMode] = useState(false);
  const [lockdown, setLockdown] = useState(false);
  const [laptopOnline, setLaptopOnline] = useState(false);
  const [visionOnline, setVisionOnline] = useState(false);

  const [busy, setBusy] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
  const [followUpSecsLeft, setFollowUpSecsLeft] = useState(0);
  const [recording, setRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micAlive, setMicAlive] = useState(false);

  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [voiceReply, setVoiceReply] = useState<string | null>(null);
  const [replyDimmed, setReplyDimmed] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceFileUrl, setVoiceFileUrl] = useState<string | undefined>(undefined);
  const [voiceApps, setVoiceApps] = useState<AppUsageItem[]>([]);
  const [voiceExecMs, setVoiceExecMs] = useState<number | undefined>(undefined);
  const [ttsTier, setTtsTier] = useState<TtsTier>('none');
  const [followups, setFollowups] = useState<string[]>([]);

  const [widgets, setWidgets] = useState<WidgetState[]>([]);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [handTrackingActive, setHandTrackingActive] = useState(false);
  const [handTrackingLoading, setHandTrackingLoading] = useState(false);
  const [handDualActive, setHandDualActive] = useState(false);
  const [airDrawMode, setAirDrawMode] = useState(false);
  const [handTelemetry, setHandTelemetry] = useState<HandTelemetryFrame | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [visorHudActive, setVisorHudActive] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('vault');
  const [dashData, setDashData] = useState<DashboardResponse | null>(null);
  const [vitalsData, setVitalsData] = useState<LaptopVitalsResponse | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [timer, setTimer] = useState<FocusTimerState>({
    total: 0,
    remaining: 0,
    running: false,
    label: 'FOCUS SPRINT',
    open: false,
  });

  const configRef = useRef(config);
  configRef.current = config;
  const uiModeRef = useRef(uiMode);
  uiModeRef.current = uiMode;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const personaRef = useRef(persona);
  personaRef.current = persona;
  const liveModeRef = useRef(liveMode);
  liveModeRef.current = liveMode;
  const voiceStateRef = useRef<VoiceState>(voiceState);
  voiceStateRef.current = voiceState;
  const laptopOnlineRef = useRef(laptopOnline);
  laptopOnlineRef.current = laptopOnline;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const coreStateRef = useRef(coreState);
  coreStateRef.current = coreState;
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;
  const handTrackingActiveRef = useRef(handTrackingActive);
  handTrackingActiveRef.current = handTrackingActive;
  const airDrawModeRef = useRef(airDrawMode);
  airDrawModeRef.current = airDrawMode;

  const widgetZRef = useRef(44);
  const replyDimTimerRef = useRef<number | null>(null);
  const fileInputTriggerRef = useRef<(() => void) | null>(null);
  const captureAirDrawRef = useRef<(() => VisualCapture | null) | null>(null);
  const toggleLiveModeRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  const sendCommandRef = useRef<(rawText: string, visual?: VisualCapture | null) => Promise<void>>(
    async () => {}
  );
  const closeAllWidgetsRef = useRef<() => void>(() => {});
  const interruptRef = useRef<() => Promise<void>>(async () => {});
  const gestureCooldownRef = useRef({
    fistResetAt: 0,
    okConfirmAt: 0,
    thumbsUpAt: 0,
    peaceAt: 0,
    punchAt: 0,
    sliceAt: 0,
    shaderIdx: 0,
    clapAt: 0,
    stopAt: 0,
    volumeAt: 0,
    trackAt: 0,
    holoCycleAt: 0,
    snapAt: 0,
    waveAt: 0,
    frameCapAt: 0,
    visorAt: 0,
    slicerToggleAt: 0,
    zenAt: 0,
    throwAt: 0,
    circleAt: 0,
  });

  const presentVoiceReply = useCallback((text: string | null) => {
    if (replyDimTimerRef.current !== null) {
      window.clearTimeout(replyDimTimerRef.current);
      replyDimTimerRef.current = null;
    }
    setVoiceReply(text);
    setReplyDimmed(false);
    if (text) {
      replyDimTimerRef.current = window.setTimeout(() => {
        setReplyDimmed(true);
      }, 20000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (replyDimTimerRef.current !== null) {
        window.clearTimeout(replyDimTimerRef.current);
      }
    };
  }, []);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    void loadSavedMessages().then((saved) => {
      if (!mounted) return;
      if (saved.length > 0) {
        setMessages(saved);
      } else {
        const welcome: ChatMessage = {
          id: `msg_boot_${Date.now()}`,
          role: 'jarvis',
          text: INITIAL_WELCOME,
          createdAt: Date.now(),
          hudTag: 'J.A.R.V.I.S. 2.0 MARK III',
        };
        setMessages([welcome]);
        void persistMessage(welcome);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const appendMessage = useCallback(
    (msg: Omit<ChatMessage, 'id' | 'createdAt'>) => {
      const full: ChatMessage = {
        ...msg,
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, full]);
      void persistMessage(full);
      return full;
    },
    []
  );

  const selectPersona = useCallback(
    (nextPersona: PersonaMode, announce = false) => {
      const spec = PERSONA_MAP[nextPersona] ?? PERSONA_MAP.auto;
      setPersona(nextPersona);
      localStorage.setItem(STORAGE_KEYS.persona, nextPersona);
      setTheme(spec.theme);
      setHudTag(spec.hudTag);
      setShockwaveKey((k) => k + 1);
      if (announce) {
        pushToast(`Mode: ${spec.fullLabel}`);
      }
    },
    [pushToast]
  );

  const selectThemeManual = useCallback(
    (nextTheme: ThemeId, announce = false) => {
      setTheme(nextTheme);
      setShockwaveKey((k) => k + 1);
      if (announce) {
        pushToast(`Core Spectrum: ${nextTheme.toUpperCase()}`);
      }
    },
    [pushToast]
  );

  const selectUiMode = useCallback((next: UiMode) => {
    setUiMode((prev) => {
      if (prev === next) return prev;
      localStorage.setItem(STORAGE_KEYS.uiMode, next);
      audioAnalyzer.playChime(next === 'texting' ? 980 : 1240, 0.06, 0.05);
      if (next === 'texting') {
        voiceEngine.stop();
        if (coreStateRef.current === 'speaking') {
          setCoreState('idle');
        }
      }
      return next;
    });
  }, []);

  const speakResponse = useCallback(async (text: string) => {
    if (!text.trim() || !configRef.current.autoSpeak) {
      setCoreState('idle');
      speechController.setBusy(false);
      return;
    }
    setCoreState('speaking');
    setCoreSubOverride(null);
    const tier = await voiceEngine.speak(text, configRef.current, laptopOnlineRef.current, {
      onStart: (usedTier) => {
        setTtsTier(usedTier);
      },
      onEnd: () => {
        if (coreStateRef.current === 'speaking') {
          setCoreState('idle');
        }
      },
    });
    setTtsTier(tier);
    if (coreStateRef.current === 'speaking') {
      setCoreState('idle');
    }
  }, []);

  const startFocusTimer = useCallback((seconds: number, label = 'FOCUS SPRINT', openOverlay = false) => {
    const clamped = Math.max(10, Math.min(10800, Math.round(Number(seconds) || 1500)));
    setTimer({
      total: clamped,
      remaining: clamped,
      running: true,
      label: label || 'FOCUS SPRINT',
      open: openOverlay,
    });
  }, []);

  useEffect(() => {
    if (!timer.running) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        const nextRem = prev.remaining - 1;
        if (nextRem <= 0) {
          audioAnalyzer.playChime(880, 0.25, 0.1);
          window.setTimeout(() => audioAnalyzer.playChime(1108, 0.35, 0.1), 260);
          pushToast('Focus Sprint Complete, Sir!', 'ok');
          void speakResponse('Focus sprint complete, Sir. Excellent discipline.');
          return { ...prev, remaining: 0, running: false };
        }
        return { ...prev, remaining: nextRem };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer.running, pushToast, speakResponse]);

  const pingSystems = useCallback(async () => {
    const cfg = configRef.current;

    const [laptopHealth, visionHealth] = await Promise.all([
      checkLaptopHealth(cfg),
      checkVisionRelayHealth(cfg),
    ]);
    setLaptopOnline(Boolean(laptopHealth.ok));
    setVisionOnline(Boolean(visionHealth.ok || laptopHealth.vision_studio_online));

    if (cfg.n8nBase && cfg.token) {
      try {
        const cloud = await pingN8nCloud(cfg);
        setCloudOnline(Boolean(cloud.ok));
        setOwnerMode(cloud.mode === 'owner');
        setLockdown(Boolean(cloud.lockdown));
        if (cloud.lockdown) setTheme('crimson');
        return Boolean(cloud.ok);
      } catch {
        setCloudOnline(false);
        return false;
      }
    } else {
      setCloudOnline(false);
      return false;
    }
  }, []);

  const refreshDashboard = useCallback(
    async (extraBody: Record<string, unknown> = { action: 'get' }) => {
      const cfg = configRef.current;
      if (!cfg.token) return;
      try {
        const dash = await fetchN8nDashboard(cfg, extraBody);
        if (dash.ok) {
          setDashData(dash);
          setOwnerMode(dash.mode === 'owner');
          if (cfg.proactiveCopilot !== false) {
            const alert = proactiveCopilot.evaluateMilestones(dash.milestones);
            if (alert) pushToast(alert.toastText, alert.tone);
          }
        }
      } catch {
        // Ignore transient dashboard sync failure
      }
    },
    [pushToast]
  );

  const refreshVitals = useCallback(async () => {
    const cfg = configRef.current;
    if (!laptopOnlineRef.current || !cfg.localAgent) {
      setVitalsData(null);
      return;
    }
    const vitals = await fetchLaptopVitals(cfg);
    if (vitals) {
      setVitalsData(vitals);
      if (typeof vitals.vision_studio_live === 'boolean') {
        setVisionOnline(vitals.vision_studio_live);
      }
      if (cfg.proactiveCopilot !== false) {
        const alert = proactiveCopilot.evaluateVitals(vitals);
        if (alert) {
          pushToast(alert.toastText, alert.tone);
          if (uiModeRef.current === 'speaking') void speakResponse(alert.spokenText);
        }
      }
    }
  }, [pushToast, speakResponse]);

  const openWidget = useCallback(
    (id: WidgetId, payload?: Record<string, unknown>) => {
      widgetZRef.current += 1;
      const nextZ = widgetZRef.current;
      setShockwaveKey((k) => k + 1);
      audioAnalyzer.playChime(920, 0.07, 0.05);

      if (id === 'vitals') void refreshVitals();
      if (id === 'clock') void refreshDashboard();

      setWidgets((prev) => {
        const exists = prev.find((w) => w.id === id);
        if (exists) {
          return prev.map((w) =>
            w.id === id
              ? {
                  ...w,
                  open: true,
                  minimized: false,
                  zIndex: nextZ,
                  payload: payload ? { ...w.payload, ...payload } : w.payload,
                }
              : w
          );
        }
        const openCount = prev.filter((w) => w.open).length;
        const pos = getSmartWidgetSlot(openCount, WIDGET_DEFAULT_WIDTHS[id]);
        return [
          ...prev,
          {
            id,
            open: true,
            minimized: false,
            x: pos.x,
            y: pos.y,
            zIndex: nextZ,
            payload,
          },
        ];
      });
    },
    [refreshDashboard, refreshVitals]
  );

  const focusWidget = useCallback((id: WidgetId) => {
    widgetZRef.current += 1;
    const nextZ = widgetZRef.current;
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: nextZ } : w)));
  }, []);

  const moveWidget = useCallback((id: WidgetId, x: number, y: number) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, x, y } : w)));
  }, []);

  const toggleMinimizeWidget = useCallback((id: WidgetId) => {
    setWidgets((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w))
    );
  }, []);

  const closeWidget = useCallback((id: WidgetId) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const updateHoloPayload = useCallback(
    (patch: Record<string, unknown>) => {
      const exists = widgetsRef.current.some((w) => w.id === 'holo_lab' && w.open);
      if (exists) {
        setWidgets((prev) =>
          prev.map((w) =>
            w.id === 'holo_lab' ? { ...w, payload: { ...w.payload, ...patch } } : w
          )
        );
      } else {
        openWidget('holo_lab', patch);
      }
    },
    [openWidget]
  );

  const toggleHandTracking = useCallback(
    async (forceEnabled?: boolean, forceAirDraw?: boolean) => {
      const targetOn =
        typeof forceEnabled === 'boolean' ? forceEnabled : !handTrackingActiveRef.current;

      if (!targetOn) {
        handTrackingEngine.stop();
        setHandTrackingActive(false);
        setHandTrackingLoading(false);
        setHandDualActive(false);
        setAirDrawMode(false);
        setHandTelemetry(null);
        pushToast('Hand Tracking OFF — cameras released');
        return;
      }

      if (typeof forceAirDraw === 'boolean') {
        setAirDrawMode(forceAirDraw);
        handTrackingEngine.setAirDrawMode(forceAirDraw);
      }

      if (handTrackingEngine.isRunning()) {
        if (forceAirDraw) {
          pushToast('Air-Draw gesture mode ready', 'ok');
        }
        return;
      }

      const ok = await handTrackingEngine.start({
        onStatus: (loading, active, err, dualActive) => {
          setHandTrackingLoading(loading);
          setHandTrackingActive(active);
          setHandDualActive(Boolean(dualActive));
          if (err) pushToast(err, 'err');
        },
        onFrame: (frame) => {
          const openActive = widgetsRef.current.filter((w) => w.open && !w.minimized);
          const holoOpen = openActive.some((w) => w.id === 'holo_lab');
          const forgeOpen = openActive.some((w) => w.id === 'forge');
          const musicOpen = openActive.some((w) => w.id === 'music');
          const holoWidget = openActive.find((w) => w.id === 'holo_lab');

          const route = routeSpatialGesture(
            {
              handsCount: frame.handsCount,
              handedness: frame.handedness,
              pose: frame.pose,
              fingerBitmask: frame.fingerBitmask,
              palmFacing: frame.palmFacing,
              trajectory: frame.trajectory,
              dualPrimitive: frame.dualPrimitive,
              compassDir: frame.compassDir,
              holdDurationMs: frame.holdDurationMs,
              punchImpulse: frame.punchImpulse,
              dx: frame.handDelta.dx,
              dy: frame.handDelta.dy,
              dzDepth: frame.depthDelta,
              rollDelta: frame.rollDelta,
              steerRollDelta: frame.rollDelta,
              liftDelta: -frame.handDelta.dy,
              explodeValue: frame.explodeValue,
              pointerY: frame.pointer.y,
            },
            {
              isSpeaking:
                coreStateRef.current === 'speaking' || voiceStateRef.current === 'SPEAKING',
              airDrawMode: airDrawModeRef.current,
              holoLabOpen: holoOpen,
              holoSlicerOn: Boolean(holoWidget?.payload?.sliceEnabled),
              forgeOpen,
              musicOpen,
              hasOpenWidget: openActive.length > 0,
              laptopOnline: laptopOnlineRef.current,
            }
          );

          setHandTelemetry({
            ...frame,
            signature: route.signature,
            actionLabel: route.actionLabel,
          });

          const nowMs = performance.now();
          const cd = gestureCooldownRef.current;

          switch (route.discreteAction) {
            case 'PUNCH_SHOCKWAVE':
              if (nowMs - cd.punchAt > 750) {
                cd.punchAt = nowMs;
                audioAnalyzer.playChime(320, 0.16, 0.1);
                setShockwaveKey((k) => k + 1);
                window.dispatchEvent(new CustomEvent('jarvis:sphere-punch'));
                pushToast('💥 Punch Impulse — Kinetic Shockwave!', 'ok');
              }
              return;

            case 'CLAP_RESET':
              if (nowMs - cd.clapAt > 900) {
                cd.clapAt = nowMs;
                audioAnalyzer.playChime(880, 0.11, 0.08);
                setShockwaveKey((k) => k + 1);
                window.dispatchEvent(new CustomEvent('jarvis:sphere-reset'));
                if (holoOpen) {
                  updateHoloPayload({ explode: 0 });
                }
                pushToast('👏 Clap Reset — Centered & Reassembled', 'ok');
              }
              return;

            case 'SNAP_PULSE':
              if (nowMs - cd.snapAt > 800) {
                cd.snapAt = nowMs;
                audioAnalyzer.playChime(1120, 0.08, 0.08);
                setShockwaveKey((k) => k + 1);
                window.dispatchEvent(
                  new CustomEvent('jarvis:sphere-pulse', { detail: { intensity: 0.9 } })
                );
                if (laptopOnlineRef.current && configRef.current.localAgent) {
                  void executeLaptopAction(configRef.current, {
                    tool_name: 'laptop_spotify_control',
                    parameters: { action: 'play_pause' },
                  }).catch(() => {});
                  pushToast('🫰 Finger Snap — Play/Pause Toggled', 'ok');
                } else {
                  pushToast('🫰 Finger Snap — Stark Pulse', 'ok');
                }
              }
              return;

            case 'STOP_SPEAKING_OR_MEDIA':
              if (nowMs - cd.stopAt > 950) {
                cd.stopAt = nowMs;
                if (coreStateRef.current === 'speaking' || voiceStateRef.current === 'SPEAKING') {
                  if (liveModeRef.current || speechController.isWakeEnabled()) {
                    void interruptRef.current();
                  } else {
                    voiceEngine.stop();
                    setCoreState('idle');
                  }
                  pushToast('✋ Stop Palm — Speech Halted', 'ok');
                } else if (laptopOnlineRef.current && configRef.current.localAgent) {
                  void executeLaptopAction(configRef.current, {
                    tool_name: 'laptop_spotify_control',
                    parameters: { action: 'pause' },
                  }).catch(() => {});
                  pushToast('✋ Stop Palm — Playback Paused');
                } else {
                  window.dispatchEvent(new CustomEvent('jarvis:sphere-brake'));
                  pushToast('✋ Stop Palm — Hold');
                }
              }
              return;

            case 'VOLUME_UP':
            case 'VOLUME_DOWN':
              if (nowMs - cd.volumeAt > 400) {
                cd.volumeAt = nowMs;
                const up = route.discreteAction === 'VOLUME_UP';
                if (laptopOnlineRef.current && configRef.current.localAgent) {
                  void executeLaptopAction(configRef.current, {
                    tool_name: 'laptop_system_control',
                    parameters: { action: up ? 'volume_up' : 'volume_down' },
                  }).catch(() => {});
                  pushToast(up ? '🔊 Palm Lift — Volume Up' : '🔉 Palm Lower — Volume Down');
                }
              }
              return;

            case 'SLICE_DELTA':
              if (holoOpen && Math.abs(route.analog.sliceDelta) > 0.002 && nowMs - cd.sliceAt > 55) {
                cd.sliceAt = nowMs;
                window.dispatchEvent(
                  new CustomEvent('jarvis:holo-transform', {
                    detail: { sliceDelta: route.analog.sliceDelta },
                  })
                );
              }
              return;

            case 'SLICE_POINTER':
              if (
                holoOpen &&
                route.analog.pointerSliceY !== null &&
                nowMs - cd.sliceAt > 75
              ) {
                cd.sliceAt = nowMs;
                updateHoloPayload({ sliceEnabled: true, sliceHeight: route.analog.pointerSliceY });
              }
              return;

            case 'TOGGLE_SLICER':
              if (nowMs - cd.slicerToggleAt > 1200) {
                cd.slicerToggleAt = nowMs;
                audioAnalyzer.playChime(960, 0.08, 0.07);
                if (!holoOpen) {
                  openWidget('holo_lab', { model: 'arc_reactor', sliceEnabled: true });
                  pushToast('🤟 Opening Holo Lab Laser Slicer', 'ok');
                } else {
                  const nextSlice = !Boolean(holoWidget?.payload?.sliceEnabled);
                  updateHoloPayload({ sliceEnabled: nextSlice });
                  pushToast(nextSlice ? '🤟 Laser Slicer ON' : '🤟 Laser Slicer OFF');
                }
              }
              return;

            case 'SPOTIFY_PLAY_PAUSE':
              if (nowMs - cd.thumbsUpAt > 1500) {
                cd.thumbsUpAt = nowMs;
                audioAnalyzer.playChime(880, 0.09, 0.07);
                setShockwaveKey((k) => k + 1);
                if (laptopOnlineRef.current && configRef.current.localAgent) {
                  void executeLaptopAction(configRef.current, {
                    tool_name: 'laptop_spotify_control',
                    parameters: { action: 'play_pause' },
                  }).catch(() => {});
                  pushToast('👍 Play/Pause Toggled', 'ok');
                } else {
                  pushToast('👍 Acknowledged', 'ok');
                }
              }
              return;

            case 'SPOTIFY_NEXT':
            case 'SPOTIFY_PREV':
              if (nowMs - cd.trackAt > 1100) {
                cd.trackAt = nowMs;
                const isNext = route.discreteAction === 'SPOTIFY_NEXT';
                audioAnalyzer.playChime(isNext ? 980 : 760, 0.08, 0.06);
                if (laptopOnlineRef.current && configRef.current.localAgent) {
                  void executeLaptopAction(configRef.current, {
                    tool_name: 'laptop_spotify_control',
                    parameters: { action: isNext ? 'next' : 'previous' },
                  }).catch(() => {});
                  pushToast(isNext ? '👉 Next Track' : '👈 Previous Track', 'ok');
                }
              }
              return;

            case 'HOLO_NEXT':
            case 'HOLO_PREV':
              if (nowMs - cd.holoCycleAt > 750) {
                cd.holoCycleAt = nowMs;
                audioAnalyzer.playChime(940, 0.08, 0.06);
                window.dispatchEvent(
                  new CustomEvent(
                    route.discreteAction === 'HOLO_NEXT'
                      ? 'jarvis:holo-cycle'
                      : 'jarvis:holo-cycle-prev'
                  )
                );
              }
              return;

            case 'CYCLE_SHADER_OR_THEME':
              if (nowMs - cd.peaceAt > 1500) {
                cd.peaceAt = nowMs;
                audioAnalyzer.playChime(920, 0.08, 0.06);
                if (holoOpen) {
                  const shaders: HoloShaderMode[] = ['hologram', 'wireframe', 'xray', 'thermal'];
                  cd.shaderIdx = (cd.shaderIdx + 1) % shaders.length;
                  const nextShader = shaders[cd.shaderIdx]!;
                  updateHoloPayload({ shader: nextShader });
                  pushToast(`✌ Optics Shader: ${nextShader.toUpperCase()}`);
                } else {
                  const idx = THEME_IDS.indexOf(themeRef.current);
                  const nextTheme = THEME_IDS[(idx + 1) % THEME_IDS.length]!;
                  selectThemeManual(nextTheme, true);
                }
              }
              return;

            case 'CIRCLE_SPIN_BOOST':
              if (holoOpen) {
                if (nowMs - cd.holoCycleAt > 900) {
                  cd.holoCycleAt = nowMs;
                  window.dispatchEvent(new CustomEvent('jarvis:holo-cycle'));
                  pushToast('🌀 Gyro Circle — Next Holo Model');
                }
              } else if (nowMs - cd.circleAt > 750) {
                cd.circleAt = nowMs;
                const dir = route.analog.circleBoostDir || 1;
                audioAnalyzer.playChime(860, 0.09, 0.06);
                window.dispatchEvent(
                  new CustomEvent('jarvis:sphere-spin', {
                    detail: { dx: dir * 0.25, dy: 0, dRoll: dir * 0.16 },
                  })
                );
                pushToast(dir > 0 ? '🌀 Gyro Spin CW Boost' : '🌀 Gyro Spin CCW Boost');
              }
              return;

            case 'OK_CONFIRM':
            case 'THUMBS_CONFIRM':
              if (nowMs - cd.okConfirmAt > 1500) {
                cd.okConfirmAt = nowMs;
                audioAnalyzer.playChime(1040, 0.1, 0.08);
                setShockwaveKey((k) => k + 1);
                pushToast('✓ GOOD / CONFIRMED', 'ok');
              }
              break;

            case 'TOGGLE_VISOR':
              if (nowMs - cd.visorAt > 1300) {
                cd.visorAt = nowMs;
                audioAnalyzer.playChime(990, 0.09, 0.07);
                setVisorHudActive((v) => !v);
                pushToast('🤘 Mark 42 Visor HUD Toggled', 'ok');
              }
              return;

            case 'WAVE_TOGGLE_LIVE':
              if (nowMs - cd.waveAt > 1800) {
                cd.waveAt = nowMs;
                pushToast('👋 Wave — Toggling J.A.R.V.I.S. LIVE', 'ok');
                void toggleLiveModeRef.current();
              }
              return;

            case 'CAPTURE_DUAL_FRAME':
              if (nowMs - cd.frameCapAt > 2500) {
                cd.frameCapAt = nowMs;
                audioAnalyzer.playChime(1160, 0.1, 0.08);
                pushToast('📷 Frame Gesture — Snapping Dual Stereo Vision!', 'ok');
                void captureDualCameraFrame(
                  configRef.current,
                  laptopOnlineRef.current,
                  'both'
                )
                  .then((cap) =>
                    sendCommandRef.current(
                      'owner Aarav, inspect what I framed in this synchronized Front + Side Logitech stereo view.',
                      cap
                    )
                  )
                  .catch((err) => {
                    pushToast(err instanceof Error ? err.message : 'Frame capture failed', 'err');
                  });
              }
              return;

            case 'ZEN_CLEAR_WIDGETS':
              if (nowMs - cd.zenAt > 1400) {
                cd.zenAt = nowMs;
                closeAllWidgetsRef.current();
                pushToast('👐 Zen Clear — All Widgets Retracted', 'ok');
              }
              return;

            case 'SUMMON_FEATURES':
              if (nowMs - cd.zenAt > 1400) {
                cd.zenAt = nowMs;
                setFeaturesOpen(true);
                pushToast('🤲 Features Matrix Summoned', 'ok');
              }
              return;

            case 'MINIMIZE_TOPMOST': {
              const topmost = [...openActive].sort((a, b) => b.zIndex - a.zIndex)[0];
              if (topmost) toggleMinimizeWidget(topmost.id);
              return;
            }

            case 'THROW_WIDGET_CORNER': {
              if (nowMs - cd.throwAt > 750 && route.targetCorner) {
                cd.throwAt = nowMs;
                const topmost = [...openActive].sort((a, b) => b.zIndex - a.zIndex)[0];
                if (topmost) {
                  const pos = getCornerSlotPosition(
                    route.targetCorner,
                    WIDGET_DEFAULT_WIDTHS[topmost.id]
                  );
                  moveWidget(topmost.id, pos.x, pos.y);
                  pushToast(`🧭 Docked widget → ${route.targetCorner}`);
                }
              }
              return;
            }

            case 'BRAKE_GLOBE':
              window.dispatchEvent(new CustomEvent('jarvis:sphere-brake'));
              return;

            case 'REASSEMBLE_RESET':
              window.dispatchEvent(new CustomEvent('jarvis:sphere-brake'));
              if (nowMs - cd.fistResetAt > 1100) {
                cd.fistResetAt = nowMs;
                audioAnalyzer.playChime(740, 0.1, 0.06);
                setShockwaveKey((k) => k + 1);
                window.dispatchEvent(new CustomEvent('jarvis:sphere-reset'));
                if (holoOpen) {
                  updateHoloPayload({ explode: 0 });
                }
                pushToast('✊ Fist Lock — Reassembled & Upright');
              }
              return;

            case 'AIR_DRAW_INK':
              return;

            default:
              break;
          }

          // Continuous 6-DOF Analog Spatial Manipulation
          const a = route.analog;
          if (a.explodeValue !== null) {
            if (holoOpen) {
              setWidgets((prev) =>
                prev.map((w) =>
                  w.id === 'holo_lab' ? { ...w, payload: { ...w.payload, explode: a.explodeValue } } : w
                )
              );
            } else {
              window.dispatchEvent(
                new CustomEvent('jarvis:sphere-spin', {
                  detail: { dx: 0, dy: 0, ringExpand: a.explodeValue, dRoll: a.dRoll },
                })
              );
            }
          }

          if (
            Math.abs(a.dx) > 0 ||
            Math.abs(a.dy) > 0 ||
            Math.abs(a.dzDepth) > 0.015 ||
            Math.abs(a.dRoll) > 0
          ) {
            if (holoOpen) {
              window.dispatchEvent(
                new CustomEvent('jarvis:holo-transform', {
                  detail: { dx: a.dx, dy: a.dy, dRoll: a.dRoll },
                })
              );
            } else {
              window.dispatchEvent(
                new CustomEvent('jarvis:sphere-spin', {
                  detail: {
                    dx: a.dx,
                    dy: a.dy,
                    depthDelta: a.dzDepth,
                    dRoll: a.dRoll,
                  },
                })
              );
            }
          }
        },
      });

      if (ok) {
        setShockwaveKey((k) => k + 1);
        pushToast(
          forceAirDraw
            ? 'Stealth Hand Control + Air-Draw Active!'
            : handTrackingEngine.hasDualStreams()
              ? 'Stealth Dual-Cam 6-DOF Spatial Engine Active!'
              : 'Stealth 6-DOF Spatial Engine Active!',
          'ok'
        );
      }
    },
    [moveWidget, openWidget, pushToast, selectThemeManual, toggleMinimizeWidget, updateHoloPayload]
  );

  useEffect(() => {
    return () => {
      handTrackingEngine.stop();
    };
  }, []);

  const closeAllWidgets = useCallback(() => {
    setWidgets([]);
    setFeaturesOpen(false);
    setDrawerOpen(false);
    setDiagnosticsOpen(false);
    setTimer((t) => ({ ...t, open: false }));
    presentVoiceReply(null);
    setFollowups([]);
    setVoiceTranscript('');
    setShockwaveKey((k) => k + 1);
  }, [presentVoiceReply]);
  closeAllWidgetsRef.current = closeAllWidgets;

  const handleUiAction = useCallback(
    (
      action: string | undefined,
      payload?: Record<string, unknown>,
      timerSeconds?: number,
      timerLabel?: string
    ) => {
      if (!action) return;

      const widgetId = ACTION_TO_WIDGET[action];
      if (widgetId) {
        if (widgetId === 'timer' && Number(timerSeconds) > 0) {
          startFocusTimer(Number(timerSeconds), timerLabel || 'FOCUS SPRINT', false);
        }
        openWidget(widgetId, payload);
        return;
      }

      if (action === 'explode_hologram') {
        const explode = typeof payload?.explode === 'number' ? payload.explode : 1.0;
        handTrackingEngine.syncExternalExplode(explode);
        updateHoloPayload({ ...payload, explode });
        return;
      }
      if (action === 'reassemble_hologram') {
        handTrackingEngine.syncExternalExplode(0);
        updateHoloPayload({ ...payload, explode: 0 });
        return;
      }
      if (action === 'slice_hologram') {
        updateHoloPayload({
          ...payload,
          sliceEnabled: payload?.enabled !== false,
          sliceHeight: typeof payload?.height === 'number' ? payload.height : 0,
        });
        return;
      }
      if (action === 'set_holo_shader') {
        updateHoloPayload({ ...payload, shader: payload?.shader || 'xray' });
        return;
      }
      if (action === 'toggle_hand_tracking') {
        void toggleHandTracking(
          typeof payload?.enabled === 'boolean' ? payload.enabled : undefined,
          typeof payload?.airDraw === 'boolean' ? payload.airDraw : undefined
        );
        return;
      }
      if (action === 'start_diagnostics_sweep') {
        setDiagnosticsOpen(true);
        return;
      }
      if (action === 'toggle_visor_hud') {
        setVisorHudActive((prev) =>
          typeof payload?.enabled === 'boolean' ? payload.enabled : !prev
        );
        return;
      }
      if (action === 'set_camera_mode') {
        const m = payload?.mode;
        if (m === 'both' || m === 'front' || m === 'side') {
          cameraManager.setCaptureMode(m);
          pushToast(`Optics Mode: ${m.toUpperCase()}`);
        }
        return;
      }
      if (action === 'swap_cameras') {
        cameraManager.swapFrontAndSide();
        pushToast('Swapped Front / Side Camera roles', 'ok');
        return;
      }
      if (action === 'start_live_mode') {
        void toggleLiveModeRef.current(true);
        return;
      }
      if (action === 'stop_live_mode') {
        setLiveMode(false);
        liveModeRef.current = false;
        if (speechController.isLiveMode()) {
          void speechController.setLiveEnabled(false, speechCallbacks.current);
        }
        return;
      }

      if (action === 'open_features_modal') {
        setFeaturesOpen(true);
        return;
      }
      if (action === 'close_all_widgets') {
        closeAllWidgets();
        return;
      }
      if (action === 'start_focus_timer' && Number(timerSeconds) > 0) {
        startFocusTimer(Number(timerSeconds), timerLabel || 'FOCUS SPRINT', false);
        openWidget('timer', payload);
        return;
      }
      if (action.startsWith('set_theme_')) {
        const pMap: Record<string, PersonaMode> = {
          set_theme_executive: 'executive',
          set_theme_math: 'math',
          set_theme_exam: 'exam_hack',
          set_theme_architect: 'architect',
          set_theme_focus: 'focus',
        };
        const mapped = pMap[action];
        if (mapped) selectPersona(mapped);
      }
    },
    [
      closeAllWidgets,
      openWidget,
      selectPersona,
      startFocusTimer,
      toggleHandTracking,
      updateHoloPayload,
    ]
  );

  // Higher-frequency vitals polling while Vitals widget is visible
  const vitalsWidgetOpen = widgets.some((w) => w.id === 'vitals' && w.open && !w.minimized);
  useEffect(() => {
    if (!vitalsWidgetOpen) return;
    void refreshVitals();
    const id = window.setInterval(() => {
      void refreshVitals();
    }, 4500);
    return () => window.clearInterval(id);
  }, [vitalsWidgetOpen, refreshVitals]);

  const sendCommand = useCallback(
    async (rawText: string, visual: VisualCapture | null = null) => {
      const cmd = rawText.trim();
      if (!cmd && !visual) return;

      const cfg = configRef.current;

      // Capture Air-Draw sketch automatically if user says "solve this / inspect my drawing"
      if (
        !visual &&
        handTrackingActiveRef.current &&
        airDrawModeRef.current &&
        /\b(?:solve|inspect|analyze|read|explain)\s+(?:this|that|it|my\s+(?:drawing|sketch|air\s*draw|equation))\b/i.test(
          cmd
        )
      ) {
        const airCap = captureAirDrawRef.current?.();
        if (airCap) {
          await sendCommand(
            `owner Aarav, inspect and solve this mid-air holographic Air-Draw sketch: ${cmd}`,
            airCap
          );
          return;
        }
      }

      // Fast-path zero-latency local routing for widgets, Mark IV labs, timers, personas, themes & quick media controls
      if (!visual) {
        const fast = matchLocalFastPath(cmd, laptopOnlineRef.current);
        if (fast.handled) {
          if (fast.captureDualStereoPrompt) {
            if (!cfg.token) {
              setSettingsOpen(true);
              pushToast('Enter your Access Token once to inspect cameras', 'warn');
              return;
            }
            pushToast('Snapping Dual-Camera Stereo frame...');
            try {
              const frame = await captureDualCameraFrame(
                cfg,
                laptopOnlineRef.current,
                'both'
              );
              await sendCommand(fast.captureDualStereoPrompt, frame);
            } catch (err) {
              pushToast(
                err instanceof Error ? err.message : 'Dual-camera capture failed',
                'err'
              );
            }
            return;
          }

          if (fast.localAction && !cfg.token) {
            setSettingsOpen(true);
            pushToast('Enter your Access Token once to link J.A.R.V.I.S. 2.0', 'warn');
            return;
          }

          voiceEngine.stop();
          setShockwaveKey((k) => k + 1);
          setVoiceTranscript(`You: "${cmd}"`);
          appendMessage({
            role: 'user',
            text: cmd,
            persona: personaRef.current,
          });

          if (fast.uiModeSwitch) selectUiMode(fast.uiModeSwitch);
          if (fast.persona) selectPersona(fast.persona, true);
          if (fast.theme) selectThemeManual(fast.theme, true);
          if (fast.openFeaturesModal) setFeaturesOpen(true);
          if (fast.closeAllWidgets) closeAllWidgets();
          if (fast.startTimer) {
            startFocusTimer(fast.startTimer.seconds, fast.startTimer.label, false);
            openWidget('timer');
          }
          if (fast.openWidget) {
            openWidget(fast.openWidget.id, fast.openWidget.payload);
          }
          if (fast.mark4Action) {
            handleUiAction(fast.mark4Action.action, fast.mark4Action.payload);
          }

          let finalReply = fast.reply || 'Done, Sir.';

          if (fast.localAction) {
            if (laptopOnlineRef.current && cfg.localAgent) {
              try {
                const res = await executeLaptopAction(cfg, fast.localAction);
                if (res.output) finalReply = res.output;
              } catch {
                finalReply = 'Could not reach Laptop Agent for media control, Sir.';
              }
            } else {
              finalReply =
                'Laptop Agent is not connected here, Sir. Link your laptop URL in Settings for media control.';
            }
          }

          appendMessage({
            role: 'jarvis',
            text: finalReply,
            persona: personaRef.current,
            hudTag,
          });

          if (!fast.closeAllWidgets) {
            presentVoiceReply(finalReply);
            setVoiceFileUrl(undefined);
            setVoiceApps([]);
            setVoiceExecMs(8);
            setFollowups([]);
          }

          if (uiModeRef.current === 'speaking' || liveModeRef.current) {
            await speakResponse(finalReply);
          } else {
            speechController.setBusy(false);
          }
          return;
        }
      }

      if (!cfg.token) {
        setSettingsOpen(true);
        pushToast('Enter your Access Token once to link J.A.R.V.I.S. 2.0', 'warn');
        return;
      }
      if (busyRef.current) return;

      setBusy(true);
      speechController.setBusy(true);
      voiceEngine.stop();
      setCoreState('thinking');
      setCoreSubOverride(null);
      setShockwaveKey((k) => k + 1);

      const previewDataUrl = visual ? `data:${visual.mime};base64,${visual.base64}` : undefined;
      const userDisplay =
        cmd || (visual?.source === 'screen' ? 'Scan my screen' : 'Analyze this image');

      appendMessage({
        role: 'user',
        text: userDisplay,
        persona: personaRef.current,
        previewDataUrl,
      });
      setVoiceTranscript(`You: "${userDisplay}"`);

      const deviceId = laptopOnlineRef.current
        ? 'windows_laptop_hud'
        : isNativeCapacitor()
          ? 'android_apk_hud'
          : navigator.maxTouchPoints > 1
            ? 'mobile_pwa_hud'
            : 'web_hud';

      try {
        const data = await sendJarvisCommand(cfg, {
          text: cmd,
          source: 'jarvis_app',
          ui_mode: liveModeRef.current ? 'live' : uiModeRef.current,
          persona_mode: personaRef.current,
          device_id: deviceId,
          ...(visual
            ? {
                image_base64: visual.base64,
                image_mime: visual.mime,
                image_source: visual.source,
              }
            : {}),
        });

        if (data.mood_theme) {
          setTheme(data.mood_theme);
        }
        if (data.hud_mode_tag) {
          setHudTag(data.hud_mode_tag);
        }
        if (data.mode) {
          setOwnerMode(data.mode === 'owner');
        }
        if (data.status === 'lockdown') {
          setLockdown(true);
          setTheme('crimson');
          setShockwaveKey((k) => k + 1);
        } else if (data.status) {
          setLockdown(false);
        }
        if (data.ui_switch === 'texting' || data.ui_switch === 'speaking') {
          selectUiMode(data.ui_switch);
        }

        if (
          (data.ui_action === 'capture_camera' || data.ui_action === 'capture_screen') &&
          !visual
        ) {
          setBusy(false);
          speechController.setBusy(false);
          pushToast(
            data.ui_action === 'capture_camera'
              ? 'Snapping 1 camera frame...'
              : 'Capturing screen...'
          );
          try {
            const frame =
              data.ui_action === 'capture_camera'
                ? await captureCameraFrame(cfg, laptopOnlineRef.current)
                : await captureScreenFrame(cfg, laptopOnlineRef.current);
            await sendCommand(cmd, frame);
            return;
          } catch (capErr) {
            const msg =
              capErr instanceof Error
                ? capErr.message
                : 'Could not capture visual frame, Sir.';
            appendMessage({ role: 'jarvis', text: msg });
            presentVoiceReply(msg);
            setCoreState('alert');
            return;
          }
        }

        // Dispatch all 12+ Mark III Holographic Widget & UI actions
        handleUiAction(
          data.ui_action,
          data.widget_payload,
          data.timer_seconds,
          data.timer_label
        );

        let finalReply = data.reply || data.output || 'Done, Sir.';
        let finalSpoken = data.spoken_text || finalReply;

        if (data.local_action?.tool_name) {
          if (laptopOnlineRef.current && cfg.localAgent) {
            try {
              const localRes = await executeLaptopAction(cfg, data.local_action);
              if (localRes.output) {
                finalReply = localRes.output;
                finalSpoken = localRes.output;
              }
            } catch {
              finalReply += '\n\n*(Laptop Agent note: could not reach local engine.)*';
            }
          } else {
            finalReply +=
              '\n\n*(Note: Laptop Agent is not linked on this device. Connect your Cloudflare Tunnel URL in Settings to control your laptop remotely.)*';
          }
        }

        appendMessage({
          role: 'jarvis',
          text: finalReply,
          persona: personaRef.current,
          fileUrl: data.file_url,
          apps: data.apps_used || [],
          guardian: data.guardian,
          execMs: data.execution_ms,
          hudTag: data.hud_mode_tag || hudTag,
        });

        presentVoiceReply(finalSpoken);
        setVoiceFileUrl(data.file_url);
        setVoiceApps(data.apps_used || []);
        setVoiceExecMs(data.execution_ms);
        setFollowups(data.suggested_followups || []);
        setCloudOnline(true);

        if (cfg.visionRelay) {
          void triggerVisionStudioRemote(cfg, 'show_reply', { reply: finalSpoken });
        }

        if (uiModeRef.current === 'speaking' || liveModeRef.current) {
          await speakResponse(finalSpoken);
        } else {
          setCoreState('idle');
        }
      } catch (err) {
        setCoreState('alert');
        const errMsg =
          err instanceof Error && err.message.includes('Access Token')
            ? err.message
            : 'Could not reach J.A.R.V.I.S. cloud right now, Sir. Check your connection or token in Settings.';

        let queued = false;
        if (!visual && cmd) {
          await enqueueOfflineCommand(cmd, personaRef.current);
          queued = true;
        }

        appendMessage({
          role: 'jarvis',
          text: queued
            ? `${errMsg}\n\n*(Command queued locally and will auto-sync when connection resumes.)*`
            : errMsg,
          queuedOffline: queued,
        });
        presentVoiceReply(errMsg);
        if (liveModeRef.current) {
          await speakResponse(errMsg);
        }
      } finally {
        setBusy(false);
        speechController.setBusy(false);
      }
    },
    [
      appendMessage,
      closeAllWidgets,
      handleUiAction,
      hudTag,
      openWidget,
      presentVoiceReply,
      pushToast,
      selectPersona,
      selectThemeManual,
      selectUiMode,
      speakResponse,
      startFocusTimer,
    ]
  );
  sendCommandRef.current = sendCommand;

  useEffect(() => {
    void pingSystems();
    const pingTimer = window.setInterval(() => {
      void pingSystems().then(async (isOnline) => {
        if (!isOnline || busyRef.current) return;
        const queued = await listOfflineQueue();
        if (queued.length > 0) {
          const next = queued[0];
          if (next) {
            await removeOfflineCommand(next.id);
            pushToast(`Replaying offline command: "${next.text.slice(0, 28)}"`, 'info');
            await sendCommand(next.text);
          }
        }
      });
    }, 45000);

    const vitalsTimer = window.setInterval(() => {
      void refreshVitals();
    }, 12000);

    return () => {
      window.clearInterval(pingTimer);
      window.clearInterval(vitalsTimer);
    };
  }, [pingSystems, refreshVitals, pushToast, sendCommand]);

  const speechCallbacks = useRef({
    onStateChange: (nextState: VoiceState, secsLeft: number) => {
      setVoiceState(nextState);
      setFollowUpSecsLeft(secsLeft);
      setRecording(nextState === 'ACTIVE_LISTEN' || nextState === 'LIVE_LISTEN');

      if (nextState === 'LIVE_LISTEN' || nextState === 'ACTIVE_LISTEN') {
        setCoreState('listening');
        if (nextState !== 'ACTIVE_LISTEN') {
          setCoreSubOverride(null);
        }
      } else if (nextState === 'PROCESSING') {
        setCoreState('thinking');
        setCoreSubOverride(null);
      } else if (nextState === 'SPEAKING') {
        setCoreState('speaking');
        setCoreSubOverride(null);
      } else {
        setCoreSubOverride(null);
        if (!busyRef.current && coreStateRef.current !== 'alert') {
          setCoreState('idle');
        }
      }
    },
    onInterim: (heard: string) => {
      setVoiceTranscript(heard ? `Hearing: "${heard}"` : '');
    },
    onWakePhrase: async (_remainderCommand: string) => {},
    onCommand: (_command: string, _source: 'live' | 'voice') => {},
    onError: (_msg: string) => {},
    onMicHealth: (level: number, alive: boolean) => {
      setMicLevel(level);
      setMicAlive(alive);
    },
  });

  speechCallbacks.current.onWakePhrase = async (remainderCommand: string) => {
    voiceEngine.stop();
    setShockwaveKey((k) => k + 1);
    audioAnalyzer.playChime(780, 0.11, 0.08);
    if (remainderCommand.length >= 2) {
      await sendCommand(remainderCommand);
    } else {
      // Bare "Jarvis": DO NOT call n8n or speak "Yes Sir"! Chime + 10s ACTIVE_LISTEN window
      setCoreState('listening');
      setCoreSubOverride('LISTENING FOR COMMAND...');
      setVoiceTranscript("Heard 'Jarvis' — listening...");
    }
  };
  speechCallbacks.current.onCommand = (command: string, _source: 'live' | 'voice') => {
    void sendCommand(command);
  };
  speechCallbacks.current.onError = (msg: string) => {
    pushToast(msg, 'err');
  };
  speechCallbacks.current.onMicHealth = (level: number, alive: boolean) => {
    setMicLevel(level);
    setMicAlive(alive);
  };

  const handleInterruptAndListen = useCallback(async () => {
    voiceEngine.stop();
    audioAnalyzer.ensureContext();
    audioAnalyzer.playChime(820, 0.08, 0.07);
    setShockwaveKey((k) => k + 1);
    setCoreState('listening');
    setCoreSubOverride('LISTENING...');
    await speechController.interruptAndListen(speechCallbacks.current);
  }, []);
  interruptRef.current = handleInterruptAndListen;

  const handleToggleLive = useCallback(
    async (force?: boolean) => {
      audioAnalyzer.ensureContext();
      const target = typeof force === 'boolean' ? force : !liveModeRef.current;
      if (target) {
        if (liveModeRef.current && speechController.isLiveMode()) return;
        selectUiMode('speaking');
        voiceEngine.stop();
        const started = await speechController.setLiveEnabled(true, speechCallbacks.current);
        setLiveMode(started);
        liveModeRef.current = started;
        if (started) {
          audioAnalyzer.playChime(740, 0.09, 0.08);
          window.setTimeout(() => audioAnalyzer.playChime(980, 0.12, 0.07), 90);
          setShockwaveKey((k) => k + 1);
          pushToast('J.A.R.V.I.S. LIVE — Continuous Conversation Online', 'ok');
        }
      } else {
        voiceEngine.stop();
        await speechController.setLiveEnabled(false, speechCallbacks.current);
        setLiveMode(false);
        liveModeRef.current = false;
        setCoreSubOverride(null);
        setCoreState('idle');
        pushToast(wakeEnabled ? 'Live Mode Ended — Wake Standby' : 'Live Mode Ended');
      }
    },
    [pushToast, selectUiMode, wakeEnabled]
  );
  toggleLiveModeRef.current = handleToggleLive;

  // Spacebar Barge-In / Interrupt while J.A.R.V.I.S. is speaking
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (
        (coreStateRef.current === 'speaking' || voiceStateRef.current === 'SPEAKING') &&
        (liveModeRef.current || speechController.isWakeEnabled())
      ) {
        e.preventDefault();
        void handleInterruptAndListen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleInterruptAndListen]);

  const handleMicTap = useCallback(async () => {
    if (coreStateRef.current === 'speaking') {
      if (liveModeRef.current || speechController.isWakeEnabled()) {
        await handleInterruptAndListen();
      } else {
        voiceEngine.stop();
        setCoreState('idle');
      }
      return;
    }
    audioAnalyzer.ensureContext();
    audioAnalyzer.playChime(660, 0.09, 0.08);
    setShockwaveKey((k) => k + 1);
    await speechController.togglePushToTalk(speechCallbacks.current);
  }, [handleInterruptAndListen]);

  const handleToggleWake = useCallback(async () => {
    audioAnalyzer.ensureContext();
    const next = !wakeEnabled;
    if (next) {
      const started = await speechController.setWakeEnabled(true, speechCallbacks.current);
      setWakeEnabled(started);
      if (started) {
        setShockwaveKey((k) => k + 1);
        pushToast("Hands-Free 'Jarvis' Wake Word Active", 'ok');
      }
    } else {
      await speechController.setWakeEnabled(false, speechCallbacks.current);
      setWakeEnabled(false);
      setMicLevel(0);
      setMicAlive(false);
      setCoreState('idle');
      setCoreSubOverride(null);
      pushToast('Wake Word Paused');
    }
  }, [wakeEnabled, pushToast]);

  const handleCameraVision = useCallback(async () => {
    if (busyRef.current) return;
    try {
      const mode = cameraManager.getPrefs().mode;
      pushToast(mode === 'both' ? 'Snapping Dual-Camera Stereo frame...' : 'Snapping 1 camera frame...');
      const frame = await captureCameraFrame(configRef.current, laptopOnlineRef.current, mode);
      const userText =
        prompt.trim() ||
        'owner Aarav, inspect what you see in my camera. If it is a math problem, solve it clearly step by step.';
      setPrompt('');
      await sendCommand(userText, frame);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Camera access failed', 'err');
    }
  }, [prompt, pushToast, sendCommand]);

  const handleScanScreen = useCallback(async () => {
    if (busyRef.current) return;
    try {
      pushToast('Capturing screen...');
      const frame = await captureScreenFrame(configRef.current, laptopOnlineRef.current);
      const userText =
        prompt.trim() || 'owner Aarav, look at my screen and explain or help me with what is shown.';
      setPrompt('');
      await sendCommand(userText, frame);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Screen scan unavailable', 'err');
    }
  }, [prompt, pushToast, sendCommand]);

  const handleUploadPhoto = useCallback(
    async (file: File) => {
      if (busyRef.current) return;
      try {
        pushToast('Preparing image for Vision Cortex...');
        const frame = await compressImageFile(file);
        const userText =
          prompt.trim() ||
          'owner Aarav, analyze this image carefully. If it contains a math or science question, solve it cleanly.';
        setPrompt('');
        await sendCommand(userText, frame);
      } catch {
        pushToast('Could not read that image', 'err');
      }
    },
    [prompt, pushToast, sendCommand]
  );

  const handleOpenDrawer = useCallback(() => {
    setDrawerOpen(true);
    void refreshDashboard();
    void refreshVitals();
  }, [refreshDashboard, refreshVitals]);

  const handleRunLaptopAction = useCallback(
    async (tool_name: string, parameters: Record<string, unknown>) => {
      try {
        const res = await executeLaptopAction(configRef.current, { tool_name, parameters });
        pushToast(res.output || 'Executed on laptop!', 'ok');
        void refreshVitals();
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Laptop command failed', 'err');
      }
    },
    [pushToast, refreshVitals]
  );

  const handleExecuteFeature = useCallback(
    (action: FeatureAction) => {
      switch (action.type) {
        case 'widget':
          if (action.widgetId) {
            if (action.widgetId === 'timer' && !timer.running && timer.remaining <= 0) {
              startFocusTimer(1500, 'FOCUS SPRINT', false);
            }
            openWidget(action.widgetId, action.widgetPayload);
          }
          break;
        case 'persona':
          if (action.persona) selectPersona(action.persona, true);
          break;
        case 'theme':
          if (action.theme) selectThemeManual(action.theme, true);
          break;
        case 'command':
          if (action.command) void sendCommand(action.command);
          break;
        case 'camera_vision':
          void handleCameraVision();
          break;
        case 'scan_screen':
          void handleScanScreen();
          break;
        case 'upload_photo':
          fileInputTriggerRef.current?.();
          break;
        case 'toggle_wake':
          void handleToggleWake();
          break;
        case 'live':
          void handleToggleLive();
          break;
        case 'close_widgets':
          closeAllWidgets();
          pushToast('Zen Mode — all floating widgets closed');
          break;
        case 'open_drawer':
          handleOpenDrawer();
          break;
        case 'hand_tracking':
          void toggleHandTracking();
          break;
        case 'air_draw':
          void toggleHandTracking(true, true);
          break;
        case 'diagnostics':
          setDiagnosticsOpen(true);
          break;
        case 'visor_hud':
          setVisorHudActive((v) => !v);
          break;
      }
    },
    [
      closeAllWidgets,
      handleCameraVision,
      handleOpenDrawer,
      handleScanScreen,
      handleToggleLive,
      handleToggleWake,
      openWidget,
      pushToast,
      selectPersona,
      selectThemeManual,
      sendCommand,
      startFocusTimer,
      timer.remaining,
      timer.running,
      toggleHandTracking,
    ]
  );

  const handleSaveConfig = useCallback(
    async (next: JarvisConfig) => {
      const saved = saveStoredConfig(next);
      setConfig(saved);
      setSettingsOpen(false);
      pushToast('Neural Link Updated — Connecting...');
      const ok = await pingSystems();
      if (ok) {
        pushToast('Neural Link Connected!', 'ok');
      }
      void refreshDashboard();
      void refreshVitals();
    },
    [pingSystems, pushToast, refreshDashboard, refreshVitals]
  );

  const timerBtnText =
    timer.running || timer.remaining > 0 ? formatTimerDigits(timer.remaining) : 'Timer';
  const timerWidgetOpen = widgets.some((w) => w.id === 'timer' && w.open);

  return (
    <>
      {/* FULL-VIEWPORT FIXED 10-LAYER 3D IRON MAN HOLOGRAPHIC SPHERE BACKGROUND */}
      <HolographicSphere
        theme={theme}
        coreState={coreState}
        uiMode={uiMode}
        shockwaveKey={shockwaveKey}
        interactiveCore={Boolean(config.token) && !settingsOpen && !drawerOpen && !featuresOpen}
        onTapCore={() => void handleMicTap()}
      />

      <VisorHudOverlay
        active={visorHudActive}
        vitalsData={vitalsData}
        cloudOnline={cloudOnline}
        persona={persona}
        theme={theme}
        handPointerX={handTelemetry ? handTelemetry.pointer.x : null}
      />

      <HandTrackingOverlay
        active={handTrackingActive}
        loading={handTrackingLoading}
        dualActive={handDualActive}
        airDrawMode={airDrawMode}
        telemetry={handTelemetry}
        captureFnRef={captureAirDrawRef}
        onToggleAirDraw={() => {
          const next = !airDrawMode;
          setAirDrawMode(next);
          handTrackingEngine.setAirDrawMode(next);
          pushToast(next ? 'Air-Draw Active — point index finger' : 'Air-Draw Paused');
        }}
        onSolveAirDraw={(cap) => {
          void sendCommand(
            'owner Aarav, solve or explain what I drew in mid-air holographic ink.',
            cap
          );
        }}
        onStopTracking={() => void toggleHandTracking(false)}
      />

      {visorHudActive && (
        <button
          type="button"
          className="visor-exit-pill btn-pill on"
          onClick={() => setVisorHudActive(false)}
        >
          Mark 42 Visor ACTIVE • Turn Off
        </button>
      )}

      <div className="app-shell">
        <TopBar
          cloudOnline={cloudOnline}
          ownerMode={ownerMode}
          lockdown={lockdown}
          laptopOnline={laptopOnline}
          visionOnline={visionOnline}
          hasToken={Boolean(config.token)}
          persona={persona}
          activeTheme={theme}
          uiMode={uiMode}
          wakeEnabled={wakeEnabled}
          liveMode={liveMode}
          voiceState={voiceState}
          micLevel={micLevel}
          micAlive={micAlive}
          timerText={timerBtnText}
          timerActive={timer.running || timer.open || timerWidgetOpen}
          onSelectPersona={(p) => selectPersona(p, true)}
          onSelectTheme={(t) => selectThemeManual(t, true)}
          onSelectUiMode={selectUiMode}
          onToggleWake={() => void handleToggleWake()}
          onToggleLive={() => void handleToggleLive()}
          onOpenFeatures={() => setFeaturesOpen(true)}
          onToggleTimer={() => {
            if (timerWidgetOpen) {
              closeWidget('timer');
            } else {
              if (!timer.running && timer.remaining <= 0) {
                startFocusTimer(1500, 'STUDY SPRINT', false);
              }
              openWidget('timer');
            }
          }}
          onOpenDrawer={handleOpenDrawer}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="main-stage">
          <SpeakingStage
            visible={uiMode === 'speaking'}
            coreState={coreState}
            wakeEnabled={wakeEnabled}
            liveMode={liveMode}
            voiceState={voiceState}
            followUpSecsLeft={followUpSecsLeft}
            micLevel={micLevel}
            statusSubOverride={coreSubOverride}
            hudTag={hudTag}
            replyText={voiceReply}
            replyDimmed={replyDimmed}
            transcriptText={voiceTranscript}
            fileUrl={voiceFileUrl}
            appsUsed={voiceApps}
            execMs={voiceExecMs}
            ttsTier={ttsTier}
            onInterrupt={() => void handleInterruptAndListen()}
          />

          <TextingStage
            visible={uiMode === 'texting'}
            hudTag={hudTag}
            subtitle={PERSONA_MAP[persona].subtitle}
            messages={messages}
            onTapOrb={() => void handleMicTap()}
            onExportMarkdown={() => {
              if (exportChatAsMarkdown(messages)) {
                pushToast('Exported session transcript (.md)', 'ok');
              } else {
                pushToast('Nothing to export yet');
              }
            }}
            onClearChat={() => {
              setMessages([]);
              void clearSavedMessages();
              pushToast('Chat history cleared');
            }}
          />

          <FollowupChips
            followups={followups}
            disabled={busy}
            onSelect={(q) => void sendCommand(q)}
          />
        </main>

        <CommandDock
          prompt={prompt}
          busy={busy}
          recording={recording}
          liveMode={liveMode}
          onPromptChange={setPrompt}
          onSend={() => {
            const text = prompt.trim();
            if (!text) return;
            setPrompt('');
            void sendCommand(text);
          }}
          onCameraVision={() => void handleCameraVision()}
          onUploadPhoto={(file) => void handleUploadPhoto(file)}
          onMicTap={() => void handleMicTap()}
          onToggleLive={() => void handleToggleLive()}
          fileInputTriggerRef={fileInputTriggerRef}
        />

        {/* 15 VOICE-ACTIVATED FLOATING HOLOGRAPHIC WIDGETS */}
        <WidgetManager
          widgets={widgets}
          config={config}
          activeTheme={theme}
          laptopOnline={laptopOnline}
          visionOnline={visionOnline}
          handTrackingActive={handTrackingActive}
          vitalsData={vitalsData}
          milestones={dashData?.milestones || []}
          timer={timer}
          onFocusWidget={focusWidget}
          onMoveWidget={moveWidget}
          onToggleMinimize={toggleMinimizeWidget}
          onCloseWidget={closeWidget}
          onStartTimer={(secs, label) => startFocusTimer(secs, label, false)}
          onToggleTimerPause={() => setTimer((t) => ({ ...t, running: !t.running }))}
          onAddFiveMinutes={() =>
            setTimer((t) => ({
              ...t,
              total: t.total + 300,
              remaining: t.remaining + 300,
            }))
          }
          onResetTimer={() =>
            setTimer((t) => ({
              ...t,
              running: false,
              remaining: t.total || 1500,
            }))
          }
          onSaveScratchpadToVault={async (content) => {
            if (!configRef.current.token) {
              setSettingsOpen(true);
              pushToast('Enter your Access Token to sync notes to Cloud Vault', 'warn');
              return;
            }
            const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            await refreshDashboard({
              action: 'save_note',
              title: `Quick Note — ${stamp}`,
              category: 'note',
              content,
              due_date: '',
              status: 'active',
            });
            pushToast('Saved Scratchpad to Cloud Vault!', 'ok');
          }}
          onAskVisionImage={(imgPrompt, capture) => {
            void sendCommand(imgPrompt, capture);
          }}
          onOpenVisionStudio={() => {
            if (laptopOnlineRef.current) {
              void handleRunLaptopAction('laptop_open_app', { app: 'vision_studio' });
            } else {
              pushToast('Laptop Agent offline — start Start_JARVIS_2.0_Complete.bat', 'warn');
            }
          }}
          onToggleHandTracking={() => void toggleHandTracking()}
          onExplodeSynced={(val) => {
            handTrackingEngine.syncExternalExplode(val);
            setWidgets((prev) =>
              prev.map((w) =>
                w.id === 'holo_lab' ? { ...w, payload: { ...w.payload, explode: val } } : w
              )
            );
          }}
          onPromptForge={(forgePrompt) => {
            void sendCommand(forgePrompt);
          }}
          onScanArFrame={async (capture) => {
            const cfg = configRef.current;
            if (!cfg.token) {
              setSettingsOpen(true);
              pushToast('Enter Access Token for AI AR pinning', 'warn');
              return [];
            }
            try {
              const res = await sendJarvisCommand(cfg, {
                text: 'owner Aarav, inspect this AR camera frame and list 3 to 4 ultra-short object/telemetry tags separated by newlines (max 5 words per tag).',
                source: 'jarvis_app',
                ui_mode: uiModeRef.current,
                persona_mode: personaRef.current,
                device_id: 'web_ar_scanner',
                image_base64: capture.base64,
                image_mime: capture.mime,
                image_source: 'camera',
              });
              const raw = res.reply || res.output || '';
              appendMessage({
                role: 'jarvis',
                text: raw || 'AR Telemetry pinned.',
                hudTag: res.hud_mode_tag || hudTag,
              });
              presentVoiceReply(res.spoken_text || raw);
              return raw
                .split(/\r?\n/)
                .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
                .filter((l) => l.length > 2)
                .slice(0, 4);
            } catch {
              pushToast('AR Telemetry Vision scan failed', 'err');
              return [];
            }
          }}
          onToast={pushToast}
        />

        <DiagnosticsOverlay
          open={diagnosticsOpen}
          config={config}
          wakeEnabled={wakeEnabled}
          onClose={() => setDiagnosticsOpen(false)}
          onSpeakReport={(summary) => {
            presentVoiceReply(summary);
            appendMessage({ role: 'jarvis', text: summary, hudTag: 'MARK IV DIAGNOSTICS' });
            if (uiModeRef.current === 'speaking') void speakResponse(summary);
          }}
        />

        {!timerWidgetOpen && (
          <FocusTimerOverlay
            timer={timer}
            onTogglePause={() => setTimer((t) => ({ ...t, running: !t.running }))}
            onAddFiveMinutes={() =>
              setTimer((t) => ({
                ...t,
                total: t.total + 300,
                remaining: t.remaining + 300,
              }))
            }
            onStop={() =>
              setTimer({
                total: 0,
                remaining: 0,
                running: false,
                label: 'FOCUS SPRINT',
                open: false,
              })
            }
          />
        )}

        <FeaturesModal
          open={featuresOpen}
          onClose={() => setFeaturesOpen(false)}
          onExecuteFeature={handleExecuteFeature}
        />

        <CommandDrawer
          open={drawerOpen}
          activeTab={drawerTab}
          dashData={dashData}
          vitalsData={vitalsData}
          laptopOnline={laptopOnline}
          visionOnline={visionOnline}
          onClose={() => setDrawerOpen(false)}
          onTabChange={setDrawerTab}
          onRefresh={() => {
            void refreshDashboard();
            void refreshVitals();
            pushToast('Synced!', 'ok');
          }}
          onSaveNote={async (payload) => {
            await refreshDashboard({
              action: 'save_note',
              title: payload.title,
              category: payload.category,
              content: payload.content,
              due_date: payload.due_date,
              status: 'active',
            });
            pushToast('Saved to Cloud Vault!', 'ok');
          }}
          onToggleNote={async (payload) => {
            await refreshDashboard({
              action: 'toggle_note',
              title: payload.title,
              status: payload.status,
              category: payload.category,
              content: payload.content,
              due_date: payload.due_date || '',
            });
          }}
          onDeleteNote={async (title) => {
            await refreshDashboard({ action: 'delete_note', title });
          }}
          onRunLaptopRoutine={(routine) =>
            handleRunLaptopAction('laptop_run_routine', { routine })
          }
          onRunLaptopSystem={(action) =>
            handleRunLaptopAction('laptop_system_control', { action })
          }
          onOpenVisionStudio={() =>
            handleRunLaptopAction('laptop_open_app', { app: 'vision_studio' })
          }
        />

        <SettingsModal
          open={settingsOpen}
          config={config}
          activeTheme={theme}
          onPreviewTheme={setTheme}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveConfig}
          onToast={pushToast}
        />

        {!config.token && !settingsOpen && (
          <OnboardingGate config={config} onComplete={handleSaveConfig} />
        )}

        <ToastHost toasts={toasts} />
      </div>
    </>
  );
}

export default App;
