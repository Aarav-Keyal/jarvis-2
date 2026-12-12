import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';
import type { PluginListenerHandle } from '@capacitor/core';
import { isNativeCapacitor } from '../config/defaults';
import { audioAnalyzer } from '../core/audioAnalyzer';

export type VoiceState =
  | 'IDLE'
  | 'WAKE_STANDBY'
  | 'ACTIVE_LISTEN'
  | 'LIVE_LISTEN'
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
  onStateChange: (state: VoiceState, followUpSecsLeft: number) => void;
  onInterim: (text: string) => void;
  onWakePhrase: (remainderCommand: string) => Promise<void> | void;
  onCommand: (command: string, source: 'live' | 'voice') => void;
  onError: (message: string) => void;
  onMicHealth?: (level: number, alive: boolean) => void;
}

// Strict clear wake matcher — avoids false activations on "service", "travis", "darvis", "charvis"
const STRICT_WAKE_REGEX =
  /\b(?:hey\s+|ok\s+|okay\s+|yo\s+|hi\s+)?(?:jarvis|jarvish|jarves|jarvas)\b[\s,.:;-]*(.*)/i;

export function matchWakePhrase(heard: string): { matched: boolean; remainder: string } {
  const m = heard.match(STRICT_WAKE_REGEX);
  if (!m) return { matched: false, remainder: '' };
  const remainder = (m[1] || '').trim();
  return { matched: true, remainder };
}

function playWakePingChime(): void {
  audioAnalyzer.ensureContext();
  audioAnalyzer.playChime(780, 0.08, 0.08);
  window.setTimeout(() => audioAnalyzer.playChime(1040, 0.11, 0.08), 85);
}

/**
 * Unified 6-State Voice Conversation Engine (Mark IV.2):
 * IDLE -> WAKE_STANDBY -> ACTIVE_LISTEN (10s initial / 15s continuous follow-up)
 *      -> LIVE_LISTEN (Gemini Live continuous turns)
 *      -> PROCESSING -> SPEAKING -> 350ms anti-echo cooldown -> auto re-arm
 */
class JarvisSpeechController {
  private webRecog: BrowserSpeechRecognition | null = null;
  private voiceState: VoiceState = 'IDLE';

  private wakeEnabled = false;
  private liveMode = false;
  private resumeFollowUpAfterTts = false;

  private lastCallbacks: SpeechCallbacks | null = null;
  private lastActivityAt = 0;
  private backoffMs = 300;
  private followUpSecsLeft = 0;

  private restartTimer: number | null = null;
  private silenceTimer: number | null = null;
  private followUpCountdownTimer: number | null = null;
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

  public isLiveMode(): boolean {
    return this.liveMode;
  }

  public isRecognizing(): boolean {
    return Boolean(this.webRecog) || this.nativeActive;
  }

  private setState(next: VoiceState, secs = 0): void {
    this.voiceState = next;
    this.followUpSecsLeft = secs;
    this.lastCallbacks?.onStateChange(next, secs);
  }

  public setBusy(busy: boolean): void {
    if (busy) {
      this.clearSilenceTimer();
      this.clearFollowUpCountdown();
      this.setState('PROCESSING', 0);
      this.stopActiveRecognizerOnly();
      return;
    }

    // Command finished without TTS (e.g., Texting mode or autoSpeak=false)
    if (this.voiceState === 'PROCESSING') {
      this.rearmPostTurn();
    }
  }

  /**
   * Hard-aborts mic during TTS, then enforces a strict 350ms anti-echo cooldown
   * before seamlessly re-arming LIVE_LISTEN or 15s ACTIVE_LISTEN follow-up.
   */
  public setSpeakingPaused(speaking: boolean): void {
    if (speaking) {
      this.clearRestartTimer();
      this.clearSilenceTimer();
      this.clearFollowUpCountdown();
      this.setState('SPEAKING', 0);
      this.stopActiveRecognizerOnly();
      return;
    }

    if (this.voiceState === 'SPEAKING') {
      this.rearmPostTurn();
    }
  }

  private rearmPostTurn(): void {
    if (!this.lastCallbacks) {
      this.setState('IDLE', 0);
      return;
    }
    if (this.liveMode) {
      this.backoffMs = 300;
      this.setState('LIVE_LISTEN', 0);
      this.scheduleRecognizerStart(350, 'live');
    } else if (this.wakeEnabled) {
      this.backoffMs = 300;
      if (this.resumeFollowUpAfterTts) {
        this.resumeFollowUpAfterTts = false;
        this.startFollowUpCountdown(15, this.lastCallbacks);
        this.scheduleRecognizerStart(350, 'wake');
      } else {
        this.setState('WAKE_STANDBY', 0);
        this.scheduleRecognizerStart(350, 'wake');
      }
    } else {
      this.resumeFollowUpAfterTts = false;
      audioAnalyzer.detachMic();
      this.setState('IDLE', 0);
    }
  }

  /**
   * 1-Tap Barge-In / Interrupt while J.A.R.V.I.S. is speaking.
   */
  public async interruptAndListen(cb: SpeechCallbacks): Promise<void> {
    this.lastCallbacks = cb;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    if (this.liveMode) {
      this.setState('LIVE_LISTEN', 0);
      await this.startRecognizer('live', cb);
    } else if (this.wakeEnabled) {
      this.startFollowUpCountdown(15, cb);
      await this.startRecognizer('wake', cb);
    } else {
      this.setState('ACTIVE_LISTEN', 10);
      await this.startRecognizer('ptt', cb);
    }
  }

  public async setLiveEnabled(enabled: boolean, cb: SpeechCallbacks): Promise<boolean> {
    this.lastCallbacks = cb;
    this.liveMode = enabled;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.clearFollowUpCountdown();

    if (!enabled) {
      if (this.wakeEnabled) {
        this.setState('WAKE_STANDBY', 0);
        this.startWatchdog();
        await this.startRecognizer('wake', cb);
      } else {
        this.stopWatchdog();
        await this.stopAll(cb);
        cb.onMicHealth?.(0, false);
      }
      return false;
    }

    this.backoffMs = 300;
    this.setState('LIVE_LISTEN', 0);
    this.startWatchdog();
    const ok = await this.startRecognizer('live', cb);
    if (!ok) {
      this.liveMode = false;
      this.setState(this.wakeEnabled ? 'WAKE_STANDBY' : 'IDLE', 0);
      cb.onMicHealth?.(0, false);
    }
    return ok;
  }

  public async setWakeEnabled(enabled: boolean, cb: SpeechCallbacks): Promise<boolean> {
    this.lastCallbacks = cb;
    this.wakeEnabled = enabled;
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.clearFollowUpCountdown();

    if (!enabled) {
      this.resumeFollowUpAfterTts = false;
      if (!this.liveMode) {
        this.stopWatchdog();
        await this.stopAll(cb);
        cb.onMicHealth?.(0, false);
      }
      return false;
    }

    if (this.liveMode) return true;

    this.backoffMs = 300;
    this.setState('WAKE_STANDBY', 0);
    this.startWatchdog();
    const ok = await this.startRecognizer('wake', cb);
    if (!ok) {
      this.wakeEnabled = false;
      this.stopWatchdog();
      this.setState('IDLE', 0);
      cb.onMicHealth?.(0, false);
    }
    return ok;
  }

  public async togglePushToTalk(cb: SpeechCallbacks): Promise<void> {
    this.lastCallbacks = cb;
    if (this.voiceState === 'ACTIVE_LISTEN' && !this.wakeEnabled && !this.liveMode) {
      await this.stopAll(cb);
      return;
    }
    this.clearRestartTimer();
    this.clearFollowUpCountdown();
    this.resumeFollowUpAfterTts = true;
    this.setState('ACTIVE_LISTEN', 10);
    await this.startRecognizer(this.liveMode ? 'live' : 'ptt', cb);
  }

  public async stopAll(cb?: SpeechCallbacks): Promise<void> {
    this.clearRestartTimer();
    this.clearSilenceTimer();
    this.clearFollowUpCountdown();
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
    this.setState('IDLE', 0);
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

  private clearFollowUpCountdown(): void {
    if (this.followUpCountdownTimer !== null) {
      window.clearInterval(this.followUpCountdownTimer);
      this.followUpCountdownTimer = null;
    }
    this.followUpSecsLeft = 0;
  }

  private startFollowUpCountdown(seconds: number, cb: SpeechCallbacks): void {
    this.clearFollowUpCountdown();
    this.followUpSecsLeft = seconds;
    this.setState('ACTIVE_LISTEN', seconds);
    void this.attachMicVisualizer();

    this.followUpCountdownTimer = window.setInterval(() => {
      if (this.voiceState !== 'ACTIVE_LISTEN') {
        this.clearFollowUpCountdown();
        return;
      }
      this.followUpSecsLeft = Math.max(0, this.followUpSecsLeft - 1);
      cb.onStateChange('ACTIVE_LISTEN', this.followUpSecsLeft);

      if (this.followUpSecsLeft <= 0) {
        this.clearFollowUpCountdown();
        this.clearSilenceTimer();
        if (this.wakeEnabled) {
          this.setState('WAKE_STANDBY', 0);
        } else {
          void this.stopAll(cb);
        }
      }
    }, 1000);
  }

  private scheduleRecognizerStart(delayMs: number | undefined, mode: 'wake' | 'live'): void {
    if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;
    if (!this.lastCallbacks) return;
    if (mode === 'live' && !this.liveMode) return;
    if (mode === 'wake' && !this.wakeEnabled) return;

    this.clearRestartTimer();
    const wait = delayMs ?? this.backoffMs;
    this.backoffMs = Math.min(1500, wait <= 350 ? 800 : 1500);
    this.restartTimer = window.setTimeout(() => {
      if (!this.lastCallbacks) return;
      if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;
      if (this.liveMode) {
        void this.startRecognizer('live', this.lastCallbacks);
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
      if (!this.liveMode && !this.wakeEnabled) return;
      if (this.voiceState === 'PROCESSING' || this.voiceState === 'SPEAKING') return;

      const stalled = Date.now() - this.lastActivityAt > 45_000;
      const dead = !this.isRecognizing() && this.restartTimer === null;

      if (stalled || dead) {
        if (stalled) this.stopActiveRecognizerOnly();
        this.lastActivityAt = Date.now();
        this.scheduleRecognizerStart(300, this.liveMode ? 'live' : 'wake');
      }
    }, 2000);

    this.micTelemetryTimer = window.setInterval(() => {
      if (!this.lastCallbacks) return;
      if (!this.liveMode && !this.wakeEnabled && this.voiceState !== 'ACTIVE_LISTEN') return;
      const activeListening =
        this.voiceState === 'LIVE_LISTEN' ||
        this.voiceState === 'ACTIVE_LISTEN' ||
        this.voiceState === 'WAKE_STANDBY';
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
          autoGainControl: true,
        },
        video: false,
      });
      await audioAnalyzer.attachMicStream(stream);
    } catch {
      // Safe fallback when Web Speech handles hardware mic exclusively
    }
  }

  private async startRecognizer(
    mode: 'ptt' | 'wake' | 'live',
    cb: SpeechCallbacks
  ): Promise<boolean> {
    this.clearRestartTimer();

    if (isNativeCapacitor()) {
      const ok = await this.startNativeCapacitor(mode, cb);
      if (ok) return true;
    }

    const WebSR = this.getWebSpeechCtor();
    if (!WebSR) {
      cb.onError('Voice recognition is not supported on this browser.');
      return false;
    }

    this.stopActiveRecognizerOnly();

    if (mode === 'live' || mode === 'ptt' || this.voiceState === 'ACTIVE_LISTEN') {
      void this.attachMicVisualizer();
    }

    const recog = new WebSR();
    recog.lang = 'en-IN';
    recog.interimResults = true;
    recog.continuous = mode !== 'ptt';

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
      this.clearFollowUpCountdown();

      // Exit phrases cleanly handled
      if (this.liveMode && /\b(?:stop\s+live|end\s+live|go\s+to\s+standby|sleep\s+jarvis|that's\s+all)\b/i.test(clean)) {
        this.liveMode = false;
        this.resumeFollowUpAfterTts = false;
        this.setState('PROCESSING', 0);
        this.stopActiveRecognizerOnly();
        cb.onCommand(clean, 'live');
        return;
      }

      if (
        !this.liveMode &&
        this.voiceState === 'ACTIVE_LISTEN' &&
        /^(?:thanks|thank you|never\s*mind|standby|cancel)$/i.test(clean)
      ) {
        this.resumeFollowUpAfterTts = false;
        if (this.wakeEnabled) this.setState('WAKE_STANDBY', 0);
        else void this.stopAll(cb);
        return;
      }

      this.resumeFollowUpAfterTts = !this.liveMode && (this.wakeEnabled || mode === 'ptt');
      this.setState('PROCESSING', 0);
      this.stopActiveRecognizerOnly();

      if (isWakeOneBreath) {
        void cb.onWakePhrase(clean);
      } else {
        cb.onCommand(clean, this.liveMode ? 'live' : 'voice');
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
            dispatchCommand(wake.remainder, true);
          } else {
            // Bare "Jarvis": DO NOT call n8n! Ping + 10s ACTIVE_LISTEN window
            playWakePingChime();
            cb.onInterim('');
            this.startFollowUpCountdown(10, cb);
            void cb.onWakePhrase('');
          }
        } else {
          cb.onInterim(heard);
        }
        return;
      }

      // Mode 2: ACTIVE_LISTEN or LIVE_LISTEN
      cb.onInterim(heard);
      latestInterimUtterance = heard;

      // Reset 1350ms silence-end detector on active speech
      this.clearSilenceTimer();
      const candidateAlpha = heard.replace(/[^a-zA-Z0-9]/g, '').length;

      if (finalStr && candidateAlpha >= 2) {
        dispatchCommand(finalStr, false);
        return;
      }

      if (candidateAlpha >= 2) {
        this.silenceTimer = window.setTimeout(() => {
          if (
            (this.voiceState === 'ACTIVE_LISTEN' || this.voiceState === 'LIVE_LISTEN') &&
            latestInterimUtterance.trim()
          ) {
            dispatchCommand(latestInterimUtterance, false);
          }
        }, 1350);
      }
    };

    recog.onerror = (ev) => {
      this.webRecog = null;
      this.clearSilenceTimer();
      const errCode = ev.error || '';

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.wakeEnabled = false;
        this.liveMode = false;
        this.stopWatchdog();
        this.setState('IDLE', 0);
        cb.onMicHealth?.(0, false);
        cb.onError('Microphone permission denied. Allow mic access in browser/app settings.');
        return;
      }

      if (this.voiceState !== 'PROCESSING' && this.voiceState !== 'SPEAKING') {
        if (this.liveMode) {
          this.scheduleRecognizerStart(undefined, 'live');
        } else if (this.wakeEnabled) {
          this.scheduleRecognizerStart(undefined, 'wake');
        } else {
          this.setState('IDLE', 0);
        }
      }
    };

    recog.onend = () => {
      this.webRecog = null;
      this.clearSilenceTimer();
      this.lastActivityAt = Date.now();
      if (this.voiceState !== 'PROCESSING' && this.voiceState !== 'SPEAKING') {
        if (this.liveMode) {
          this.scheduleRecognizerStart(280, 'live');
        } else if (this.wakeEnabled) {
          this.scheduleRecognizerStart(280, 'wake');
        } else {
          this.setState('IDLE', 0);
        }
      }
    };

    try {
      this.webRecog = recog;
      recog.start();
      return true;
    } catch {
      this.webRecog = null;
      if (this.liveMode || this.wakeEnabled) {
        this.scheduleRecognizerStart(450, this.liveMode ? 'live' : 'wake');
        return true;
      }
      this.setState('IDLE', 0);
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

  private async startNativeCapacitor(
    mode: 'ptt' | 'wake' | 'live',
    cb: SpeechCallbacks
  ): Promise<boolean> {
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
          if (this.liveMode) this.scheduleRecognizerStart(400, 'live');
          else if (this.wakeEnabled) this.scheduleRecognizerStart(400, 'wake');
          else this.setState('IDLE', 0);
          return;
        }

        if (this.voiceState === 'WAKE_STANDBY') {
          const wake = matchWakePhrase(clean);
          if (wake.matched) {
            if (wake.remainder.replace(/[^a-zA-Z0-9]/g, '').length >= 2) {
              this.resumeFollowUpAfterTts = true;
              this.setState('PROCESSING', 0);
              await cb.onWakePhrase(wake.remainder);
            } else {
              playWakePingChime();
              this.startFollowUpCountdown(10, cb);
              await cb.onWakePhrase('');
              this.scheduleRecognizerStart(250, 'wake');
            }
          } else if (this.wakeEnabled) {
            this.scheduleRecognizerStart(450, 'wake');
          }
          return;
        }

        this.resumeFollowUpAfterTts = !this.liveMode && (this.wakeEnabled || mode === 'ptt');
        this.clearFollowUpCountdown();
        this.setState('PROCESSING', 0);
        cb.onCommand(clean, this.liveMode ? 'live' : 'voice');
      };

      const partialHandle = await NativeSpeech.addListener('partialResults', (data) => {
        this.lastActivityAt = Date.now();
        const heard = data.matches?.[0]?.trim() || '';
        if (!heard) return;
        lastHeard = heard;
        if (this.voiceState !== 'WAKE_STANDBY') {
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
