import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENTS,
  FURNITURE,
  HOME_TIERS,
  HeroProgressModule,
  TALENTS,
} from '../../src/modules/progression/HeroProgressModule';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
  clear: () => {
    memory.clear();
  },
});

describe('HeroProgressModule', () => {
  let hero: HeroProgressModule;

  beforeEach(() => {
    memory.clear();
    gameStore.reset();
    gameStore.update((s) => {
      s.player.level = 3;
      s.player.gold = 100_000;
    });
    hero = new HeroProgressModule();
  });

  afterEach(() => {
    hero.destroy();
  });

  it('содержит нужное количество талантов, домов, мебели и достижений', () => {
    expect(TALENTS).toHaveLength(12);
    expect(new Set(TALENTS.map((t) => t.branch)).size).toBe(4);
    expect(HOME_TIERS).toHaveLength(5);
    expect(FURNITURE).toHaveLength(6);
    expect(ACHIEVEMENTS).toHaveLength(12);
  });

  it('тратит очки и учитывает зависимости', () => {
    expect(hero.getAvailablePoints()).toBe(3);
    expect(hero.unlockTalent('irrigation')).toBe(false);
    expect(hero.unlockTalent('green_thumb')).toBe(true);
    expect(hero.unlockTalent('green_thumb')).toBe(false);
    expect(hero.unlockTalent('irrigation')).toBe(true);
    expect(hero.unlockTalent('haggler')).toBe(true);
    expect(hero.unlockTalent('strong_pick')).toBe(false);
    expect(hero.getAvailablePoints()).toBe(0);
  });

  it('сбрасывает таланты за 120 золота', () => {
    hero.unlockTalent('explorer');
    const gold = gameStore.get().player.gold;
    expect(hero.respecTalents()).toBe(true);
    expect(gameStore.get().player.gold).toBe(gold - 120);
    expect(hero.getAvailablePoints()).toBe(3);
  });

  it('не сбрасывает таланты без золота', () => {
    hero.unlockTalent('explorer');
    gameStore.update((s) => {
      s.player.gold = 119;
    });
    expect(hero.respecTalents()).toBe(false);
    expect(hero.getAvailablePoints()).toBe(2);
  });

  it('кровать даёт +15 энергии и покупается один раз', () => {
    const base = gameStore.get().player.maxEnergy;
    expect(hero.buyFurniture('bed')).toBe(true);
    expect(hero.buyFurniture('bed')).toBe(false);
    expect(gameStore.get().player.maxEnergy).toBe(base + 15);
  });

  it('улучшает дом до 5 уровня и пересчитывает энергию', () => {
    const base = gameStore.get().player.maxEnergy;
    for (let i = 0; i < 4; i += 1) {
      expect(hero.upgradeHome()).toBe(true);
    }
    expect(hero.upgradeHome()).toBe(false);
    expect(hero.getHomeInfo().maxEnergy).toBe(base + 50);
  });

  it('respec убирает бонус энергии таланта', () => {
    const base = gameStore.get().player.maxEnergy;
    hero.unlockTalent('explorer');
    hero.unlockTalent('endurance');
    expect(gameStore.get().player.maxEnergy).toBe(base + 10);
    hero.respecTalents();
    expect(gameStore.get().player.maxEnergy).toBe(base);
  });

  it('даёт бонусы сейфа и библиотеки', () => {
    hero.buyFurniture('safe');
    hero.buyFurniture('library');
    expect(hero.getModifiers().sellPrice).toBeCloseTo(1.05);
    expect(hero.getModifiers().xp).toBeCloseTo(1.1);
  });

  it('выдаёт награду и титул за достижение один раз', () => {
    const gold = gameStore.get().player.gold;
    expect(hero.equipTitle('Сеятель')).toBe(false);
    hero.recordStat('harvest', 1);
    hero.recordStat('harvest', 1);
    expect(gameStore.get().player.gold).toBe(gold + 25);
    expect(hero.getUnlockedTitles()).toEqual(['Сеятель']);
    expect(hero.equipTitle('Сеятель')).toBe(true);
  });

  it('отслеживает события только между create и destroy', () => {
    const harvested = (): number | undefined =>
      hero.getAchievements().find((a) => a.id === 'harvest50')?.progress;
    hero.create();
    eventBus.emit('toast:show', { text: 'Урожай собран' });
    for (let day = 2; day <= 8; day += 1) {
      eventBus.emit('time:newDay', { day });
    }
    // уведомление о достижении «Первый урожай» не должно считаться вторым урожаем
    expect(harvested()).toBe(1);
    expect(hero.getUnlockedTitles()).toContain('Новосёл');
    hero.destroy();
    eventBus.emit('toast:show', { text: 'Урожай собран' });
    expect(harvested()).toBe(1);
  });

  it('сохраняет прогресс между сессиями без двойного бонуса', () => {
    hero.buyFurniture('bed');
    const max = gameStore.get().player.maxEnergy;
    const reloaded = new HeroProgressModule();
    reloaded.create();
    expect(reloaded.getHomeInfo().furniture.find((f) => f.id === 'bed')?.owned).toBe(true);
    expect(gameStore.get().player.maxEnergy).toBe(max);
    reloaded.destroy();
  });
});
