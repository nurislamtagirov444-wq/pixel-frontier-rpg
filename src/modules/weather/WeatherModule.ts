import type Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type WeatherType = 'sunny' | 'rain' | 'storm' | 'breeze';

interface WeatherState {
  season: Season;
  weather: WeatherType;
  seasonDay: number;
}

type ParticleKind = 'drop' | 'snow' | 'petal' | 'leaf';
interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  drift: number;
  fall: number;
  size: number;
  phase: number;
}

const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
const DAYS_PER_SEASON = 14;
// Phaser.Scenes.Events.SHUTDOWN. A type-only Phaser import keeps the logic usable in Node.
const SHUTDOWN = 'shutdown';
const FLASH_MS = 240;
const MARGIN = 24;
const WEATHER_ORDER: readonly WeatherType[] = ['sunny', 'rain', 'storm', 'breeze'];
const WEATHER_WEIGHTS: Record<Season, readonly [number, number, number, number]> = {
  spring: [35, 40, 10, 15],
  summer: [60, 15, 15, 10],
  autumn: [25, 40, 15, 20],
  winter: [40, 10, 5, 45]
};
const WEATHER_LABELS: Record<WeatherType, string> = {
  sunny: 'Солнечно', rain: 'Дождь', storm: 'Гроза', breeze: 'Ветерок'
};
const SEASON_LABELS: Record<Season, string> = {
  spring: 'Весна', summer: 'Лето', autumn: 'Осень', winter: 'Зима'
};
const SEASON_PARTICLE: Record<Season, Exclude<ParticleKind, 'drop'> | null> = {
  spring: 'petal', summer: null, autumn: 'leaf', winter: 'snow'
};
const SEASON_STYLE = {
  snow: { color: 0xf0f8ff, alpha: 0.65, drift: 8, fall: 24 },
  petal: { color: 0xffb8d0, alpha: 0.62, drift: 16, fall: 20 },
  leaf: { color: 0xeeb74c, alpha: 0.68, drift: 25, fall: 31 }
} as const;

/** Calendar days and days within a season are both one-based. */
export function getSeasonForDay(day: number): { season: Season; seasonDay: number } {
  const index = Number.isFinite(day) ? Math.max(0, Math.floor(day) - 1) : 0;
  const cycleDay = index % (DAYS_PER_SEASON * SEASONS.length);
  return {
    season: SEASONS[Math.floor(cycleDay / DAYS_PER_SEASON)],
    seasonDay: cycleDay % DAYS_PER_SEASON + 1
  };
}

/** rng must return a number in [0, 1); it is sampled exactly once. */
export function rollWeather(season: Season, rng: () => number = Math.random): WeatherType {
  const roll = rng();
  if (!(roll >= 0 && roll < 1)) throw new RangeError('Weather RNG must return a number in [0, 1)');
  const weights = WEATHER_WEIGHTS[season];
  let cumulative = 0;
  for (const [index, weight] of weights.entries()) {
    cumulative += weight;
    if (roll < cumulative / 100) return WEATHER_ORDER[index];
  }
  return 'breeze';
}

export function getWeatherLabelRu(weather: WeatherType): string { return WEATHER_LABELS[weather]; }
export function getSeasonLabelRu(season: Season): string { return SEASON_LABELS[season]; }

const isWet = (weather: WeatherType): boolean => weather === 'rain' || weather === 'storm';
const flashDelay = (): number => 8000 + Math.random() * 8000;

export class WeatherModule {
  private state: WeatherState;
  private graphics?: Phaser.GameObjects.Graphics;
  private unsubscribe?: () => void;
  private day: number;
  private particles: Particle[] = [];
  private width = 0;
  private height = 0;
  private untilFlash = 0;
  private flashLeft = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.day = gameStore.get().time.day;
    this.state = { ...getSeasonForDay(this.day), weather: 'sunny' };
  }

  create(): void {
    if (this.graphics) return;
    this.day = gameStore.get().time.day;
    this.setDay(this.day);
    this.graphics = this.scene.add.graphics().setScrollFactor(0).setDepth(45);
    this.unsubscribe = eventBus.on('time:newDay', this.onNewDay);
    this.scene.events.once(SHUTDOWN, this.destroy, this);
  }

  getState(): WeatherState { return { ...this.state }; }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (this.graphics) {
      this.scene.events.off(SHUTDOWN, this.destroy, this);
      this.graphics.destroy();
      this.graphics = undefined;
    }
    this.resetEffects();
  }

  private readonly onNewDay = ({ day }: { day: number }): void => {
    if (!Number.isSafeInteger(day) || day < 1 || day === this.day) return;
    this.day = day;
    this.setDay(day);
    if (!isWet(this.state.weather)) return;
    gameStore.update((draft) => {
      for (const plot of draft.farmPlots) plot.watered = true;
    });
    eventBus.emit('toast:show', { text: 'Дождь полил все грядки!' });
  };

  private setDay(day: number): void {
    const calendar = getSeasonForDay(day);
    this.state = { ...calendar, weather: rollWeather(calendar.season) };
    this.resetEffects();
    if (this.state.weather === 'storm') this.untilFlash = flashDelay();
  }

  private resetEffects(): void {
    this.particles = [];
    this.width = 0;
    this.height = 0;
    this.untilFlash = 0;
    this.flashLeft = 0;
  }

  private seedParticles(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.particles = [];
    const add = (kind: ParticleKind, count: number, drift: number, fall: number): void => {
      for (let index = 0; index < count; index++) {
        this.particles.push({
          kind, x: Math.random() * width, y: Math.random() * height,
          drift: drift * (0.75 + Math.random() * 0.5), fall: fall * (0.75 + Math.random() * 0.5),
          size: 1 + Math.random() * 2, phase: Math.random() * Math.PI * 2
        });
      }
    };
    const storm = this.state.weather === 'storm';
    if (isWet(this.state.weather)) add('drop', storm ? 62 : 38, storm ? -150 : -92, storm ? 410 : 315);
    const kind = SEASON_PARTICLE[this.state.season];
    if (kind) {
      const { drift, fall } = SEASON_STYLE[kind];
      const wind = this.state.weather === 'breeze' ? 1.65 : 1;
      add(kind, kind === 'snow' ? 24 : 14, drift * wind, fall);
    }
  }

  setVisible(visible: boolean): void {
    this.graphics?.setVisible(visible);
    if (!visible) this.graphics?.clear();
  }

  /** Phaser's delta is in milliseconds. All effects are local to the overlay. */
  update(delta: number): void {
    const graphics = this.graphics;
    if (!graphics || !Number.isFinite(delta) || delta < 0) return;
    const camera = this.scene.cameras.main;
    const { width, height, zoomX, zoomY, originX, originY } = camera;
    if (width <= 0 || height <= 0 || zoomX <= 0 || zoomY <= 0) {
      graphics.clear();
      return;
    }
    if (width !== this.width || height !== this.height) this.seedParticles(width, height);
    // Scroll factor handles panning. Counter the camera's zoom about its origin.
    graphics.setPosition(width * originX * (1 - 1 / zoomX), height * originY * (1 - 1 / zoomY));
    graphics.setScale(1 / zoomX, 1 / zoomY);
    graphics.clear();
    const seconds = Math.min(delta, 50) / 1000;
    const storm = this.state.weather === 'storm';
    graphics.lineStyle(1, storm ? 0xb2c9ff : 0xa0d6ff, storm ? 0.45 : 0.35);
    for (const particle of this.particles) {
      particle.phase = (particle.phase + seconds * 2) % (Math.PI * 2);
      const sway = particle.kind === 'drop' ? 0 : Math.sin(particle.phase) * 18;
      particle.x += (particle.drift + sway) * seconds;
      particle.y += particle.fall * seconds;
      if (particle.x < -MARGIN) particle.x += width + 2 * MARGIN;
      else if (particle.x > width + MARGIN) particle.x -= width + 2 * MARGIN;
      if (particle.y > height + MARGIN) {
        particle.y = -MARGIN;
        particle.x = Math.random() * width;
      }
      const { kind, x, y, size, phase } = particle;
      if (kind === 'drop') {
        const length = 9 + size * 3;
        graphics.lineBetween(x, y, x + length * particle.drift / particle.fall, y + length);
      } else {
        const { color, alpha } = SEASON_STYLE[kind];
        graphics.fillStyle(color, alpha);
        if (kind === 'snow') graphics.fillCircle(x, y, size * 0.65);
        else graphics.fillEllipse(x, y, size * (1.2 + Math.abs(Math.cos(phase))), size);
      }
    }
    if (!storm) return;
    this.untilFlash -= delta;
    this.flashLeft = Math.max(0, this.flashLeft - delta);
    if (this.untilFlash <= 0) {
      this.flashLeft = Math.max(0, FLASH_MS + this.untilFlash);
      this.untilFlash = flashDelay();
    }
    if (this.flashLeft > 0) {
      const strength = Math.sin(Math.PI * this.flashLeft / FLASH_MS);
      graphics.fillStyle(0xd5e3ff, 0.13 * strength).fillRect(0, 0, width, height);
    }
  }
}
