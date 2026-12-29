import { beforeEach, describe, expect, it } from 'vitest';
import { EconomyModule } from '../../src/modules/economy/EconomyModule';
import { gameStore } from '../../src/shared/gameState';
import { eventBus } from '../../src/shared/eventBus';

describe('EconomyModule', () => {
  let economy: EconomyModule;

  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
    economy = new EconomyModule();
    economy.create();
  });

  it('computes buy and sell prices and enforces anti-infinite-gold cap', () => {
    const buy = economy.getPrice('turnip');
    const sellBase = economy.getSellPrice('turnip');
    expect(buy).toBeGreaterThan(0);
    expect(sellBase).toBeLessThan(buy);

    // Even as a high-trading merchant, selling must never exceed buying
    gameStore.update((s) => {
      s.player.classId = 'merchant';
      s.player.skills.trading = 25;
    });
    const sellMerchant = economy.getSellPrice('turnip');
    expect(sellMerchant).toBeLessThan(buy);
  });

  it('buys and sells items correctly, updating gold and inventory', () => {
    const goldBefore = gameStore.get().player.gold;
    const price = economy.getPrice('turnip_seed');

    expect(economy.buyItem('turnip_seed', 2)).toBe(true);
    expect(gameStore.get().player.gold).toBe(goldBefore - price * 2);

    const qtyAfterBuy =
      gameStore.get().inventory.find((i) => i.itemId === 'turnip_seed')?.quantity ?? 0;
    expect(qtyAfterBuy).toBe(8); // 6 initial + 2 bought

    const sellPrice = economy.getSellPrice('turnip_seed');
    expect(economy.sellItem('turnip_seed', 3)).toBe(true);
    expect(gameStore.get().player.gold).toBe(goldBefore - price * 2 + sellPrice * 3);
  });

  it('rejects purchase when gold is insufficient', () => {
    gameStore.update((s) => {
      s.player.gold = 5;
    });
    expect(economy.buyItem('mining_rig_kit', 1)).toBe(false);
    expect(gameStore.get().player.gold).toBe(5);
  });

  it('crafts recipes and applies artisan XP bonus', () => {
    // Initial inventory has 4 copper_ore -> can smelt copper_ingot (needs 2)
    expect(economy.canCraft('smelt_copper')).toBe(true);
    gameStore.update((s) => {
      s.player.classId = 'artisan';
      s.player.xp = 0;
    });

    expect(economy.craft('smelt_copper')).toBe(true);
    const ingots = gameStore.get().inventory.find((i) => i.itemId === 'copper_ingot')?.quantity ?? 0;
    const ore = gameStore.get().inventory.find((i) => i.itemId === 'copper_ore')?.quantity ?? 0;
    expect(ingots).toBe(1);
    expect(ore).toBe(2);
    // 15 * 1.25 = 18.75 -> 19 XP
    expect(gameStore.get().player.xp).toBe(19);
  });

  it('consumes edible items to restore energy up to maxEnergy', () => {
    gameStore.addItem('turnip', 1);
    gameStore.update((s) => {
      s.player.energy = 60;
    });

    expect(economy.consumeItem('turnip')).toBe(true);
    expect(gameStore.get().player.energy).toBe(80);
    expect(economy.consumeItem('copper_ore')).toBe(false);
  });

  it('handles NPC gifts (favorite, disliked, once per day) and resets on new day', () => {
    gameStore.addItem('berry', 2);
    const marthaBefore = gameStore.get().npcs.find((n) => n.id === 'npc_martha')!;
    const startAffinity = marthaBefore.affinity;

    // Favorite gift (+20)
    expect(economy.giveGift('npc_martha', 'berry')).toBe(true);
    const marthaAfter = gameStore.get().npcs.find((n) => n.id === 'npc_martha')!;
    expect(marthaAfter.affinity).toBe(startAffinity + 20);
    expect(marthaAfter.giftedToday).toBe(true);

    // Second gift same day blocked
    expect(economy.giveGift('npc_martha', 'berry')).toBe(false);

    // Sleep advances day and resets giftedToday
    const dayBefore = gameStore.get().time.day;
    let newDayFired = false;
    const off = eventBus.on('time:newDay', () => {
      newDayFired = true;
    });
    economy.sleepToNextDay();
    off();

    expect(newDayFired).toBe(true);
    expect(gameStore.get().time.day).toBe(dayBefore + 1);
    expect(gameStore.get().npcs.find((n) => n.id === 'npc_martha')!.giftedToday).toBe(false);
  });

  it('returns distinct catalogs per NPC role', () => {
    expect(economy.getShopCatalog('seed_trader')).toContain('turnip_seed');
    expect(economy.getShopCatalog('blacksmith')).toContain('mining_rig_kit');
  });
});
