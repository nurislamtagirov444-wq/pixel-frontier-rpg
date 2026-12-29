import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS } from '../../shared/itemDatabase';

export const STORAGE_KEY = 'pixel_frontier_trade_v1';
export const MIN_MARKUP = 80;
export const MAX_MARKUP = 170;
export const HISTORY_DAYS = 14;

const OFFER_COUNT = 3;
const OFFER_LIFETIME_DAYS = 3;
const MAX_ACTIVE_CONTRACTS = 3;
const PENALTY_RATE = 0.1;
const LEDGER_LIMIT = 100;
const FINISHED_LIMIT = 10;
const MAX_TRADING_LEVEL = 20;

type Rng = () => number;
type NonEmpty<T> = readonly [T, ...T[]];

export interface StallTier {
  tier: number;
  name: string;
  slots: number;
  upgradeCost: number;
}
export interface Listing {
  id: string;
  itemId: string;
  quantity: number;
  markupPercent: number;
}
export interface SoldLine {
  listingId: string;
  itemId: string;
  quantity: number;
  unitPrice: number;
}
export interface SalesReport {
  day: number;
  sold: SoldLine[];
  revenue: number;
}
export type MarketEventId =
  | 'harvest'
  | 'drought'
  | 'berry_fair'
  | 'forge_order'
  | 'gold_fever'
  | 'caravan';
export interface MarketEvent {
  id: MarketEventId;
  title: string;
  description: string;
  priceMultipliers: Readonly<Record<string, number>>;
  demandBonus: number;
}
export interface MarketHistoryEntry {
  day: number;
  eventId: MarketEventId;
  prices: Record<string, number>;
}
export interface WholesaleContract {
  id: string;
  client: string;
  itemId: string;
  quantity: number;
  reward: number;
  durationDays: number;
  offerExpiresDay: number;
  deadlineDay: number | null;
  status: 'offered' | 'active' | 'completed' | 'failed';
}
export type LedgerCategory = 'sale' | 'contract' | 'upgrade' | 'penalty';
export interface LedgerEntry {
  day: number;
  category: LedgerCategory;
  amount: number;
  note: string;
}
export interface FinancialReport {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  byCategory: Record<LedgerCategory, number>;
  entries: LedgerEntry[];
}
export type TradeResult<T> = { ok: true; value: T } | { ok: false; reason: string };

interface TradeState {
  tier: number;
  nextId: number;
  listings: Listing[];
  eventId: MarketEventId | null;
  history: MarketHistoryEntry[];
  contracts: WholesaleContract[];
  ledger: LedgerEntry[];
  totals: Record<LedgerCategory, number>;
  lastSalesDay: number;
  lastProcessedDay: number;
}

export const STALL_TIERS: NonEmpty<StallTier> = [
  { tier: 1, name: 'Дощатый прилавок', slots: 4, upgradeCost: 0 },
  { tier: 2, name: 'Торговая палатка', slots: 6, upgradeCost: 500 },
  { tier: 3, name: 'Лавка с витриной', slots: 8, upgradeCost: 1500 },
  { tier: 4, name: 'Купеческий дом', slots: 10, upgradeCost: 4000 },
];

export const MARKET_EVENTS: NonEmpty<MarketEvent> = [
  {
    id: 'harvest',
    title: 'Богатый урожай',
    description: 'Рынок завален репой и ягодами, цены на них падают.',
    priceMultipliers: { turnip: 0.75, berry: 0.75 },
    demandBonus: -0.1,
  },
  {
    id: 'drought',
    title: 'Засуха',
    description: 'Урожая мало: еда и семена дорожают.',
    priceMultipliers: { turnip: 1.4, berry: 1.4, turnip_seed: 1.2, berry_seed: 1.2 },
    demandBonus: 0.1,
  },
  {
    id: 'berry_fair',
    title: 'Ягодная ярмарка',
    description: 'Гости скупают ягоды и варенье.',
    priceMultipliers: { berry: 1.3, berry_jam: 1.5 },
    demandBonus: 0.2,
  },
  {
    id: 'forge_order',
    title: 'Заказ гильдии кузнецов',
    description: 'Кузницам срочно нужны медь и железо.',
    priceMultipliers: { copper_ore: 1.3, iron_ore: 1.3, copper_ingot: 1.4, iron_ingot: 1.4 },
    demandBonus: 0.15,
  },
  {
    id: 'gold_fever',
    title: 'Золотая лихорадка',
    description: 'Буровые комплекты нарасхват, а золотой руды в избытке.',
    priceMultipliers: { mining_rig_kit: 1.5, gold_ore: 0.7 },
    demandBonus: 0.1,
  },
  {
    id: 'caravan',
    title: 'Прибытие каравана',
    description: 'Заезжие купцы платят больше за любой товар.',
    priceMultipliers: Object.fromEntries(Object.keys(ITEMS).map((id) => [id, 1.1])),
    demandBonus: 0.15,
  },
];

const CONTRACT_ITEMS: NonEmpty<string> = [
  'turnip',
  'berry',
  'copper_ore',
  'iron_ore',
  'gold_ore',
  'copper_ingot',
  'iron_ingot',
  'berry_jam',
];
const CLIENTS: NonEmpty<string> = [
  'Таверна «Три репы»',
  'Гильдия кузнецов',
  'Караван купца Марата',
  'Пекарня тётушки Агнии',
  'Шахтёрская артель',
];

const ok = <T>(value: T): TradeResult<T> => ({ ok: true, value });
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
const toast = (text: string): void => {
  eventBus.emit('toast:show', { text });
};
const pick = <T>(list: NonEmpty<T>, rng: Rng): T =>
  list[Math.floor(rng() * list.length)] ?? list[0];
const findItem = (itemId: string) =>
  Object.prototype.hasOwnProperty.call(ITEMS, itemId) ? ITEMS[itemId] : undefined;

function createState(): TradeState {
  return {
    tier: 1,
    nextId: 1,
    listings: [],
    eventId: null,
    history: [],
    contracts: [],
    ledger: [],
    totals: { sale: 0, contract: 0, upgrade: 0, penalty: 0 },
    lastSalesDay: -1,
    lastProcessedDay: -1,
  };
}

function loadState(): TradeState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<TradeState> | null;
    if (saved && Array.isArray(saved.listings)) return { ...createState(), ...saved };
  } catch {
    // Повреждённое или недоступное хранилище: начинаем с чистого состояния.
  }
  return createState();
}

export class TradeEmpireModule {
  private state: TradeState = loadState();
  private readonly rng: Rng;
  private unsubscribe: (() => void) | null = null;

  constructor(rng: Rng = Math.random) {
    this.rng = rng;
    if (this.state.contracts.length === 0) {
      this.topUpOffers(gameStore.get().time.day);
      this.saveState();
    }
  }

  create(): void {
    this.unsubscribe ??= eventBus.on('time:newDay', ({ day }) => this.handleNewDay(day));
  }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Для новой игры: торговые данные хранятся отдельно от gameStore. */
  reset(): void {
    this.state = createState();
    this.topUpOffers(gameStore.get().time.day);
    this.saveState();
  }

  getStall(): StallTier {
    return STALL_TIERS[this.state.tier - 1] ?? STALL_TIERS[0];
  }

  upgradeStall(): TradeResult<StallTier> {
    const next = STALL_TIERS[this.state.tier];
    if (!next) return fail('Лавка уже максимального уровня');
    if (gameStore.get().player.gold < next.upgradeCost) {
      return fail(`Нужно ${next.upgradeCost} золота`);
    }
    gameStore.update((s) => {
      s.player.gold -= next.upgradeCost;
    });
    this.state.tier = next.tier;
    this.record('upgrade', next.upgradeCost, next.name);
    this.commit();
    return ok(next);
  }

  listItem(itemId: string, qty: number, markupPercent: number): TradeResult<Listing> {
    if (!findItem(itemId)) return fail('Неизвестный товар');
    if (!Number.isInteger(qty) || qty <= 0) return fail('Неверное количество');
    if (!(markupPercent >= MIN_MARKUP && markupPercent <= MAX_MARKUP)) {
      return fail(`Наценка должна быть от ${MIN_MARKUP}% до ${MAX_MARKUP}%`);
    }
    if (this.state.listings.length >= this.getStall().slots) return fail('Нет свободных мест');
    if (!gameStore.removeItem(itemId, qty)) return fail('Недостаточно товара');
    const listing = { id: this.nextId('listing'), itemId, quantity: qty, markupPercent };
    this.state.listings.push(listing);
    this.commit();
    return ok({ ...listing });
  }

  cancelListing(id: string): boolean {
    const listing = this.state.listings.find((l) => l.id === id);
    if (!listing) return false;
    gameStore.addItem(listing.itemId, listing.quantity);
    this.state.listings = this.state.listings.filter((l) => l !== listing);
    this.commit();
    return true;
  }

  getListings(): Listing[] {
    return this.state.listings.map((l) => ({ ...l }));
  }

  /** Не более одной торговой сессии за игровой день. */
  simulateDailySales(rng: Rng = this.rng): SalesReport {
    const report = this.sell(gameStore.get().time.day, rng);
    this.commit();
    return report;
  }

  getActiveEvent(): MarketEvent | null {
    return MARKET_EVENTS.find((e) => e.id === this.state.eventId) ?? null;
  }

  getEffectivePrice(itemId: string): number {
    const item = findItem(itemId);
    if (!item) return 0;
    const market = gameStore.get().marketMultipliers[itemId] ?? 1;
    const event = this.getActiveEvent()?.priceMultipliers[itemId] ?? 1;
    return Math.max(1, Math.round(item.basePrice * market * event));
  }

  getEventHistory(): MarketHistoryEntry[] {
    return this.state.history.map((h) => ({ ...h, prices: { ...h.prices } }));
  }

  getContracts(): WholesaleContract[] {
    return this.state.contracts.map((c) => ({ ...c }));
  }

  acceptContract(id: string): TradeResult<WholesaleContract> {
    const day = gameStore.get().time.day;
    const contract = this.state.contracts.find((c) => c.id === id);
    if (!contract || contract.status !== 'offered' || day > contract.offerExpiresDay) {
      return fail('Контракт недоступен');
    }
    const active = this.state.contracts.filter((c) => c.status === 'active').length;
    if (active >= MAX_ACTIVE_CONTRACTS) return fail('Слишком много активных контрактов');
    contract.status = 'active';
    contract.deadlineDay = day + contract.durationDays;
    this.commit();
    return ok({ ...contract });
  }

  deliverContract(id: string): TradeResult<number> {
    const day = gameStore.get().time.day;
    const contract = this.state.contracts.find((c) => c.id === id);
    if (!contract || contract.status !== 'active' || contract.deadlineDay === null) {
      return fail('Нет такого активного контракта');
    }
    if (day > contract.deadlineDay) {
      this.failContract(contract, day);
      this.commit();
      return fail('Срок контракта истёк');
    }
    if (!gameStore.removeItem(contract.itemId, contract.quantity)) {
      return fail('Недостаточно товара');
    }
    contract.status = 'completed';
    gameStore.update((s) => {
      s.player.gold += contract.reward;
    });
    this.record('contract', contract.reward, contract.client);
    this.commit();
    toast(`Контракт выполнен: +${contract.reward} золота`);
    return ok(contract.reward);
  }

  getFinancialReport(): FinancialReport {
    const { sale, contract, upgrade, penalty } = this.state.totals;
    return {
      totalIncome: sale + contract,
      totalExpense: upgrade + penalty,
      netProfit: sale + contract - upgrade - penalty,
      byCategory: { ...this.state.totals },
      entries: this.state.ledger.map((e) => ({ ...e })),
    };
  }

  private handleNewDay(day: number): void {
    if (day === this.state.lastProcessedDay) return;
    this.state.lastProcessedDay = day;
    // Прошедший день торгуется по своему событию, затем объявляется новое.
    this.sell(day - 1, this.rng);
    this.rollEvent(day);
    this.expireContracts(day);
    this.topUpOffers(day);
    this.commit();
  }

  private sell(day: number, rng: Rng): SalesReport {
    const report: SalesReport = { day, sold: [], revenue: 0 };
    if (day === this.state.lastSalesDay) return report;
    this.state.lastSalesDay = day;
    const { player } = gameStore.get();
    const trading = Math.min(player.skills.trading, MAX_TRADING_LEVEL);
    const merchant = player.classId === 'merchant';
    const priceBonus = 1 + trading * 0.01 + (merchant ? 0.1 : 0);
    const event = this.getActiveEvent();

    for (const listing of this.state.listings) {
      const demand = event && listing.itemId in event.priceMultipliers ? event.demandBonus : 0;
      const raw =
        0.55 -
        (listing.markupPercent - 100) * 0.006 +
        trading * 0.01 +
        (merchant ? 0.05 : 0) +
        demand;
      const chance = Math.min(0.95, Math.max(0.05, raw));
      let quantity = 0;
      for (let i = 0; i < listing.quantity; i += 1) {
        if (rng() < chance) quantity += 1;
      }
      if (quantity === 0) continue;
      const price = this.getEffectivePrice(listing.itemId);
      const unitPrice = Math.max(1, Math.round((price * listing.markupPercent * priceBonus) / 100));
      listing.quantity -= quantity;
      report.sold.push({ listingId: listing.id, itemId: listing.itemId, quantity, unitPrice });
      report.revenue += quantity * unitPrice;
    }

    this.state.listings = this.state.listings.filter((l) => l.quantity > 0);
    if (report.revenue > 0) {
      gameStore.update((s) => {
        s.player.gold += report.revenue;
      });
      this.record('sale', report.revenue, 'Продажи в лавке', day);
      toast(`Лавка: выручка ${report.revenue} золота`);
    }
    return report;
  }

  private rollEvent(day: number): void {
    const event = pick(MARKET_EVENTS, this.rng);
    this.state.eventId = event.id;
    const prices = Object.fromEntries(
      Object.keys(ITEMS).map((id) => [id, this.getEffectivePrice(id)]),
    );
    this.state.history = [...this.state.history, { day, eventId: event.id, prices }].slice(
      -HISTORY_DAYS,
    );
    toast(`${event.title}: ${event.description}`);
  }

  private topUpOffers(day: number): void {
    let offered = this.state.contracts.filter((c) => c.status === 'offered').length;
    for (; offered < OFFER_COUNT; offered += 1) {
      const itemId = pick(CONTRACT_ITEMS, this.rng);
      const quantity = 5 + Math.floor(this.rng() * 11);
      const basePrice = findItem(itemId)?.basePrice ?? 1;
      this.state.contracts.push({
        id: this.nextId('contract'),
        client: pick(CLIENTS, this.rng),
        itemId,
        quantity,
        reward: Math.round(basePrice * quantity * (1.25 + this.rng() * 0.35)),
        durationDays: 3 + Math.floor(this.rng() * 4),
        offerExpiresDay: day + OFFER_LIFETIME_DAYS,
        deadlineDay: null,
        status: 'offered',
      });
    }
  }

  private expireContracts(day: number): void {
    const { contracts } = this.state;
    for (const c of contracts) {
      if (c.status === 'active' && c.deadlineDay !== null && day > c.deadlineDay) {
        this.failContract(c, day);
      }
    }
    const open = contracts.filter(
      (c) => c.status === 'active' || (c.status === 'offered' && day <= c.offerExpiresDay),
    );
    const finished = contracts
      .filter((c) => c.status === 'completed' || c.status === 'failed')
      .slice(-FINISHED_LIMIT);
    this.state.contracts = [...finished, ...open];
  }

  private failContract(contract: WholesaleContract, day: number): void {
    contract.status = 'failed';
    const fine = Math.round(contract.reward * PENALTY_RATE);
    const penalty = Math.min(gameStore.get().player.gold, fine);
    if (penalty > 0) {
      gameStore.update((s) => {
        s.player.gold -= penalty;
      });
      this.record('penalty', penalty, contract.client, day);
    }
    toast(`Контракт сорван: ${contract.client}`);
  }

  private record(
    category: LedgerCategory,
    amount: number,
    note: string,
    day: number = gameStore.get().time.day,
  ): void {
    this.state.totals[category] += amount;
    this.state.ledger = [...this.state.ledger, { day, category, amount, note }].slice(-LEDGER_LIMIT);
  }

  private nextId(prefix: string): string {
    const id = `${prefix}-${this.state.nextId}`;
    this.state.nextId += 1;
    return id;
  }

  private commit(): void {
    gameStore.save();
    this.saveState();
  }

  private saveState(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Хранилище недоступно (квота, приватный режим): играем без сохранения.
    }
  }
}
