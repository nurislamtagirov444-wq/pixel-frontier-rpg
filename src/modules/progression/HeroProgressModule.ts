import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';

export type Branch = 'farming' | 'mining' | 'economy' | 'adventure';
export type StatKey = 'days' | 'harvest' | 'mine' | 'sell' | 'battle' | 'quest' | 'furniture';

export interface Modifiers {
  cropYield: number;
  oreYield: number;
  sellPrice: number;
  xp: number;
  maxEnergy: number;
}

export interface Talent {
  id: string;
  branch: Branch;
  name: string;
  bonus: Partial<Modifiers>;
  requires?: string | undefined;
}

export interface HomeTier {
  level: number;
  name: string;
  cost: number;
  maxEnergy: number;
}

export interface Furniture {
  id: string;
  name: string;
  cost: number;
  bonus: Partial<Modifiers>;
}

export interface Achievement {
  id: string;
  name: string;
  stat: StatKey;
  goal: number;
  gold: number;
  title: string;
}

export interface HomeInfo {
  tier: HomeTier;
  nextTier: HomeTier | null;
  furniture: (Furniture & { owned: boolean })[];
  maxEnergy: number;
}

interface ProgressState {
  talents: string[];
  homeTier: number;
  furniture: string[];
  stats: Partial<Record<StatKey, number>>;
  achievements: string[];
  title: string | null;
  energyBonus: number;
}

const STORAGE_KEY = 'pixel_frontier_progress_v1';
const RESPEC_COST = 120;
const TOAST_PREFIX = 'Достижение:';

function talent(
  id: string,
  branch: Branch,
  name: string,
  bonus: Partial<Modifiers>,
  requires?: string,
): Talent {
  return { id, branch, name, bonus, requires };
}

export const TALENTS: readonly Talent[] = [
  talent('green_thumb', 'farming', 'Лёгкая рука', { cropYield: 0.1 }),
  talent('irrigation', 'farming', 'Орошение', { cropYield: 0.1 }, 'green_thumb'),
  talent('master_farmer', 'farming', 'Мастер-фермер', { cropYield: 0.2 }, 'irrigation'),
  talent('strong_pick', 'mining', 'Крепкая кирка', { oreYield: 0.1 }),
  talent('ore_sense', 'mining', 'Рудное чутьё', { oreYield: 0.1 }, 'strong_pick'),
  talent('deep_miner', 'mining', 'Глубинный горняк', { oreYield: 0.2 }, 'ore_sense'),
  talent('haggler', 'economy', 'Умение торговаться', { sellPrice: 0.05 }),
  talent('merchant', 'economy', 'Купец', { sellPrice: 0.05 }, 'haggler'),
  talent('tycoon', 'economy', 'Воротила', { sellPrice: 0.1 }, 'merchant'),
  talent('explorer', 'adventure', 'Следопыт', { xp: 0.05 }),
  talent('endurance', 'adventure', 'Выносливость', { maxEnergy: 10 }, 'explorer'),
  talent('veteran', 'adventure', 'Ветеран', { xp: 0.1 }, 'endurance'),
];

const SHACK: HomeTier = { level: 1, name: 'Лачуга', cost: 0, maxEnergy: 0 };

export const HOME_TIERS: readonly HomeTier[] = [
  SHACK,
  { level: 2, name: 'Хижина', cost: 500, maxEnergy: 10 },
  { level: 3, name: 'Дом', cost: 1500, maxEnergy: 20 },
  { level: 4, name: 'Усадьба', cost: 4000, maxEnergy: 35 },
  { level: 5, name: 'Поместье', cost: 10000, maxEnergy: 50 },
];

export const FURNITURE: readonly Furniture[] = [
  { id: 'bed', name: 'Кровать', cost: 200, bonus: { maxEnergy: 15 } },
  { id: 'safe', name: 'Сейф', cost: 400, bonus: { sellPrice: 0.05 } },
  { id: 'greenhouse', name: 'Теплица', cost: 800, bonus: { cropYield: 0.15 } },
  { id: 'forge', name: 'Горн', cost: 900, bonus: { oreYield: 0.15 } },
  { id: 'library', name: 'Библиотека', cost: 1200, bonus: { xp: 0.1 } },
  { id: 'trophies', name: 'Зал трофеев', cost: 2000, bonus: { xp: 0.05 } },
];

function achievement(
  id: string,
  name: string,
  stat: StatKey,
  goal: number,
  gold: number,
  title: string,
): Achievement {
  return { id, name, stat, goal, gold, title };
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  achievement('week', 'Первая неделя', 'days', 7, 50, 'Новосёл'),
  achievement('month', 'Месяц в долине', 'days', 30, 200, 'Старожил'),
  achievement('sprout', 'Первый урожай', 'harvest', 1, 25, 'Сеятель'),
  achievement('harvest50', 'Щедрая земля', 'harvest', 50, 300, 'Фермер'),
  achievement('ore', 'Первая руда', 'mine', 1, 25, 'Копатель'),
  achievement('ore50', 'Дары недр', 'mine', 50, 300, 'Горняк'),
  achievement('seller', 'Лавочник', 'sell', 10, 100, 'Торговец'),
  achievement('seller100', 'Богатый купец', 'sell', 100, 500, 'Магнат'),
  achievement('fight', 'Боевое крещение', 'battle', 1, 50, 'Воин'),
  achievement('fight50', 'Гроза монстров', 'battle', 50, 500, 'Герой'),
  achievement('quests', 'Помощник гильдии', 'quest', 10, 300, 'Искатель'),
  achievement('cozy', 'Уютный дом', 'furniture', 6, 500, 'Хозяин'),
];

const KEYWORDS: readonly (readonly [RegExp, StatKey])[] = [
  [/урожай|\bharvest/i, 'harvest'],
  [/добыт|\bmined\b|\bore\b/i, 'mine'],
  [/продан|\bsold\b/i, 'sell'],
  [/победа|побеждён|\bdefeated\b|\bvictory\b/i, 'battle'],
  [/(квест|задание) выполнен|\bquest complete/i, 'quest'],
];

function freshState(): ProgressState {
  return {
    talents: [],
    homeTier: 1,
    furniture: [],
    stats: {},
    achievements: [],
    title: null,
    energyBonus: 0,
  };
}

function loadState(): ProgressState {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return typeof raw === 'object' && raw !== null ? { ...freshState(), ...raw } : freshState();
  } catch {
    return freshState();
  }
}

export class HeroProgressModule {
  private state = loadState();
  private active = false;
  private subscribed = false;

  create(): void {
    this.active = true;
    this.commit();
    if (this.subscribed) {
      return;
    }
    this.subscribed = true;
    eventBus.on('time:newDay', () => {
      if (this.active) {
        this.recordStat('days', 1);
      }
    });
    eventBus.on('toast:show', (payload: unknown) => {
      if (this.active) {
        this.trackToast(payload);
      }
    });
  }

  destroy(): void {
    this.active = false;
  }

  getTalentTree(): (Talent & { unlocked: boolean; available: boolean })[] {
    return TALENTS.map((t) => ({
      ...t,
      unlocked: this.state.talents.includes(t.id),
      available: this.canUnlock(t),
    }));
  }

  getAvailablePoints(): number {
    return Math.max(0, gameStore.get().player.level - this.state.talents.length);
  }

  unlockTalent(id: string): boolean {
    const found = TALENTS.find((t) => t.id === id);
    if (!found || !this.canUnlock(found)) {
      return false;
    }
    this.state.talents.push(id);
    this.commit();
    return true;
  }

  respecTalents(): boolean {
    if (this.state.talents.length === 0 || !this.pay(RESPEC_COST)) {
      return false;
    }
    this.state.talents = [];
    this.commit();
    return true;
  }

  getModifiers(): Modifiers {
    const total: Modifiers = {
      cropYield: 1,
      oreYield: 1,
      sellPrice: 1,
      xp: 1,
      maxEnergy: this.currentTier().maxEnergy,
    };
    const owned = [
      ...TALENTS.filter((t) => this.state.talents.includes(t.id)),
      ...FURNITURE.filter((f) => this.state.furniture.includes(f.id)),
    ];
    for (const { bonus } of owned) {
      total.cropYield += bonus.cropYield ?? 0;
      total.oreYield += bonus.oreYield ?? 0;
      total.sellPrice += bonus.sellPrice ?? 0;
      total.xp += bonus.xp ?? 0;
      total.maxEnergy += bonus.maxEnergy ?? 0;
    }
    return total;
  }

  upgradeHome(): boolean {
    const next = this.nextTier();
    if (!next || !this.pay(next.cost)) {
      return false;
    }
    this.state.homeTier = next.level;
    this.commit();
    return true;
  }

  buyFurniture(id: string): boolean {
    const item = FURNITURE.find((f) => f.id === id);
    if (!item || this.state.furniture.includes(id) || !this.pay(item.cost)) {
      return false;
    }
    this.state.furniture.push(id);
    this.commit();
    this.recordStat('furniture', 1);
    return true;
  }

  getHomeInfo(): HomeInfo {
    this.syncEnergy();
    return {
      tier: this.currentTier(),
      nextTier: this.nextTier() ?? null,
      furniture: FURNITURE.map((f) => ({ ...f, owned: this.state.furniture.includes(f.id) })),
      maxEnergy: gameStore.get().player.maxEnergy,
    };
  }

  recordStat(key: StatKey, delta: number): void {
    if (!Number.isFinite(delta) || delta <= 0) {
      return;
    }
    const value = (this.state.stats[key] ?? 0) + delta;
    this.state.stats[key] = value;
    const earned = ACHIEVEMENTS.filter(
      (a) => a.stat === key && value >= a.goal && !this.state.achievements.includes(a.id),
    );
    for (const a of earned) {
      this.state.achievements.push(a.id);
      gameStore.update((s) => {
        s.player.gold += a.gold;
      });
    }
    this.commit();
    for (const a of earned) {
      eventBus.emit('toast:show', { text: `${TOAST_PREFIX} ${a.name} (+${String(a.gold)}g)` });
    }
  }

  getAchievements(): (Achievement & { progress: number; unlocked: boolean })[] {
    return ACHIEVEMENTS.map((a) => ({
      ...a,
      progress: Math.min(a.goal, this.state.stats[a.stat] ?? 0),
      unlocked: this.state.achievements.includes(a.id),
    }));
  }

  getUnlockedTitles(): string[] {
    return ACHIEVEMENTS.filter((a) => this.state.achievements.includes(a.id)).map((a) => a.title);
  }

  equipTitle(title: string): boolean {
    if (!this.getUnlockedTitles().includes(title)) {
      return false;
    }
    this.state.title = title;
    this.commit();
    return true;
  }

  getEquippedTitle(): string | null {
    return this.state.title;
  }

  /** Вызывать при новой игре вместе с gameStore.reset(). */
  reset(): void {
    this.state = freshState();
    this.commit();
  }

  private currentTier(): HomeTier {
    return HOME_TIERS.find((t) => t.level === this.state.homeTier) ?? SHACK;
  }

  private nextTier(): HomeTier | undefined {
    return HOME_TIERS.find((t) => t.level === this.state.homeTier + 1);
  }

  private canUnlock(t: Talent): boolean {
    return (
      this.getAvailablePoints() > 0 &&
      !this.state.talents.includes(t.id) &&
      (t.requires === undefined || this.state.talents.includes(t.requires))
    );
  }

  private trackToast(payload: unknown): void {
    if (typeof payload !== 'object' || payload === null || !('text' in payload)) {
      return;
    }
    const { text } = payload;
    // свои же уведомления о достижениях не считаем
    if (typeof text !== 'string' || text.startsWith(TOAST_PREFIX)) {
      return;
    }
    for (const [pattern, stat] of KEYWORDS) {
      if (pattern.test(text)) {
        this.recordStat(stat, 1);
      }
    }
  }

  private pay(cost: number): boolean {
    if (gameStore.get().player.gold < cost) {
      return false;
    }
    gameStore.update((s) => {
      s.player.gold -= cost;
    });
    return true;
  }

  /** Меняет maxEnergy только на разницу, чтобы не затирать чужие бонусы. */
  private syncEnergy(): void {
    const bonus = this.getModifiers().maxEnergy;
    const delta = bonus - this.state.energyBonus;
    if (delta === 0) {
      return;
    }
    this.state.energyBonus = bonus;
    gameStore.update((s) => {
      s.player.maxEnergy += delta;
      s.player.energy = Math.min(s.player.energy, s.player.maxEnergy);
    });
    this.persist();
    gameStore.save();
  }

  private commit(): void {
    this.syncEnergy();
    this.persist();
    gameStore.save();
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // хранилище недоступно: прогресс останется только в памяти
    }
  }
}
