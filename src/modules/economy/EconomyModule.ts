// src/modules/economy/EconomyModule.ts
// Рабочий №4: Экономика, ремёсла, магазины и подарки. Чистая логика, без Phaser.
// Интегрировано Координатором: приведён формат time:tick к GameEventMap, синхронизирован player.xpToNext и закрыт эксплойт бесконечного золота (cap 0.98).

import type { NpcState } from '../../shared/types';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS, RECIPES } from '../../shared/itemDatabase';

type GameState = ReturnType<typeof gameStore.get>;
type PriceTrend = 'up' | 'down' | 'flat';
type ToastType = 'success' | 'error' | 'info';
type TrainableSkill = 'trading' | 'crafting';

interface ItemStack {
  id: string;
  qty: number;
}

const BUY_XP = 5;
const SELL_XP = 8;

const BASE_SELL_RATE = 0.85;
const MERCHANT_SELL_BONUS = 1.15;
const TRADING_BONUS_PER_LEVEL = 0.02;
const MAX_SELL_RATE = 0.98;
const ARTISAN_XP_BONUS = 1.25;

const TREND_THRESHOLD = 0.02;
const MARKET_MIN = 0.6;
const MARKET_MAX = 1.6;
const MARKET_DAILY_SWING = 0.15;
const MARKET_REVERSION = 0.2;

const AFFINITY_MIN = 0;
const AFFINITY_MAX = 100;
const GIFT_FAVORITE = 20;
const GIFT_DISLIKED = -5;
const GIFT_NEUTRAL = 8;

const MORNING_HOUR = 6;
const LEVEL_XP_GROWTH = 1.5;

const TOAST_COLORS: Record<ToastType, string> = {
  success: '#4ade80',
  error: '#f87171',
  info: '#facc15',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function isValidQuantity(quantity: number): boolean {
  return Number.isInteger(quantity) && quantity > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Читает одну запись вида { id | itemId, qty | quantity | count | amount }. */
function readStack(value: unknown): ItemStack | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = value.itemId ?? value.id;
  if (typeof id !== 'string') {
    return null;
  }
  const qty = value.qty ?? value.quantity ?? value.count ?? value.amount ?? 1;
  return typeof qty === 'number' ? { id, qty } : null;
}

/** Приводит массив записей, одну запись или словарь { id: qty } к списку. */
function toStacks(value: unknown): ItemStack[] {
  if (Array.isArray(value)) {
    const stacks: ItemStack[] = [];
    for (const entry of value as unknown[]) {
      const stack = readStack(entry);
      if (stack) {
        stacks.push(stack);
      }
    }
    return stacks;
  }

  const single = readStack(value);
  if (single) {
    return [single];
  }

  if (isRecord(value)) {
    const stacks: ItemStack[] = [];
    for (const [id, qty] of Object.entries(value)) {
      if (typeof qty === 'number') {
        stacks.push({ id, qty });
      }
    }
    return stacks;
  }

  return [];
}

function findItem(itemId: string) {
  return Object.values(ITEMS).find((item) => item.id === itemId);
}

function findRecipe(recipeId: string) {
  return Object.values(RECIPES).find((recipe) => recipe.id === recipeId);
}

function findNpc(state: GameState, npcId: string): NpcState | undefined {
  const npcs: NpcState[] = Object.values(state.npcs);
  return npcs.find((npc) => npc.id === npcId);
}

/** Результат рецепта: поддерживает запись, словарь и строку с outputQty. */
function getRecipeOutput(recipe: object): ItemStack[] {
  const raw: Record<string, unknown> = { ...recipe };
  if (typeof raw.output === 'string') {
    const qty = raw.outputQty ?? raw.outputQuantity ?? 1;
    return [{ id: raw.output, qty: typeof qty === 'number' ? qty : 1 }];
  }
  return toStacks(raw.output);
}

export class EconomyModule {
  private initialized = false;

  /** Множители прошлого дня. После перезагрузки тренды 'flat' до нового дня. */
  private previousMultipliers: Record<string, number> = {};

  public create(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    this.previousMultipliers = { ...gameStore.get().marketMultipliers };

    eventBus.on('time:newDay', () => {
      this.handleNewDay();
    });
  }

  public getPrice(itemId: string): number {
    const item = findItem(itemId);
    if (!item) {
      return 1;
    }
    const mult = gameStore.get().marketMultipliers[itemId] ?? 1;
    return Math.max(1, Math.round(item.basePrice * mult));
  }

  public getSellPrice(itemId: string): number {
    const { player } = gameStore.get();

    let rate = BASE_SELL_RATE;
    if (player.classId === 'merchant') {
      rate *= MERCHANT_SELL_BONUS;
    }
    const extraLevels = Math.max(0, player.skills.trading - 1);
    rate *= 1 + extraLevels * TRADING_BONUS_PER_LEVEL;
    rate = Math.min(rate, MAX_SELL_RATE);

    return Math.max(1, Math.floor(this.getPrice(itemId) * rate));
  }

  public getPriceTrend(itemId: string): PriceTrend {
    const current = gameStore.get().marketMultipliers[itemId] ?? 1;
    const previous = this.previousMultipliers[itemId] ?? current;
    const diff = round3(current - previous);

    if (diff > TREND_THRESHOLD) {
      return 'up';
    }
    if (diff < -TREND_THRESHOLD) {
      return 'down';
    }
    return 'flat';
  }

  public getShopCatalog(role: NpcState['role']): string[] {
    switch (role) {
      case 'seed_trader':
        return ['turnip_seed', 'berry_seed', 'turnip', 'berry_jam'];
      case 'blacksmith':
        return ['copper_ore', 'iron_ore', 'copper_ingot', 'mining_rig_kit'];
      default:
        return ['turnip_seed', 'copper_ore'];
    }
  }

  public buyItem(itemId: string, quantity = 1): boolean {
    const item = findItem(itemId);
    if (!item || !isValidQuantity(quantity)) {
      this.toast('Этот товар нельзя купить', 'error');
      return false;
    }

    const total = this.getPrice(itemId) * quantity;
    if (gameStore.get().player.gold < total) {
      this.toast(`Не хватает золота: нужно ${total}`, 'error');
      return false;
    }

    this.mutate((state) => {
      state.player.gold -= total;
    });
    gameStore.addItem(itemId, quantity);

    this.toast(`Куплено: ${item.name} x${quantity} за ${total} зол.`, 'success');
    this.grantXp(BUY_XP, 'trading');
    gameStore.save();
    return true;
  }

  public sellItem(itemId: string, quantity = 1): boolean {
    const item = findItem(itemId);
    if (!item || !isValidQuantity(quantity)) {
      this.toast('Этот предмет нельзя продать', 'error');
      return false;
    }
    if (this.countItem(itemId) < quantity) {
      this.toast(`Недостаточно предметов: ${item.name}`, 'error');
      return false;
    }

    const total = this.getSellPrice(itemId) * quantity;
    gameStore.removeItem(itemId, quantity);
    this.mutate((state) => {
      state.player.gold += total;
    });

    this.toast(`Продано: ${item.name} x${quantity} за ${total} зол.`, 'success');
    this.grantXp(SELL_XP, 'trading');
    gameStore.save();
    return true;
  }

  public canCraft(recipeId: string): boolean {
    const recipe = findRecipe(recipeId);
    if (!recipe) {
      return false;
    }
    return toStacks(recipe.ingredients).every(
      (ingredient) => this.countItem(ingredient.id) >= ingredient.qty,
    );
  }

  public craft(recipeId: string): boolean {
    const recipe = findRecipe(recipeId);
    if (!recipe) {
      this.toast('Рецепт не найден', 'error');
      return false;
    }
    if (!this.canCraft(recipeId)) {
      this.toast('Не хватает ингредиентов', 'error');
      return false;
    }

    const output = getRecipeOutput(recipe);
    if (output.length === 0) {
      this.toast('У рецепта не задан результат', 'error');
      return false;
    }

    for (const ingredient of toStacks(recipe.ingredients)) {
      gameStore.removeItem(ingredient.id, ingredient.qty);
    }
    for (const product of output) {
      gameStore.addItem(product.id, product.qty);
    }

    const isArtisan = gameStore.get().player.classId === 'artisan';
    const xp = Math.round(recipe.craftXp * (isArtisan ? ARTISAN_XP_BONUS : 1));
    const created = output
      .map((product) => `${findItem(product.id)?.name ?? product.id} x${product.qty}`)
      .join(', ');

    this.toast(`Создано: ${created} (+${xp} XP)`, 'success');
    this.grantXp(xp, 'crafting');
    gameStore.save();
    return true;
  }

  public consumeItem(itemId: string): boolean {
    const item = findItem(itemId);
    const restore = item?.energyRestore ?? 0;
    if (!item || restore <= 0) {
      this.toast('Это нельзя съесть', 'error');
      return false;
    }
    if (this.countItem(itemId) < 1) {
      this.toast(`Нет в инвентаре: ${item.name}`, 'error');
      return false;
    }

    const before = gameStore.get().player.energy;
    gameStore.removeItem(itemId, 1);
    this.mutate((state) => {
      state.player.energy = Math.min(
        state.player.maxEnergy,
        state.player.energy + restore,
      );
    });
    const restored = Math.max(0, gameStore.get().player.energy - before);

    this.toast(`${item.name}: +${restored} энергии`, 'success');
    gameStore.save();
    return true;
  }

  public giveGift(npcId: string, itemId: string): boolean {
    const npc = findNpc(gameStore.get(), npcId);
    if (!npc) {
      this.toast('Персонаж не найден', 'error');
      return false;
    }
    if (npc.giftedToday) {
      this.toast('Вы уже делали подарок сегодня!', 'error');
      return false;
    }

    const itemName = findItem(itemId)?.name ?? itemId;
    if (this.countItem(itemId) < 1) {
      this.toast(`Нет в инвентаре: ${itemName}`, 'error');
      return false;
    }

    const npcName = npc.name;
    let delta = GIFT_NEUTRAL;
    let message = `${npcName}: «Спасибо, приятный подарок!»`;
    let type: ToastType = 'success';

    if (npc.favoriteItems.includes(itemId)) {
      delta = GIFT_FAVORITE;
      message = `${npcName} в восторге! «${itemName}! Обожаю это!»`;
    } else if (npc.dislikedItems.includes(itemId)) {
      delta = GIFT_DISLIKED;
      message = `${npcName} хмурится: «${itemName}? Зачем мне это...»`;
      type = 'error';
    }

    gameStore.removeItem(itemId, 1);
    this.mutate((state) => {
      const target = findNpc(state, npcId);
      if (target) {
        target.affinity = clamp(target.affinity + delta, AFFINITY_MIN, AFFINITY_MAX);
        target.giftedToday = true;
      }
    });

    gameStore.save();
    this.toast(message, type);
    return true;
  }

  public sleepToNextDay(): void {
    this.mutate((state) => {
      state.time.day += 1;
      state.time.hour = MORNING_HOUR;
      state.time.minute = 0;
      state.player.energy = state.player.maxEnergy;
      state.player.hp = state.player.maxHp;
    });

    const time = gameStore.get().time;
    eventBus.emit('time:tick', { time: { ...time } });
    // Рынок и giftedToday обновляет подписка из create().
    eventBus.emit('time:newDay', { day: time.day });
    gameStore.save();
    this.toast('Наступил новый день!', 'info');
  }

  private handleNewDay(): void {
    this.previousMultipliers = { ...gameStore.get().marketMultipliers };
    this.fluctuateMarket();
    this.mutate((state) => {
      const npcs: NpcState[] = Object.values(state.npcs);
      for (const npc of npcs) {
        npc.giftedToday = false;
      }
    });
    gameStore.save();
  }

  /** Случайный сдвиг цен с мягким возвратом к базовой цене. */
  private fluctuateMarket(): void {
    const current = gameStore.get().marketMultipliers;
    const next: Record<string, number> = { ...current };

    for (const item of Object.values(ITEMS)) {
      const value = current[item.id] ?? 1;
      // Новый для рынка предмет стартует с 1, чтобы тренд считался сразу.
      this.previousMultipliers[item.id] = value;

      const swing = (Math.random() * 2 - 1) * MARKET_DAILY_SWING;
      const reversion = (1 - value) * MARKET_REVERSION;
      next[item.id] = round3(clamp(value + swing + reversion, MARKET_MIN, MARKET_MAX));
    }

    this.mutate((state) => {
      state.marketMultipliers = next;
    });
  }

  private countItem(itemId: string): number {
    return toStacks(gameStore.get().inventory)
      .filter((stack) => stack.id === itemId)
      .reduce((sum, stack) => sum + stack.qty, 0);
  }

  /** Начисляет опыт. Каждый новый уровень также повышает использованный навык. */
  private grantXp(amount: number, skill: TrainableSkill): void {
    const levelBefore = gameStore.get().player.level;

    this.mutate((state) => {
      const { player } = state;
      player.xp += amount;

      while (player.xp >= Math.max(1, player.xpToNext)) {
        player.xp -= Math.max(1, player.xpToNext);
        player.level += 1;
        player.xpToNext = Math.ceil(player.xpToNext * LEVEL_XP_GROWTH);
        player.skills[skill] += 1;
        player.hp = player.maxHp;
        player.energy = player.maxEnergy;
      }
    });

    const { player } = gameStore.get();
    if (player.level > levelBefore) {
      const skillName = skill === 'trading' ? 'Торговля' : 'Ремесло';
      this.toast(
        `Новый уровень: ${player.level}! ${skillName}: ${player.skills[skill]}`,
        'success',
      );
    }
  }

  private mutate(mutator: (state: GameState) => void): void {
    gameStore.update((state) => {
      mutator(state);
    });
  }

  private toast(message: string, type: ToastType): void {
    const payload = { text: message, color: TOAST_COLORS[type] };
    eventBus.emit('toast:show', payload);
  }
}
