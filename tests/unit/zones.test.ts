import { describe, expect, it } from 'vitest';
import {
  DRILL_ZONE,
  LAWN,
  MAP_HEIGHT,
  MAP_WIDTH,
  POND,
  getPortal,
  getZoneLayout,
  groundAt,
  inRect,
  isSolidTile,
  isWaterTile,
} from '../../src/modules/world/ZoneManager';
import type { Rect, ZoneId } from '../../src/modules/world/ZoneManager';

const tiles = ([x1, y1, x2, y2]: Rect): Array<[number, number]> => {
  const result: Array<[number, number]> = [];
  for (let y = y1; y <= y2; y += 1) {
    for (let x = x1; x <= x2; x += 1) result.push([x, y]);
  }
  return result;
};
const MAP: Rect = [0, 0, MAP_WIDTH - 1, MAP_HEIGHT - 1];

describe('порталы', () => {
  it('стоят на своих местах', () => {
    expect(getPortal('village', 28, 9)?.type).toBe('to_quarry');
    expect(getPortal('quarry', 1, 9)?.type).toBe('to_village');
    expect(getPortal('quarry', 15, 3)?.type).toBe('to_dungeon');
    expect(getPortal('village', 15, 3)).toBeNull();
    expect(getPortal('dungeon', 1, 9)).toBeNull();
  });

  it('проходимы, а точки появления свободны и не на порталах', () => {
    for (const zone of ['village', 'quarry'] as ZoneId[]) {
      for (const portal of getZoneLayout(zone)?.portals ?? []) {
        expect(isSolidTile(zone, portal.x, portal.y)).toBe(false);
        if (!portal.spawn) continue;
        const { x, y } = portal.spawn;
        expect(isSolidTile(portal.to, x, y)).toBe(false);
        expect(getPortal(portal.to, x, y)).toBeNull();
      }
    }
  });
});

describe('вода', () => {
  it('есть только в пруду деревни', () => {
    for (const [x, y] of tiles(MAP)) {
      expect(isWaterTile('village', x, y)).toBe(inRect(x, y, POND));
      expect(isWaterTile('quarry', x, y)).toBe(false);
      expect(isWaterTile('dungeon', x, y)).toBe(false);
    }
  });

  it('причал не в воде и проходим', () => {
    for (const y of [14, 15]) {
      expect(isWaterTile('village', 21, y)).toBe(false);
      expect(isSolidTile('village', 21, y)).toBe(false);
    }
  });
});

describe('карьер', () => {
  it('убран из деревни', () => {
    for (const [x, y] of tiles(LAWN)) expect(groundAt('village', x, y)).not.toBe('stone');
    const labels = getZoneLayout('village')?.labels.map((label) => label.text);
    expect(labels).not.toContain('ШАХТА');
  });

  it('имеет свободную буровую площадку с каменным полом', () => {
    for (const [x, y] of tiles(DRILL_ZONE)) {
      expect(isSolidTile('quarry', x, y)).toBe(false);
      expect(['stone', 'path']).toContain(groundAt('quarry', x, y));
    }
  });

  it('у данжа нет поверхности', () => {
    expect(getZoneLayout('dungeon')).toBeNull();
    expect(groundAt('dungeon', 5, 5)).toBeNull();
  });
});
