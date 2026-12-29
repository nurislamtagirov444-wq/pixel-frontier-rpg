import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IndustrialMiningModule,
  MINING_STORAGE_KEY,
  RIG_TIERS,
  type MiningRig,
} from '../../src/modules/estate/IndustrialMiningModule';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
      clear: () => {
        data.clear();
      },
    },
  });
});

const makeRig = (over: Partial<MiningRig> = {}): MiningRig => ({
  id: 'rig_1',
  tileX: 0,
  tileY: 0,
  tier: 1,
  oreType: 'copper_ore',
  storedAmount: 0,
  capacity: RIG_TIERS[1].capacity,
  ...over,
});
const setRigs = (...rigs: MiningRig[]): void => {
  gameStore.update((s) => {
    s.miningRigs = rigs;
  });
};
const rig = () => gameStore.get().miningRigs[0];
const gold = () => gameStore.get().player.gold;
const count = (itemId: string): number =>
  gameStore
    .get()
    .inventory.reduce((sum, i) => (i.itemId === itemId ? sum + i.quantity : sum), 0);

describe('IndustrialMiningModule', () => {
  let mining: IndustrialMiningModule;

  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
    gameStore.update((s) => {
      s.player.gold = 10_000;
      s.inventory = [];
      s.miningRigs = [makeRig()];
    });
    mining = new IndustrialMiningModule();
  });

  afterEach(() => mining.destroy());

  it('апгрейдит бур и списывает ресурсы', () => {
    gameStore.addItem('copper_ingot', 5);
    expect(mining.upgradeRig('rig_1')).toBe(true);
    expect(rig()).toMatchObject({ tier: 2, capacity: RIG_TIERS[2].capacity });
    expect(gold()).toBe(10_000 - RIG_TIERS[2].upgradeGold);
    expect(count('copper_ingot')).toBe(0);
  });

  it('не списывает часть ресурсов и не идёт выше тира 5', () => {
    setRigs(makeRig({ tier: 4 }));
    gameStore.addItem('iron_ingot', 20);
    expect(mining.upgradeRig('rig_1')).toBe(false);
    expect(count('iron_ingot')).toBe(20);
    expect(gold()).toBe(10_000);
    setRigs(makeRig({ tier: 5 }));
    gameStore.addItem('mining_rig_kit', 1);
    expect(mining.upgradeRig('rig_1')).toBe(false);
  });

  it('меняет руду только на открытую и сначала выгружает старую', () => {
    setRigs(makeRig({ storedAmount: 7 }));
    expect(mining.setRigOreType('rig_1', 'iron_ore')).toBe(false);
    setRigs(makeRig({ tier: 2, storedAmount: 7 }));
    expect(mining.setRigOreType('rig_1', 'iron_ore')).toBe(true);
    expect(rig()).toMatchObject({ oreType: 'iron_ore', storedAmount: 0 });
    expect(count('copper_ore')).toBe(7);
  });

  it('строит генераторы, hand_crank не дублируется', () => {
    expect(mining.getPowerStatus().generated).toBe(4);
    expect(mining.buildGenerator('hand_crank')).toBe(false);
    expect(mining.buildGenerator('solar_array')).toBe(false);
    gameStore.addItem('copper_ingot', 8);
    gameStore.addItem('iron_ingot', 10);
    expect(mining.buildGenerator('solar_array')).toBe(true);
    expect(mining.buildGenerator('steam_turbine')).toBe(true);
    expect(mining.getPowerStatus().generated).toBe(24);
    expect(gold()).toBe(10_000 - 400 - 1200);
  });

  it('режет добычу при энергодефиците, но не ниже 25%', () => {
    setRigs(makeRig({ id: 'a' }), makeRig({ id: 'b' }), makeRig({ id: 'c' }));
    expect(mining.getPowerStatus()).toMatchObject({ consumed: 6, efficiency: 4 / 6 });
    expect(mining.getDailyProjection().totals.copper_ore).toBe(12);
    setRigs(
      makeRig({ id: 'a', tier: 5, capacity: 250 }),
      makeRig({ id: 'b', tier: 5, capacity: 250 }),
    );
    expect(mining.getPowerStatus().efficiency).toBe(0.25);
    expect(mining.getDailyProjection().totals.copper_ore).toBe(18);
  });

  it('разгон даёт +50% добычи, x1.5 энергии и повышенный износ', () => {
    expect(mining.toggleOverclock('rig_1')).toBe(true);
    expect(mining.getPowerStatus().consumed).toBe(3);
    mining.processDailyProduction();
    expect(rig()?.storedAmount).toBe(9);
    expect(mining.getRigStatus('rig_1').durability).toBe(88);
  });

  it('ремонтирует изношенный бур за золото', () => {
    mining.processDailyProduction();
    expect(mining.getRigStatus('rig_1').durability).toBe(95);
    expect(mining.repairRig('rig_1')).toBe(true);
    expect(mining.getRigStatus('rig_1').durability).toBe(100);
    expect(gold()).toBe(10_000 - 5);
    expect(mining.repairRig('rig_1')).toBe(false);
  });

  it('сломанный бур не добывает и не потребляет энергию', () => {
    localStorage.setItem(
      MINING_STORAGE_KEY,
      JSON.stringify({ rigs: { rig_1: { durability: 0, overclocked: false } } }),
    );
    const broken = new IndustrialMiningModule();
    expect(broken.getPowerStatus().consumed).toBe(0);
    broken.processDailyProduction();
    expect(rig()?.storedAmount).toBe(0);
  });

  it('ограничивает добычу вместимостью и собирает всё в инвентарь', () => {
    setRigs(makeRig({ storedAmount: 28 }));
    mining.processDailyProduction();
    expect(rig()?.storedAmount).toBe(30);
    expect(mining.collectAllRigs()).toEqual({ copper_ore: 30 });
    expect(count('copper_ore')).toBe(30);
    expect(rig()?.storedAmount).toBe(0);
  });

  it('восстанавливается из localStorage и переживает битые данные', () => {
    gameStore.addItem('copper_ingot', 8);
    mining.buildGenerator('solar_array');
    mining.toggleOverclock('rig_1');
    mining.processDailyProduction();
    const restored = new IndustrialMiningModule();
    expect(restored.getPowerStatus().generated).toBe(10);
    expect(restored.getRigStatus('rig_1')).toEqual({ durability: 88, overclocked: true });
    localStorage.setItem(MINING_STORAGE_KEY, '{broken');
    expect(new IndustrialMiningModule().getPowerStatus().generated).toBe(4);
  });

  it('подписывается на time:newDay один раз и отписывается в destroy', () => {
    mining.create();
    mining.create();
    eventBus.emit('time:newDay', { day: 2 });
    expect(rig()?.storedAmount).toBe(6);
    mining.destroy();
    eventBus.emit('time:newDay', { day: 3 });
    expect(rig()?.storedAmount).toBe(6);
  });
});
