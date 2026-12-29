// src/modules/world/WorldModule.ts
// Рабочий №1: Мир, тайловая карта, коллизии, станции крафта, подписи зон и цикл освещения.
// Интегрировано Координатором: добавлено обновление размера оверлея освещения при resize окна.
// Раскладки зон и порталы — в ZoneManager.ts.

import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  getPortal,
  getZoneLayout,
  groundAt,
  isWaterTile,
} from './ZoneManager';
import type { GroundKind, PortalType, SolidKind, ZoneId, ZoneLayout } from './ZoneManager';

export const TILE_SIZE = 16;
export { MAP_WIDTH, MAP_HEIGHT };
export type { ZoneId };

const TILESET = 'tileset';
const DEPTH = { ground: 0, decor: 1, solid: 3, label: 40, light: 50 } as const;

const GROUND_FRAMES: Record<GroundKind, number> = {
  grass: 0,
  flower: 1,
  path: 2,
  stone: 6,
};

const SOLID_STYLES: Record<SolidKind, { frame: number; tint?: number }> = {
  water: { frame: 3 },
  wall: { frame: 7 },
  roof: { frame: 8 },
  tree: { frame: 9 },
  fence: { frame: 15 },
  counter: { frame: 18 },
  rock: { frame: 6, tint: 0x8a7a70 },
};

/** Станции есть только в деревне. */
const STATIONS = [
  { x: 15, y: 7, frame: 16, contextId: 'workbench' },
  { x: 18, y: 7, frame: 17, contextId: 'furnace' },
] as const;

const BORIS = { x: 17, y: 6 } as const;

function lightAt(hour: number): { color: number; alpha: number } {
  if (hour >= 6 && hour <= 8) return { color: 0xffd9a0, alpha: 0.1 };
  if (hour >= 9 && hour <= 16) return { color: 0xffffff, alpha: 0 };
  if (hour >= 17 && hour <= 20) {
    return { color: 0xff8a3c, alpha: 0.12 + (hour - 17) * 0.04 };
  }
  // Ночь 21–23 и часы после полуночи до 6 утра.
  return { color: 0x0b1a4a, alpha: hour === 21 ? 0.35 : 0.42 };
}

export class WorldModule {
  public collisionLayer!: Phaser.Physics.Arcade.StaticGroup;

  private readonly scene: Phaser.Scene;
  private zone: ZoneId = 'village';
  private map?: Phaser.Tilemaps.Tilemap;
  private decor?: Phaser.GameObjects.Graphics;
  private overlay?: Phaser.GameObjects.Rectangle;
  private labels: Phaser.GameObjects.Text[] = [];
  private unsubscribers: Array<() => void> = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    this.collisionLayer = this.scene.physics.add.staticGroup();
    this.createLighting();
    this.renderZone();

    this.unsubscribers = [
      eventBus.on('player:interact', ({ tileX, tileY }) => {
        this.openStation(tileX, tileY);
      }),
      eventBus.on('time:tick', ({ time }) => {
        this.applyLight(time.hour);
      }),
    ];
    this.scene.scale.on(Phaser.Scale.Events.RESIZE, this.resizeOverlay, this);
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  setZone(zone: ZoneId): void {
    if (zone === this.zone) return;
    this.zone = zone;
    // До create() (и после shutdown) только запоминаем зону.
    if (this.overlay) this.renderZone();
  }

  getZone(): ZoneId {
    return this.zone;
  }

  isWaterTile(tileX: number, tileY: number): boolean {
    return isWaterTile(this.zone, tileX, tileY);
  }

  getPortalAt(tileX: number, tileY: number): PortalType | null {
    return getPortal(this.zone, tileX, tileY)?.type ?? null;
  }

  private renderZone(): void {
    this.collisionLayer.clear(true, true);
    this.clearVisuals();

    const layout = getZoneLayout(this.zone);
    this.overlay?.setVisible(layout !== null);
    if (!layout) return; // данж: поверхность скрыта полностью

    this.createGround();
    this.createSolids(layout);
    this.createDecor(layout);
    this.createLabels(layout);
    this.setupBounds();
  }

  private createGround(): void {
    const data = Array.from({ length: MAP_HEIGHT }, (_row, y) =>
      Array.from(
        { length: MAP_WIDTH },
        (_cell, x) => GROUND_FRAMES[groundAt(this.zone, x, y) ?? 'grass'],
      ),
    );
    this.map = this.scene.make.tilemap({
      data,
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
    });

    const tileset = this.map.addTilesetImage(TILESET, TILESET, TILE_SIZE, TILE_SIZE);
    if (!tileset) {
      throw new Error('WorldModule: не найдена текстура "tileset"');
    }
    this.map.createLayer(0, tileset, 0, 0)?.setDepth(DEPTH.ground);
  }

  private createSolids(layout: ZoneLayout): void {
    for (const { kind, rects } of layout.solids) {
      const { frame, tint } = SOLID_STYLES[kind];
      for (const [x1, y1, x2, y2] of rects) {
        for (let y = y1; y <= y2; y += 1) {
          for (let x = x1; x <= x2; x += 1) {
            const solid = this.addSolid(x, y, frame);
            if (tint !== undefined) solid.setTint(tint);
          }
        }
      }
    }
    if (this.zone === 'village') {
      for (const { x, y, frame } of STATIONS) {
        this.addSolid(x, y, frame);
      }
    }
  }

  private addSolid(x: number, y: number, frame: number): Phaser.Physics.Arcade.Sprite {
    const solid = this.collisionLayer.create(
      (x + 0.5) * TILE_SIZE,
      (y + 0.5) * TILE_SIZE,
      TILESET,
      frame,
    ) as Phaser.Physics.Arcade.Sprite;
    return solid.setDepth(DEPTH.solid);
  }

  /** Деревянный причал, пороги порталов и тёмный вход в пещеру с факелами (без коллизий). */
  private createDecor({ pier, cave, portals }: ZoneLayout): void {
    const g = this.scene.add.graphics().setDepth(DEPTH.decor);

    for (const [x1, y1, x2, y2] of pier) {
      const left = x1 * TILE_SIZE;
      const top = y1 * TILE_SIZE;
      const width = (x2 - x1 + 1) * TILE_SIZE;
      const height = (y2 - y1 + 1) * TILE_SIZE;
      g.fillStyle(0x9a6b3a).fillRect(left, top, width, height);
      g.fillStyle(0xb6824b);
      for (let y = top + 1; y < top + height; y += 4) {
        g.fillRect(left + 1, y, width - 2, 2);
      }
      g.fillStyle(0x5c3b1e);
      for (let y = top + 3; y < top + height; y += 4) {
        g.fillRect(left, y, width, 1);
      }
      g.fillRect(left, top, 2, height).fillRect(left + width - 2, top, 2, height);
      // Столбики причала у воды
      g.fillStyle(0x3f2713)
        .fillRect(left + width - 2, top - 1, 3, 3)
        .fillRect(left + width - 2, top + height - 2, 3, 3);
    }

    // Мягкий золотистый порог на порталах переходов между деревней и карьером
    for (const portal of portals) {
      if (portal.to === 'dungeon') continue;
      const px = portal.x * TILE_SIZE;
      const py = portal.y * TILE_SIZE;
      g.fillStyle(0xfacc15, 0.24).fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      g.lineStyle(1, 0xfde047, 0.65).strokeRect(px + 1.5, py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
    }

    if (cave) {
      const cx = cave.x * TILE_SIZE;
      const cy = cave.y * TILE_SIZE;
      // Деревянные подпорки и тёмная арка пещеры
      g.fillStyle(0x09060d).fillRoundedRect(cx + 1, cy, TILE_SIZE - 2, TILE_SIZE, {
        tl: 7,
        tr: 7,
        bl: 0,
        br: 0,
      });
      g.fillStyle(0x6b4423)
        .fillRect(cx, cy, 2, TILE_SIZE)
        .fillRect(cx + TILE_SIZE - 2, cy, 2, TILE_SIZE)
        .fillRect(cx, cy, TILE_SIZE, 2);
      // Тёплое свечение факелов по бокам входа
      g.fillStyle(0xffa94d, 0.28)
        .fillCircle(cx - 2, cy + 7, 7)
        .fillCircle(cx + TILE_SIZE + 2, cy + 7, 7);
      g.fillStyle(0xffd43b, 0.95)
        .fillRect(cx - 3, cy + 6, 2, 2)
        .fillRect(cx + TILE_SIZE + 1, cy + 6, 2, 2);
    }
    this.decor = g;
  }

  private createLabels({ labels }: ZoneLayout): void {
    this.labels = labels.map(({ text, x, y }) =>
      this.scene.add
        .text(x * TILE_SIZE, y * TILE_SIZE, text, {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: '#fff4d6',
          stroke: '#2b1b12',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setResolution(4)
        .setDepth(DEPTH.label),
    );
  }

  private createLighting(): void {
    const { width, height } = this.scene.scale;
    this.overlay = this.scene.add
      .rectangle(width / 2, height / 2, width, height, 0xffffff, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.light);
  }

  private resizeOverlay(gameSize: Phaser.Structs.Size): void {
    this.overlay?.setPosition(gameSize.width / 2, gameSize.height / 2);
    this.overlay?.setSize(gameSize.width, gameSize.height);
  }

  private applyLight(hour: number): void {
    const { color, alpha } = lightAt(hour);
    this.overlay?.setFillStyle(color, alpha);
  }

  private setupBounds(): void {
    const width = MAP_WIDTH * TILE_SIZE;
    const height = MAP_HEIGHT * TILE_SIZE;
    this.scene.physics.world.setBounds(0, 0, width, height);
    this.scene.cameras.main.setBounds(0, 0, width, height).setZoom(3);
  }

  private openStation(tileX: number, tileY: number): void {
    if (this.zone !== 'village' || (tileX === BORIS.x && tileY === BORIS.y)) return;

    const station = STATIONS.find(
      ({ x, y }) => Math.max(Math.abs(x - tileX), Math.abs(y - tileY)) <= 1,
    );
    if (station) {
      eventBus.emit('ui:openPanel', { panel: 'craft', contextId: station.contextId });
    }
  }

  private clearVisuals(): void {
    this.map?.destroy();
    this.map = undefined;
    this.decor?.destroy();
    this.decor = undefined;
    this.labels.forEach((label) => label.destroy());
    this.labels = [];
  }

  private shutdown(): void {
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.resizeOverlay, this);
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
    this.clearVisuals();
    this.overlay?.destroy();
    this.overlay = undefined;
    this.collisionLayer.destroy(true);
  }
}
