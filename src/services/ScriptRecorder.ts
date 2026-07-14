import { CarEncode } from '../protocol/CarEncode';
import { CarDirection } from '../protocol/CarEnum';

export interface ScriptFrame {
  t: number;
  message: string;
  speedX?: number;
  speedY?: number;
  rotate?: CarDirection | null;
}

export interface CarScript {
  id: string;
  name: string;
  createdAt: string;
  frames: ScriptFrame[];
  duration: number;
}

const STORAGE_KEY = 'car_control_scripts';

type StatusListener = () => void;

class ScriptRecorderService {
  private recording = false;
  private playing = false;
  private frames: ScriptFrame[] = [];
  private startTime = 0;
  private playbackAbort: AbortController | null = null;
  private playbackProgress = 0;
  private listeners = new Set<StatusListener>();

  onChange(listener: StatusListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  isRecording() {
    return this.recording;
  }

  isPlaying() {
    return this.playing;
  }

  getPlaybackProgress() {
    return this.playbackProgress;
  }

  getFrameCount() {
    return this.frames.length;
  }

  getElapsedMs() {
    if (!this.recording) return 0;
    return Math.round(performance.now() - this.startTime);
  }

  startRecording() {
    if (this.playing) return false;
    this.frames = [];
    this.startTime = performance.now();
    this.recording = true;
    this.notify();
    return true;
  }

  record(message: string, speedX?: number, speedY?: number, rotate?: CarDirection | null) {
    if (!this.recording) return;
    const t = Math.round(performance.now() - this.startTime);
    const last = this.frames[this.frames.length - 1];
    if (last && last.message === message && t - last.t < 40) return;
    this.frames.push({ t, message, speedX, speedY, rotate });
    this.notify();
  }

  stopRecording(name: string): CarScript | null {
    if (!this.recording) return null;
    this.recording = false;
    if (this.frames.length === 0) {
      this.notify();
      return null;
    }
    const duration = this.frames[this.frames.length - 1].t;
    const script: CarScript = {
      id: crypto.randomUUID(),
      name: name.trim() || `脚本 ${new Date().toLocaleString()}`,
      createdAt: new Date().toISOString(),
      frames: [...this.frames],
      duration,
    };
    this.saveScript(script);
    this.frames = [];
    this.notify();
    return script;
  }

  cancelRecording() {
    this.recording = false;
    this.frames = [];
    this.notify();
  }

  async play(script: CarScript, send: (message: string) => void): Promise<boolean> {
    if (this.recording || this.playing || script.frames.length === 0) return false;

    this.playing = true;
    this.playbackProgress = 0;
    this.playbackAbort = new AbortController();
    const { signal } = this.playbackAbort;
    this.notify();

    const start = performance.now();
    try {
      for (const frame of script.frames) {
        if (signal.aborted) break;
        const elapsed = performance.now() - start;
        const wait = frame.t - elapsed;
        if (wait > 0) {
          await this.sleep(wait, signal);
        }
        if (signal.aborted) break;
        send(frame.message);
        this.playbackProgress = script.duration > 0 ? frame.t / script.duration : 1;
        this.notify();
      }
      if (!signal.aborted) {
        send(CarEncode.CtrlCarEncode(0, 0));
      }
    } finally {
      this.playing = false;
      this.playbackProgress = 0;
      this.playbackAbort = null;
      this.notify();
    }
    return !signal.aborted;
  }

  stopPlayback() {
    this.playbackAbort?.abort();
  }

  async playSimulation(
    script: CarScript,
    onControl: (control: { speedX: number; speedY: number; rotate: CarDirection | null }) => void,
  ): Promise<boolean> {
    if (this.recording || this.playing || script.frames.length === 0) return false;

    this.playing = true;
    this.playbackProgress = 0;
    this.playbackAbort = new AbortController();
    const { signal } = this.playbackAbort;
    this.notify();

    const start = performance.now();
    try {
      for (const frame of script.frames) {
        if (signal.aborted) break;
        const elapsed = performance.now() - start;
        const wait = frame.t - elapsed;
        if (wait > 0) {
          await this.sleep(wait, signal);
        }
        if (signal.aborted) break;

        if (frame.speedX !== undefined || frame.speedY !== undefined) {
          onControl({
            speedX: frame.speedX ?? 0,
            speedY: frame.speedY ?? 0,
            rotate: null,
          });
        } else {
          onControl({ speedX: 0, speedY: 0, rotate: frame.rotate ?? null });
        }

        this.playbackProgress = script.duration > 0 ? frame.t / script.duration : 1;
        this.notify();
      }
      if (!signal.aborted) {
        onControl({ speedX: 0, speedY: 0, rotate: null });
      }
    } finally {
      this.playing = false;
      this.playbackProgress = 0;
      this.playbackAbort = null;
      this.notify();
    }
    return !signal.aborted;
  }

  loadScripts(): CarScript[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const list = JSON.parse(raw) as CarScript[];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  saveScript(script: CarScript) {
    const list = this.loadScripts();
    list.unshift(script);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  }

  deleteScript(id: string) {
    const list = this.loadScripts().filter((s) => s.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    this.notify();
  }

  exportScript(script: CarScript) {
    const blob = new Blob([JSON.stringify(script, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${script.name.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => resolve(), ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true },
      );
    }).catch(() => undefined);
  }
}

export const scriptRecorder = new ScriptRecorderService();
