import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS, RECIPES } from '../../shared/itemDatabase';

export class EconomyModule {
  create(): void {
    eventBus.on('time:newDay', () => this.fluctuateMarket());
  }

  getPrice(itemId: string): number {
    const item = ITEMS[itemId];
    if (!item) return 0;
    const mult = gameStore.get().marketMultipliers[itemId] ?? 1;
    return Math.max(1, Math.round(item.basePrice * mult));
  }

  buyItem(itemId: string, quantity = 1): boolean {
    const total = this.getPrice(itemId) * quantity;
    if (gameStore.get().player.gold < total) {
      eventBus.emit('toast:show', { text: 'Недостаточно золота!', color: '#f87171' });
      return false;
    }
    gameStore.update((s) => {
      s.player.gold -= total;
    });
    gameStore.addItem(itemId, quantity);
    eventBus.emit('toast:show', { text: `Куплено: ${ITEMS[itemId]?.name} x${quantity} (-${total}g)` });
    return true;
  }

  sellItem(itemId: string, quantity = 1): boolean {
    if (!gameStore.removeItem(itemId, quantity)) return false;
    const earned = Math.round(this.getPrice(itemId) * 0.85 * quantity);
    gameStore.update((s) => {
      s.player.gold += earned;
    });
    eventBus.emit('toast:show', { text: `Продано: ${ITEMS[itemId]?.name} x${quantity} (+${earned}g)` });
    return true;
  }

  craft(recipeId: string): boolean {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    const inv = gameStore.get().inventory;
    for (const ing of recipe.ingredients) {
      const slot = inv.find((i) => i.itemId === ing.itemId);
      if (!slot || slot.quantity < ing.quantity) {
        eventBus.emit('toast:show', { text: 'Не хватает ресурсов для крафта!', color: '#f87171' });
        return false;
      }
    }
    for (const ing of recipe.ingredients) {
      gameStore.removeItem(ing.itemId, ing.quantity);
    }
    gameStore.addItem(recipe.output.itemId, recipe.output.quantity);
    eventBus.emit('toast:show', { text: `Создано: ${ITEMS[recipe.output.itemId]?.name}!` });
    return true;
  }

  private fluctuateMarket(): void {
    gameStore.update((s) => {
      for (const key of Object.keys(s.marketMultipliers)) {
        const delta = (Math.random() - 0.5) * 0.24;
        s.marketMultipliers[key] = Number(Math.max(0.75, Math.min(1.45, s.marketMultipliers[key] + delta)).toFixed(2));
      }
    });
  }
}
