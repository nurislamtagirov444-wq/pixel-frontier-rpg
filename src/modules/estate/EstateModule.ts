import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS } from '../../shared/itemDatabase';
import { TILE_SIZE } from '../world/WorldModule';

export class EstateModule {
  private scene: Phaser.Scene;
  private plotSprites = new Map<string, Phaser.GameObjects.Image>();
  private rigSprites = new Map<string, Phaser.GameObjects.Image>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    this.renderEstate();

    eventBus.on('player:interact', ({ tileX, tileY }) => {
      this.handleInteract(tileX, tileY);
    });

    eventBus.on('time:newDay', () => {
      this.advanceDay();
    });
  }

  private renderEstate(): void {
    for (const spr of this.plotSprites.values()) spr.destroy();
    for (const spr of this.rigSprites.values()) spr.destroy();
    this.plotSprites.clear();
    this.rigSprites.clear();

    const state = gameStore.get();
    for (const plot of state.farmPlots) {
      const frame = plot.watered ? 5 : 4;
      const img = this.scene.add.image(
        plot.tileX * TILE_SIZE + TILE_SIZE / 2,
        plot.tileY * TILE_SIZE + TILE_SIZE / 2,
        'tileset',
        frame
      );
      img.setDepth(2);
      this.plotSprites.set(plot.id, img);
    }

    for (const rig of state.miningRigs) {
      const img = this.scene.add.image(
        rig.tileX * TILE_SIZE + TILE_SIZE / 2,
        rig.tileY * TILE_SIZE + TILE_SIZE / 2,
        'tileset',
        11
      );
      img.setDepth(3);
      this.rigSprites.set(rig.id, img);
    }
  }

  private handleInteract(tileX: number, tileY: number): void {
    const state = gameStore.get();
    const rig = state.miningRigs.find((r) => r.tileX === tileX && r.tileY === tileY);
    if (rig && rig.storedAmount > 0) {
      const collected = rig.storedAmount;
      gameStore.update((s) => {
        const target = s.miningRigs.find((r) => r.id === rig.id);
        if (target) target.storedAmount = 0;
      });
      gameStore.addItem(rig.oreType, collected);
      eventBus.emit('toast:show', { text: `Собрано: ${ITEMS[rig.oreType]?.name ?? rig.oreType} x${collected}` });
      return;
    }

    const plot = state.farmPlots.find((p) => p.tileX === tileX && p.tileY === tileY);
    if (plot) {
      gameStore.update((s) => {
        const target = s.farmPlots.find((p) => p.id === plot.id);
        if (target) target.watered = true;
      });
      this.renderEstate();
      eventBus.emit('toast:show', { text: 'Грядка полита!' });
    }
  }

  private advanceDay(): void {
    gameStore.update((s) => {
      for (const plot of s.farmPlots) {
        if (plot.seedId && plot.watered) {
          plot.daysGrown += 1;
          const growDays = ITEMS[plot.seedId]?.growDays ?? 2;
          if (plot.daysGrown >= growDays) plot.ready = true;
        }
        plot.watered = false;
      }
      for (const rig of s.miningRigs) {
        rig.storedAmount = Math.min(rig.capacity, rig.storedAmount + rig.tier * 2);
      }
    });
    this.renderEstate();
  }
}
