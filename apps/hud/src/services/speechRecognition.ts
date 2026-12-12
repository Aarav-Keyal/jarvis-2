import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';
import type { PluginListenerHandle } from '@capacitor/core';
import { isNativeCapacitor } from '../config/defaults';
import { audioAnalyzer } from '../core/audioAnalyzer';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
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
  onListeningChange: (listening: boolean, mode: 'ptt' | 'wake-idle' | 'wake-armed') => void;
  onInterim: (text: string) => void;
  onWakePhrase: (remainderCommand: string) => Promise<void> | void;
  onCommand: (command: string) => void;
  onError: (message: string) => void;
  onMicHealth?: (level: number, alive: boolean) => void;
}

// Fuzzy phonetic wake-word matchers tuned for Indian-English & general STT quirks
const WAKE_PRIMARY_REGEX =
  /\b(?:hey\s+|ok\s+|okay\s+|yo\s+|hi\s+)?(?:j[ae]rv[iea]s?h?|jarv|charvis|garvis)\b[\s,.:;-]*(.*)/i;
const WAKE_START_REGEX =
  /^(?:hey\s+|ok\s+|okay\s+)?(?:service|travis|javis|darvis)\b[\s,.:;-]*(.*)/i;

export function matchFuzzyWakePhrase(heard: string): { matched: boolean; remainder: string } {
  const m1 = heard.match(WAKE_PRIMARY_REGEX);
  if (m1) return { matched: true, remainder: (m1[1] || '').trim() };
  const m2 = heard.match(WAKE_START_REGEX);
  if (m2) return { matched: true, remainder: (m2[1] || '').trim() };
  return { matched: false, remainder: '' };
}

/**
 * Self-Healing WakeWordEngine + Push-to-Talk Controller:
 * - Watchdog heartbeat every 2000ms detects Chrome silent termination / 45s stalls & restarts with backoff
 * - Deterministic TTS pause/resume handoff (250ms post-speech) so J.A.R.V.I.S. never hears himself
 * - Fuzzy phonetic wake matcher + 8-second follow-up command capture window
 * - Native Capacitor Android SpeechRecognition fallback
 */
class JarvisSpeechController {
  private webRecog: BrowserSpeechRecognition | null = null;
  private wakeLoopEnabled = false;
  private awaitingWakeCommand = false;
  private activeMode: 'none' | 'ptt' | 'wake' = 'none';
  private isRecognizingFlag = false;
  private busy = false;
  private pausedForTts = false;

  private lastCallbacks: SpeechCallbacks | null = null;
  private lastActivityAt = 0;
  private backoffMs = 300;
  private restartTimer: number | null = null;
  private followUpTimer: number | null = null;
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

  public isRecognizing(): boolean {
    return this.isRecognizingFlag || this.nativeActive;
  }

  public isWakeEnabled(): boolean {
    return this.wakeLoopEnabled;
  }

  public setBusy(busy: boolean): void {
    this.busy = busy;
    if (!busy && this.wakeLoopEnabled && !this.pausedForTts && !this.isRecognizing()) {
      this.scheduleWakeRestart(260);
    }
  }

  /**
   * Pause wake recognition cleanly while J.A.R.V.I.S. speaks via TTS,
   * then deterministically restart 250ms after speech ends.
   */
  public setSpeakingPaused(speaking: boolean): void {
    this.pausedForTts = speaking;
    if (speaking) {
      this.clearRestartTimer();
      this.stopActiveRecognizerOnly();
    } else if (this.wakeLoopEnabled && !this.busy && this.lastCallbacks) {
      this.backoffMs = 300;
      this.scheduleWakeRestart(250);
    }
  }

  public async setWakeEnabled(enabled: boolean, cb: SpeechCallbacks): Promise<boolean> {
    this.lastCallbacks = cb;
    this.wakeLoopEnabled = enabled;
    if (!enabled) {
      this.awaitingWakeCommand = false;
      this.stopWatchdog();
      this.clearFollowUpTimer();
      await this.stopAll(cb);
      cb.onMicHealth?.(0, false);
      return false;
    }

    this.backoffMs = 300;
    this.startWatchdog();
    const ok = await this.start(true, cb);
    if (!ok) {
      this.wakeLoopEnabled = false;
      this.stopWatchdog();
      cb.onMicHealth?.(0, false);
    }
    return ok;
  }

  public async togglePushToTalk(cb: SpeechCallbacks): Promise<void> {
    this.lastCallbacks = cb;
    if (this.activeMode === 'ptt' || (this.nativeActive && !this.wakeLoopEnabled)) {
      await this.stopAll(cb);
      return;
    }
    this.awaitingWakeCommand = true;
    this.clearRestartTimer();
    await this.start(false, cb);
  }

  public async stopAll(cb?: SpeechCallbacks): Promise<void> {
    this.clearRestartTimer();
    this.clearFollowUpTimer();
    this.activeMode = 'none';
    this.isRecognizingFlag = false;
    audioAnalyzer.detachMic();

    this.stopActiveRecognizerOnly();

    if (this.nativeActive) {
      this.nativeActive = false;
      try {
        await NativeSpeech.stop();
      } catch {
        // Ignore
      }
    }
    await this.clearNativeListeners();
    cb?.onListeningChange(false, 'ptt');
  }

  private stopActiveRecognizerOnly(): void {
    if (this.webRecog) {
      const ref = this.webRecog;
      this.webRecog = null;
      this.isRecognizingFlag = false;
      try {
        ref.onend = null;
        ref.onerror = null;
        ref.onresult = null;
        if (typeof ref.abort === 'function') ref.abort();
        else ref.stop();
      } catch {
        // Ignore
      }
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private clearFollowUpTimer(): void {
    if (this.followUpTimer !== null) {
      window.clearTimeout(this.followUpTimer);
      this.followUpTimer = null;
    }
  }

  private armFollowUpWindow(cb: SpeechCallbacks): void {
    this.clearFollowUpTimer();
    this.awaitingWakeCommand = true;
    this.followUpTimer = window.setTimeout(() => {
      if (this.awaitingWakeCommand) {
        this.awaitingWakeCommand = false;
        cb.onListeningChange(false, this.wakeLoopEnabled ? 'wake-idle' : 'ptt');
      }
    }, 8000);
  }

  private scheduleWakeRestart(delayMs?: number): void {
    if (!this.wakeLoopEnabled || this.pausedForTts || this.busy || !this.lastCallbacks) return;
    this.clearRestartTimer();
    const wait = delayMs ?? this.backoffMs;
    this.backoffMs = Math.min(1500, wait === 300 ? 800 : 1500);
    this.restartTimer = window.setTimeout(() => {
      if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy && this.lastCallbacks) {
        void this.start(true, this.lastCallbacks);
      }
    }, wait);
  }

  private startWatchdog(): void {
    this.stopWatchdog();
    this.lastActivityAt = Date.now();

    this.watchdogTimer = window.setInterval(() => {
      if (!this.wakeLoopEnabled || !this.lastCallbacks) return;
      if (this.pausedForTts || this.busy) return;

      const stalled = Date.now() - this.lastActivityAt > 45_000;
      const dead = !this.isRecognizing() && this.restartTimer === null;

      if (stalled || dead) {
        if (stalled) {
          this.stopActiveRecognizerOnly();
        }
        this.lastActivityAt = Date.now();
        this.scheduleWakeRestart(300);
      }
    }, 2000);

    this.micTelemetryTimer = window.setInterval(() => {
      if (!this.wakeLoopEnabled || !this.lastCallbacks) return;
      const frame = audioAnalyzer.sampleTelemetry(false, this.isRecognizing(), performance.now() / 1000);
      this.lastCallbacks.onMicHealth?.(frame.level, this.isRecognizing() && !this.pausedForTts);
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
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      await audioAnalyzer.attachMicStream(stream);
    } catch {
      // Non-fatal: Web Speech API continues cleanly even if browser locks dual stream
    }
  }

  private async start(isWakeLoop: boolean, cb: SpeechCallbacks): Promise<boolean> {
    this.clearRestartTimer();

    if (isNativeCapacitor()) {
      const nativeOk = await this.startNativeCapacitor(isWakeLoop, cb);
      if (nativeOk) return true;
    }

    const WebSR = this.getWebSpeechCtor();
    if (!WebSR) {
      cb.onError('Voice recognition is not supported on this browser.');
      return false;
    }

    this.stopActiveRecognizerOnly();
    this.activeMode = isWakeLoop ? 'wake' : 'ptt';

    if (!isWakeLoop || this.awaitingWakeCommand) {
      void this.attachMicVisualizer();
    }

    const recog = new WebSR();
    recog.lang = 'en-IN';
    recog.interimResults = true;
    recog.continuous = isWakeLoop;

    let lastFinalChunk = '';

    recog.onstart = () => {
      this.isRecognizingFlag = true;
      this.lastActivityAt = Date.now();
      this.backoffMs = 300;
      const mode = !isWakeLoop
        ? 'ptt'
        : this.awaitingWakeCommand
          ? 'wake-armed'
          : 'wake-idle';
      cb.onListeningChange(!isWakeLoop || this.awaitingWakeCommand, mode);
      cb.onMicHealth?.(0.15, true);
    };

    recog.onresult = async (ev) => {
      this.lastActivityAt = Date.now();
      this.backoffMs = 300;

      let finalStr = '';
      let interimStr = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res || !res[0]) continue;
        const tr = res[0].transcript;
        if (res.isFinal) finalStr += tr;
        else interimStr += tr;
      }

      const heard = (finalStr || interimStr).trim();
      if (!heard) return;
      cb.onMicHealth?.(Math.min(1, 0.25 + heard.length / 32), true);

      if (isWakeLoop && !this.awaitingWakeCommand) {
        const fuzzy = matchFuzzyWakePhrase(heard);
        if (fuzzy.matched) {
          if (finalStr) {
            if (finalStr === lastFinalChunk) return;
            lastFinalChunk = finalStr;
            if (fuzzy.remainder.length >= 2) {
              this.clearFollowUpTimer();
              await cb.onWakePhrase(fuzzy.remainder);
            } else {
              this.armFollowUpWindow(cb);
              void this.attachMicVisualizer();
              cb.onListeningChange(true, 'wake-armed');
              await cb.onWakePhrase('');
            }
          } else {
            // Instant feedback as soon as wake word is detected mid-sentence
            cb.onInterim(heard);
          }
        }
        return;
      }

      cb.onInterim(heard);
      if (finalStr) {
        const cleanCmd = finalStr.trim();
        if (!cleanCmd || cleanCmd === lastFinalChunk) return;
        lastFinalChunk = cleanCmd;

        this.clearFollowUpTimer();
        this.awaitingWakeCommand = false;
        audioAnalyzer.detachMic();
        cb.onListeningChange(false, isWakeLoop ? 'wake-idle' : 'ptt');

        if (!isWakeLoop) {
          this.activeMode = 'none';
          this.isRecognizingFlag = false;
          try {
            recog.stop();
          } catch {
            // Ignore
          }
        }
        cb.onCommand(cleanCmd);
      }
    };

    recog.onerror = (ev) => {
      this.isRecognizingFlag = false;
      this.lastActivityAt = Date.now();
      audioAnalyzer.detachMic();
      const errCode = ev.error || '';

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.wakeLoopEnabled = false;
        this.activeMode = 'none';
        this.stopWatchdog();
        cb.onListeningChange(false, 'ptt');
        cb.onMicHealth?.(0, false);
        cb.onError('Microphone permission denied. Allow mic access in browser/app settings.');
        return;
      }

      cb.onListeningChange(false, isWakeLoop ? 'wake-idle' : 'ptt');
      if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
        this.scheduleWakeRestart();
      }
    };

    recog.onend = () => {
      this.isRecognizingFlag = false;
      this.lastActivityAt = Date.now();
      audioAnalyzer.detachMic();
      if (this.activeMode === 'ptt') {
        this.activeMode = 'none';
      }
      cb.onListeningChange(false, isWakeLoop ? 'wake-idle' : 'ptt');
      if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
        this.scheduleWakeRestart();
      }
    };

    try {
      this.webRecog = recog;
      recog.start();
      return true;
    } catch {
      this.isRecognizingFlag = false;
      this.activeMode = 'none';
      if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
        this.scheduleWakeRestart();
        return true;
      }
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

  private async startNativeCapacitor(isWakeLoop: boolean, cb: SpeechCallbacks): Promise<boolean> {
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
      this.activeMode = isWakeLoop ? 'wake' : 'ptt';
      this.lastActivityAt = Date.now();

      let lastHeard = '';
      let handledFinal = false;

      const processUtterance = async (text: string) => {
        if (handledFinal) return;
        handledFinal = true;
        this.lastActivityAt = Date.now();
        const clean = text.trim();
        this.nativeActive = false;

        if (!clean) {
          cb.onListeningChange(false, isWakeLoop ? 'wake-idle' : 'ptt');
          if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
            this.scheduleWakeRestart(450);
          }
          return;
        }

        if (isWakeLoop && !this.awaitingWakeCommand) {
          const fuzzy = matchFuzzyWakePhrase(clean);
          if (fuzzy.matched) {
            if (fuzzy.remainder.length >= 2) {
              this.clearFollowUpTimer();
              await cb.onWakePhrase(fuzzy.remainder);
            } else {
              this.armFollowUpWindow(cb);
              cb.onListeningChange(true, 'wake-armed');
              await cb.onWakePhrase('');
              if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
                this.scheduleWakeRestart(300);
              }
              return;
            }
          }
        } else {
          this.clearFollowUpTimer();
          this.awaitingWakeCommand = false;
          cb.onListeningChange(false, isWakeLoop ? 'wake-idle' : 'ptt');
          cb.onCommand(clean);
        }

        if (this.wakeLoopEnabled && !this.pausedForTts && !this.busy) {
          this.scheduleWakeRestart(600);
        }
      };

      const partialHandle = await NativeSpeech.addListener('partialResults', (data) => {
        this.lastActivityAt = Date.now();
        const heard = data.matches?.[0]?.trim() || '';
        if (!heard) return;
        lastHeard = heard;
        if (!isWakeLoop || this.awaitingWakeCommand) {
          cb.onInterim(heard);
        }
      });

      const stateHandle = await NativeSpeech.addListener('listeningState', (data) => {
        if (data.status === 'stopped') {
          void processUtterance(lastHeard);
        }
      });

      this.nativeListeners.push(partialHandle, stateHandle);
      cb.onListeningChange(
        !isWakeLoop || this.awaitingWakeCommand,
        !isWakeLoop ? 'ptt' : this.awaitingWakeCommand ? 'wake-armed' : 'wake-idle'
      );

      const res = await NativeSpeech.start({
        language: 'en-IN',
        maxResults: 3,
        partialResults: true,
        popup: false,
      });

      if (res?.matches?.length && !handledFinal) {
        await processUtterance(res.matches[0] || lastHeard);
      }
      return true;
    } catch {
      this.nativeActive = false;
      this.activeMode = 'none';
      return false;
    }
  }
}

export const speechController = new JarvisSpeechController();
