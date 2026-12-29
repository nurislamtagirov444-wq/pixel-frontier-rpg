// src/modules/world/ZoneManager.ts
// Данные зон без зависимости от Phaser: раскладки, порталы, вода.

export type ZoneId = 'village' | 'quarry' | 'dungeon';
export type PortalType = 'to_quarry' | 'to_village' | 'to_dungeon';
export type SolidKind = 'tree' | 'fence' | 'roof' | 'wall' | 'counter' | 'water' | 'rock';
export type GroundKind = 'grass' | 'flower' | 'path' | 'stone';

/** Прямоугольник в тайлах, границы включительно: [x1, y1, x2, y2]. */
export type Rect = readonly [number, number, number, number];

export interface Portal {
  type: PortalType;
  to: ZoneId;
  x: number;
  y: number;
  /** Где появляется игрок в целевой зоне (в данже это решает DungeonModule). */
  spawn?: { x: number; y: number };
}

export interface ZoneLayout {
  paths: readonly Rect[];
  solids: ReadonlyArray<{ kind: SolidKind; rects: readonly Rect[] }>;
  pier: readonly Rect[];
  cave?: { x: number; y: number };
  labels: ReadonlyArray<{ text: string; x: number; y: number }>;
  portals: readonly Portal[];
}

export const MAP_WIDTH = 30;
export const MAP_HEIGHT = 20;

export const GARDEN: Rect = [4, 11, 11, 16];
export const LAWN: Rect = [19, 3, 26, 8];
export const POND: Rect = [22, 13, 26, 16];
export const DRILL_ZONE: Rect = [8, 5, 22, 14];

const BORDER: readonly Rect[] = [
  [0, 0, MAP_WIDTH - 1, 0],
  [0, MAP_HEIGHT - 1, MAP_WIDTH - 1, MAP_HEIGHT - 1],
  [0, 1, 0, MAP_HEIGHT - 2],
  [MAP_WIDTH - 1, 1, MAP_WIDTH - 1, MAP_HEIGHT - 2],
];

const VILLAGE: ZoneLayout = {
  paths: [
    [3, 9, 28, 9],
    [26, 8, 28, 8],
    [14, 6, 14, 16],
    [7, 10, 8, 10],
    [23, 6, 23, 8],
  ],
  solids: [
    {
      kind: 'tree',
      rects: [
        ...BORDER,
        [20, 4, 20, 4],
        [23, 3, 23, 3],
        [26, 4, 26, 4],
        [21, 7, 21, 7],
        [25, 7, 25, 7],
      ],
    },
    {
      kind: 'fence',
      rects: [
        [3, 10, 3, 17],
        [12, 11, 12, 17], // (12,10) свободен: спавн игрока
        [4, 17, 11, 17],
        [4, 10, 6, 10],
        [9, 10, 11, 10],
        [28, 7, 28, 7], // столбы восточных ворот (проём 2 тайла y=8..9)
        [28, 10, 28, 10],
      ],
    },
    { kind: 'roof', rects: [[11, 3, 13, 4], [16, 3, 18, 4]] },
    { kind: 'wall', rects: [[11, 5, 11, 5], [13, 5, 13, 5], [16, 5, 16, 5], [18, 5, 18, 5]] },
    { kind: 'counter', rects: [[12, 5, 12, 5], [17, 5, 17, 5]] },
    { kind: 'water', rects: [POND] },
  ],
  pier: [[21, 14, 21, 15]],
  labels: [
    { text: 'САД', x: 5.5, y: 10.5 },
    { text: 'ЛАВКА', x: 12.5, y: 4 },
    { text: 'КУЗНИЦА', x: 17.5, y: 4 },
    { text: 'В КАРЬЕР ->', x: 26.5, y: 7.4 },
  ],
  portals: [
    { type: 'to_quarry', to: 'quarry', x: 28, y: 8, spawn: { x: 2, y: 8 } },
    { type: 'to_quarry', to: 'quarry', x: 28, y: 9, spawn: { x: 2, y: 9 } },
  ],
};

const QUARRY: ZoneLayout = {
  paths: [
    [1, 9, 15, 9],
    [1, 8, 3, 8],
    [15, 3, 15, 8],
  ],
  solids: [
    {
      kind: 'rock',
      rects: [
        ...BORDER,
        [1, 1, 4, 2],
        [26, 1, 28, 2],
        [1, 16, 3, 18],
        [26, 16, 28, 18],
        [14, 2, 16, 2], // скала вокруг входа в пещеру
        [14, 3, 14, 3],
        [16, 3, 16, 3],
        [1, 7, 1, 7], // западные ворота (проём 2 тайла y=8..9)
        [1, 10, 1, 10],
      ],
    },
  ],
  pier: [],
  cave: { x: 15, y: 3 },
  labels: [
    { text: '<- В ДЕРЕВНЮ', x: 3.5, y: 7.4 },
    { text: 'ШАХТА (E)', x: 15.5, y: 1.8 },
  ],
  portals: [
    { type: 'to_village', to: 'village', x: 1, y: 8, spawn: { x: 27, y: 8 } },
    { type: 'to_village', to: 'village', x: 1, y: 9, spawn: { x: 27, y: 9 } },
    { type: 'to_dungeon', to: 'dungeon', x: 15, y: 3 },
  ],
};

export function inRect(x: number, y: number, [x1, y1, x2, y2]: Rect): boolean {
  return x >= x1 && x <= x2 && y >= y1 && y <= y2;
}

/** null — у зоны нет поверхности (данж рисует DungeonModule). */
export function getZoneLayout(zone: ZoneId): ZoneLayout | null {
  if (zone === 'village') return VILLAGE;
  if (zone === 'quarry') return QUARRY;
  return null;
}

export function getPortal(zone: ZoneId, x: number, y: number): Portal | null {
  return getZoneLayout(zone)?.portals.find((p) => p.x === x && p.y === y) ?? null;
}

export function isWaterTile(zone: ZoneId, x: number, y: number): boolean {
  return (
    getZoneLayout(zone)?.solids.some(
      ({ kind, rects }) => kind === 'water' && rects.some((rect) => inRect(x, y, rect)),
    ) ?? false
  );
}

export function isSolidTile(zone: ZoneId, x: number, y: number): boolean {
  return (
    getZoneLayout(zone)?.solids.some(({ rects }) => rects.some((r) => inRect(x, y, r))) ??
    false
  );
}

export function groundAt(zone: ZoneId, x: number, y: number): GroundKind | null {
  const layout = getZoneLayout(zone);
  if (!layout) return null;
  if (layout.paths.some((rect) => inRect(x, y, rect))) return 'path';
  if (zone === 'quarry') return 'stone';
  if (inRect(x, y, GARDEN)) return 'grass';
  if (inRect(x, y, LAWN) && (x + y) % 4 === 0) return 'flower';
  return (x * 7 + y * 13) % 11 === 0 ? 'flower' : 'grass';
}
