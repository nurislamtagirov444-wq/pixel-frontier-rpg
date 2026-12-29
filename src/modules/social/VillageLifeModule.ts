import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS } from '../../shared/itemDatabase';

const STORAGE_KEY = 'pixel_frontier_village_v1';
const SEASON_LENGTH = 14;
const BIRTHDAY_MULTIPLIER = 2.5;

export type VillagerId = 'npc_martha' | 'npc_boris';

export interface VillageQuest {
  id: string;
  npcId: VillagerId;
  itemId: string;
  quantity: number;
  title: string;
  rewardGold: number;
  rewardXp: number;
  rewardAffinity: number;
  completed: boolean;
}

export interface RelationshipInfo {
  npcId: string;
  affinity: number;
  rank: number;
  title: string;
  discountPercent: number;
  nextRankAt: number | null;
}

export interface GiftResult {
  success: boolean;
  affinityChange: number;
  birthday: boolean;
  message: string;
}

export interface DialogueView {
  npcId: string;
  text: string;
  replies: string[];
}

export interface DialogueOutcome {
  response: string;
  affinityChange: number;
}

export interface HeartEvent {
  threshold: 30 | 60 | 90;
  title: string;
  text: string;
  rewardGold: number;
  rewardItemId: string;
  rewardQuantity: number;
}

interface Dialogue {
  text: string;
  replies: { text: string; response: string; affinity: number }[];
}

interface VillageState {
  day: number;
  quests: VillageQuest[];
  talked: string[];
  heartEvents: Record<string, number[]>;
}

type QuestTemplate = Omit<VillageQuest, 'id' | 'completed'>;
type Npc = ReturnType<typeof gameStore.get>['npcs'][number];

function order(npcId: VillagerId, itemId: string, quantity: number, title: string, rewardGold: number, rewardXp: number): QuestTemplate {
  return { npcId, itemId, quantity, title, rewardGold, rewardXp, rewardAffinity: 5 };
}

const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  order('npc_martha', 'turnip', 5, 'Репа для похлёбки', 60, 25),
  order('npc_martha', 'berry', 6, 'Корзинка ягод', 55, 20),
  order('npc_martha', 'berry_jam', 2, 'Варенье к чаю', 110, 40),
  order('npc_boris', 'copper_ore', 6, 'Медь для горна', 70, 30),
  order('npc_boris', 'iron_ore', 5, 'Железо для подков', 100, 40),
  order('npc_boris', 'gold_ore', 3, 'Золото для мастера', 160, 55),
  order('npc_boris', 'copper_ingot', 2, 'Медные слитки', 120, 45),
  order('npc_boris', 'iron_ingot', 2, 'Железные слитки', 170, 60),
];

const RANKS: readonly { min: number; title: string; discountPercent: number }[] = [
  { min: 0, title: 'Незнакомец', discountPercent: 0 },
  { min: 20, title: 'Знакомый', discountPercent: 0 },
  { min: 40, title: 'Приятель', discountPercent: 5 },
  { min: 60, title: 'Друг', discountPercent: 10 },
  { min: 80, title: 'Близкий друг', discountPercent: 15 },
];

const BIRTHDAYS: Record<string, number> = { npc_martha: 5, npc_boris: 11 };

const DIALOGUES: Record<string, Dialogue[]> = {
  npc_martha: [
    {
      text: 'Доброе утро! Как думаешь, будет сегодня дождь?',
      replies: [
        { text: 'Надеюсь, грядкам он пригодится.', response: 'Вот это по-хозяйски!', affinity: 3 },
        { text: 'Понятия не имею.', response: 'Эх, ну ладно.', affinity: 0 },
      ],
    },
    {
      text: 'Я пробую новый рецепт варенья. Оценишь?',
      replies: [
        { text: 'С радостью!', response: 'Тогда садись, налью чаю.', affinity: 3 },
        { text: 'В другой раз.', response: 'Хорошо, оставлю тебе баночку.', affinity: 1 },
        { text: 'Не люблю сладкое.', response: 'Что ж, на вкус и цвет…', affinity: -2 },
      ],
    },
  ],
  npc_boris: [
    {
      text: 'Горн сегодня капризничает. Что скажешь?',
      replies: [
        { text: 'Давай помогу с мехами.', response: 'Вот это помощник!', affinity: 3 },
        { text: 'Может, отдохнёшь?', response: 'Отдыхать будем зимой.', affinity: 1 },
      ],
    },
    {
      text: 'Как тебе мой новый молот?',
      replies: [
        { text: 'Отличный баланс!', response: 'Разбираешься!', affinity: 3 },
        { text: 'Молот как молот.', response: 'Много ты понимаешь.', affinity: -2 },
        { text: 'Дашь попробовать?', response: 'Только не по пальцам.', affinity: 2 },
      ],
    },
  ],
};

const HEART_EVENTS: Record<string, readonly HeartEvent[]> = {
  npc_martha: [
    { threshold: 30, title: 'Бабушкин рецепт', text: 'Марта делится семейным рецептом варенья.', rewardGold: 50, rewardItemId: 'berry_jam', rewardQuantity: 2 },
    { threshold: 60, title: 'Старый огород', text: 'Вы вместе возрождаете заброшенные грядки.', rewardGold: 100, rewardItemId: 'turnip', rewardQuantity: 10 },
    { threshold: 90, title: 'Праздничный ужин', text: 'Марта называет тебя частью семьи.', rewardGold: 300, rewardItemId: 'berry_jam', rewardQuantity: 5 },
  ],
  npc_boris: [
    { threshold: 30, title: 'Первая ковка', text: 'Борис учит тебя правильно держать молот.', rewardGold: 50, rewardItemId: 'copper_ingot', rewardQuantity: 2 },
    { threshold: 60, title: 'Память шахты', text: 'Борис рассказывает, как пережил обвал.', rewardGold: 100, rewardItemId: 'iron_ingot', rewardQuantity: 3 },
    { threshold: 90, title: 'Секрет закалки', text: 'Борис доверяет тебе тайну своего мастерства.', rewardGold: 300, rewardItemId: 'gold_ore', rewardQuantity: 5 },
  ],
};

/** Детерминированная доска: по заказу от Марты и Бориса и ещё один любой. */
function generateQuests(day: number): VillageQuest[] {
  const pool = [...QUEST_TEMPLATES];
  let seed = day >>> 0;
  return (['npc_martha', 'npc_boris', null] as const).flatMap((npcId, index) => {
    const matches = pool.filter((t) => npcId === null || t.npcId === npcId);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return matches.splice((seed >>> 16) % matches.length, 1).map((template) => {
      pool.splice(pool.indexOf(template), 1);
      return { ...template, id: `d${day}_q${index + 1}`, completed: false };
    });
  });
}

function loadState(): VillageState {
  const empty: VillageState = { day: 0, quests: [], talked: [], heartEvents: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<VillageState>) } : empty;
  } catch {
    return empty;
  }
}

export class VillageLifeModule {
  private state = loadState();
  private active = false;
  private unsubscribe: (() => void) | null = null;

  create(): void {
    this.destroy();
    this.active = true;
    const off: unknown = eventBus.on('time:newDay', ({ day }) => {
      if (this.active) this.refreshForDay(day);
    });
    if (typeof off === 'function') this.unsubscribe = off as () => void;
    this.refreshForDay(gameStore.get().time.day);
  }

  destroy(): void {
    this.active = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  refreshForDay(day: number): void {
    if (day === this.state.day && this.state.quests.length > 0) return;
    if (this.state.day > 0 && day !== this.state.day) {
      gameStore.update((s) => {
        for (const npc of s.npcs) npc.giftedToday = false;
      });
      gameStore.save();
    }
    this.state.day = day;
    this.state.quests = generateQuests(day);
    this.state.talked = [];
    this.persist();
  }

  getQuests(): VillageQuest[] {
    if (this.state.quests.length === 0) this.refreshForDay(gameStore.get().time.day);
    return this.state.quests.map((quest) => ({ ...quest }));
  }

  canCompleteQuest(id: string): boolean {
    const quest = this.getQuests().find((q) => q.id === id);
    if (!quest || quest.completed) return false;
    const stacks = gameStore.get().inventory.filter((e) => e.itemId === quest.itemId);
    return stacks.reduce((sum, e) => sum + e.quantity, 0) >= quest.quantity;
  }

  completeQuest(id: string): boolean {
    if (!this.canCompleteQuest(id)) return false;
    const quest = this.state.quests.find((q) => q.id === id);
    if (!quest || !gameStore.removeItem(quest.itemId, quest.quantity)) return false;
    quest.completed = true;
    gameStore.update((s) => {
      const player = s.player;
      player.gold += quest.rewardGold;
      player.xp += quest.rewardXp;
      while (player.xpToNext > 0 && player.xp >= player.xpToNext) {
        player.xp -= player.xpToNext;
        player.level += 1;
        player.xpToNext = Math.ceil(player.xpToNext * 1.5);
      }
    });
    this.changeAffinity(quest.npcId, quest.rewardAffinity);
    this.persist();
    this.toast(`Заказ выполнен: ${quest.title} (+${quest.rewardGold} золота)`);
    return true;
  }

  getRelationshipInfo(npcId: string): RelationshipInfo | null {
    const npc = this.findNpc(npcId);
    if (!npc) return null;
    const current = RANKS.reduce((best, r) => (npc.affinity >= r.min ? r : best));
    return {
      npcId,
      affinity: npc.affinity,
      rank: RANKS.indexOf(current) + 1,
      title: current.title,
      discountPercent: current.discountPercent,
      nextRankAt: RANKS.find((r) => r.min > npc.affinity)?.min ?? null,
    };
  }

  isBirthday(npcId: string, day: number): boolean {
    return BIRTHDAYS[npcId] === ((day - 1) % SEASON_LENGTH) + 1;
  }

  giveGiftWithBonuses(npcId: string, itemId: string): GiftResult {
    const npc = this.findNpc(npcId);
    const birthday = this.isBirthday(npcId, gameStore.get().time.day);
    const fail = (message: string): GiftResult => ({ success: false, affinityChange: 0, birthday, message });
    if (!npc || !(itemId in ITEMS)) return fail('Нельзя подарить этот предмет');
    if (npc.giftedToday) return fail('Сегодня подарок уже вручён');
    const base = npc.favoriteItems.includes(itemId) ? 10 : npc.dislikedItems.includes(itemId) ? -5 : 4;
    if (!gameStore.removeItem(itemId, 1)) return fail('Предмета нет в инвентаре');
    gameStore.update((s) => {
      const target = s.npcs.find((n) => n.id === npcId);
      if (target) target.giftedToday = true;
    });
    const affinityChange = this.changeAffinity(npcId, Math.round(base * (birthday ? BIRTHDAY_MULTIPLIER : 1)));
    const message = `${birthday ? 'С днём рождения! ' : ''}${npc.name}: дружба ${affinityChange >= 0 ? '+' : ''}${affinityChange}`;
    this.toast(message);
    return { success: true, affinityChange, birthday, message };
  }

  startDialogue(npcId: string): DialogueView | null {
    const dialogue = this.todaysDialogue(npcId);
    return dialogue ? { npcId, text: dialogue.text, replies: dialogue.replies.map((r) => r.text) } : null;
  }

  chooseReply(npcId: string, idx: number): DialogueOutcome | null {
    const reply = this.todaysDialogue(npcId)?.replies[idx];
    if (!reply) return null;
    this.state.talked.push(npcId);
    this.persist();
    return { response: reply.response, affinityChange: this.changeAffinity(npcId, reply.affinity) };
  }

  getHeartEvent(npcId: string): HeartEvent | null {
    const npc = this.findNpc(npcId);
    if (!npc) return null;
    const done = this.state.heartEvents[npcId] ?? [];
    return HEART_EVENTS[npcId]?.find((e) => !done.includes(e.threshold) && npc.affinity >= e.threshold) ?? null;
  }

  completeHeartEvent(npcId: string): boolean {
    const event = this.getHeartEvent(npcId);
    if (!event) return false;
    this.state.heartEvents[npcId] = [...(this.state.heartEvents[npcId] ?? []), event.threshold];
    gameStore.addItem(event.rewardItemId, event.rewardQuantity);
    gameStore.update((s) => {
      s.player.gold += event.rewardGold;
    });
    gameStore.save();
    this.persist();
    this.toast(`Событие дружбы: ${event.title}`);
    return true;
  }

  private todaysDialogue(npcId: string): Dialogue | undefined {
    if (this.state.talked.includes(npcId)) return undefined;
    const list = DIALOGUES[npcId];
    return list?.[gameStore.get().time.day % list.length];
  }

  private findNpc(npcId: string): Npc | undefined {
    return gameStore.get().npcs.find((n) => n.id === npcId);
  }

  private changeAffinity(npcId: string, delta: number): number {
    let applied = 0;
    gameStore.update((s) => {
      const npc = s.npcs.find((n) => n.id === npcId);
      if (!npc) return;
      const next = Math.min(100, Math.max(0, npc.affinity + delta));
      applied = next - npc.affinity;
      npc.affinity = next;
    });
    gameStore.save();
    return applied;
  }

  private toast(text: string): void {
    eventBus.emit('toast:show', { text });
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Хранилище недоступно: состояние остаётся только в памяти.
    }
  }
}
