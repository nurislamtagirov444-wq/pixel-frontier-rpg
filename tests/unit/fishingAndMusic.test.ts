import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FishingModule,
  FISH_TYPES,
  isNearPond,
  isOnPondShore,
  isWaterTile,
} from '../../src/modules/fishing/FishingModule';
import { MusicModule } from '../../src/modules/audio/MusicModule';
import { gameStore } from '../../src/shared/gameState';
import { eventBus } from '../../src/shared/eventBus';

describe('FishingModule', () => {
  let fishing: FishingModule;

  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
    document.body.innerHTML = '<div id="ui-root"></div>';
    fishing = new FishingModule();
    fishing.create();
  });

  afterEach(() => {
    fishing.destroy();
    document.body.innerHTML = '';
  });

  it('strictly separates pond water tiles from surrounding land tiles', () => {
    expect(isWaterTile(22, 13)).toBe(true);
    expect(isWaterTile(26, 16)).toBe(true);
    expect(isWaterTile(21, 13)).toBe(false);
    expect(isWaterTile(27, 17)).toBe(false);
    expect(isWaterTile(10, 10)).toBe(false);

    expect(isOnPondShore(21, 13)).toBe(true);
    expect(isOnPondShore(22, 12)).toBe(true);
    expect(isOnPondShore(22, 13)).toBe(false); // standing inside water is not shore
    expect(isNearPond(22, 13)).toBe(true);
    expect(isNearPond(21, 13)).toBe(false);
  });

  it('blocks fishing on land and allows casting only from shore into pond water', () => {
    // Default spawn is in village (12, 10) — far from pond
    expect(fishing.openMinigame()).toBe(false);
    expect(fishing.openMinigame(12, 11)).toBe(false);
    expect(fishing.openMinigame(22, 13)).toBe(false); // too far away from water

    // Move player to dry shore at (21, 13), facing water at (22, 13)
    gameStore.update((s) => {
      s.player.x = 21.5 * 16;
      s.player.y = 13.5 * 16;
    });
    expect(fishing.canCastInto(21, 14)).toBe(false); // land tile
    expect(fishing.canCastInto(22, 13)).toBe(true); // water tile
    expect(fishing.openMinigame(22, 13)).toBe(true);
    expect(document.querySelector('.pf-fish-overlay')).not.toBeNull();
    // Ensure no Unicode emoji in fishing UI
    const uiText = document.querySelector('.pf-fish-overlay')?.textContent ?? '';
    expect(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(uiText)).toBe(false);
    fishing.closeMinigame();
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
