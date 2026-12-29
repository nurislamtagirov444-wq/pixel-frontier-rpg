import type Phaser from 'phaser';
import { Map as RotMap, RNG } from 'rot-js';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';

export type Tile = Readonly<{ x: number; y: number }>;
export type Ore = 'copper_ore' | 'iron_ore' | 'gold_ore';
export interface DungeonFloor {
  readonly floor: number;
  readonly width: number;
  readonly height: number;
  /** grid[y][x]: 0 is walkable, 1 is a wall. */
  readonly grid: readonly (readonly (0 | 1)[])[];
  readonly entrance: Tile;
  readonly stairsDown: Tile;
  readonly oreVeins: readonly (Tile & { readonly ore: Ore })[];
  readonly slimeSpawns: readonly Tile[];
}

const TILE_SIZE = 16;
const STEP_MS = 250;
const CONTACT_MS = 1000;
const oreName: Record<Ore, string> = {
  copper_ore: 'Медная руда', iron_ore: 'Железная руда', gold_ore: 'Золотая руда'
};

function depth(floor: number): number {
  if (!Number.isSafeInteger(floor) || floor < 1) throw new RangeError('Invalid dungeon floor');
  return Math.min(floor - 1, 20);
}

const key = ({ x, y }: Tile): string => `${x},${y}`;
const center = (coordinate: number): number => (coordinate + 0.5) * TILE_SIZE;
const walkable = (grid: DungeonFloor['grid'], { x, y }: Tile): boolean => grid[y]?.[x] === 0;
const neighbors = ({ x, y }: Tile): Tile[] => [
  { x, y: y - 1 }, { x: x + 1, y }, { x, y: y + 1 }, { x: x - 1, y }
];

function explore(grid: DungeonFloor['grid'], start: Tile, radius = Infinity) {
  const points = [start];
  const distances = new Map([[key(start), 0]]);
  for (let index = 0; index < points.length; index++) {
    const tile = points[index];
    const distance = distances.get(key(tile)) ?? 0;
    if (distance >= radius) continue;
    for (const next of neighbors(tile)) {
      const id = key(next);
      if (!walkable(grid, next) || distances.has(id)) continue;
      distances.set(id, distance + 1);
      points.push(next);
    }
  }
  return { points, distances };
}

export function oreForRoll(floor: number, roll: number): Ore {
  const level = depth(floor);
  if (!(roll >= 0 && roll < 1)) throw new RangeError('Invalid ore roll');
  if (roll < (2 + level) / 100) return 'gold_ore';
  if (roll < (17 + 2 * level) / 100) return 'iron_ore';
  return 'copper_ore';
}

export function generateDungeonFloor(floor: number, width = 40, height = 26): DungeonFloor {
  const level = depth(floor);
  if (![width, height].every((value) => Number.isInteger(value) && value >= 9 && value <= 80)) {
    throw new RangeError('Dungeon dimensions must be integers from 9 through 80');
  }
  const seed = RNG.getSeed();
  const state = RNG.getState();
  try {
    RNG.setSeed((Math.imul(floor ^ Math.floor(floor / 0x100000000), 0x9e3779b1) ^ (width << 8) ^ height) >>> 0 || 1);
    const grid = Array.from({ length: height }, () => Array<0 | 1>(width).fill(1));
    new RotMap.Digger(width, height, {
      roomWidth: [3, Math.min(8, Math.floor(width / 2))],
      roomHeight: [3, Math.min(6, Math.floor(height / 2))],
      corridorLength: [2, 6], dugPercentage: 0.32,
      // Bounded grids use a dig target rather than a clock for reproducibility.
      timeLimit: Infinity
    }).create((x, y, value) => { grid[y][x] = value === 1 ? 1 : 0; });
    const entrance = { x: Math.floor(width / 2), y: Math.floor(height / 2) };
    const { points } = explore(grid, entrance);
    const stairsDown = points[points.length - 1];
    const candidates = RNG.shuffle(points.slice(1, -1));
    const count = Math.min(3 + level, 12, Math.floor(candidates.length / 3));
    const slimeSpawns = candidates.slice(0, count);
    const oreVeins = candidates.slice(count, count + Math.min(5 + level, 18)).map((tile) => ({
      ...tile, ore: oreForRoll(floor, RNG.getUniform())
    }));
    return { floor, width, height, grid, entrance, stairsDown, oreVeins, slimeSpawns };
  } finally {
    RNG.setSeed(seed).setState(state);
  }
}

const nonnegative = (value: number): number => Number.isFinite(value) ? Math.max(0, value) : 0;
const oreQuantity = (classId: string): number => classId === 'miner' ? 2 : 1;

export function resolveSlimeAttack(slimeHp: number, combat: number, floor: number, classId: string) {
  const level = depth(floor);
  const hp = nonnegative(slimeHp);
  const damage = Math.min(hp, 3 + Math.floor(nonnegative(combat)));
  const remainingHp = hp - damage;
  const defeated = hp > 0 && remainingHp === 0;
  return { damage, remainingHp, defeated, xp: defeated ? 8 + 2 * level : 0, oreQuantity: defeated ? oreQuantity(classId) : 0 };
}

export function resolveSlimeContact(playerHp: number, floor: number, cooldownMs: number) {
  const level = depth(floor);
  const hp = nonnegative(playerHp);
  const cooldown = Number.isFinite(cooldownMs) ? Math.max(0, cooldownMs) : CONTACT_MS;
  const damage = cooldown > 0 ? 0 : Math.min(hp, 4 + level);
  return { damage, remainingHp: hp - damage, cooldownMs: damage > 0 ? CONTACT_MS : cooldown };
}

type Slime = { tile: Tile; hp: number; ore: Ore; sprite: Phaser.GameObjects.Image };

/** The host owns player movement, collisions and stairs transitions; getLayout supplies the tiles. */
export class DungeonModule {
  private layout?: DungeonFloor;
  private layer?: Phaser.GameObjects.Layer;
  private playerTile?: Tile;
  private readonly slimes = new Map<string, Slime>();
  private readonly veins = new Map<string, { ore: Ore; sprite: Phaser.GameObjects.Image }>();
  private stepMs = 0;
  private cooldownMs = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  enter(floor = 1): void {
    const layout = generateDungeonFloor(floor);
    this.exit();
    this.layout = layout;
    const layer = this.scene.add.layer();
    this.layer = layer;
    this.scene.events.once('shutdown', this.exit, this);
    const walls = this.scene.add.graphics().fillStyle(0x23202e);
    layer.add(walls);
    for (const [y, row] of layout.grid.entries()) {
      for (const [x, cell] of row.entries()) {
        if (cell === 1) walls.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        else layer.add(this.scene.add.image(center(x), center(y), 'tileset', 6));
      }
    }
    const stairs = this.scene.add.graphics().fillStyle(0xc7bdff);
    for (let step = 0; step < 3; step++) {
      stairs.fillRect(layout.stairsDown.x * TILE_SIZE + 3 + step,
        layout.stairsDown.y * TILE_SIZE + 4 + 3 * step, 10 - 2 * step, 2);
    }
    layer.add(stairs);
    for (const { x, y, ore } of layout.oreVeins) {
      const sprite = this.scene.add.image(center(x), center(y), 'tileset', ore === 'copper_ore' ? 10 : 19);
      if (ore === 'gold_ore') sprite.setTint(0xffcc55);
      layer.add(sprite);
      this.veins.set(key({ x, y }), { ore, sprite });
    }
    const loot = RNG.clone().setSeed((Math.imul(floor, 7919) >>> 0) || 1);
    for (const tile of layout.slimeSpawns) {
      const sprite = this.scene.add.image(center(tile.x), center(tile.y), 'characters', 5);
      layer.add(sprite);
      this.slimes.set(key(tile), { tile, hp: 6 + 2 * depth(floor), ore: oreForRoll(floor, loot.getUniform()), sprite });
    }
    this.playerTile = layout.entrance;
    eventBus.emit('toast:show', { text: `Подземелье: этаж ${floor}` });
  }

  exit(): void {
    this.scene.events.off('shutdown', this.exit, this);
    this.layer?.destroy();
    this.layer = undefined;
    this.layout = undefined;
    this.playerTile = undefined;
    this.slimes.clear();
    this.veins.clear();
    this.stepMs = 0;
    this.cooldownMs = 0;
  }

  isActive(): boolean { return this.layout !== undefined; }
  getFloor(): number { return this.layout?.floor ?? 0; }
  getLayout(): DungeonFloor | undefined { return this.layout; }

  attackAt(tileX: number, tileY: number): boolean {
    const tile = { x: tileX, y: tileY };
    const player = gameStore.get().player;
    const from = this.playerTile;
    if (!this.layout || !from || player.hp <= 0 || !walkable(this.layout.grid, tile)
      || Math.abs(from.x - tileX) + Math.abs(from.y - tileY) > 1) return false;
    const id = key(tile);
    const slime = this.slimes.get(id);
    if (slime) {
      const hit = resolveSlimeAttack(slime.hp, player.skills.combat, this.layout.floor, player.classId);
      slime.hp = hit.remainingHp;
      if (hit.defeated) {
        this.slimes.delete(id);
        slime.sprite.destroy();
        gameStore.addItem(slime.ore, hit.oreQuantity);
        gameStore.update((state) => { state.player.xp += hit.xp; });
        eventBus.emit('toast:show', { text: `Слайм побеждён: +${hit.xp} XP, ${oreName[slime.ore]} ×${hit.oreQuantity}` });
      }
      return true;
    }
    const vein = this.veins.get(id);
    if (!vein) return false;
    this.veins.delete(id);
    vein.sprite.destroy();
    const quantity = oreQuantity(player.classId);
    gameStore.addItem(vein.ore, quantity);
    eventBus.emit('toast:show', { text: `${oreName[vein.ore]} ×${quantity}` });
    return true;
  }

  /** Delta is in milliseconds; player coordinates are world pixels. */
  update(delta: number, playerX: number, playerY: number): void {
    if (!this.layout || !Number.isFinite(delta) || delta < 0) return;
    const tile = { x: Math.floor(playerX / TILE_SIZE), y: Math.floor(playerY / TILE_SIZE) };
    this.playerTile = walkable(this.layout.grid, tile) ? tile : undefined;
    this.cooldownMs = Math.max(0, this.cooldownMs - delta);
    this.stepMs += delta;
    const move = this.stepMs >= STEP_MS;
    if (move) this.stepMs %= STEP_MS;
    const player = gameStore.get().player;
    if (!this.playerTile || player.hp <= 0) return;
    if (move) {
      const { distances } = explore(this.layout.grid, tile, 5);
      for (const slime of [...this.slimes.values()]) {
        const id = key(slime.tile);
        const distance = distances.get(id);
        if (distance === undefined || distance === 0) continue;
        const next = neighbors(slime.tile).find((point) =>
          !this.slimes.has(key(point)) && (distances.get(key(point)) ?? Infinity) < distance);
        if (!next) continue;
        this.slimes.delete(id);
        slime.tile = next;
        this.slimes.set(key(next), slime);
        slime.sprite.setPosition(center(next.x), center(next.y));
      }
    }
    if (!this.slimes.has(key(tile))) return;
    const hit = resolveSlimeContact(player.hp, this.layout.floor, this.cooldownMs);
    if (hit.damage === 0) return;
    this.cooldownMs = hit.cooldownMs;
    gameStore.update((state) => { state.player.hp = hit.remainingHp; });
    eventBus.emit('toast:show', { text: `Удар слайма: −${hit.damage} HP`, color: '#ff8d8d' });
  }
}
