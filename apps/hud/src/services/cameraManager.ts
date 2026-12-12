import type { CameraCaptureMode, CameraDeviceOption, CameraPrefs } from '../types/jarvis';

const CAM_PREFS_KEY = 'j2_dual_cam_prefs_v1';

const SIDE_CAM_RE = /logitech|c920|c922|c270|c310|brio|usb\s*video|external|webcam/i;
const FRONT_CAM_RE = /integrated|built-?in|facetime|hd\s*user|front|laptop|truevision|easycamera|ir\s*camera/i;

function classifyLabel(label: string): 'front' | 'side' | 'unknown' {
  if (SIDE_CAM_RE.test(label)) return 'side';
  if (FRONT_CAM_RE.test(label)) return 'front';
  return 'unknown';
}

function loadPrefs(): CameraPrefs {
  try {
    const raw = localStorage.getItem(CAM_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CameraPrefs>;
      const mode: CameraCaptureMode =
        parsed.mode === 'front' || parsed.mode === 'side' ? parsed.mode : 'both';
      return {
        mode,
        frontDeviceId: typeof parsed.frontDeviceId === 'string' ? parsed.frontDeviceId : '',
        sideDeviceId: typeof parsed.sideDeviceId === 'string' ? parsed.sideDeviceId : '',
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { mode: 'both', frontDeviceId: '', sideDeviceId: '' };
}

class DualCameraManager {
  private prefs: CameraPrefs = loadPrefs();
  private devices: CameraDeviceOption[] = [];
  private listeners = new Set<() => void>();
  private liveVideos: Partial<Record<'front' | 'side', HTMLVideoElement>> = {};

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

  public setCaptureMode(mode: CameraCaptureMode): void {
    if (this.prefs.mode === mode) return;
    this.prefs = { ...this.prefs, mode };
    this.persist();
    this.notify();
  }

  public setFrontDevice(deviceId: string): void {
    this.prefs = { ...this.prefs, frontDeviceId: deviceId };
    this.persist();
    this.notify();
  }

  public setSideDevice(deviceId: string): void {
    this.prefs = { ...this.prefs, sideDeviceId: deviceId };
    this.persist();
    this.notify();
  }

  public swapFrontAndSide(): void {
    this.prefs = {
      ...this.prefs,
      frontDeviceId: this.prefs.sideDeviceId,
      sideDeviceId: this.prefs.frontDeviceId,
    };
    this.persist();
    this.notify();
  }

  public registerLiveVideo(role: 'front' | 'side', video: HTMLVideoElement | null): void {
    if (video) {
      this.liveVideos[role] = video;
    } else {
      delete this.liveVideos[role];
    }
  }

  public getLiveVideo(role: 'front' | 'side'): HTMLVideoElement | null {
    const v = this.liveVideos[role];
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

    // Optionally unlock device labels if browser masked them before permission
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
        roleHint: classifyLabel(label),
      };
    });

    this.devices = mapped;
    this.autoAssignRoles(mapped);
    return mapped;
  }

  private autoAssignRoles(list: CameraDeviceOption[]): void {
    if (list.length === 0) return;

    const ids = new Set(list.map((d) => d.deviceId));
    let frontId = ids.has(this.prefs.frontDeviceId) ? this.prefs.frontDeviceId : '';
    let sideId = ids.has(this.prefs.sideDeviceId) ? this.prefs.sideDeviceId : '';

    if (!sideId) {
      const sideMatch = list.find((d) => d.roleHint === 'side' && d.deviceId !== frontId);
      if (sideMatch) {
        sideId = sideMatch.deviceId;
      } else if (list.length >= 2) {
        const fallbackSide = list.find((d) => d.deviceId !== frontId && d.roleHint !== 'front');
        if (fallbackSide) sideId = fallbackSide.deviceId;
      }
    }

    if (!frontId) {
      const frontMatch = list.find((d) => d.roleHint === 'front' && d.deviceId !== sideId);
      if (frontMatch) {
        frontId = frontMatch.deviceId;
      } else {
        const remaining = list.find((d) => d.deviceId !== sideId) || list[0];
        if (remaining) frontId = remaining.deviceId;
      }
    }

    // Ensure distinct IDs if 2+ devices exist
    if (list.length >= 2 && frontId && frontId === sideId) {
      const alt = list.find((d) => d.deviceId !== frontId);
      if (alt) sideId = alt.deviceId;
    }

    if (frontId !== this.prefs.frontDeviceId || sideId !== this.prefs.sideDeviceId) {
      this.prefs = { ...this.prefs, frontDeviceId: frontId, sideDeviceId: sideId };
      this.persist();
    }
  }

  public async resolveRoleIds(): Promise<{
    frontId: string;
    sideId: string;
    hasDual: boolean;
    devices: CameraDeviceOption[];
  }> {
    const devices = await this.enumerateCameras(false);
    const frontId = this.prefs.frontDeviceId || devices[0]?.deviceId || '';
    const sideId =
      this.prefs.sideDeviceId && this.prefs.sideDeviceId !== frontId
        ? this.prefs.sideDeviceId
        : devices.find((d) => d.deviceId !== frontId)?.deviceId || '';
    return {
      frontId,
      sideId,
      hasDual: Boolean(frontId && sideId && frontId !== sideId),
      devices,
    };
  }

  public async openRoleStream(
    role: 'front' | 'side',
    idealWidth = 640,
    idealHeight = 480
  ): Promise<MediaStream | null> {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    const { frontId, sideId } = await this.resolveRoleIds();
    const targetId = role === 'front' ? frontId : sideId;
    if (!targetId && role === 'side') return null;

    if (targetId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: targetId },
            width: { ideal: idealWidth },
            height: { ideal: idealHeight },
          },
          audio: false,
        });
      } catch {
        if (role === 'side') return null;
      }
    }

    if (role === 'front') {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: idealWidth },
            height: { ideal: idealHeight },
          },
          audio: false,
        });
      } catch {
        return null;
      }
    }
    return null;
  }
}

export const cameraManager = new DualCameraManager();
