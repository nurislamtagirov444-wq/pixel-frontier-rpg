import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MARKET_EVENTS,
  STORAGE_KEY,
  TradeEmpireModule,
  type TradeResult,
} from '../../src/modules/trade/TradeEmpireModule';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';

vi.hoisted(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
  });
});

const modules: TradeEmpireModule[] = [];
const make = (roll = 0): TradeEmpireModule => {
  const trade = new TradeEmpireModule(() => roll);
  modules.push(trade);
  return trade;
};
const count = (itemId: string): number =>
  gameStore
    .get()
    .inventory.filter((s) => s.itemId === itemId)
    .reduce((sum, s) => sum + s.quantity, 0);
const gold = (): number => gameStore.get().player.gold;

function unwrap<T>(result: TradeResult<T>): T {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

function firstContract(trade: TradeEmpireModule) {
  const contract = trade.getContracts()[0];
  if (!contract) throw new Error('нет контрактов');
  return contract;
}

describe('TradeEmpireModule', () => {
  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
    gameStore.update((s) => {
      s.player.classId = 'farmer';
      s.player.skills.trading = 0;
      s.player.gold = 1000;
      s.marketMultipliers = {};
      s.time.day = 1;
    });
    gameStore.addItem('turnip', 50);
  });

  afterEach(() => {
    modules.splice(0).forEach((m) => m.destroy());
  });

  it('выставляет лот и списывает товар', () => {
    const trade = make();
    const before = count('turnip');
    unwrap(trade.listItem('turnip', 5, 100));
    expect(count('turnip')).toBe(before - 5);
    expect(trade.getListings()).toHaveLength(1);
  });

  it('отклоняет неверные лоты и переполнение прилавка', () => {
    const trade = make();
    expect(trade.listItem('turnip', 1, 79).ok).toBe(false);
    expect(trade.listItem('turnip', 1, 171).ok).toBe(false);
    expect(trade.listItem('turnip', 9999, 100).ok).toBe(false);
    expect(trade.listItem('nope', 1, 100).ok).toBe(false);
    for (let i = 0; i < 4; i += 1) unwrap(trade.listItem('turnip', 1, 100));
    expect(trade.listItem('turnip', 1, 100).ok).toBe(false);
  });

  it('возвращает товар при отмене лота', () => {
    const trade = make();
    const before = count('turnip');
    const listing = unwrap(trade.listItem('turnip', 5, 100));
    expect(trade.cancelListing(listing.id)).toBe(true);
    expect(trade.cancelListing(listing.id)).toBe(false);
    expect(count('turnip')).toBe(before);
  });

  it('улучшает лавку за золото', () => {
    const trade = make();
    expect(unwrap(trade.upgradeStall()).slots).toBe(6);
    expect(gold()).toBe(500);
    expect(trade.upgradeStall().ok).toBe(false);
    expect(trade.getFinancialReport().totalExpense).toBe(500);
  });

  it('продаёт всё при удачных бросках и пишет доход', () => {
    const trade = make();
    unwrap(trade.listItem('turnip', 5, 100));
    const revenue = trade.getEffectivePrice('turnip') * 5;
    expect(trade.simulateDailySales(() => 0).revenue).toBe(revenue);
    expect(gold()).toBe(1000 + revenue);
    expect(trade.getListings()).toHaveLength(0);
    expect(trade.getFinancialReport().byCategory.sale).toBe(revenue);
  });

  it('не торгует дважды за день', () => {
    const trade = make();
    unwrap(trade.listItem('turnip', 5, 100));
    expect(trade.simulateDailySales(() => 0.999).revenue).toBe(0);
    expect(trade.simulateDailySales(() => 0).revenue).toBe(0);
    expect(trade.getListings()[0]?.quantity).toBe(5);
  });

  it('высокая наценка продаётся хуже низкой', () => {
    const trade = make();
    unwrap(trade.listItem('turnip', 5, 80));
    unwrap(trade.listItem('turnip', 5, 170));
    trade.simulateDailySales(() => 0.5);
    expect(trade.getListings()).toEqual([
      expect.objectContaining({ markupPercent: 170, quantity: 5 }),
    ]);
  });

  it('учитывает класс торговца и навык', () => {
    const trade = make();
    unwrap(trade.listItem('turnip', 5, 100));
    gameStore.update((s) => {
      s.player.classId = 'merchant';
      s.player.skills.trading = 10;
    });
    const unit = Math.round(trade.getEffectivePrice('turnip') * 1.2);
    expect(trade.simulateDailySales(() => 0).revenue).toBe(unit * 5);
  });

  it('меняет событие по новому дню и хранит 14 дней', () => {
    const trade = make(0.2);
    trade.create();
    const base = trade.getEffectivePrice('turnip');
    for (let day = 2; day <= 20; day += 1) eventBus.emit('time:newDay', { day });
    expect(MARKET_EVENTS).toHaveLength(6);
    expect(trade.getActiveEvent()?.id).toBe('drought');
    expect(trade.getEffectivePrice('turnip')).toBe(Math.round(base * 1.4));
    expect(trade.getEventHistory()).toHaveLength(14);
    expect(trade.getEventHistory()[0]?.day).toBe(7);
  });

  it('не реагирует на новый день после destroy', () => {
    const trade = make();
    trade.create();
    trade.destroy();
    eventBus.emit('time:newDay', { day: 2 });
    expect(trade.getActiveEvent()).toBeNull();
  });

  it('выполняет принятый контракт один раз', () => {
    const trade = make();
    const contract = firstContract(trade);
    expect(trade.deliverContract(contract.id).ok).toBe(false);
    unwrap(trade.acceptContract(contract.id));
    const before = count(contract.itemId);
    expect(unwrap(trade.deliverContract(contract.id))).toBe(contract.reward);
    expect(count(contract.itemId)).toBe(before - contract.quantity);
    expect(gold()).toBe(1000 + contract.reward);
    expect(trade.deliverContract(contract.id).ok).toBe(false);
  });

  it('штрафует за просроченный контракт', () => {
    const trade = make();
    trade.create();
    const contract = firstContract(trade);
    unwrap(trade.acceptContract(contract.id));
    gameStore.update((s) => {
      s.time.day = 5;
    });
    eventBus.emit('time:newDay', { day: 5 });
    expect(trade.getContracts().find((c) => c.id === contract.id)?.status).toBe('failed');
    expect(trade.getFinancialReport().byCategory.penalty).toBe(Math.round(contract.reward * 0.1));
  });

  it('загружает сохранение и переживает битый JSON', () => {
    const first = make();
    unwrap(first.listItem('turnip', 3, 120));
    expect(make().getListings()).toEqual(first.getListings());
    localStorage.setItem(STORAGE_KEY, '{broken');
    expect(make().getListings()).toEqual([]);
  });
});
