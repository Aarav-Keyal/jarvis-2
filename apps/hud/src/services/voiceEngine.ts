import { audioAnalyzer } from '../core/audioAnalyzer';
import type { JarvisConfig, TtsTier } from '../types/jarvis';
import { fetchLaptopTtsAudio, fetchWakeAudio } from './laptopAgentClient';
import { fetchN8nTtsAudio } from './n8nClient';
import { speechController } from './speechRecognition';

export interface SpeakCallbacks {
  onStart?: (tier: TtsTier) => void;
  onEnd?: () => void;
  preferInstantLocal?: boolean;
  preferFastLocalTts?: boolean;
}

class JarvisVoiceEngine {
  private activeAudio: HTMLAudioElement | null = null;
  private activeUrl: string | null = null;
  private activeResolve: (() => void) | null = null;
  private playbackToken = 0;

  public stop(): void {
    this.playbackToken++;
    audioAnalyzer.setSyntheticSpeaking(false);

    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
      } catch {
        // Ignore cleanup errors
      }
      this.activeAudio = null;
    }

    if (this.activeUrl) {
      try {
        URL.revokeObjectURL(this.activeUrl);
      } catch {
        // Ignore revoke error
      }
      this.activeUrl = null;
    }

    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }

    if (this.activeResolve) {
      const done = this.activeResolve;
      this.activeResolve = null;
      done();
    }
  }

  public playBlob(blob: Blob): Promise<void> {
    return new Promise((resolve) => {
      const token = this.playbackToken;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      this.activeAudio = audio;
      this.activeUrl = url;
      this.activeResolve = resolve;

      // Wire audio stream directly into Web Audio FFT analyzer for 3D sphere reactivity
      audioAnalyzer.attachTtsElement(audio);

      const finish = () => {
        if (this.activeUrl === url) {
          URL.revokeObjectURL(url);
          this.activeUrl = null;
        }
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeResolve === resolve) {
          this.activeResolve = null;
        }
        resolve();
      };

      audio.onended = finish;
      audio.onerror = finish;

      if (token !== this.playbackToken) {
        finish();
        return;
      }

      audio.play().catch(finish);
    });
  }

  private speakBritishSystemTts(text: string): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      const token = this.playbackToken;
      this.activeResolve = resolve;
      try {
        const cleanText = text
          .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
          .replace(/\$\$[\s\S]*?\$\$/g, ' mathematical equation ')
          .replace(/[#*_`>|]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 1200);

        if (!cleanText) {
          this.activeResolve = null;
          resolve();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(cleanText);
        const voices = window.speechSynthesis.getVoices() || [];
        const british =
          voices.find((v) =>
            /daniel|george|google uk english male|arthur|ryan.*online/i.test(v.name)
          ) ||
          voices.find((v) => /en-gb/i.test(v.lang)) ||
          voices.find((v) => /en/i.test(v.lang));

        if (british) utterance.voice = british;
        utterance.rate = 1.04;
        utterance.pitch = 0.95;

        audioAnalyzer.setSyntheticSpeaking(true);
        utterance.onboundary = () => {
          audioAnalyzer.triggerWordPulse(0.92);
        };

        const finish = () => {
          audioAnalyzer.setSyntheticSpeaking(false);
          if (this.activeResolve === resolve) {
            this.activeResolve = null;
          }
          resolve();
        };

        utterance.onend = finish;
        utterance.onerror = finish;

        if (token !== this.playbackToken) {
          finish();
          return;
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        audioAnalyzer.setSyntheticSpeaking(false);
        this.activeResolve = null;
        resolve();
      }
    });
  }

  /**
   * Tri-tier TTS:
   * 1) Local Windows Agent ElevenLabs pool
   * 2) Cloud n8n /jarvis-tts
   * 3) British System Web Speech Synthesis
   */
  public async speak(
    text: string,
    cfg: JarvisConfig,
    laptopOnline: boolean,
    callbacks?: SpeakCallbacks
  ): Promise<TtsTier> {
    if (!text.trim() || !cfg.autoSpeak) {
      return 'none';
    }

    this.stop();
    const currentToken = this.playbackToken;
    audioAnalyzer.ensureContext();
    speechController.setSpeakingPaused(true);

    try {
      // Fast local confirmation path (sub-second Python Fast-Trigger responses skip ElevenLabs network hop)
      if (callbacks?.preferInstantLocal || callbacks?.preferFastLocalTts) {
        callbacks?.onStart?.('browser-british');
        await this.speakBritishSystemTts(text);
        callbacks?.onEnd?.();
        return 'browser-british';
      }

      // Tier 1: Local ElevenLabs via Windows Laptop Agent
      if (laptopOnline && cfg.localAgent) {
        const localBlob = await fetchLaptopTtsAudio(cfg, text);
        if (currentToken !== this.playbackToken) return 'none';
        if (localBlob && localBlob.size > 200) {
          callbacks?.onStart?.('elevenlabs-local');
          await this.playBlob(localBlob);
          callbacks?.onEnd?.();
          return 'elevenlabs-local';
        }
      }

      // Tier 2: Cloud n8n ElevenLabs /jarvis-tts
      if (cfg.n8nBase && cfg.token) {
        const cloudBlob = await fetchN8nTtsAudio(cfg, text);
        if (currentToken !== this.playbackToken) return 'none';
        if (cloudBlob && cloudBlob.size > 200) {
          callbacks?.onStart?.('n8n-tts');
          await this.playBlob(cloudBlob);
          callbacks?.onEnd?.();
          return 'n8n-tts';
        }
      }

      // Tier 3: British System TTS
      if (currentToken !== this.playbackToken) return 'none';
      callbacks?.onStart?.('browser-british');
      await this.speakBritishSystemTts(text);
      callbacks?.onEnd?.();
      return 'browser-british';
    } finally {
      if (currentToken === this.playbackToken) {
        speechController.setSpeakingPaused(false);
      }
    }
  }

  public async playWakeGreeting(cfg: JarvisConfig, laptopOnline: boolean): Promise<void> {
    audioAnalyzer.ensureContext();
    speechController.setSpeakingPaused(true);
    try {
      if (laptopOnline && cfg.localAgent) {
        const wakeBlob = await fetchWakeAudio(cfg);
        if (wakeBlob && wakeBlob.size > 200) {
          await this.playBlob(wakeBlob);
          return;
        }
      }
      audioAnalyzer.playChime(880, 0.14, 0.09);
    } finally {
      speechController.setSpeakingPaused(false);
    }
  }
}

export const voiceEngine = new JarvisVoiceEngine();
