// src/modules/audio/MusicModule.ts
// Процедурный чиптюн-саундтрек (Web Audio API, без внешних аудиофайлов).

import { eventBus } from '../../shared/eventBus';

export const MUSIC_STORAGE_KEY = 'pixel_frontier_music_v1';

export type TrackId = 'village_day' | 'village_night' | 'mine';

interface StoredMusicPrefs {
  enabled: boolean;
  volume: number;
}

const MELODIES: Readonly<Record<TrackId, readonly number[]>> = {
  // C-major cozy daytime loop (Hz)
  village_day: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
  // Gentle A-minor nocturnal lullaby
  village_night: [220.0, 261.63, 329.63, 246.94, 220.0, 196.0, 220.0, 261.63],
  // Deep D-minor cavern arpeggio
  mine: [146.83, 174.61, 220.0, 164.81, 146.83, 130.81, 146.83, 196.0],
};

const STEP_MS: Readonly<Record<TrackId, number>> = {
  village_day: 420,
  village_night: 640,
  mine: 520,
};

export class MusicModule {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;
  private volume = 0.22;
  private currentTrack: TrackId = 'village_day';
  private stepIndex = 0;
  private timerId = 0;
  private unsubscribers: Array<() => void> = [];
  private created = false;

  create(): void {
    if (this.created) return;
    this.created = true;
    this.load();

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlock, true);
      window.addEventListener('keydown', this.unlock, true);
    }

    this.unsubscribers = [
      eventBus.on('time:tick', ({ time }) => {
        if (this.currentTrack === 'mine') return;
        const next: TrackId = time.hour >= 20 || time.hour <= 5 ? 'village_night' : 'village_day';
        if (next !== this.currentTrack) {
          this.playTrack(next);
        }
      }),
    ];

    if (this.enabled) {
      this.startLoop();
    }
  }

  playTrack(track: TrackId): void {
    this.currentTrack = track;
    this.stepIndex = 0;
    if (this.enabled) {
      this.startLoop();
    }
  }

  getCurrentTrack(): TrackId {
    return this.currentTrack;
  }

  stop(): void {
    if (typeof window !== 'undefined' && this.timerId) {
      window.clearInterval(this.timerId);
    }
    this.timerId = 0;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
    }
    if (enabled) {
      this.startLoop();
    } else {
      this.stop();
    }
    this.save();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.22));
    if (this.master && this.ctx && this.enabled) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    this.save();
  }

  getVolume(): number {
    return this.volume;
  }

  destroy(): void {
    this.stop();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlock, true);
      window.removeEventListener('keydown', this.unlock, true);
    }
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
    this.created = false;
  }

  private readonly unlock = (): void => {
    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? this.volume : 0;
        this.master.connect(this.ctx.destination);
      }
      void this.ctx.resume().then(() => {
        if (this.ctx?.state === 'running') {
          window.removeEventListener('pointerdown', this.unlock, true);
          window.removeEventListener('keydown', this.unlock, true);
        }
      });
    } catch {
      // ignore unsupported Web Audio environments
    }
  };

  private startLoop(): void {
    this.stop();
    if (typeof window === 'undefined') return;
    this.timerId = window.setInterval(() => this.playStep(), STEP_MS[this.currentTrack]);
  }

  private playStep(): void {
    const { ctx, master } = this;
    if (!ctx || !master || !this.enabled || ctx.state !== 'running') return;
    try {
      const notes = MELODIES[this.currentTrack];
      const freq = notes[this.stepIndex % notes.length];
      this.stepIndex += 1;

      const now = ctx.currentTime;
      const dur = STEP_MS[this.currentTrack] / 1000 * 0.85;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = this.currentTrack === 'mine' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain).connect(master);
      osc.onended = () => gain.disconnect();
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {
      // ignore audio glitches
    }
  }

  private save(): void {
    try {
      const payload: StoredMusicPrefs = { enabled: this.enabled, volume: this.volume };
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(MUSIC_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredMusicPrefs>;
      if (typeof parsed.enabled === 'boolean') this.enabled = parsed.enabled;
      if (typeof parsed.volume === 'number') this.volume = Math.max(0, Math.min(1, parsed.volume));
    } catch {
      // ignore
    }
  }
}
