import type { CraftingRecipe, ItemDef } from './types';

export const ITEMS: Record<string, ItemDef> = {
  turnip_seed: {
    id: 'turnip_seed',
    name: 'Семена репы',
    category: 'seed',
    basePrice: 15,
    iconIndex: 0,
    description: 'Быстрый урожай за 2 дня.',
    growDays: 2,
    harvestItemId: 'turnip'
  },
  berry_seed: {
    id: 'berry_seed',
    name: 'Семена ягод',
    category: 'seed',
    basePrice: 35,
    iconIndex: 1,
    description: 'Сладкие ягоды за 3 дня. Отличный подарок.',
    growDays: 3,
    harvestItemId: 'berry'
  },
  turnip: {
    id: 'turnip',
    name: 'Свежая репа',
    category: 'crop',
    basePrice: 40,
    iconIndex: 2,
    description: 'Восстанавливает +20 энергии.',
    energyRestore: 20
  },
  berry: {
    id: 'berry',
    name: 'Лесная ягода',
    category: 'crop',
    basePrice: 85,
    iconIndex: 3,
    description: 'Любимое лакомство жителей. +30 энергии.',
    energyRestore: 30
  },
  copper_ore: {
    id: 'copper_ore',
    name: 'Медная руда',
    category: 'ore',
    basePrice: 25,
    iconIndex: 4,
    description: 'Добывается в шахте и на майнинг-установках.'
  },
  iron_ore: {
    id: 'iron_ore',
    name: 'Железная руда',
    category: 'ore',
    basePrice: 55,
    iconIndex: 5,
    description: 'Прочный металл для инструментов и ферм.'
  },
  gold_ore: {
    id: 'gold_ore',
    name: 'Золотая руда',
    category: 'ore',
    basePrice: 140,
    iconIndex: 6,
    description: 'Ценная руда для торговли и подарков.'
  },
  copper_ingot: {
    id: 'copper_ingot',
    name: 'Медный слиток',
    category: 'ingot',
    basePrice: 75,
    iconIndex: 7,
    description: 'Переплавленная медь для крафта.'
  },
  iron_ingot: {
    id: 'iron_ingot',
    name: 'Железный слиток',
    category: 'ingot',
    basePrice: 150,
    iconIndex: 8,
    description: 'Основа улучшенных инструментов и буров.'
  },
  berry_jam: {
    id: 'berry_jam',
    name: 'Ягодный джем',
    category: 'gift',
    basePrice: 210,
    iconIndex: 9,
    description: 'Ремесленный деликатес. Сильно повышает отношения.',
    energyRestore: 55
  },
  mining_rig_kit: {
    id: 'mining_rig_kit',
    name: 'Набор авто-бура',
    category: 'crafted',
    basePrice: 320,
    iconIndex: 10,
    description: 'Позволяет поставить пассивную добычу руды.'
  }
};

export const RECIPES: CraftingRecipe[] = [
  {
    id: 'smelt_copper',
    name: 'Выплавить медный слиток',
    station: 'furnace',
    ingredients: [{ itemId: 'copper_ore', quantity: 2 }],
    output: { itemId: 'copper_ingot', quantity: 1 },
    craftXp: 15
  },
  {
    id: 'smelt_iron',
    name: 'Выплавить железный слиток',
    station: 'furnace',
    ingredients: [{ itemId: 'iron_ore', quantity: 2 }],
    output: { itemId: 'iron_ingot', quantity: 1 },
    craftXp: 25
  },
  {
    id: 'cook_jam',
    name: 'Сварить ягодный джем',
    station: 'kitchen',
    ingredients: [{ itemId: 'berry', quantity: 2 }],
    output: { itemId: 'berry_jam', quantity: 1 },
    craftXp: 30
  },
  {
    id: 'craft_mining_rig',
    name: 'Собрать авто-бур',
    station: 'workbench',
    ingredients: [
      { itemId: 'copper_ingot', quantity: 2 },
      { itemId: 'iron_ingot', quantity: 1 }
    ],
    output: { itemId: 'mining_rig_kit', quantity: 1 },
    craftXp: 50
  }
];
