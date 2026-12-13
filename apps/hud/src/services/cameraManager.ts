import type { CameraDeviceOption, CameraPrefs } from '../types/jarvis';

const CAM_PREFS_KEY = 'j2_single_cam_prefs_v1';
const PREFERRED_EXTERNAL_RE = /logitech|c920|c922|c270|c310|brio|usb\s*video|external/i;

function loadPrefs(): CameraPrefs {
  try {
    const raw = localStorage.getItem(CAM_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CameraPrefs>;
      return {
        selectedDeviceId:
          typeof parsed.selectedDeviceId === 'string' ? parsed.selectedDeviceId : '',
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { selectedDeviceId: '' };
}

/**
 * Clean Single-Camera Manager (Mark V):
 * Auto-selects external Logitech / USB camera when plugged in and falls back cleanly
 * to the built-in camera when external camera is unavailable. Zero dual-stream conflicts.
 */
class SingleCameraManager {
  private prefs: CameraPrefs = loadPrefs();
  private devices: CameraDeviceOption[] = [];
  private listeners = new Set<() => void>();
  private liveVideo: HTMLVideoElement | null = null;

  private persist(): void {
    try {
      localStorage.setItem(CAM_PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage write failure
    }
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public getPrefs(): CameraPrefs {
    return { ...this.prefs };
  }

  public getCachedDevices(): CameraDeviceOption[] {
    return [...this.devices];
  }

  public setSelectedDevice(deviceId: string): void {
    this.prefs = { selectedDeviceId: deviceId };
    this.persist();
    this.notify();
  }

  public registerLiveVideo(video: HTMLVideoElement | null): void {
    this.liveVideo = video;
  }

  public getLiveVideo(): HTMLVideoElement | null {
    const v = this.liveVideo;
    if (v && v.readyState >= 2 && v.videoWidth > 0) return v;
    return null;
  }

  public async enumerateCameras(allowPermissionProbe = false): Promise<CameraDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      this.devices = [];
      return [];
    }

    let rawList = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    let videoInputs = rawList.filter((d) => d.kind === 'videoinput');

    if (
      allowPermissionProbe &&
      videoInputs.length > 0 &&
      videoInputs.every((d) => !d.label) &&
      navigator.mediaDevices.getUserMedia
    ) {
      try {
        const tmp = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        tmp.getTracks().forEach((t) => t.stop());
        rawList = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        videoInputs = rawList.filter((d) => d.kind === 'videoinput');
      } catch {
        // Ignore probe denial
      }
    }

    const mapped: CameraDeviceOption[] = videoInputs.map((d, idx) => {
      const label = d.label?.trim() || `Camera ${idx + 1}`;
      return {
        deviceId: d.deviceId,
        label,
        preferred: PREFERRED_EXTERNAL_RE.test(label),
      };
    });

    this.devices = mapped;
    this.ensureDefaultSelected(mapped);
    return mapped;
  }

  private ensureDefaultSelected(list: CameraDeviceOption[]): void {
    if (list.length === 0) return;
    const ids = new Set(list.map((d) => d.deviceId));
    if (this.prefs.selectedDeviceId && ids.has(this.prefs.selectedDeviceId)) {
      return;
    }
    const preferred = list.find((d) => d.preferred) || list[0];
    if (preferred) {
      this.prefs = { selectedDeviceId: preferred.deviceId };
      this.persist();
    }
  }

  public async resolveSelectedId(): Promise<{
    selectedId: string;
    selectedLabel: string;
    devices: CameraDeviceOption[];
  }> {
    const devices = await this.enumerateCameras(false);
    const match =
      devices.find((d) => d.deviceId === this.prefs.selectedDeviceId) ||
      devices.find((d) => d.preferred) ||
      devices[0];
    return {
      selectedId: match?.deviceId || '',
      selectedLabel: match?.label || 'Default Camera',
      devices,
    };
  }

  public async openSelectedStream(
    idealWidth = 960,
    idealHeight = 720
  ): Promise<{ stream: MediaStream | null; label: string }> {
    if (!navigator.mediaDevices?.getUserMedia) return { stream: null, label: '' };
    const { selectedId, selectedLabel } = await this.resolveSelectedId();

    if (selectedId) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: selectedId },
            width: { ideal: idealWidth },
            height: { ideal: idealHeight },
          },
          audio: false,
        });
        return { stream, label: selectedLabel };
      } catch {
        // Selected device busy/disconnected; fall back to default camera
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: idealWidth },
          height: { ideal: idealHeight },
        },
        audio: false,
      });
      return { stream, label: 'Device Camera' };
    } catch {
      return { stream: null, label: '' };
    }
  }
}

export const cameraManager = new SingleCameraManager();
