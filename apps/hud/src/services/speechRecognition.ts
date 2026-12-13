import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';
import type { PluginListenerHandle } from '@capacitor/core';
import { isNativeCapacitor } from '../config/defaults';
import { audioAnalyzer } from '../core/audioAnalyzer';
import { isLikelyInstantCommand } from './localCommandRouter';

export type VoiceState =
  | 'IDLE'
  | 'WAKE_STANDBY'
  | 'CONVERSATION_ACTIVE'
  | 'PROCESSING'
  | 'SPEAKING';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type BrowserSpeechCtor = new () => BrowserSpeechRecognition;

export interface SpeechCallbacks {
  onStateChange: (state: VoiceState, conversationActive: boolean) => void;
  onInterim: (text: string) => void;
  onWakePhrase: (remainderCommand: string) => Promise<void> | void;
  onCommand: (command: string, conversationActive: boolean) => void;
  onEndConversation: () => void;
  onError: (message: string) => void;
  onMicHealth?: (level: number, alive: boolean) => void;
}

// Strict clear wake matcher — ignores false positives like "service" or "travis"
const STRICT_WAKE_REGEX =
  /\b(?:hey\s+|ok\s+|okay\s+|yo\s+|hi\s+)?(?:jarvis|jarvish|jarves|jarvas)\b[\s,.:;-]*(.*)/i;

// Instant shutdown matcher when user wants J.A.R.V.I.S. to stop & go quiet
const END_CONVERSATION_REGEX =
  /^(?:end(?:\s+(?:the\s+)?(?:conversation|chat|session|listening))?|stop\s+jarvis|shut\s+up|go\s+to\s+sleep|sleep\s+jarvis|that(?:'s|\s+is)\s+all(?:\s+for\s+now)?|standby)$/i;

export function matchWakePhrase(heard: string): { matched: boolean; remainder: string } {
  const m = heard.match(STRICT_WAKE_REGEX);
  if (!m) return { matched: false, remainder: '' };
  const remainder = (m[1] || '').trim();
  return { matched: true, remainder };
}

export function matchEndPhrase(heard: string): boolean {
  const clean = heard.trim().replace(/[.!?]+$/, '').trim();
  if (!clean) return false;
  if (END_CONVERSATION_REGEX.test(clean)) return true;
  return /\b(?:end\s+conversation|stop\s+jarvis|shut\s+up|go\s+to\s+sleep)\b/i.test(clean);
}

function playWakePingChime(): void {
  audioAnalyzer.ensureContext();
  audioAnalyzer.playChime(820, 0.08, 0.08);
  window.setTimeout(() => audioAnalyzer.playChime(1080, 0.11, 0.08), 80);
}

export function playPowerDownTone(): void {
  audioAnalyzer.ensureContext();
  audioAnalyzer.playChime(460, 0.09, 0.06);
  window.setTimeout(() => audioAnalyzer.playChime(320, 0.12, 0.05), 85);
}

/**
 * Simple Unified Mark V Voice Conversation Loop:
 * - IDLE: Mic off
 * - WAKE_STANDBY: Quietly waits for "Jarvis"
 * - CONVERSATION_ACTIVE: Stays listening turn after turn ("Jarvis" -> keep talking -> say "End"!)
 * - PROCESSING -> SPEAKING -> 300ms cooldown -> auto re-arms CONVERSATION_ACTIVE until "End"
 */
class JarvisSpeechController {
  private webRecog: BrowserSpeechRecognition | null = null;
  private voiceState: VoiceState = 'IDLE';

  private wakeEnabled = false;
  private conversationActive = false;

  private lastCallbacks: SpeechCallbacks | null = null;
  private lastActivityAt = 0;
  private backoffMs = 300;

  private restartTimer: number | null = null;
  private silenceTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private micTelemetryTimer: number | null = null;

  private nativeListeners: PluginListenerHandle[] = [];
  private nativeActive = false;

  private getWebSpeechCtor(): BrowserSpeechCtor | null {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      SpeechRecognition?: BrowserSpeechCtor;
      webkitSpeechRecognition?: BrowserSpeechCtor;
    };
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  }

  public isSupported(): boolean {
    return Boolean(this.getWebSpeechCtor()) || isNativeCapacitor();
  }

  public getState(): VoiceState {
    return this.voiceState;
  }

  public isWakeEnabled(): boolean {
    return this.wakeEnabled;
  }

  public isConversationActive(): boolean {
    return this.conversationActive;
  }

  public isRecognizing(): boolean {
    return Boolean(this.webRecog) || this.nativeActive;
  }

  private setState(next: VoiceState): void {
    this.voiceState = next;
    this.lastCallbacks?.onStateChange(next, this.conversationActive);
  }

  public setBusy(busy: boolean): void {
    if (busy) {
      this.clearSilenceTimer();
      this.setState('PROCESSING');
      this.stopActiveRecognizerOnly();
      return;
    }
    if (this.voiceState === 'PROCESSING') {
      this.rearmPostTurn();
    }
  }

  /**
   * Hard-aborts mic during TTS, then enforces a crisp 300ms anti-echo cooldown
   * before seamlessly re-arming CONVERSATION_ACTIVE or WAKE_STANDBY.
   */
  public setSpeakingPaused(speaking: boolean): void {
    if (speaking) {
      this.clearRestartTimer();
      this.clearSilenceTimer();
      this.setState('SPEAKING');
      this.stopActiveRecognizerOnly();
      return;
    }

    if (this.voiceState === 'SPEAKING') {
      this.rearmPostTurn();
    }
  }

  private rearmPostTurn(): void {
    if (!this.lastCallbacks) {
      this.conversationActive = false;
      this.setState('IDLE');
      return;
    }

    if (this.conversationActive) {
      this.backoffMs = 300;
      this.setState('CONVERSATION_ACTIVE');
      this.scheduleRecognizerStart(300, 'conv');
    } else if (this.wakeEnabled) {
      this.backoffMs = 300;
      this.setState('WAKE_STANDBY');
      this.scheduleRecognizerStart(300, 'wake');
    } else {
      audioAnalyzer.detachMic();
      this.setState('IDLE');
    }
  }

  /**
   * 1-Tap Barge-In / Interrupt while J.A.R.V.I.S. is speaking.
   */
  public async interruptAndListen(cb: SpeechCallbacks): Promise<void> {
    this.lastCallbacks = cb;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.conversationActive = true;
    this.setState('CONVERSATION_ACTIVE');
    await this.startRecognizer('conv', cb);
  }

  /**
   * Ends active conversation immediately (silent power-down tone) and drops to WAKE_STANDBY or IDLE.
   */
  public async endConversationToStandby(cb?: SpeechCallbacks): Promise<void> {
    const callbacks = cb ?? this.lastCallbacks;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.conversationActive = false;
    this.stopActiveRecognizerOnly();
    playPowerDownTone();

    if (this.wakeEnabled && callbacks) {
      this.backoffMs = 300;
      this.setState('WAKE_STANDBY');
      this.startWatchdog();
      await this.startRecognizer('wake', callbacks);
    } else {
      this.stopWatchdog();
      await this.stopAll(callbacks ?? undefined);
    }
  }

  public async setWakeEnabled(enabled: boolean, cb: SpeechCallbacks): Promise<boolean> {
    this.lastCallbacks = cb;
    this.wakeEnabled = enabled;
    this.clearRestartTimer();
    this.clearSilenceTimer();

    if (!enabled) {
      this.conversationActive = false;
      this.stopWatchdog();
      await this.stopAll(cb);
      cb.onMicHealth?.(0, false);
      return false;
    }

    this.backoffMs = 300;
    this.conversationActive = false;
    this.setState('WAKE_STANDBY');
    this.startWatchdog();
    const ok = await this.startRecognizer('wake', cb);
    if (!ok) {
      this.wakeEnabled = false;
      this.stopWatchdog();
      this.setState('IDLE');
      cb.onMicHealth?.(0, false);
    }
    return ok;
  }

  public async togglePushToTalk(cb: SpeechCallbacks): Promise<void> {
    this.lastCallbacks = cb;
    if (this.voiceState === 'CONVERSATION_ACTIVE') {
      await this.endConversationToStandby(cb);
      return;
    }
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.conversationActive = true;
    this.setState('CONVERSATION_ACTIVE');
    if (this.wakeEnabled) this.startWatchdog();
    await this.startRecognizer('conv', cb);
  }

  public async stopAll(cb?: SpeechCallbacks): Promise<void> {
    this.conversationActive = false;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.stopActiveRecognizerOnly();
    audioAnalyzer.detachMic();

    if (this.nativeActive) {
      this.nativeActive = false;
      try {
        await NativeSpeech.stop();
      } catch {
        // Ignore
      }
    }
    await this.clearNativeListeners();
    this.setState('IDLE');
    cb?.onMicHealth?.(0, false);
  }

  private stopActiveRecognizerOnly(): void {
    if (this.webRecog) {
      const ref = this.webRecog;
      this.webRecog = null;
      try {
        ref.onend = null;
        ref.onerror = null;
        ref.onresult = null;
        if (typeof ref.abort === 'function') ref.abort();
        else ref.stop();
      } catch {
        // Ignore abort errors
      }
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private clearSilenceTimer(): void {
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private scheduleRecognizerStart(delayMs: number | undefined, mode: 'wake' | 'conv'): void {
    if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;
    if (!this.lastCallbacks) return;
    if (mode === 'conv' && !this.conversationActive) return;
    if (mode === 'wake' && !this.wakeEnabled) return;

    this.clearRestartTimer();
    const wait = delayMs ?? this.backoffMs;
    this.backoffMs = Math.min(1500, wait <= 350 ? 800 : 1500);
    this.restartTimer = window.setTimeout(() => {
      if (!this.lastCallbacks) return;
      if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;
      if (this.conversationActive) {
        void this.startRecognizer('conv', this.lastCallbacks);
      } else if (this.wakeEnabled) {
        void this.startRecognizer('wake', this.lastCallbacks);
      }
    }, wait);
  }

  private startWatchdog(): void {
    this.stopWatchdog();
    this.lastActivityAt = Date.now();

    this.watchdogTimer = window.setInterval(() => {
      if (!this.lastCallbacks) return;
      if (!this.wakeEnabled && !this.conversationActive) return;
      if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;

      const stalled = Date.now() - this.lastActivityAt > 45_000;
      const dead = !this.isRecognizing() && this.restartTimer === null;

      if (stalled || dead) {
        if (stalled) this.stopActiveRecognizerOnly();
        this.lastActivityAt = Date.now();
        this.scheduleRecognizerStart(300, this.conversationActive ? 'conv' : 'wake');
      }
    }, 2000);

    this.micTelemetryTimer = window.setInterval(() => {
      if (!this.lastCallbacks) return;
      if (!this.wakeEnabled && !this.conversationActive) return;
      const activeListening =
        this.voiceState === 'CONVERSATION_ACTIVE' || this.voiceState === 'WAKE_STANDBY';
      const frame = audioAnalyzer.sampleTelemetry(
        false,
        activeListening && this.isRecognizing(),
        performance.now() / 1000
      );
      this.lastCallbacks.onMicHealth?.(frame.level, activeListening && this.isRecognizing());
    }, 180);
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer !== null) {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.micTelemetryTimer !== null) {
      window.clearInterval(this.micTelemetryTimer);
      this.micTelemetryTimer = null;
    }
  }

  private async attachMicVisualizer(): Promise<void> {
    if (isNativeCapacitor()) return;
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });
      audioAnalyzer.attachMicStream(stream);
    } catch {
      // Visualizer optional
    }
  }

  private async startRecognizer(mode: 'wake' | 'conv', cb: SpeechCallbacks): Promise<boolean> {
    if (isNativeCapacitor()) {
      return this.startNativeCapacitor(mode, cb);
    }

    const WebSR = this.getWebSpeechCtor();
    if (!WebSR) {
      cb.onError('Voice recognition is not supported on this browser.');
      return false;
    }

    this.stopActiveRecognizerOnly();

    if (mode === 'conv') {
      void this.attachMicVisualizer();
    }

    const recog = new WebSR();
    recog.lang = 'en-IN';
    recog.interimResults = true;
    recog.continuous = true;

    let lastDispatchedChunk = '';
    let latestInterimUtterance = '';

    const dispatchCommand = (rawCmd: string, isWakeOneBreath = false) => {
      const clean = rawCmd.trim();
      const alphaCount = clean.replace(/[^a-zA-Z0-9]/g, '').length;
      if (alphaCount < 2) return;
      if (clean === lastDispatchedChunk) return;
      lastDispatchedChunk = clean;
      latestInterimUtterance = '';

      this.clearSilenceTimer();

      // Instant shutdown command ("end", "stop jarvis", "shut up", "that's all", "go to sleep")
      if (matchEndPhrase(clean)) {
        this.conversationActive = false;
        cb.onEndConversation();
        void this.endConversationToStandby(cb);
        return;
      }

      this.conversationActive = true;
      this.setState('PROCESSING');
      this.stopActiveRecognizerOnly();

      if (isWakeOneBreath) {
        void cb.onWakePhrase(clean);
      } else {
        cb.onCommand(clean, this.conversationActive);
      }
    };

    recog.onstart = () => {
      this.lastActivityAt = Date.now();
      this.backoffMs = 300;
      cb.onMicHealth?.(0.18, true);
    };

    recog.onresult = (ev) => {
      this.lastActivityAt = Date.now();
      this.backoffMs = 300;
      if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;

      let finalStr = '';
      let interimStr = '';
      let minConf = 1.0;

      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const alt = res?.[0];
        if (!res || !alt) continue;
        if (typeof alt.confidence === 'number' && alt.confidence > 0 && alt.confidence < minConf) {
          minConf = alt.confidence;
        }
        if (res.isFinal) finalStr += alt.transcript;
        else interimStr += alt.transcript;
      }

      const heard = (finalStr || interimStr).trim();
      if (!heard) return;
      cb.onMicHealth?.(Math.min(1, 0.25 + heard.length / 28), true);

      // Mode 1: Strict WAKE_STANDBY (only "Jarvis" / "Hey Jarvis" / "OK Jarvis")
      if (this.voiceState === 'WAKE_STANDBY') {
        if (minConf < 0.52) return;
        const wake = matchWakePhrase(heard);
        if (!wake.matched) return;

        const cleanRem = wake.remainder.replace(/[^a-zA-Z0-9]/g, '');
        if (finalStr) {
          if (cleanRem.length >= 2) {
            if (matchEndPhrase(wake.remainder)) {
              void this.endConversationToStandby(cb);
            } else {
              dispatchCommand(wake.remainder, true);
            }
          } else {
            // Bare "Jarvis": Ping + enter CONVERSATION_ACTIVE until user says "End"
            playWakePingChime();
            cb.onInterim('');
            this.conversationActive = true;
            this.setState('CONVERSATION_ACTIVE');
            void this.attachMicVisualizer();
            void cb.onWakePhrase('');
          }
        } else {
          cb.onInterim(heard);
        }
        return;
      }

      // Mode 2: CONVERSATION_ACTIVE
      cb.onInterim(heard);
      latestInterimUtterance = heard;

      // Instant interim "end" / "stop jarvis" / "shut up" detection
      if (matchEndPhrase(heard)) {
        this.clearSilenceTimer();
        this.conversationActive = false;
        cb.onEndConversation();
        void this.endConversationToStandby(cb);
        return;
      }

      this.clearSilenceTimer();
      const candidateAlpha = heard.replace(/[^a-zA-Z0-9]/g, '').length;

      if (finalStr && candidateAlpha >= 2) {
        dispatchCommand(finalStr, false);
        return;
      }

      if (candidateAlpha >= 2) {
        const waitMs = isLikelyInstantCommand(heard) ? 600 : 1250;
        this.silenceTimer = window.setTimeout(() => {
          if (this.voiceState === 'CONVERSATION_ACTIVE' && latestInterimUtterance.trim()) {
            dispatchCommand(latestInterimUtterance, false);
          }
        }, waitMs);
      }
    };

    recog.onerror = (ev) => {
      this.webRecog = null;
      this.clearSilenceTimer();
      const errCode = ev.error || '';

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.wakeEnabled = false;
        this.conversationActive = false;
        this.stopWatchdog();
        this.setState('IDLE');
        cb.onMicHealth?.(0, false);
        cb.onError('Microphone permission denied. Allow mic access in browser/app settings.');
        return;
      }

      if (this.voiceState !== 'PROCESSING' && this.voiceState !== 'SPEAKING') {
        if (this.conversationActive) {
          this.scheduleRecognizerStart(undefined, 'conv');
        } else if (this.wakeEnabled) {
          this.scheduleRecognizerStart(undefined, 'wake');
        } else {
          this.setState('IDLE');
        }
      }
    };

    recog.onend = () => {
      this.webRecog = null;
      this.clearSilenceTimer();
      this.lastActivityAt = Date.now();
      if (this.voiceState !== 'PROCESSING' && this.voiceState !== 'SPEAKING') {
        if (this.conversationActive) {
          this.scheduleRecognizerStart(280, 'conv');
        } else if (this.wakeEnabled) {
          this.scheduleRecognizerStart(280, 'wake');
        } else {
          this.setState('IDLE');
        }
      }
    };

    try {
      this.webRecog = recog;
      recog.start();
      return true;
    } catch {
      this.webRecog = null;
      if (this.conversationActive || this.wakeEnabled) {
        this.scheduleRecognizerStart(450, this.conversationActive ? 'conv' : 'wake');
        return true;
      }
      this.setState('IDLE');
      cb.onError('Could not start microphone listener.');
      return false;
    }
  }

  private async clearNativeListeners(): Promise<void> {
    for (const h of this.nativeListeners) {
      try {
        await h.remove();
      } catch {
        // Ignore
      }
    }
    this.nativeListeners = [];
    try {
      await NativeSpeech.removeAllListeners();
    } catch {
      // Ignore
    }
  }

  private async startNativeCapacitor(mode: 'wake' | 'conv', cb: SpeechCallbacks): Promise<boolean> {
    try {
      const avail = await NativeSpeech.available();
      if (!avail.available) return false;

      let perm = await NativeSpeech.checkPermissions();
      if (perm.speechRecognition !== 'granted') {
        perm = await NativeSpeech.requestPermissions();
      }
      if (perm.speechRecognition !== 'granted') {
        cb.onError('Android Microphone permission is required for voice commands.');
        return false;
      }

      await this.clearNativeListeners();
      this.nativeActive = true;
      this.lastActivityAt = Date.now();

      let lastHeard = '';
      let handledFinal = false;

      const finishNative = async (text: string) => {
        if (handledFinal) return;
        handledFinal = true;
        this.nativeActive = false;
        this.lastActivityAt = Date.now();
        const clean = text.trim();

        if (!clean || clean.replace(/[^a-zA-Z0-9]/g, '').length < 2) {
          if (this.conversationActive) this.scheduleRecognizerStart(350, 'conv');
          else if (this.wakeEnabled) this.scheduleRecognizerStart(350, 'wake');
          else this.setState('IDLE');
          return;
        }

        if (this.voiceState === 'WAKE_STANDBY') {
          const wake = matchWakePhrase(clean);
          if (wake.matched) {
            this.conversationActive = true;
            if (wake.remainder.replace(/[^a-zA-Z0-9]/g, '').length >= 2) {
              this.setState('PROCESSING');
              await cb.onWakePhrase(wake.remainder);
            } else {
              playWakePingChime();
              this.setState('CONVERSATION_ACTIVE');
              await cb.onWakePhrase('');
              this.scheduleRecognizerStart(250, 'conv');
            }
          } else if (this.wakeEnabled) {
            this.scheduleRecognizerStart(400, 'wake');
          }
          return;
        }

        if (matchEndPhrase(clean)) {
          this.conversationActive = false;
          cb.onEndConversation();
          await this.endConversationToStandby(cb);
          return;
        }

        this.conversationActive = true;
        this.setState('PROCESSING');
        cb.onCommand(clean, true);
      };

      const partialHandle = await NativeSpeech.addListener('partialResults', (data) => {
        this.lastActivityAt = Date.now();
        const heard = data.matches?.[0]?.trim() || '';
        if (!heard) return;
        lastHeard = heard;
        if (mode === 'conv') {
          cb.onInterim(heard);
        }
      });

      const stateHandle = await NativeSpeech.addListener('listeningState', (data) => {
        if (data.status === 'stopped') {
          void finishNative(lastHeard);
        }
      });

      this.nativeListeners.push(partialHandle, stateHandle);

      const res = await NativeSpeech.start({
        language: 'en-IN',
        maxResults: 3,
        partialResults: true,
        popup: false,
      });

      if (res?.matches?.length && !handledFinal) {
        await finishNative(res.matches[0] || lastHeard);
      }
      return true;
    } catch {
      this.nativeActive = false;
      return false;
    }
  }
}

export const speechController = new JarvisSpeechController();
