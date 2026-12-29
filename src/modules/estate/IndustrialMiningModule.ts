import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';

export type MiningRig = ReturnType<typeof gameStore.get>['miningRigs'][number];
export type RigId = MiningRig['id'];
export type OreType = MiningRig['oreType'];
export type RigTier = 1 | 2 | 3 | 4 | 5;
export type UpgradeItemId = 'copper_ingot' | 'iron_ingot' | 'mining_rig_kit';
export type GeneratorType = 'hand_crank' | 'solar_array' | 'steam_turbine';
type BuildableGenerator = Exclude<GeneratorType, 'hand_crank'>;

export interface ItemCost {
  readonly itemId: UpgradeItemId;
  readonly qty: number;
}

export interface RigTierConfig {
  readonly name: string;
  readonly capacity: number;
  readonly dailyYield: number;
  readonly powerDraw: number;
  /** Стоимость перехода НА этот тир. */
  readonly upgradeGold: number;
  readonly upgradeItems: readonly ItemCost[];
  readonly unlockedOres: readonly OreType[];
}

export interface GeneratorConfig {
  readonly name: string;
  readonly power: number;
  readonly gold: number;
  readonly items: readonly ItemCost[];
}

export interface RigStatus {
  durability: number;
  overclocked: boolean;
}

export interface PowerStatus {
  generated: number;
  consumed: number;
  efficiency: number;
}

export type OreTotals = Partial<Record<OreType, number>>;

export interface DailyProjection {
  efficiency: number;
  rigs: { id: RigId; oreType: OreType; amount: number }[];
  totals: OreTotals;
}

interface MiningSave {
  generators: Record<BuildableGenerator, number>;
  rigs: Record<string, RigStatus>;
}

export const MINING_STORAGE_KEY = 'pixel_frontier_mining_v1';

const MAX_TIER = 5;
const MAX_DURABILITY = 100;
const MIN_EFFICIENCY = 0.25;
const OVERCLOCK_YIELD = 1.5;
const OVERCLOCK_POWER = 1.5;
const WEAR_NORMAL = 5;
const WEAR_OVERCLOCKED = 12;

export const RIG_TIERS: Readonly<Record<RigTier, RigTierConfig>> = {
  1: {
    name: 'Ручной бур',
    capacity: 30,
    dailyYield: 6,
    powerDraw: 2,
    upgradeGold: 0,
    upgradeItems: [],
    unlockedOres: ['copper_ore'],
  },
  2: {
    name: 'Паровой бур',
    capacity: 60,
    dailyYield: 10,
    powerDraw: 3,
    upgradeGold: 250,
    upgradeItems: [{ itemId: 'copper_ingot', qty: 5 }],
    unlockedOres: ['copper_ore', 'iron_ore'],
  },
  3: {
    name: 'Промышленный бур',
    capacity: 100,
    dailyYield: 16,
    powerDraw: 5,
    upgradeGold: 600,
    upgradeItems: [{ itemId: 'iron_ingot', qty: 6 }],
    unlockedOres: ['copper_ore', 'iron_ore', 'gold_ore'],
  },
  4: {
    name: 'Алмазный бур',
    capacity: 160,
    dailyYield: 24,
    powerDraw: 8,
    upgradeGold: 1500,
    upgradeItems: [
      { itemId: 'copper_ingot', qty: 10 },
      { itemId: 'iron_ingot', qty: 10 },
    ],
    unlockedOres: ['copper_ore', 'iron_ore', 'gold_ore', 'crystal_shard'],
  },
  5: {
    name: 'Кристаллический экскаватор',
    capacity: 250,
    dailyYield: 36,
    powerDraw: 12,
    upgradeGold: 4000,
    upgradeItems: [
      { itemId: 'iron_ingot', qty: 20 },
      { itemId: 'mining_rig_kit', qty: 1 },
    ],
    unlockedOres: ['copper_ore', 'iron_ore', 'gold_ore', 'crystal_shard'],
  },
};

export const GENERATORS: Readonly<Record<GeneratorType, GeneratorConfig>> = {
  hand_crank: { name: 'Ручной привод', power: 4, gold: 0, items: [] },
  solar_array: {
    name: 'Солнечная батарея',
    power: 6,
    gold: 400,
    items: [{ itemId: 'copper_ingot', qty: 8 }],
  },
  steam_turbine: {
    name: 'Паровая турбина',
    power: 14,
    gold: 1200,
    items: [{ itemId: 'iron_ingot', qty: 10 }],
  },
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const tierConfig = (tier: number): RigTierConfig =>
  RIG_TIERS[clamp(Math.floor(tier), 1, MAX_TIER) as RigTier];

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const emptySave = (): MiningSave => ({
  generators: { solar_array: 0, steam_turbine: 0 },
  rigs: {},
});

function loadSave(): MiningSave {
  const save = emptySave();
  try {
    const raw = localStorage.getItem(MINING_STORAGE_KEY);
    const data = (raw ? JSON.parse(raw) : null) as Partial<MiningSave> | null;
    for (const type of ['solar_array', 'steam_turbine'] as const) {
      save.generators[type] = Math.max(0, Math.floor(finiteOr(data?.generators?.[type], 0)));
    }
    for (const [id, status] of Object.entries(data?.rigs ?? {})) {
      save.rigs[id] = {
        durability: clamp(finiteOr(status?.durability, MAX_DURABILITY), 0, MAX_DURABILITY),
        overclocked: status?.overclocked === true,
      };
    }
  } catch {
    // повреждённое или недоступное хранилище: начинаем с дефолтов
  }
  return save;
}

/** Атомарная оплата: при нехватке чего-либо не списывается ничего. */
function pay(gold: number, items: readonly ItemCost[]): boolean {
  if (gameStore.get().player.gold < gold) return false;
  const taken: ItemCost[] = [];
  for (const cost of items) {
    if (!gameStore.removeItem(cost.itemId, cost.qty)) {
      for (const back of taken) gameStore.addItem(back.itemId, back.qty);
      return false;
    }
    taken.push(cost);
  }
  gameStore.update((s) => {
    s.player.gold -= gold;
  });
  return true;
}

export class IndustrialMiningModule {
  private state: MiningSave = loadSave();
  private unsubscribe: (() => void) | null = null;

  create(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = eventBus.on('time:newDay', () => {
      this.processDailyProduction();
    });
  }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Вызывать вместе с gameStore.reset(): у модуля своё хранилище. */
  reset(): void {
    this.state = emptySave();
    this.persist();
  }

  getRigStatus(id: RigId): RigStatus {
    const saved = this.state.rigs[String(id)];
    return saved ? { ...saved } : { durability: MAX_DURABILITY, overclocked: false };
  }

  getPowerStatus(): PowerStatus {
    const { solar_array, steam_turbine } = this.state.generators;
    const generated =
      GENERATORS.hand_crank.power +
      GENERATORS.solar_array.power * solar_array +
      GENERATORS.steam_turbine.power * steam_turbine;
    const consumed = gameStore.get().miningRigs.reduce((sum, rig) => {
      const { durability, overclocked } = this.getRigStatus(rig.id);
      if (durability <= 0) return sum;
      return sum + tierConfig(rig.tier).powerDraw * (overclocked ? OVERCLOCK_POWER : 1);
    }, 0);
    const efficiency =
      consumed <= generated ? 1 : Math.max(MIN_EFFICIENCY, generated / consumed);
    return { generated, consumed, efficiency };
  }

  buildGenerator(type: GeneratorType): boolean {
    // hand_crank встроен: уже работает и не дублируется
    if (type === 'hand_crank') return false;
    const config = GENERATORS[type];
    if (!pay(config.gold, config.items)) return false;
    this.state.generators[type] += 1;
    this.commit(`Построено: ${config.name}`);
    return true;
  }

  upgradeRig(id: RigId): boolean {
    const rig = this.findRig(id);
    if (!rig || rig.tier >= MAX_TIER) return false;
    const tier = rig.tier + 1;
    const next = tierConfig(tier);
    if (!pay(next.upgradeGold, next.upgradeItems)) return false;
    gameStore.update((s) => {
      const target = s.miningRigs.find((r) => r.id === id);
      if (target) {
        target.tier = tier;
        target.capacity = next.capacity;
      }
    });
    this.commit(`Бур улучшен: ${next.name}`);
    return true;
  }

  setRigOreType(id: RigId, ore: OreType): boolean {
    const rig = this.findRig(id);
    if (!rig || !tierConfig(rig.tier).unlockedOres.includes(ore)) return false;
    if (rig.oreType === ore) return true;
    // Старую руду выгружаем, иначе накопленная медь превратилась бы, например, в золото.
    const { oreType: previous, storedAmount } = rig;
    gameStore.update((s) => {
      const target = s.miningRigs.find((r) => r.id === id);
      if (target) {
        target.oreType = ore;
        target.storedAmount = 0;
      }
    });
    if (storedAmount > 0) gameStore.addItem(previous, storedAmount);
    this.commit();
    return true;
  }

  /** Возвращает новое состояние разгона (false, если бур не найден). */
  toggleOverclock(id: RigId): boolean {
    if (!this.findRig(id)) return false;
    const status = this.getRigStatus(id);
    status.overclocked = !status.overclocked;
    this.state.rigs[String(id)] = status;
    this.persist();
    return status.overclocked;
  }

  getRepairCost(id: RigId): number {
    const rig = this.findRig(id);
    if (!rig) return 0;
    return Math.ceil((MAX_DURABILITY - this.getRigStatus(id).durability) * rig.tier);
  }

  repairRig(id: RigId): boolean {
    const cost = this.getRepairCost(id);
    if (cost <= 0 || !pay(cost, [])) return false;
    this.state.rigs[String(id)] = { ...this.getRigStatus(id), durability: MAX_DURABILITY };
    this.commit();
    return true;
  }

  collectAllRigs(): OreTotals {
    const totals: OreTotals = {};
    for (const rig of gameStore.get().miningRigs) {
      if (rig.storedAmount > 0) {
        totals[rig.oreType] = (totals[rig.oreType] ?? 0) + rig.storedAmount;
      }
    }
    const entries = Object.entries(totals) as [OreType, number][];
    if (entries.length === 0) return totals;
    gameStore.update((s) => {
      for (const rig of s.miningRigs) rig.storedAmount = 0;
    });
    for (const [ore, qty] of entries) gameStore.addItem(ore, qty);
    this.commit(`Собрано руды: ${entries.reduce((sum, [, qty]) => sum + qty, 0)}`);
    return totals;
  }

  getDailyProjection(): DailyProjection {
    const { efficiency } = this.getPowerStatus();
    const totals: OreTotals = {};
    const rigs = gameStore.get().miningRigs.map((rig) => {
      const { durability, overclocked } = this.getRigStatus(rig.id);
      const boost = overclocked ? OVERCLOCK_YIELD : 1;
      const potential = tierConfig(rig.tier).dailyYield * boost * efficiency;
      const free = Math.max(0, rig.capacity - rig.storedAmount);
      const amount = durability > 0 ? Math.min(free, Math.floor(potential + 1e-9)) : 0;
      if (amount > 0) totals[rig.oreType] = (totals[rig.oreType] ?? 0) + amount;
      return { id: rig.id, oreType: rig.oreType, amount };
    });
    return { efficiency, rigs, totals };
  }

  processDailyProduction(): DailyProjection {
    const projection = this.getDailyProjection();
    const worked = projection.rigs.filter((rig) => rig.amount > 0);
    if (worked.length === 0) return projection;
    gameStore.update((s) => {
      for (const rig of s.miningRigs) {
        rig.storedAmount += worked.find((w) => w.id === rig.id)?.amount ?? 0;
      }
    });
    let broken = 0;
    for (const { id } of worked) {
      const status = this.getRigStatus(id);
      const wear = status.overclocked ? WEAR_OVERCLOCKED : WEAR_NORMAL;
      status.durability = Math.max(0, status.durability - wear);
      this.state.rigs[String(id)] = status;
      if (status.durability === 0) broken += 1;
    }
    this.commit(broken > 0 ? `Сломалось буров: ${broken}` : undefined);
    return projection;
  }

  private findRig(id: RigId): MiningRig | undefined {
    return gameStore.get().miningRigs.find((rig) => rig.id === id);
  }

  private persist(): void {
    try {
      localStorage.setItem(MINING_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // квота или приватный режим: игра продолжается без сохранения модуля
    }
  }

  private commit(toast?: string): void {
    this.persist();
    gameStore.save();
    if (toast) eventBus.emit('toast:show', { text: toast });
  }
}
