import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CommandDock } from './components/CommandDock';
import { CommandDrawer } from './components/CommandDrawer';
import { FeaturesModal, type FeatureAction } from './components/FeaturesModal';
import { FocusTimerOverlay, formatTimerDigits } from './components/FocusTimerOverlay';
import { FollowupChips } from './components/FollowupChips';
import { GuardianModal } from './components/GuardianModal';
import { OnboardingGate } from './components/OnboardingGate';
import { SettingsModal } from './components/SettingsModal';
import { SpeakingStage } from './components/SpeakingStage';
import { TextingStage } from './components/TextingStage';
import { ToastHost } from './components/ToastHost';
import { TopBar } from './components/TopBar';
import {
  isNativeCapacitor,
  loadStoredConfig,
  saveStoredConfig,
  STORAGE_KEYS,
} from './config/defaults';
import { applyDocumentTheme, PERSONA_MAP } from './config/themes';
import { audioAnalyzer } from './core/audioAnalyzer';
import { HolographicSphere } from './core/HolographicSphere';
import {
  checkLaptopHealth,
  configureGuardianCloud,
  executeLaptopAction,
  fetchGuardianStatus,
  fetchLaptopVitals,
  pingGuardianExec,
  runFastLaptopCommand,
} from './services/laptopAgentClient';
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
import { speechController, type VoiceState } from './services/speechRecognition';
import {
  captureCameraFrame,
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
  GuardianStatusResponse,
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
import { getSmartWidgetSlot, WidgetManager } from './widgets/WidgetManager';

const INITIAL_WELCOME =
  '**J.A.R.V.I.S. 2.0 (Mark V)** online, Aarav. Syllabus-aware Exam Prep, sub-second Python triggers (YouTube, PW, Spotify, Apps), Single-Cam Vision & 6 Study Widgets ready.';

const WIDGET_DEFAULT_WIDTHS: Record<WidgetId, number> = {
  calculator: 300,
  webcam: 325,
  timer: 290,
  music: 315,
  scratchpad: 310,
  grapher: 330,
};

const ACTION_TO_WIDGET: Record<string, WidgetId> = {
  open_widget_calculator: 'calculator',
  open_widget_webcam: 'webcam',
  open_widget_timer: 'timer',
  open_widget_music: 'music',
  open_widget_scratchpad: 'scratchpad',
  open_widget_grapher: 'grapher',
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
  const [conversationActive, setConversationActive] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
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
  const [guardianOpen, setGuardianOpen] = useState(false);
  const [guardianStatus, setGuardianStatus] = useState<GuardianStatusResponse | null>(null);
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
  const conversationActiveRef = useRef(conversationActive);
  conversationActiveRef.current = conversationActive;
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
  const guardianStatusRef = useRef<GuardianStatusResponse | null>(guardianStatus);
  guardianStatusRef.current = guardianStatus;
  const cloudRelaySyncedRef = useRef<string>('');

  const widgetZRef = useRef(44);
  const replyDimTimerRef = useRef<number | null>(null);
  const fileInputTriggerRef = useRef<(() => void) | null>(null);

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

  // Windows HUD close guard while Always-On Focus Guardian is active (Android APK overrides only)
  useEffect(() => {
    const isAndroidApk = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
    if (isAndroidApk) return;
    const locked =
      Boolean(guardianStatus?.always_on_lock) &&
      (guardianStatus?.override_mode || 'ACTIVE') === 'ACTIVE';
    if (!locked) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        'J.A.R.V.I.S. Always-On Focus Guardian is active and will reopen automatically unless stopped from your Android APK.';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [guardianStatus?.always_on_lock, guardianStatus?.override_mode]);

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

  const speakResponse = useCallback(async (text: string, preferFastLocalTts = false) => {
    if (!text.trim() || !configRef.current.autoSpeak) {
      setCoreState(speechController.isConversationActive() ? 'listening' : 'idle');
      speechController.setBusy(false);
      return;
    }
    speechController.setSpeakingPaused(true);
    setCoreState('speaking');
    setCoreSubOverride(null);
    try {
      const tier = await voiceEngine.speak(text, configRef.current, laptopOnlineRef.current, {
        preferFastLocalTts,
        onStart: (usedTier) => {
          setTtsTier(usedTier);
        },
        onEnd: () => {
          if (coreStateRef.current === 'speaking') {
            setCoreState(speechController.isConversationActive() ? 'listening' : 'idle');
          }
        },
      });
      setTtsTier(tier);
    } finally {
      speechController.setSpeakingPaused(false);
      if (coreStateRef.current === 'speaking') {
        setCoreState(speechController.isConversationActive() ? 'listening' : 'idle');
      }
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

  const refreshGuardian = useCallback(async () => {
    const cfg = configRef.current;
    if (!laptopOnlineRef.current || !cfg.localAgent) return;
    const g = await fetchGuardianStatus(cfg);
    if (g && g.ok) {
      setGuardianStatus(g);
    }
    if (cfg.guardianNtfyTopic?.trim()) {
      const sig = `${cfg.localAgent}|${cfg.guardianNtfyTopic.trim()}`;
      if (cloudRelaySyncedRef.current !== sig) {
        const synced = await configureGuardianCloud(cfg);
        if (synced) cloudRelaySyncedRef.current = sig;
      }
    }
  }, []);

  const pingSystems = useCallback(async () => {
    const cfg = configRef.current;

    const [laptopHealth, visionHealth] = await Promise.all([
      checkLaptopHealth(cfg),
      checkVisionRelayHealth(cfg),
    ]);
    const isLaptopUp = Boolean(laptopHealth.ok);
    setLaptopOnline(isLaptopUp);
    laptopOnlineRef.current = isLaptopUp;
    setVisionOnline(Boolean(visionHealth.ok || laptopHealth.vision_studio_online));
    if (isLaptopUp) {
      void refreshGuardian();
    }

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
  }, [refreshGuardian]);

  const refreshDashboard = useCallback(
    async (extraBody: Record<string, unknown> = { action: 'get' }) => {
      const cfg = configRef.current;
      if (!cfg.token) return;
      try {
        const dash = await fetchN8nDashboard(cfg, extraBody);
        if (dash.ok) {
          setDashData(dash);
          setOwnerMode(dash.mode === 'owner');
        }
      } catch {
        // Ignore transient dashboard sync failure
      }
    },
    []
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
    }
  }, []);

  const openWidget = useCallback(
    (id: WidgetId, payload?: Record<string, unknown>) => {
      widgetZRef.current += 1;
      const nextZ = widgetZRef.current;
      setShockwaveKey((k) => k + 1);
      audioAnalyzer.playChime(920, 0.07, 0.05);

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
    []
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

  const closeAllWidgets = useCallback(() => {
    setWidgets([]);
    setFeaturesOpen(false);
    setDrawerOpen(false);
    setTimer((t) => ({ ...t, open: false }));
    presentVoiceReply(null);
    setFollowups([]);
    setVoiceTranscript('');
    setShockwaveKey((k) => k + 1);
  }, [presentVoiceReply]);

  const handleUiAction = useCallback(
    (
      action: string | undefined,
      payload?: Record<string, unknown>,
      timerSeconds?: number,
      timerLabel?: string
    ) => {
      if (!action) return;

      if (action === 'open_widget_features' || action === 'open_features_modal') {
        setFeaturesOpen(true);
        return;
      }

      if (
        action === 'guardian_status' ||
        action === 'guardian_pause' ||
        action === 'guardian_resume' ||
        action === 'guardian_emergency_stop'
      ) {
        setGuardianOpen(true);
        void refreshGuardian();
        const isAndroidApk = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
        if (action !== 'guardian_status' && !isAndroidApk) {
          pushToast('Focus Guardian lock can only be paused or stopped from the Android APK.', 'warn');
        }
        return;
      }

      const widgetId = ACTION_TO_WIDGET[action];
      if (widgetId) {
        if (widgetId === 'timer' && Number(timerSeconds) > 0) {
          startFocusTimer(Number(timerSeconds), timerLabel || 'STUDY SPRINT', false);
        }
        openWidget(widgetId, payload);
        return;
      }

      if (action === 'end_conversation') {
        voiceEngine.stop();
        speechController.setSpeakingPaused(false);
        void speechController.endConversationToStandby(speechCallbacks.current);
        setConversationActive(false);
        setCoreSubOverride(null);
        setCoreState('idle');
        return;
      }

      if (action === 'close_all_widgets') {
        closeAllWidgets();
        return;
      }
      if (action === 'start_focus_timer' && Number(timerSeconds) > 0) {
        startFocusTimer(Number(timerSeconds), timerLabel || 'STUDY SPRINT', false);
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
      pushToast,
      refreshGuardian,
      selectPersona,
      startFocusTimer,
    ]
  );

  const sendCommand = useCallback(
    async (rawText: string, visual: VisualCapture | null = null) => {
      const cmd = rawText.trim();
      if (!cmd && !visual) return;

      const cfg = configRef.current;

      // STEP 1 (< 5ms): Instant local HUD triggers (widgets, timers, personas, themes, End conversation)
      if (!visual) {
        const fast = matchLocalFastPath(cmd, laptopOnlineRef.current);
        if (fast.handled) {
          if (fast.mark5Action?.action === 'end_conversation') {
            handleUiAction('end_conversation');
            setVoiceTranscript('Standing by · Say "Jarvis"');
            pushToast('Conversation ended · Wake Standby active');
            speechController.setBusy(false);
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
          if (fast.openGuardianModal) {
            setGuardianOpen(true);
            void refreshGuardian();
          }
          if (fast.closeAllWidgets) closeAllWidgets();
          if (fast.startTimer) {
            startFocusTimer(fast.startTimer.seconds, fast.startTimer.label, false);
            openWidget('timer');
          }
          if (fast.openWidget) {
            openWidget(fast.openWidget.id, fast.openWidget.payload);
          }
          if (fast.mark5Action) {
            handleUiAction(fast.mark5Action.action, fast.mark5Action.payload);
          }

          let finalReply = fast.reply || 'Done, Sir.';

          if (fast.localAction) {
            if (laptopOnlineRef.current && cfg.localAgent) {
              try {
                const res = await executeLaptopAction(cfg, fast.localAction);
                if (res.output) finalReply = res.output;
              } catch {
                finalReply = 'Could not reach Laptop Agent for control, Sir.';
              }
            } else {
              finalReply =
                'Laptop Agent is not connected here, Sir. Link your laptop URL in Settings for local control.';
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

          if (uiModeRef.current === 'speaking' || conversationActiveRef.current) {
            await speakResponse(finalReply, true);
          } else {
            speechController.setBusy(false);
          }
          return;
        }

        // STEP 2 (< 30ms): Sub-second Python Fast-Trigger on localhost (skips n8n cloud completely!)
        if (laptopOnlineRef.current && cfg.localAgent) {
          speechController.setBusy(true);
          const pyFast = await runFastLaptopCommand(cfg, cmd);
          if (pyFast && pyFast.matched) {
            voiceEngine.stop();
            setShockwaveKey((k) => k + 1);
            setVoiceTranscript(`You: "${cmd}"`);
            appendMessage({
              role: 'user',
              text: cmd,
              persona: personaRef.current,
            });
            setHudTag(
              pyFast.hud_mode_tag ||
                (pyFast.ui_action === 'start_focus_timer' ? 'STUDY SPRINT' : 'LAPTOP OPS')
            );
            if (pyFast.mood_theme) {
              setTheme(pyFast.mood_theme);
            }
            if (pyFast.guardian) {
              setGuardianStatus(pyFast.guardian);
            } else {
              void refreshGuardian();
            }

            if (pyFast.ui_action) {
              handleUiAction(
                pyFast.ui_action,
                undefined,
                pyFast.timer_seconds,
                pyFast.timer_label
              );
            }

            const finalReply = pyFast.reply || 'Done, Sir.';
            const finalSpoken = pyFast.spoken_text || finalReply;
            const execMs = Math.max(1, Math.round(pyFast.dispatch_ms || 12));

            appendMessage({
              role: 'jarvis',
              text: finalReply,
              persona: personaRef.current,
              apps: pyFast.tool_name
                ? [{ name: pyFast.tool_name, status: pyFast.blocked_by_guardian ? 'blocked' : 'ok' }]
                : [],
              execMs,
              hudTag:
                pyFast.hud_mode_tag ||
                (pyFast.ui_action === 'start_focus_timer' ? 'STUDY SPRINT' : 'LAPTOP OPS'),
            });

            presentVoiceReply(finalSpoken);
            setVoiceFileUrl(undefined);
            setVoiceApps(
              pyFast.tool_name
                ? [{ name: pyFast.tool_name, status: pyFast.blocked_by_guardian ? 'blocked' : 'ok' }]
                : []
            );
            setVoiceExecMs(execMs);
            setFollowups([]);

            if (uiModeRef.current === 'speaking' || conversationActiveRef.current) {
              await speakResponse(finalSpoken, true);
            } else {
              speechController.setBusy(false);
            }
            return;
          }
        }
      }

      if (!cfg.token) {
        speechController.setBusy(false);
        setSettingsOpen(true);
        pushToast('Enter your Access Token once to link J.A.R.V.I.S. 2.0', 'warn');
        return;
      }
      if (busyRef.current) return;

      setBusy(true);
      speechController.setBusy(true);
      voiceEngine.stop();
      audioAnalyzer.playChime(540, 0.055, 0.04);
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
        if (laptopOnlineRef.current && cfg.localAgent) {
          void pingGuardianExec(cfg);
        }
        const gs = guardianStatusRef.current;
        const guardianCtx =
          gs && (gs.yt_locked || gs.shorts_locked || gs.should_rest || gs.reward_unlocked)
            ? `Study:${gs.study_minutes + gs.yt_study_minutes}m Work:${gs.work_minutes}m YT:${gs.yt_entertainment_minutes}/${gs.yt_limit_minutes}m Shorts:${gs.yt_shorts_minutes}/${gs.shorts_limit_minutes}m YT_Locked:${gs.yt_locked} RestDue:${gs.should_rest} MeritReward:${gs.reward_unlocked} Streak:${gs.streak_days}d`
            : undefined;

        const data = await sendJarvisCommand(cfg, {
          text: cmd,
          source: 'jarvis_app',
          ui_mode: conversationActiveRef.current ? 'live' : uiModeRef.current,
          persona_mode: personaRef.current,
          device_id: deviceId,
          ...(guardianCtx ? { guardian_context: guardianCtx } : {}),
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

        if (uiModeRef.current === 'speaking' || conversationActiveRef.current) {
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
        if (conversationActiveRef.current) {
          await speakResponse(errMsg, true);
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
      refreshGuardian,
      selectPersona,
      selectThemeManual,
      selectUiMode,
      speakResponse,
      startFocusTimer,
    ]
  );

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
      void refreshGuardian();
    }, 12000);

    return () => {
      window.clearInterval(pingTimer);
      window.clearInterval(vitalsTimer);
    };
  }, [pingSystems, refreshGuardian, refreshVitals, pushToast, sendCommand]);

  const speechCallbacks = useRef({
    onStateChange: (nextState: VoiceState, isConvActive: boolean) => {
      setVoiceState(nextState);
      setConversationActive(isConvActive);
      setRecording(nextState === 'CONVERSATION_ACTIVE');

      if (nextState === 'CONVERSATION_ACTIVE') {
        setCoreState('listening');
        setCoreSubOverride(isConvActive ? 'ACTIVE · SAY "END" TO STOP' : null);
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
    onCommand: (_command: string, _conversationActive: boolean) => {},
    onEndConversation: () => {},
    onError: (_msg: string) => {},
    onMicHealth: (level: number, alive: boolean) => {
      setMicLevel(level);
      setMicAlive(alive);
    },
  });

  speechCallbacks.current.onWakePhrase = async (remainderCommand: string) => {
    voiceEngine.stop();
    speechController.setSpeakingPaused(false);
    setShockwaveKey((k) => k + 1);
    audioAnalyzer.playChime(780, 0.11, 0.08);
    if (remainderCommand.length >= 2) {
      await sendCommand(remainderCommand);
    } else {
      setCoreState('listening');
      setCoreSubOverride('ACTIVE · SAY "END" TO STOP');
      setVoiceTranscript("Heard 'Jarvis' — listening continuously...");
    }
  };
  speechCallbacks.current.onCommand = (command: string) => {
    void sendCommand(command);
  };
  speechCallbacks.current.onEndConversation = () => {
    voiceEngine.stop();
    speechController.setSpeakingPaused(false);
    setConversationActive(false);
    setCoreSubOverride(null);
    setCoreState('idle');
    setVoiceTranscript('Standing by · Say "Jarvis"');
    pushToast('Conversation ended · Wake Standby active');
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
    speechController.setSpeakingPaused(false);
    audioAnalyzer.ensureContext();
    audioAnalyzer.playChime(820, 0.08, 0.07);
    setShockwaveKey((k) => k + 1);
    setCoreState('listening');
    setCoreSubOverride('LISTENING...');
    await speechController.interruptAndListen(speechCallbacks.current);
  }, []);

  const handleEndConversation = useCallback(async () => {
    voiceEngine.stop();
    speechController.setSpeakingPaused(false);
    await speechController.endConversationToStandby(speechCallbacks.current);
    setConversationActive(false);
    setCoreSubOverride(null);
    setCoreState('idle');
    pushToast('Returned to Wake Standby — say "Jarvis" anytime');
  }, [pushToast]);

  // Spacebar Barge-In & Escape End-Conversation keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.code === 'Escape' && (conversationActiveRef.current || coreStateRef.current === 'speaking')) {
        e.preventDefault();
        void handleEndConversation();
        return;
      }
      if (e.code !== 'Space') return;
      if (
        (coreStateRef.current === 'speaking' || voiceStateRef.current === 'SPEAKING') &&
        (conversationActiveRef.current || speechController.isWakeEnabled())
      ) {
        e.preventDefault();
        void handleInterruptAndListen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEndConversation, handleInterruptAndListen]);

  const handleMicTap = useCallback(async () => {
    if (coreStateRef.current === 'speaking') {
      if (conversationActiveRef.current || speechController.isWakeEnabled()) {
        await handleInterruptAndListen();
      } else {
        voiceEngine.stop();
        speechController.setSpeakingPaused(false);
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
      setConversationActive(false);
      setVoiceState('IDLE');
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
      pushToast('Snapping single camera frame (Logitech preferred)...');
      const frame = await captureCameraFrame(configRef.current, laptopOnlineRef.current);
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
        case 'close_widgets':
          closeAllWidgets();
          pushToast('Zen Mode — all floating widgets closed');
          break;
        case 'open_drawer':
          handleOpenDrawer();
          break;
        case 'open_guardian':
          setGuardianOpen(true);
          void refreshGuardian();
          break;
      }
    },
    [
      closeAllWidgets,
      handleCameraVision,
      handleOpenDrawer,
      handleScanScreen,
      handleToggleWake,
      openWidget,
      pushToast,
      refreshGuardian,
      selectPersona,
      selectThemeManual,
      sendCommand,
      startFocusTimer,
      timer.remaining,
      timer.running,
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
      if (drawerOpen) {
        void refreshDashboard();
      }
      void refreshVitals();
      void refreshGuardian();
    },
    [drawerOpen, pingSystems, pushToast, refreshDashboard, refreshGuardian, refreshVitals]
  );

  const timerBtnText =
    timer.running || timer.remaining > 0 ? formatTimerDigits(timer.remaining) : 'Timer';
  const timerWidgetOpen = widgets.some((w) => w.id === 'timer' && w.open);

  return (
    <>
      {/* FULL-VIEWPORT FIXED 10-LAYER 3D HOLOGRAPHIC SPHERE BACKGROUND */}
      <HolographicSphere
        theme={theme}
        coreState={coreState}
        uiMode={uiMode}
        shockwaveKey={shockwaveKey}
        interactiveCore={
          Boolean(config.token) &&
          !settingsOpen &&
          !drawerOpen &&
          !featuresOpen &&
          !guardianOpen
        }
        onTapCore={() => void handleMicTap()}
      />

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
          conversationActive={conversationActive}
          voiceState={voiceState}
          micLevel={micLevel}
          micAlive={micAlive}
          timerText={timerBtnText}
          timerActive={timer.running || timer.open || timerWidgetOpen}
          guardianLocked={Boolean(
            guardianStatus?.always_on_lock && guardianStatus?.override_mode === 'ACTIVE'
          )}
          guardianBlocked={Boolean(guardianStatus?.yt_locked || guardianStatus?.shorts_locked)}
          onSelectPersona={(p) => selectPersona(p, true)}
          onSelectTheme={(t) => selectThemeManual(t, true)}
          onSelectUiMode={selectUiMode}
          onToggleWake={() => void handleToggleWake()}
          onOpenFeatures={() => setFeaturesOpen(true)}
          onOpenGuardian={() => {
            setGuardianOpen(true);
            void refreshGuardian();
          }}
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
            conversationActive={conversationActive}
            voiceState={voiceState}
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
            onEndConversation={() => void handleEndConversation()}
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
          fileInputTriggerRef={fileInputTriggerRef}
        />

        {/* 6 ESSENTIAL STUDY & UTILITY WIDGETS */}
        <WidgetManager
          widgets={widgets}
          config={config}
          laptopOnline={laptopOnline}
          visionOnline={visionOnline}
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
          onToast={pushToast}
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

        <GuardianModal
          open={guardianOpen}
          config={config}
          status={guardianStatus}
          laptopOnline={laptopOnline}
          onClose={() => setGuardianOpen(false)}
          onRefresh={() => void refreshGuardian()}
          onStatusUpdate={setGuardianStatus}
          onToast={pushToast}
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
