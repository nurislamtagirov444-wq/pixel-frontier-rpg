import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FishingModule, FISH_TYPES, isNearPond } from '../../src/modules/fishing/FishingModule';
import { MusicModule } from '../../src/modules/audio/MusicModule';
import { gameStore } from '../../src/shared/gameState';
import { eventBus } from '../../src/shared/eventBus';

describe('FishingModule', () => {
  let fishing: FishingModule;

  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
    fishing = new FishingModule();
    fishing.create();
  });

  afterEach(() => {
    fishing.destroy();
  });

  it('detects pond proximity accurately', () => {
    expect(isNearPond(22, 13)).toBe(true);
    expect(isNearPond(21, 13)).toBe(true);
    expect(isNearPond(27, 17)).toBe(true);
    expect(isNearPond(10, 10)).toBe(false);
  });

  it('catches fish in green zone, misses outside, and spends energy', () => {
    const startEnergy = gameStore.get().player.energy;
    const caught = fishing.castAndCatch(0.5, () => 0.1);
    expect(caught).not.toBeNull();
    expect(gameStore.get().player.energy).toBe(startEnergy - 5);
    expect(fishing.getCatchBag().length).toBe(1);

    const missed = fishing.castAndCatch(0.01, () => 0.1);
    expect(missed).toBeNull();
    expect(gameStore.get().player.energy).toBe(startEnergy - 10);
  });

  it('sells all fish for gold and eats edible fish to restore energy', () => {
    fishing.castAndCatch(0.5, () => 0.05); // crucian (edible)
    fishing.castAndCatch(0.5, () => 0.05); // crucian

    gameStore.update((s) => {
      s.player.energy = 40;
    });
    expect(fishing.eatFish(FISH_TYPES[0].id)).toBe(true);
    expect(gameStore.get().player.energy).toBe(55);

    const goldBefore = gameStore.get().player.gold;
    const earned = fishing.sellAllFish();
    expect(earned).toBe(FISH_TYPES[0].price);
    expect(gameStore.get().player.gold).toBe(goldBefore + earned);
    expect(fishing.getCatchBag()).toEqual([]);
  });

  it('upgrades fishing rod and persists bag/tier in localStorage', () => {
    gameStore.update((s) => {
      s.player.gold = 500;
    });
    expect(fishing.upgradeRod()).toBe(true);
    expect(fishing.getRodTier().tier).toBe(2);

    const fishing2 = new FishingModule();
    fishing2.create();
    expect(fishing2.getRodTier().tier).toBe(2);
    fishing2.destroy();
  });
});

describe('MusicModule', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('switches day/night tracks automatically on time:tick unless in mine', () => {
    const music = new MusicModule();
    music.create();

    expect(music.getCurrentTrack()).toBe('village_day');
    eventBus.emit('time:tick', { time: { day: 1, hour: 21, minute: 0 } });
    expect(music.getCurrentTrack()).toBe('village_night');

    music.playTrack('mine');
    eventBus.emit('time:tick', { time: { day: 1, hour: 10, minute: 0 } });
    expect(music.getCurrentTrack()).toBe('mine');

    music.playTrack('village_night');
    eventBus.emit('time:tick', { time: { day: 1, hour: 10, minute: 0 } });
    expect(music.getCurrentTrack()).toBe('village_day');

    music.destroy();
  });

  it('persists enabled state and clamped volume in localStorage', () => {
    const music = new MusicModule();
    music.create();
    music.setVolume(0.65);
    expect(music.toggle()).toBe(false);
    music.destroy();

    const music2 = new MusicModule();
    music2.create();
    expect(music2.isEnabled()).toBe(false);
    expect(music2.getVolume()).toBeCloseTo(0.65, 2);
    music2.destroy();
  });
});
