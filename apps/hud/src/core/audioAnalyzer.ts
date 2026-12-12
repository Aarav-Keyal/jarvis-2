import type { AudioTelemetryFrame } from '../types/jarvis';

/**
 * Real-time Web Audio API FFT analyzer for BOTH live Microphone input
 * and TTS Audio playback (ElevenLabs / n8n audio blobs).
 * Also supports cadence modulation during browser SpeechSynthesis fallback.
 */
class JarvisAudioAnalyzer {
  private ctx: AudioContext | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private micBins: Uint8Array<ArrayBuffer> | null = null;

  private ttsAnalyser: AnalyserNode | null = null;
  private ttsBins: Uint8Array<ArrayBuffer> | null = null;
  private connectedMediaElements = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

  private syntheticSpeaking = false;
  private syntheticPulse = 0;
  private syntheticDecayTimer: number | null = null;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async attachMicStream(stream: MediaStream): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.detachMic();
    this.micStream = stream;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.76;
      // Note: mic source connects ONLY to analyser (never destination) to prevent echo feedback.
      source.connect(analyser);
      this.micSource = source;
      this.micAnalyser = analyser;
      this.micBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      this.detachMic();
    }
  }

  public detachMic(): void {
    try {
      this.micSource?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    try {
      this.micAnalyser?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    this.micSource = null;
    this.micAnalyser = null;
    this.micStream = null;
    this.micBins = null;
  }

  public attachTtsElement(audio: HTMLMediaElement): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (!this.ttsAnalyser) {
        this.ttsAnalyser = ctx.createAnalyser();
        this.ttsAnalyser.fftSize = 256;
        this.ttsAnalyser.smoothingTimeConstant = 0.74;
        this.ttsAnalyser.connect(ctx.destination);
        this.ttsBins = new Uint8Array(new ArrayBuffer(this.ttsAnalyser.frequencyBinCount));
      }
      let source = this.connectedMediaElements.get(audio);
      if (!source) {
        source = ctx.createMediaElementSource(audio);
        this.connectedMediaElements.set(audio, source);
      }
      source.connect(this.ttsAnalyser);
    } catch {
      // If cross-origin or already routed, audio still plays directly
    }
  }

  public setSyntheticSpeaking(active: boolean): void {
    this.syntheticSpeaking = active;
    if (!active) {
      this.syntheticPulse = 0;
    }
  }

  public triggerWordPulse(intensity = 0.85): void {
    this.syntheticPulse = Math.max(this.syntheticPulse, Math.min(1, intensity));
    if (this.syntheticDecayTimer !== null) {
      window.clearTimeout(this.syntheticDecayTimer);
    }
    this.syntheticDecayTimer = window.setTimeout(() => {
      this.syntheticPulse *= 0.4;
    }, 110);
  }

  public playChime(freq = 660, durationSec = 0.14, volume = 0.08): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch {
      // Non-fatal audio beep error
    }
  }

  private computeBands(analyser: AnalyserNode, bins: Uint8Array<ArrayBuffer>): {
    bass: number;
    mid: number;
    high: number;
    level: number;
  } {
    analyser.getByteFrequencyData(bins);
    const n = bins.length;
    if (n === 0) return { bass: 0, mid: 0, high: 0, level: 0 };

    const bassEnd = Math.max(2, Math.floor(n * 0.14));
    const midEnd = Math.max(bassEnd + 2, Math.floor(n * 0.48));

    let bassSum = 0;
    for (let i = 0; i < bassEnd; i++) bassSum += bins[i] ?? 0;

    let midSum = 0;
    for (let i = bassEnd; i < midEnd; i++) midSum += bins[i] ?? 0;

    let highSum = 0;
    for (let i = midEnd; i < n; i++) highSum += bins[i] ?? 0;

    const bass = Math.min(1, bassSum / (bassEnd * 255) * 1.45);
    const mid = Math.min(1, midSum / ((midEnd - bassEnd) * 255) * 1.55);
    const high = Math.min(1, highSum / ((n - midEnd) * 255) * 1.85);
    const level = Math.min(1, bass * 0.45 + mid * 0.4 + high * 0.15);

    return { bass, mid, high, level };
  }

  public sampleTelemetry(isTtsPlaying: boolean, isMicListening: boolean, timeSec: number): AudioTelemetryFrame {
    // Priority 1: Live TTS FFT if audio element is playing
    if (isTtsPlaying && this.ttsAnalyser && this.ttsBins) {
      const bands = this.computeBands(this.ttsAnalyser, this.ttsBins);
      if (bands.level > 0.01) {
        return { ...bands, active: true, source: 'tts' };
      }
    }

    // Priority 2: Live Microphone FFT if mic stream attached
    if (isMicListening && this.micAnalyser && this.micBins) {
      const bands = this.computeBands(this.micAnalyser, this.micBins);
      return { ...bands, active: bands.level > 0.015, source: 'mic' };
    }

    // Priority 3: Browser SpeechSynthesis boundary cadence fallback
    if (isTtsPlaying && this.syntheticSpeaking) {
      this.syntheticPulse *= 0.92;
      const cadence =
        0.26 +
        0.22 * Math.abs(Math.sin(timeSec * 8.4)) +
        0.16 * Math.abs(Math.sin(timeSec * 15.1)) +
        this.syntheticPulse * 0.42;
      const lvl = Math.min(1, cadence);
      return {
        bass: Math.min(1, lvl * 0.92),
        mid: Math.min(1, lvl * 1.05),
        high: Math.min(1, lvl * 0.72),
        level: lvl,
        active: true,
        source: 'tts',
      };
    }

    return { bass: 0, mid: 0, high: 0, level: 0, active: false, source: 'none' };
  }

  public dispose(): void {
    this.detachMic();
    if (this.syntheticDecayTimer !== null) {
      window.clearTimeout(this.syntheticDecayTimer);
      this.syntheticDecayTimer = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.ttsAnalyser = null;
    this.ttsBins = null;
  }
}

export const audioAnalyzer = new JarvisAudioAnalyzer();
