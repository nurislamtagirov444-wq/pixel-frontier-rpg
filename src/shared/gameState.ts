import { eventBus } from './eventBus';
import type { GameState } from './types';

const SAVE_KEY = 'pixel_frontier_rpg_save_v1';

export function createInitialState(): GameState {
  return {
    time: { day: 1, hour: 8, minute: 0 },
    player: {
      name: 'Герой',
      classId: 'farmer',
      level: 1,
      xp: 0,
      xpToNext: 100,
      hp: 100,
      maxHp: 100,
      energy: 100,
      maxEnergy: 100,
      gold: 150,
      x: 16 * 12,
      y: 16 * 10,
      facing: 'down',
      skills: {
        farming: 1,
        mining: 1,
        crafting: 1,
        trading: 1,
        combat: 1
      }
    },
    inventory: [
      { itemId: 'turnip_seed', quantity: 6 },
      { itemId: 'berry_seed', quantity: 2 },
      { itemId: 'copper_ore', quantity: 4 }
    ],
    selectedSlot: 0,
    farmPlots: [
      { id: 'plot_1', tileX: 6, tileY: 12, tilled: true, watered: false, seedId: null, daysGrown: 0, ready: false },
      { id: 'plot_2', tileX: 7, tileY: 12, tilled: true, watered: false, seedId: null, daysGrown: 0, ready: false },
      { id: 'plot_3', tileX: 8, tileY: 12, tilled: true, watered: false, seedId: null, daysGrown: 0, ready: false }
    ],
    miningRigs: [
      { id: 'rig_1', tileX: 22, tileY: 6, tier: 1, oreType: 'copper_ore', storedAmount: 2, capacity: 10 }
    ],
    marketMultipliers: {
      turnip: 1.0,
      berry: 1.1,
      copper_ore: 1.0,
      iron_ore: 1.0,
      copper_ingot: 1.05,
      berry_jam: 1.15
    },
    npcs: [
      {
        id: 'npc_martha',
        name: 'Марта',
        role: 'seed_trader',
        tileX: 12,
        tileY: 6,
        spriteIndex: 1,
        affinity: 15,
        giftedToday: false,
        favoriteItems: ['berry', 'berry_jam'],
        dislikedItems: ['copper_ore']
      },
      {
        id: 'npc_boris',
        name: 'Борис',
        role: 'blacksmith',
        tileX: 17,
        tileY: 6,
        spriteIndex: 2,
        affinity: 10,
        giftedToday: false,
        favoriteItems: ['iron_ingot', 'gold_ore'],
        dislikedItems: ['turnip_seed']
      }
    ]
  };
}

class StateStore {
  private state: GameState = this.load() ?? createInitialState();

  get(): GameState {
    return this.state;
  }

  update(mutator: (draft: GameState) => void): void {
    mutator(this.state);
    eventBus.emit('state:changed', { state: this.state });
  }

  addItem(itemId: string, quantity: number): void {
    if (quantity <= 0) return;
    this.update((s) => {
      const slot = s.inventory.find((i) => i.itemId === itemId);
      if (slot) slot.quantity += quantity;
      else s.inventory.push({ itemId, quantity });
    });
  }

  removeItem(itemId: string, quantity: number): boolean {
    const slot = this.state.inventory.find((i) => i.itemId === itemId);
    if (!slot || slot.quantity < quantity) return false;
    this.update((s) => {
      const target = s.inventory.find((i) => i.itemId === itemId);
      if (!target) return;
      target.quantity -= quantity;
      if (target.quantity <= 0) {
        s.inventory = s.inventory.filter((i) => i.itemId !== itemId);
      }
    });
    return true;
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors in private mode
    }
  }

  load(): GameState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? (JSON.parse(raw) as GameState) : null;
    } catch {
      return null;
    }
  }

  reset(): void {
    this.state = createInitialState();
    this.save();
    eventBus.emit('state:changed', { state: this.state });
  }
}

export const gameStore = new StateStore();
