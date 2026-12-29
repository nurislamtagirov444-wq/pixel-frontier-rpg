import { beforeEach, describe, expect, it } from 'vitest';
import { eventBus } from '../../src/shared/eventBus';
import { gameStore } from '../../src/shared/gameState';

describe('StateStore & EventBus', () => {
  beforeEach(() => {
    localStorage.clear();
    gameStore.reset();
  });

  it('adds, stacks, and cleans up removed items', () => {
    gameStore.addItem('gold_ore', 3);
    gameStore.addItem('gold_ore', 2);
    expect(gameStore.get().inventory.find((s) => s.itemId === 'gold_ore')?.quantity).toBe(5);

    expect(gameStore.removeItem('gold_ore', 10)).toBe(false);
    expect(gameStore.removeItem('gold_ore', 5)).toBe(true);
    expect(gameStore.get().inventory.find((s) => s.itemId === 'gold_ore')).toBeUndefined();
  });

  it('persists and loads state from localStorage', () => {
    gameStore.update((s) => {
      s.player.gold = 999;
      s.time.day = 7;
    });
    gameStore.save();

    const loaded = gameStore.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.player.gold).toBe(999);
    expect(loaded?.time.day).toBe(7);
  });

  it('emits and unsubscribes events cleanly on eventBus', () => {
    let calls = 0;
    const off = eventBus.on('toast:show', () => {
      calls += 1;
    });

    eventBus.emit('toast:show', { text: 'Привет' });
    expect(calls).toBe(1);

    off();
    eventBus.emit('toast:show', { text: 'После отписки' });
    expect(calls).toBe(1);
  });
});
