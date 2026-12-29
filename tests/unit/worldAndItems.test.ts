import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ITEMS, RECIPES } from '../../src/shared/itemDatabase';
import { createInitialState } from '../../src/shared/gameState';

describe('Item database & asset manifest integrity', () => {
  it('ensures every seed references an existing harvest item and valid icon index', () => {
    for (const item of Object.values(ITEMS)) {
      expect(item.basePrice).toBeGreaterThan(0);
      expect(item.iconIndex).toBeGreaterThanOrEqual(0);
      expect(item.iconIndex).toBeLessThan(11);
      if (item.category === 'seed') {
        expect(item.growDays).toBeGreaterThan(0);
        expect(item.harvestItemId).toBeDefined();
        expect(ITEMS[item.harvestItemId!]).toBeDefined();
      }
    }
  });

  it('ensures all crafting recipes reference valid items and positive quantities', () => {
    for (const recipe of RECIPES) {
      expect(recipe.craftXp).toBeGreaterThan(0);
      expect(ITEMS[recipe.output.itemId]).toBeDefined();
      expect(recipe.output.quantity).toBeGreaterThan(0);
      for (const ing of recipe.ingredients) {
        expect(ITEMS[ing.itemId]).toBeDefined();
        expect(ing.quantity).toBeGreaterThan(0);
      }
    }
  });

  it('ensures initial NPCs and inventory items all exist in ITEMS', () => {
    const state = createInitialState();
    for (const slot of state.inventory) {
      expect(ITEMS[slot.itemId]).toBeDefined();
    }
    for (const npc of state.npcs) {
      for (const fav of npc.favoriteItems) expect(ITEMS[fav]).toBeDefined();
      for (const dis of npc.dislikedItems) expect(ITEMS[dis]).toBeDefined();
    }
  });

  it('verifies generated assets manifest matches tiles/characters/items counts', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/assets/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      tileSize: number;
      tiles: string[];
      characters: string[];
      itemsCount: number;
    };
    expect(manifest.tileSize).toBe(16);
    expect(manifest.tiles.length).toBe(20);
    expect(manifest.characters.length).toBe(6);
    expect(manifest.itemsCount).toBe(11);
  });
});
