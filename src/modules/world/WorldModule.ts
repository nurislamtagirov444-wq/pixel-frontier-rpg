// src/modules/world/WorldModule.ts
// Рабочий №1: Мир, тайловая карта, коллизии, станции крафта, подписи зон и цикл освещения.
// Интегрировано Координатором: добавлено обновление размера оверлея освещения при resize окна.

import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';

export const TILE_SIZE = 16;
export const MAP_WIDTH = 30;
export const MAP_HEIGHT = 20;

/** Прямоугольник в тайлах, границы включительно: [x1, y1, x2, y2]. */
type Rect = readonly [number, number, number, number];

const TILESET = 'tileset';
const DEPTH = { ground: 0, solid: 3, label: 40, light: 50 } as const;

const F = {
  grass: 0,
  flower: 1,
  path: 2,
  water: 3,
  stone: 6,
  wall: 7,
  roof: 8,
  tree: 9,
  fence: 15,
  workbench: 16,
  furnace: 17,
  counter: 18,
} as const;

const GARDEN: Rect = [4, 11, 11, 16];
const QUARRY: Rect = [19, 3, 26, 8];
const POND: Rect = [22, 13, 26, 16];
const BORIS: Rect = [17, 6, 17, 6];

const PATHS: readonly Rect[] = [
  [3, 9, 26, 9],
  [14, 6, 14, 16],
  [7, 10, 8, 10],
];

const SOLIDS: ReadonlyArray<{ frame: number; rects: readonly Rect[] }> = [
  {
    frame: F.tree,
    rects: [
      [0, 0, MAP_WIDTH - 1, 0],
      [0, MAP_HEIGHT - 1, MAP_WIDTH - 1, MAP_HEIGHT - 1],
      [0, 1, 0, MAP_HEIGHT - 2],
      [MAP_WIDTH - 1, 1, MAP_WIDTH - 1, MAP_HEIGHT - 2],
    ],
  },
  {
    frame: F.fence,
    rects: [
      [3, 10, 3, 17],
      [12, 11, 12, 17], // (12,10) свободен: спавн игрока
      [4, 17, 11, 17],
      [4, 10, 6, 10],
      [9, 10, 11, 10],
    ],
  },
  { frame: F.roof, rects: [[11, 3, 13, 4], [16, 3, 18, 4]] },
  {
    frame: F.wall,
    rects: [[11, 5, 11, 5], [13, 5, 13, 5], [16, 5, 16, 5], [18, 5, 18, 5]],
  },
  { frame: F.counter, rects: [[12, 5, 12, 5], [17, 5, 17, 5]] },
  { frame: F.water, rects: [POND] },
];

const STATIONS = [
  { x: 15, y: 7, frame: F.workbench, contextId: 'workbench' },
  { x: 18, y: 7, frame: F.furnace, contextId: 'furnace' },
] as const;

/** Координаты центра подписи в тайлах. */
const LABELS = [
  { text: 'САД', x: 5.5, y: 10.5 },
  { text: 'ЛАВКА', x: 12.5, y: 4 },
  { text: 'КУЗНИЦА', x: 17.5, y: 4 },
  { text: 'ШАХТА', x: 23, y: 2.5 },
] as const;

function inRect(x: number, y: number, [x1, y1, x2, y2]: Rect): boolean {
  return x >= x1 && x <= x2 && y >= y1 && y <= y2;
}

function groundFrame(x: number, y: number): number {
  if (inRect(x, y, QUARRY)) return F.stone;
  if (PATHS.some((rect) => inRect(x, y, rect))) return F.path;
  if (inRect(x, y, GARDEN)) return F.grass;
  return (x * 7 + y * 13) % 11 === 0 ? F.flower : F.grass;
}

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
  private map?: Phaser.Tilemaps.Tilemap;
  private overlay?: Phaser.GameObjects.Rectangle;
  private labels: Phaser.GameObjects.Text[] = [];
  private unsubscribers: Array<() => void> = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    this.createGround();
    this.createSolids();
    this.createLabels();
    this.createLighting();
    this.setupBounds();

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

  private createGround(): void {
    const data = Array.from({ length: MAP_HEIGHT }, (_row, y) =>
      Array.from({ length: MAP_WIDTH }, (_cell, x) => groundFrame(x, y)),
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

  private createSolids(): void {
    this.collisionLayer = this.scene.physics.add.staticGroup();

    for (const { frame, rects } of SOLIDS) {
      for (const [x1, y1, x2, y2] of rects) {
        for (let y = y1; y <= y2; y += 1) {
          for (let x = x1; x <= x2; x += 1) {
            this.addSolid(x, y, frame);
          }
        }
      }
    }
    for (const { x, y, frame } of STATIONS) {
      this.addSolid(x, y, frame);
    }
  }

  private addSolid(x: number, y: number, frame: number): void {
    const solid = this.collisionLayer.create(
      (x + 0.5) * TILE_SIZE,
      (y + 0.5) * TILE_SIZE,
      TILESET,
      frame,
    ) as Phaser.Physics.Arcade.Sprite;
    solid.setDepth(DEPTH.solid);
  }

  private createLabels(): void {
    this.labels = LABELS.map(({ text, x, y }) =>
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
    if (inRect(tileX, tileY, BORIS) || inRect(tileX, tileY, QUARRY)) return;

    const station = STATIONS.find(
      ({ x, y }) => Math.max(Math.abs(x - tileX), Math.abs(y - tileY)) <= 1,
    );
    if (station) {
      eventBus.emit('ui:openPanel', { panel: 'craft', contextId: station.contextId });
    }
  }

  private shutdown(): void {
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.resizeOverlay, this);
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
    this.labels.forEach((label) => label.destroy());
    this.labels = [];
    this.overlay?.destroy();
    this.overlay = undefined;
    this.collisionLayer.destroy(true);
    this.map?.destroy();
    this.map = undefined;
  }
}
