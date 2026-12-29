import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VillageLifeModule, type VillageQuest } from '../../src/modules/social/VillageLifeModule';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';
import { ITEMS } from '../../src/shared/itemDatabase';

const storage = new Map<string, string>();

const setAffinity = (npcId: string, value: number): void => {
  gameStore.update((s) => {
    const npc = s.npcs.find((n) => n.id === npcId);
    if (npc) npc.affinity = value;
  });
};
const affinity = (npcId: string): number => gameStore.get().npcs.find((n) => n.id === npcId)?.affinity ?? -1;
const count = (itemId: string): number => gameStore.get().inventory.find((e) => e.itemId === itemId)?.quantity ?? 0;

describe('VillageLifeModule', () => {
  let village: VillageLifeModule;

  const firstQuest = (): VillageQuest => {
    const [quest] = village.getQuests();
    if (!quest) throw new Error('Доска заказов пуста');
    return quest;
  };

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });
    gameStore.reset();
    gameStore.update((s) => {
      s.time.day = 1;
      s.inventory = [];
      Object.assign(s.player, { gold: 0, xp: 0, xpToNext: 100, level: 1 });
      for (const npc of s.npcs) {
        npc.affinity = 0;
        npc.giftedToday = false;
        npc.favoriteItems = ['berry_jam'];
        npc.dislikedItems = ['copper_ore'];
      }
    });
    village = new VillageLifeModule();
    village.create();
  });

  afterEach(() => {
    village.destroy();
    vi.unstubAllGlobals();
  });

  it('формирует 3 заказа от Марты и Бориса', () => {
    const quests = village.getQuests();
    expect(quests).toHaveLength(3);
    expect(new Set(quests.map((q) => q.npcId))).toEqual(new Set(['npc_martha', 'npc_boris']));
    expect(new Set(quests.map((q) => q.itemId)).size).toBe(3);
    expect(quests.every((q) => q.itemId in ITEMS)).toBe(true);
  });

  it('списывает предметы и выдаёт награду только один раз', () => {
    const quest = firstQuest();
    expect(village.canCompleteQuest(quest.id)).toBe(false);
    gameStore.addItem(quest.itemId, quest.quantity);
    expect(village.completeQuest(quest.id)).toBe(true);
    expect(count(quest.itemId)).toBe(0);
    expect(gameStore.get().player.gold).toBe(quest.rewardGold);
    expect(gameStore.get().player.xp).toBe(quest.rewardXp);
    expect(affinity(quest.npcId)).toBe(quest.rewardAffinity);
    expect(village.completeQuest(quest.id)).toBe(false);
  });

  it('повышает уровень и умножает xpToNext на 1.5', () => {
    const quest = firstQuest();
    gameStore.update((s) => {
      s.player.xpToNext = quest.rewardXp;
    });
    gameStore.addItem(quest.itemId, quest.quantity);
    village.completeQuest(quest.id);
    const { player } = gameStore.get();
    expect(player.level).toBe(2);
    expect(player.xp).toBe(0);
    expect(player.xpToNext).toBe(Math.ceil(quest.rewardXp * 1.5));
  });

  it('ограничивает дружбу значением 100', () => {
    const quest = firstQuest();
    setAffinity(quest.npcId, 99);
    gameStore.addItem(quest.itemId, quest.quantity);
    village.completeQuest(quest.id);
    expect(affinity(quest.npcId)).toBe(100);
  });

  it('считает 5 рангов и скидки', () => {
    const info = [0, 20, 40, 60, 80].map((value) => {
      setAffinity('npc_martha', value);
      return village.getRelationshipInfo('npc_martha');
    });
    expect(info.map((i) => i?.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(info.map((i) => i?.discountPercent)).toEqual([0, 0, 5, 10, 15]);
  });

  it('определяет день рождения по дню сезона', () => {
    expect(village.isBirthday('npc_martha', 5)).toBe(true);
    expect(village.isBirthday('npc_martha', 19)).toBe(true);
    expect(village.isBirthday('npc_martha', 6)).toBe(false);
    expect(village.isBirthday('npc_boris', 11)).toBe(true);
  });

  it('усиливает подарок в день рождения и разрешает один подарок в день', () => {
    gameStore.update((s) => {
      s.time.day = 5;
    });
    gameStore.addItem('berry_jam', 2);
    expect(village.giveGiftWithBonuses('npc_martha', 'berry_jam')).toMatchObject({ success: true, birthday: true, affinityChange: 25 });
    expect(village.giveGiftWithBonuses('npc_martha', 'berry_jam').success).toBe(false);
    expect(count('berry_jam')).toBe(1);
  });

  it('даёт один диалог в день', () => {
    expect(village.startDialogue('npc_boris')?.replies.length).toBeGreaterThanOrEqual(2);
    expect(village.chooseReply('npc_boris', 9)).toBeNull();
    expect(village.chooseReply('npc_boris', 0)).not.toBeNull();
    expect(village.startDialogue('npc_boris')).toBeNull();
    village.refreshForDay(2);
    expect(village.startDialogue('npc_boris')).not.toBeNull();
  });

  it('открывает события дружбы на 30, 60 и 90 по очереди', () => {
    setAffinity('npc_boris', 29);
    expect(village.getHeartEvent('npc_boris')).toBeNull();
    setAffinity('npc_boris', 95);
    const seen = [1, 2, 3].map(() => {
      const threshold = village.getHeartEvent('npc_boris')?.threshold;
      village.completeHeartEvent('npc_boris');
      return threshold;
    });
    expect(seen).toEqual([30, 60, 90]);
    expect(village.completeHeartEvent('npc_boris')).toBe(false);
  });

  it('сохраняет доску в localStorage', () => {
    const quest = firstQuest();
    gameStore.addItem(quest.itemId, quest.quantity);
    village.completeQuest(quest.id);
    expect(storage.has('pixel_frontier_village_v1')).toBe(true);
    expect(new VillageLifeModule().getQuests()).toEqual(village.getQuests());
  });

  it('обновляет доску по time:newDay и молчит после destroy', () => {
    eventBus.emit('time:newDay', { day: 2 });
    expect(firstQuest().id.startsWith('d2_')).toBe(true);
    village.destroy();
    eventBus.emit('time:newDay', { day: 3 });
    expect(firstQuest().id.startsWith('d2_')).toBe(true);
  });
});
