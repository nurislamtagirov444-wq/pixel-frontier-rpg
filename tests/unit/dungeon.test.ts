import { RNG } from 'rot-js';
import { describe, expect, it } from 'vitest';
import {
  computeBoundaryWallTiles,
  generateDungeonFloor,
  oreForRoll,
  resolveSlimeAttack,
  resolveSlimeContact,
} from '../../src/modules/dungeon/DungeonModule';

describe('dungeon generation', () => {
  it.each([[1, 40, 26], [3, 9, 9], [8, 9, 80], [11, 80, 9], [21, 80, 80]])(
    'generates reachable and distinct points on floor %i (%i × %i)',
    (floor, width, height) => {
      const layout = generateDungeonFloor(floor, width, height);
      const { grid, entrance, stairsDown, oreVeins, slimeSpawns } = layout;
      expect([layout.floor, layout.width, layout.height]).toEqual([floor, width, height]);
      expect(grid).toHaveLength(height);
      for (const [y, row] of grid.entries()) {
        expect(row).toHaveLength(width);
        expect(row[0]).toBe(1);
        expect(row[width - 1]).toBe(1);
        if (y === 0 || y === height - 1) expect(row.every((cell) => cell === 1)).toBe(true);
      }
      expect(oreVeins.length).toBeGreaterThan(0);
      expect(slimeSpawns.length).toBeGreaterThan(0);
      const key = (x: number, y: number) => `${x},${y}`;
      const visited = new Map([[key(entrance.x, entrance.y), 0]]);
      const queue = [entrance];
      for (let index = 0; index < queue.length; index++) {
        const { x, y } = queue[index];
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (grid[ny]?.[nx] !== 0 || visited.has(key(nx, ny))) continue;
          visited.set(key(nx, ny), (visited.get(key(x, y)) ?? 0) + 1);
          queue.push({ x: nx, y: ny });
        }
      }
      const points = [entrance, stairsDown, ...oreVeins, ...slimeSpawns];
      expect(new Set(points.map(({ x, y }) => key(x, y))).size).toBe(points.length);
      for (const { x, y } of points) {
        expect(grid[y]?.[x]).toBe(0);
        expect(visited.has(key(x, y))).toBe(true);
      }
      expect(visited.get(key(stairsDown.x, stairsDown.y))).toBe(Math.max(...visited.values()));
    },
  );

  it('computes lean boundary wall colliders only adjacent to walkable floor tiles', () => {
    const layout = generateDungeonFloor(1, 20, 16);
    const boundary = computeBoundaryWallTiles(layout.grid);
    expect(boundary.length).toBeGreaterThan(0);
    const totalWalls = layout.grid.flat().filter((c) => c === 1).length;
    expect(boundary.length).toBeLessThan(totalWalls);
    for (const { x, y } of boundary) {
      expect(layout.grid[y][x]).toBe(1);
      const touchesWalkable = [
        layout.grid[y - 1]?.[x],
        layout.grid[y + 1]?.[x],
        layout.grid[y]?.[x - 1],
        layout.grid[y]?.[x + 1],
      ].some((cell) => cell === 0);
      expect(touchesWalkable).toBe(true);
    }
  });

  it('repeats the same floor and does not advance the shared RNG', () => {
    const seed = RNG.getSeed();
    const state = RNG.getState();
    const floor = generateDungeonFloor(7);
    expect([floor.width, floor.height]).toEqual([40, 26]);
    expect(generateDungeonFloor(8).grid).not.toEqual(floor.grid);
    expect(generateDungeonFloor(7)).toEqual(floor);
    expect(RNG.getSeed()).toBe(seed);
    expect(RNG.getState()).toEqual(state);
  });

  it('increases the chances of iron and gold with depth', () => {
    const count = (floor: number, ore: string) =>
      Array.from({ length: 1000 }, (_, i) => (i + 0.5) / 1000).filter(
        (roll) => oreForRoll(floor, roll) === ore,
      ).length;
    for (const ore of ['iron_ore', 'gold_ore']) {
      expect(count(8, ore)).toBeGreaterThan(count(1, ore));
      expect(count(21, ore)).toBeGreaterThan(count(8, ore));
    }
    expect(count(21, 'copper_ore')).toBeGreaterThan(0);
  });

  it('rejects invalid floor numbers, dimensions and random samples', () => {
    expect(() => generateDungeonFloor(0)).toThrow(RangeError);
    expect(() => generateDungeonFloor(Infinity)).toThrow(RangeError);
    expect(() => generateDungeonFloor(1, 8, 26)).toThrow(RangeError);
    expect(() => generateDungeonFloor(1, 40, 26.5)).toThrow(RangeError);
    expect(() => oreForRoll(1, 1)).toThrow(RangeError);
  });
});

describe('dungeon combat', () => {
  it('adds combat skill to damage and gives no reward for a nonlethal hit', () => {
    expect(resolveSlimeAttack(10, 4, 1, 'miner')).toEqual({
      damage: 7,
      remainingHp: 3,
      defeated: false,
      xp: 0,
      oreQuantity: 0,
    });
    expect(resolveSlimeAttack(10, -4, 1, 'farmer').damage).toBe(3);
  });

  it('awards XP and the miner bonus only when the slime dies', () => {
    const result = resolveSlimeAttack(2, 9, 5, 'miner');
    expect(result).toEqual({ damage: 2, remainingHp: 0, defeated: true, xp: 16, oreQuantity: 2 });
    expect(resolveSlimeAttack(2, 9, 5, 'farmer').oreQuantity).toBe(1);
    expect(resolveSlimeAttack(result.remainingHp, 9, 5, 'miner')).toEqual({
      damage: 0,
      remainingHp: 0,
      defeated: false,
      xp: 0,
      oreQuantity: 0,
    });
  });

  it('starts a one-second contact cooldown and does not take HP below zero', () => {
    expect(resolveSlimeContact(10, 1, 0)).toEqual({ damage: 4, remainingHp: 6, cooldownMs: 1000 });
    expect(resolveSlimeContact(6, 1, 1)).toEqual({ damage: 0, remainingHp: 6, cooldownMs: 1 });
    expect(resolveSlimeContact(6, 5, 0)).toEqual({ damage: 6, remainingHp: 0, cooldownMs: 1000 });
    expect(resolveSlimeContact(0, 5, 0)).toEqual({ damage: 0, remainingHp: 0, cooldownMs: 0 });
  });
});
