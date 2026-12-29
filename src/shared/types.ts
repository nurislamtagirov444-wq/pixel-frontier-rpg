export type PlayerClassId = 'farmer' | 'miner' | 'merchant' | 'artisan';

export type ItemCategory = 'seed' | 'crop' | 'ore' | 'ingot' | 'crafted' | 'gift' | 'tool' | 'consumable';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  basePrice: number;
  iconIndex: number;
  description: string;
  energyRestore?: number;
  growDays?: number;
  harvestItemId?: string;
}

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

export interface PlayerState {
  name: string;
  classId: PlayerClassId;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  x: number;
  y: number;
  facing: 'down' | 'up' | 'left' | 'right';
  skills: {
    farming: number;
    mining: number;
    crafting: number;
    trading: number;
    combat: number;
  };
}

export interface FarmPlotState {
  id: string;
  tileX: number;
  tileY: number;
  tilled: boolean;
  watered: boolean;
  seedId: string | null;
  daysGrown: number;
  ready: boolean;
}

export interface MiningRigState {
  id: string;
  tileX: number;
  tileY: number;
  tier: number;
  oreType: 'copper_ore' | 'iron_ore' | 'gold_ore' | 'crystal_shard';
  storedAmount: number;
  capacity: number;
}

export interface CraftingRecipe {
  id: string;
  name: string;
  station: 'workbench' | 'furnace' | 'kitchen';
  ingredients: { itemId: string; quantity: number }[];
  output: { itemId: string; quantity: number };
  craftXp: number;
}

export interface NpcState {
  id: string;
  name: string;
  role: 'blacksmith' | 'seed_trader' | 'tavern_keeper' | 'miner_guide';
  tileX: number;
  tileY: number;
  spriteIndex: number;
  affinity: number; // 0..100 (10 points = 1 heart)
  giftedToday: boolean;
  favoriteItems: string[];
  dislikedItems: string[];
}

export interface TimeState {
  day: number;
  hour: number; // 6..23
  minute: number; // 0..59
}

export interface GameState {
  time: TimeState;
  player: PlayerState;
  inventory: InventorySlot[];
  selectedSlot: number;
  farmPlots: FarmPlotState[];
  miningRigs: MiningRigState[];
  marketMultipliers: Record<string, number>;
  npcs: NpcState[];
}

export interface GameEventMap {
  'state:changed': { state: GameState };
  'time:tick': { time: TimeState };
  'time:newDay': { day: number };
  'player:moved': { x: number; y: number; tileX: number; tileY: number };
  'player:interact': { tileX: number; tileY: number; facing: PlayerState['facing'] };
  'ui:openPanel': { panel: 'inventory' | 'craft' | 'shop' | 'npc' | 'class' | null; contextId?: string };
  'toast:show': { text: string; color?: string };
}
