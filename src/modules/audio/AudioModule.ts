import { eventBus } from '../../shared/eventBus';

export type SoundId =
  | 'step' | 'till' | 'plant' | 'water' | 'harvest'
  | 'mine' | 'coin' | 'craft' | 'gift' | 'levelUp'
  | 'error' | 'click' | 'newDay';

/** Один тон: [форма волны, частота Гц, длительность с, громкость, задержка с, конечная частота Гц]. */
type Tone = readonly [OscillatorType, number, number, number, number?, number?];

const STORAGE_KEY = 'pixel_frontier_muted';
const MASTER_VOLUME = 0.5;
const SILENCE = 0.0001; // экспоненциальная кривая не может дойти до нуля
const ATTACK = 0.006;
const REPEAT_GAP_MS = 50; // защита от наложения одинаковых звуков
const RESUME_LIMIT_MS = 250; // после долгого ожидания звук уже неуместен
const ERROR_COLOR = '#f87171';

const SOUNDS: Readonly<Record<SoundId, readonly Tone[]>> = {
  step: [['triangle', 150, 0.05, 0.18, 0, 85]],
  till: [['sawtooth', 190, 0.09, 0.14, 0, 70], ['triangle', 120, 0.1, 0.3, 0.05, 55]],
  plant: [['triangle', 300, 0.07, 0.3, 0, 190], ['sine', 440, 0.1, 0.25, 0.06, 620]],
  water: [['sine', 320, 0.24, 0.28, 0, 880], ['sine', 520, 0.2, 0.12, 0.07, 1240]],
  harvest: [['triangle', 523.25, 0.08, 0.3], ['triangle', 659.25, 0.08, 0.3, 0.06], ['triangle', 880, 0.14, 0.3, 0.12]],
  mine: [['triangle', 170, 0.12, 0.55, 0, 48], ['square', 1760, 0.14, 0.07, 0.01, 1660]],
  coin: [['square', 987.77, 0.07, 0.13], ['square', 1318.51, 0.2, 0.13, 0.06]],
  craft: [['square', 440, 0.05, 0.13, 0, 400], ['square', 440, 0.05, 0.13, 0.08, 400], ['triangle', 880, 0.16, 0.28, 0.16]],
  gift: [['sine', 659.25, 0.14, 0.25], ['sine', 830.61, 0.14, 0.25, 0.08], ['triangle', 1318.51, 0.18, 0.2, 0.16]],
  levelUp: [
    ['square', 523.25, 0.09, 0.13], ['square', 659.25, 0.09, 0.13, 0.07],
    ['square', 783.99, 0.09, 0.13, 0.14], ['square', 1046.5, 0.14, 0.15, 0.21],
  ],
  error: [['square', 196, 0.2, 0.16, 0, 92]],
  click: [['square', 720, 0.04, 0.1, 0, 560]],
  newDay: [['sine', 392, 0.35, 0.22], ['sine', 493.88, 0.32, 0.2, 0.03], ['triangle', 587.33, 0.29, 0.16, 0.06]],
};

/** Порядок важен: срабатывает первое совпадение. */
const TOAST_RULES: ReadonlyArray<readonly [RegExp, SoundId]> = [
  [/новый уровень/i, 'levelUp'],
  [/продано|куплено/i, 'coin'],
  [/создано/i, 'craft'],
  [/полита/i, 'water'],
  [/урожай/i, 'harvest'],
  [/добыто/i, 'mine'],
  [/подарок|♥/i, 'gift'],
];

export class AudioModule {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = AudioModule.loadMuted();
  private created = false;
  private unsubscribers: Array<() => void> = [];
  private readonly lastPlayed = new Map<SoundId, number>();

  create(): void {
    if (this.created || typeof window === 'undefined') return;
    this.created = true;
    window.addEventListener('pointerdown', this.unlock, true);
    window.addEventListener('keydown', this.unlock, true);
    this.unsubscribers = [
      eventBus.on('time:newDay', () => this.play('newDay')),
      eventBus.on('toast:show', ({ text, color }) => {
        const id = AudioModule.pickToastSound(text, color);
        if (id) this.play(id);
      }),
    ];
  }

  play(id: SoundId): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = Date.now();
    if (now - (this.lastPlayed.get(id) ?? 0) < REPEAT_GAP_MS) return;
    this.lastPlayed.set(id, now);
    if (ctx.state === 'running') {
      this.schedule(id);
      return;
    }
    // Контекст ещё просыпается или его усыпил браузер
    void this.resume(ctx).then((running) => {
      if (running && Date.now() - now < RESUME_LIMIT_MS) this.schedule(id);
    });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.01);
    }
    try {
      localStorage.setItem(STORAGE_KEY, String(muted));
    } catch {
      // Хранилище недоступно: настройка живёт до перезагрузки
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  destroy(): void {
    this.removeUnlockListeners();
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
    this.lastPlayed.clear();
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
    this.created = false;
  }

  /** Слушатели снимаются только после реального запуска контекста. */
  private readonly unlock = (): void => {
    try {
      if (!this.ctx) {
        const ctx = new AudioContext();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
        this.master.connect(ctx.destination);
      }
      void this.resume(this.ctx).then((running) => {
        if (running) this.removeUnlockListeners();
      });
    } catch {
      this.removeUnlockListeners(); // Web Audio не поддерживается: играем без звука
    }
  };

  private removeUnlockListeners(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', this.unlock, true);
    window.removeEventListener('keydown', this.unlock, true);
  }

  private async resume(ctx: AudioContext): Promise<boolean> {
    try {
      await ctx.resume();
      return ctx === this.ctx && ctx.state === 'running';
    } catch {
      return false;
    }
  }

  private schedule(id: SoundId): void {
    const { ctx, master } = this;
    if (!ctx || !master || this.muted) return;
    try {
      for (const [type, from, dur, vol, delay = 0, to = from] of SOUNDS[id]) {
        const start = ctx.currentTime + delay;
        const end = start + dur;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, start);
        osc.frequency.exponentialRampToValueAtTime(to, end);
        gain.gain.setValueAtTime(SILENCE, start);
        gain.gain.exponentialRampToValueAtTime(vol, start + ATTACK);
        gain.gain.exponentialRampToValueAtTime(SILENCE, end);
        osc.connect(gain).connect(master);
        osc.onended = () => gain.disconnect();
        osc.start(start);
        osc.stop(end + 0.01);
      }
    } catch {
      // Звук не должен ломать игру
    }
  }

  private static pickToastSound(text: string, color?: string): SoundId | null {
    const rule = TOAST_RULES.find(([pattern]) => pattern.test(text));
    if (rule) return rule[1];
    return color?.toLowerCase() === ERROR_COLOR ? 'error' : null;
  }

  private static loadMuted(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
