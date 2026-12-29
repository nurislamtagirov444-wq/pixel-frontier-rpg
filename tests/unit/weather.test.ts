import { beforeEach, describe, expect, it } from 'vitest';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';
import {
  getSeasonForDay, getSeasonLabelRu, getWeatherLabelRu, rollWeather, WeatherModule,
  type Season, type WeatherType
} from '../../src/modules/weather/WeatherModule';

function withRoll<T>(value: number, run: () => T): T {
  const original = Math.random;
  Math.random = () => value;
  try {
    return run();
  } finally {
    Math.random = original;
  }
}

function makeScene() {
  let shutdown: (() => void) | undefined;
  const calls = { created: 0, destroyed: 0, depth: -1, scrollFactor: -1 };
  const graphics = {
    setScrollFactor(value: number) { calls.scrollFactor = value; return this; },
    setDepth(value: number) { calls.depth = value; return this; },
    destroy() { calls.destroyed++; }
  };
  const scene = {
    add: { graphics() { calls.created++; return graphics; } },
    events: {
      once(event: string, handler: () => void, context: unknown) {
        expect(event).toBe('shutdown');
        shutdown = () => { shutdown = undefined; handler.call(context); };
      },
      off(event: string) {
        expect(event).toBe('shutdown');
        shutdown = undefined;
      }
    }
  };
  return {
    module: new WeatherModule(scene as unknown as ConstructorParameters<typeof WeatherModule>[0]),
    calls,
    shutdown: () => shutdown?.(),
    hasShutdown: () => shutdown !== undefined
  };
}

beforeEach(() => {
  gameStore.reset();
  gameStore.update((draft) => {
    draft.time.day = 14;
    for (const plot of draft.farmPlots) plot.watered = false;
  });
});

describe('season calendar', () => {
  const cases: [number, Season, number][] = [
    [1, 'spring', 1], [14, 'spring', 14], [15, 'summer', 1], [28, 'summer', 14],
    [29, 'autumn', 1], [42, 'autumn', 14], [43, 'winter', 1], [56, 'winter', 14],
    [57, 'spring', 1], [112, 'winter', 14], [113, 'spring', 1]
  ];
  it.each(cases)('maps day %i to %s day %i', (day, season, seasonDay) => {
    expect(getSeasonForDay(day)).toEqual({ season, seasonDay });
  });

  it('handles invalid and fractional calendar input', () => {
    expect(getSeasonForDay(0)).toEqual({ season: 'spring', seasonDay: 1 });
    expect(getSeasonForDay(NaN)).toEqual({ season: 'spring', seasonDay: 1 });
    expect(getSeasonForDay(15.9)).toEqual({ season: 'summer', seasonDay: 1 });
  });
});

describe('weather rolls and Russian labels', () => {
  const cases: [Season, number, WeatherType][] = [
    ['spring', 0, 'sunny'], ['spring', 0.35, 'rain'], ['spring', 0.75, 'storm'], ['spring', 0.85, 'breeze'],
    ['summer', 0.5, 'sunny'], ['summer', 0.6, 'rain'], ['summer', 0.75, 'storm'], ['summer', 0.9, 'breeze'],
    ['autumn', 0.25, 'rain'], ['autumn', 0.65, 'storm'], ['autumn', 0.8, 'breeze'],
    ['winter', 0.4, 'rain'], ['winter', 0.5, 'storm'], ['winter', 0.55, 'breeze']
  ];
  it.each(cases)('maps %s roll %f to %s using one RNG draw', (season, roll, weather) => {
    let draws = 0;
    expect(rollWeather(season, () => { draws++; return roll; })).toBe(weather);
    expect(draws).toBe(1);
  });

  it('rejects invalid RNG samples', () => {
    for (const sample of [-0.01, 1, NaN]) expect(() => rollWeather('spring', () => sample)).toThrow(RangeError);
  });

  it('provides Russian labels for every season and weather', () => {
    const seasons: Season[] = ['spring', 'summer', 'autumn', 'winter'];
    const weather: WeatherType[] = ['sunny', 'rain', 'storm', 'breeze'];
    expect(seasons.map(getSeasonLabelRu)).toEqual(['Весна', 'Лето', 'Осень', 'Зима']);
    expect(weather.map(getWeatherLabelRu)).toEqual(['Солнечно', 'Дождь', 'Гроза', 'Ветерок']);
  });
});

describe('WeatherModule lifecycle and farm watering', () => {
  const weatherCases: [number, WeatherType, boolean][] = [
    [0.65, 'rain', true], [0.8, 'storm', true], [0.95, 'breeze', false], [0.1, 'sunny', false]
  ];
  it.each(weatherCases)('roll %f (%s) on a new day sets watered to %s', (roll, weather, watered) => {
    const { module } = makeScene();
    const toasts: string[] = [];
    const unsubscribe = eventBus.on('toast:show', ({ text }) => toasts.push(text));
    try {
      withRoll(0, () => module.create());
      expect(module.getState()).toEqual({ season: 'spring', seasonDay: 14, weather: 'sunny' });
      const plots = gameStore.get().farmPlots.map((plot) => ({ ...plot }));
      expect(plots.length).toBeGreaterThan(0);
      withRoll(roll, () => {
        eventBus.emit('time:newDay', { day: 15 });
        eventBus.emit('time:newDay', { day: 15 });
      });
      expect(module.getState()).toEqual({ season: 'summer', seasonDay: 1, weather });
      expect(gameStore.get().farmPlots).toEqual(plots.map((plot) => ({ ...plot, watered })));
      expect(toasts).toEqual(watered ? ['Дождь полил все грядки!'] : []);
    } finally {
      module.destroy();
      unsubscribe();
    }
  });

  it('creates one overlay, cleans up on shutdown, and can restart', () => {
    const { module, calls, shutdown, hasShutdown } = makeScene();
    try {
      withRoll(0, () => { module.create(); module.create(); });
      expect(calls).toMatchObject({ created: 1, depth: 45, scrollFactor: 0 });
      expect(hasShutdown()).toBe(true);
      shutdown();
      module.destroy();
      expect(calls.destroyed).toBe(1);
      expect(hasShutdown()).toBe(false);
      withRoll(0.65, () => eventBus.emit('time:newDay', { day: 15 }));
      expect(module.getState().season).toBe('spring');
      expect(gameStore.get().farmPlots.every((plot) => !plot.watered)).toBe(true);
      withRoll(0, () => module.create());
      expect(calls.created).toBe(2);
      module.destroy();
      expect(hasShutdown()).toBe(false);
      withRoll(0.65, () => eventBus.emit('time:newDay', { day: 15 }));
      expect(gameStore.get().farmPlots.every((plot) => !plot.watered)).toBe(true);
      expect(calls.destroyed).toBe(2);
    } finally {
      module.destroy();
    }
  });
});
