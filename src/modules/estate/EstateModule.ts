// src/modules/estate/EstateModule.ts
// Рабочий №3: Сад и Майнинг-ферма.
// Интегрировано Координатором:
//  - восстановлены последние ~30 строк (grantXp и showToast) со скриншота;
//  - добавлено обязательное поле tilled: true при вскопке грядки (FarmPlotState);
//  - формат события 'toast:show' приведён к контракту { text, color };
//  - формула xpToNext согласована с EconomyModule (рост x1.5).

import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS } from '../../shared/itemDatabase';
import { TILE_SIZE } from '../world/WorldModule';
import { DRILL_ZONE, type ZoneId } from '../world/ZoneManager';

type GameState = ReturnType<typeof gameStore.get>;
type FarmPlotState = GameState['farmPlots'][number];
type MiningRigState = GameState['miningRigs'][number];
type ItemId = Parameters<typeof gameStore.addItem>[0];
type SkillKey = 'farming' | 'mining';
type SkillLevels = Record<SkillKey, number>;
type ToastType = 'success' | 'error' | 'info';

interface TilePoint {
  x: number;
  y: number;
}

interface TileZone {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface OreVeinConfig {
  tileX: number;
  tileY: number;
  itemId: ItemId;
  frame: number;
}

interface OreVein extends OreVeinConfig {
  hitsLeft: number;
  sprite: Phaser.GameObjects.Image | null;
}

const TILESET_KEY = 'tileset';

const FRAME = {
  soilTilled: 4,
  soilWatered: 5,
  oreCopper: 10,
  miningRig: 11,
  cropSprout: 12,
  cropTurnipReady: 13,
  cropBerryReady: 14,
  oreIron: 19,
} as const;

const DEPTH = {
  soil: 2,
  object: 3,
  label: 4,
} as const;

const ENERGY_COST = {
  till: 4,
  plant: 3,
  water: 2,
  mine: 8,
} as const;

const GARDEN_ZONE: TileZone = { minX: 4, maxX: 11, minY: 11, maxY: 16 };
const QUARRY_ZONE: TileZone = {
  minX: DRILL_ZONE[0],
  minY: DRILL_ZONE[1],
  maxX: DRILL_ZONE[2],
  maxY: DRILL_ZONE[3],
};

const HARVEST_XP = 15;
const MINING_XP = 12;
const SKILL_BONUS_LEVEL = 3;
const LEVEL_XP_GROWTH = 1.5;

const VEIN_MAX_HITS = 3;
const DEPLETED_VEIN_ALPHA = 0.4;

const RIG_KIT_ID = 'mining_rig_kit';
const RIG_START_TIER = 1;
const RIG_START_CAPACITY = 12;
const RIG_ORE_PER_TIER = 2;
const IRON_RIG_MIN_X = 16;

const TOAST_COLORS: Record<ToastType, string> = {
  success: '#4ade80',
  error: '#f87171',
  info: '#facc15',
};

const ORE_VEINS: readonly OreVeinConfig[] = [
  { tileX: 10, tileY: 6, itemId: 'copper_ore', frame: FRAME.oreCopper },
  { tileX: 11, tileY: 12, itemId: 'copper_ore', frame: FRAME.oreCopper },
  { tileX: 20, tileY: 6, itemId: 'iron_ore', frame: FRAME.oreIron },
  { tileX: 19, tileY: 12, itemId: 'iron_ore', frame: FRAME.oreIron },
];

function isInZone(x: number, y: number, zone: TileZone): boolean {
  return x >= zone.minX && x <= zone.maxX && y >= zone.minY && y <= zone.maxY;
}

function tileCenter(tile: number): number {
  return tile * TILE_SIZE + TILE_SIZE / 2;
}

/** Операция инвентаря считается неудачной, только если хранилище явно вернуло false. */
function isSuccess(result: unknown): boolean {
  return result !== false;
}

function getItemName(itemId: ItemId): string {
  return ITEMS[itemId]?.name ?? String(itemId);
}

function getSkills(state: GameState): SkillLevels | undefined {
  const view = state as unknown as {
    skills?: SkillLevels;
    player?: { skills?: SkillLevels };
  };
  return view.player?.skills ?? view.skills;
}

function getSkillLevel(state: GameState, skill: SkillKey): number {
  return getSkills(state)?.[skill] ?? 0;
}

function parseInteractArgs(args: unknown[]): TilePoint | null {
  const [first, second] = args;

  if (typeof first === 'number' && typeof second === 'number') {
    return { x: first, y: second };
  }

  if (typeof first === 'object' && first !== null) {
    const payload = first as { tileX?: unknown; tileY?: unknown };
    if (typeof payload.tileX === 'number' && typeof payload.tileY === 'number') {
      return { x: payload.tileX, y: payload.tileY };
    }
  }

  return null;
}

export class EstateModule {
  private readonly scene: Phaser.Scene;

  private readonly veins: OreVein[] = ORE_VEINS.map((config) => ({
    ...config,
    hitsLeft: VEIN_MAX_HITS,
    sprite: null,
  }));

  private plotObjects: Phaser.GameObjects.Image[] = [];
  private rigObjects: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [];
  private unsubscribers: Array<() => void> = [];

  private plotsSignature: string | null = null;
  private rigsSignature: string | null = null;
  private active = false;
  private zone: ZoneId = 'village';

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    // Защита от двойной подписки при повторном вызове create().
    this.shutdown();
    this.active = true;

    this.trackSubscription(eventBus.on('player:interact', this.onInteract));
    this.trackSubscription(eventBus.on('time:newDay', this.onNewDay));
    this.trackSubscription(eventBus.on('state:changed', this.onStateChanged));

    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);

    this.redrawAll();
  }

  /** Грядки живут только в деревне, жилы и буры — только в карьере. */
  setZone(zone: ZoneId): void {
    if (zone === this.zone) {
      return;
    }
    this.zone = zone;
    if (this.active) {
      this.redrawAll();
    }
  }

  // ---------------------------------------------------------------------------
  // События
  // ---------------------------------------------------------------------------

  private readonly onInteract = (...args: unknown[]): void => {
    if (!this.active) {
      return;
    }

    const point = parseInteractArgs(args);
    if (!point) {
      return;
    }

    if (this.zone === 'village' && isInZone(point.x, point.y, GARDEN_ZONE)) {
      this.interactGarden(point.x, point.y);
    } else if (this.zone === 'quarry') {
      this.interactQuarry(point.x, point.y);
    }
  };

  private readonly onNewDay = (..._args: unknown[]): void => {
    if (!this.active) {
      return;
    }

    gameStore.update((state) => {
      for (const plot of state.farmPlots) {
        if (plot.seedId !== null && plot.watered && !plot.ready) {
          const growDays = ITEMS[plot.seedId]?.growDays ?? 1;
          plot.daysGrown += 1;
          if (plot.daysGrown >= growDays) {
            plot.ready = true;
          }
        }
        plot.watered = false;
      }

      for (const rig of state.miningRigs) {
        rig.storedAmount = Math.min(
          rig.capacity,
          rig.storedAmount + rig.tier * RIG_ORE_PER_TIER,
        );
      }
    });

    for (const vein of this.veins) {
      vein.hitsLeft = VEIN_MAX_HITS;
    }

    this.redrawAll();
  };

  private readonly onStateChanged = (..._args: unknown[]): void => {
    if (this.active) {
      this.refresh();
    }
  };

  // ---------------------------------------------------------------------------
  // Сад
  // ---------------------------------------------------------------------------

  private interactGarden(tileX: number, tileY: number): void {
    const plot = this.findPlot(gameStore.get(), tileX, tileY);

    if (!plot) {
      this.tillPlot(tileX, tileY);
    } else if (plot.ready) {
      this.harvestPlot(plot);
    } else if (plot.seedId === null) {
      this.plantSeed(plot);
    } else if (!plot.watered) {
      this.waterPlot(plot);
    } else {
      this.showToast('Грядка уже полита. Загляните завтра!', 'info');
    }
  }

  private tillPlot(tileX: number, tileY: number): void {
    if (!this.hasEnergy(ENERGY_COST.till)) {
      return;
    }

    const newPlot: FarmPlotState = {
      id: `plot_${tileX}_${tileY}`,
      tileX,
      tileY,
      tilled: true,
      seedId: null,
      daysGrown: 0,
      ready: false,
      watered: false,
    };

    gameStore.update((state) => {
      this.spendEnergy(state, ENERGY_COST.till);
      state.farmPlots.push(newPlot);
    });

    this.refresh();
    this.showToast(`Грядка вскопана (-${ENERGY_COST.till} энергии)`, 'success');
  }

  private plantSeed(plot: FarmPlotState): void {
    const { tileX, tileY } = plot;
    const state = gameStore.get();
    const slot = state.inventory[state.selectedSlot];

    if (!slot || ITEMS[slot.itemId]?.category !== 'seed') {
      this.showToast('Выберите семена на панели снизу!', 'info');
      return;
    }

    if (!this.hasEnergy(ENERGY_COST.plant)) {
      return;
    }

    // Запоминаем id до removeItem: слот может опустеть.
    const seedId = slot.itemId;
    if (!isSuccess(gameStore.removeItem(seedId, 1))) {
      this.showToast('Не удалось взять семена из инвентаря', 'error');
      return;
    }

    gameStore.update((draft) => {
      const target = this.findPlot(draft, tileX, tileY);
      if (!target) {
        return;
      }
      this.spendEnergy(draft, ENERGY_COST.plant);
      target.seedId = seedId;
      target.daysGrown = 0;
      target.ready = false;
    });

    this.refresh();
    this.showToast(
      `Посажено: ${getItemName(seedId)} (-${ENERGY_COST.plant} энергии)`,
      'success',
    );
  }

  private waterPlot(plot: FarmPlotState): void {
    const { tileX, tileY } = plot;

    if (!this.hasEnergy(ENERGY_COST.water)) {
      return;
    }

    gameStore.update((state) => {
      const target = this.findPlot(state, tileX, tileY);
      if (!target) {
        return;
      }
      this.spendEnergy(state, ENERGY_COST.water);
      target.watered = true;
    });

    this.refresh();
    this.showToast(`Грядка полита (-${ENERGY_COST.water} энергии)`, 'success');
  }

  private harvestPlot(plot: FarmPlotState): void {
    const { tileX, tileY, seedId } = plot;
    const harvestItemId = seedId === null ? undefined : ITEMS[seedId]?.harvestItemId;

    if (!harvestItemId) {
      this.showToast('Для этой культуры не задан урожай', 'error');
      return;
    }

    const bonus =
      getSkillLevel(gameStore.get(), 'farming') >= SKILL_BONUS_LEVEL ? 1 : 0;
    const quantity = 1 + bonus;

    // Грядка сбрасывается только после успешной выдачи, чтобы урожай не пропал.
    if (!isSuccess(gameStore.addItem(harvestItemId, quantity))) {
      this.showToast('Инвентарь полон!', 'error');
      return;
    }

    gameStore.update((state) => {
      const target = this.findPlot(state, tileX, tileY);
      if (!target) {
        return;
      }
      target.seedId = null;
      target.daysGrown = 0;
      target.ready = false;
      target.watered = false;
    });

    const leveledUp = this.grantXp(HARVEST_XP, 'farming');

    this.refresh();
    this.showToast(
      `Урожай: ${getItemName(harvestItemId)} ×${quantity} (+${HARVEST_XP} XP)`,
      'success',
    );
    if (leveledUp) {
      this.showToast('Новый уровень! Навык фермерства повышен', 'success');
    }
  }

  // ---------------------------------------------------------------------------
  // Карьер
  // ---------------------------------------------------------------------------

  private interactQuarry(tileX: number, tileY: number): void {
    // Бур проверяется первым и вне буровой зоны: в старых сохранениях
    // буры стоят по прежним координатам и должны оставаться доступными.
    const state = gameStore.get();
    const rig = this.findRig(state, tileX, tileY);
    if (rig) {
      this.collectFromRig(rig);
      return;
    }

    const vein = this.veins.find(
      (candidate) => candidate.tileX === tileX && candidate.tileY === tileY,
    );
    if (vein) {
      this.mineVein(vein);
      return;
    }

    const slot = state.inventory[state.selectedSlot];
    if (slot && slot.itemId === RIG_KIT_ID && isInZone(tileX, tileY, QUARRY_ZONE)) {
      this.placeRig(tileX, tileY);
    }
  }

  private mineVein(vein: OreVein): void {
    if (vein.hitsLeft <= 0) {
      this.showToast('Жила истощена. Восстановится завтра', 'info');
      return;
    }

    if (!this.hasEnergy(ENERGY_COST.mine)) {
      return;
    }

    const state = gameStore.get();
    const hasBonus =
      state.player.classId === 'miner' ||
      getSkillLevel(state, 'mining') >= SKILL_BONUS_LEVEL;
    const quantity = hasBonus ? 2 : 1;

    if (!isSuccess(gameStore.addItem(vein.itemId, quantity))) {
      this.showToast('Инвентарь полон!', 'error');
      return;
    }

    vein.hitsLeft -= 1;

    gameStore.update((draft) => {
      this.spendEnergy(draft, ENERGY_COST.mine);
    });

    const leveledUp = this.grantXp(MINING_XP, 'mining');

    this.updateVeinAlpha(vein);
    this.shakeVein(vein);

    this.showToast(
      `Добыто: ${getItemName(vein.itemId)} ×${quantity} (+${MINING_XP} XP). ` +
        `Прочность: ${vein.hitsLeft}/${VEIN_MAX_HITS}`,
      'success',
    );
    if (leveledUp) {
      this.showToast('Новый уровень! Навык добычи повышен', 'success');
    }
  }

  private collectFromRig(rig: MiningRigState): void {
    const { tileX, tileY, oreType } = rig;
    const amount = rig.storedAmount;

    if (amount <= 0) {
      this.showToast('Авто-бур пока пуст. Загляните завтра', 'info');
      return;
    }

    if (!isSuccess(gameStore.addItem(oreType, amount))) {
      this.showToast('Инвентарь полон!', 'error');
      return;
    }

    gameStore.update((state) => {
      const target = this.findRig(state, tileX, tileY);
      if (target) {
        target.storedAmount = 0;
      }
    });

    this.refresh();
    this.showToast(`Собрано из бура: ${getItemName(oreType)} ×${amount}`, 'success');
  }

  private placeRig(tileX: number, tileY: number): void {
    if (!isSuccess(gameStore.removeItem(RIG_KIT_ID, 1))) {
      this.showToast('Не удалось взять набор авто-бура из инвентаря', 'error');
      return;
    }

    const oreType: MiningRigState['oreType'] =
      tileX >= IRON_RIG_MIN_X ? 'iron_ore' : 'copper_ore';

    const newRig: MiningRigState = {
      id: `rig_${tileX}_${tileY}`,
      tileX,
      tileY,
      tier: RIG_START_TIER,
      capacity: RIG_START_CAPACITY,
      storedAmount: 0,
      oreType,
    };

    gameStore.update((state) => {
      state.miningRigs.push(newRig);
    });

    this.refresh();
    this.showToast(`Авто-бур установлен. Добывает: ${getItemName(oreType)}`, 'success');
  }

  // ---------------------------------------------------------------------------
  // Отрисовка
  // ---------------------------------------------------------------------------

  /** Полная перерисовка: загрузка сцены и новый день. */
  private redrawAll(): void {
    this.plotsSignature = null;
    this.rigsSignature = null;
    this.refresh();
    this.drawVeins();
  }

  /** Перерисовывает грядки и буры, только если их данные изменились. */
  private refresh(): void {
    const state = gameStore.get();

    const plotsSignature = JSON.stringify(state.farmPlots);
    if (plotsSignature !== this.plotsSignature) {
      this.plotsSignature = plotsSignature;
      this.drawPlots(state.farmPlots);
    }

    const rigsSignature = JSON.stringify(state.miningRigs);
    if (rigsSignature !== this.rigsSignature) {
      this.rigsSignature = rigsSignature;
      this.drawRigs(state.miningRigs);
    }
  }

  private drawPlots(plots: readonly FarmPlotState[]): void {
    this.clearPlots();
    if (this.zone !== 'village') {
      return;
    }

    for (const plot of plots) {
      const x = tileCenter(plot.tileX);
      const y = tileCenter(plot.tileY);

      const soil = this.scene.add
        .image(x, y, TILESET_KEY, plot.watered ? FRAME.soilWatered : FRAME.soilTilled)
        .setDepth(DEPTH.soil);
      this.plotObjects.push(soil);

      if (plot.seedId === null) {
        continue;
      }

      // Точка опоры внизу, чтобы растение качалось от корня.
      const crop = this.scene.add
        .image(x, y + TILE_SIZE / 2, TILESET_KEY, this.getCropFrame(plot))
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.object);
      this.plotObjects.push(crop);

      if (plot.ready) {
        crop.setAngle(-4);
        this.scene.tweens.add({
          targets: crop,
          angle: 4,
          scaleX: 1.08,
          scaleY: 1.12,
          duration: 700,
          ease: 'Sine.easeInOut',
          yoyo: true,
          repeat: -1,
        });
      }
    }
  }

  private getCropFrame(plot: FarmPlotState): number {
    if (!plot.ready || plot.seedId === null) {
      return FRAME.cropSprout;
    }
    return ITEMS[plot.seedId]?.harvestItemId === 'berry'
      ? FRAME.cropBerryReady
      : FRAME.cropTurnipReady;
  }

  private drawRigs(rigs: readonly MiningRigState[]): void {
    this.clearRigs();
    if (this.zone !== 'quarry') {
      return;
    }

    for (const rig of rigs) {
      const x = tileCenter(rig.tileX);
      const y = tileCenter(rig.tileY);

      const sprite = this.scene.add
        .image(x, y, TILESET_KEY, FRAME.miningRig)
        .setDepth(DEPTH.object);

      const label = this.scene.add
        .text(x, y - TILE_SIZE / 2, `${rig.storedAmount}/${rig.capacity}`, {
          fontFamily: 'monospace',
          fontSize: '6px',
          color: rig.storedAmount > 0 ? '#5dff7a' : '#d0d0d0',
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5, 1)
        .setResolution(4)
        .setDepth(DEPTH.label);

      this.rigObjects.push(sprite, label);
    }
  }

  private drawVeins(): void {
    this.clearVeins();
    if (this.zone !== 'quarry') {
      return;
    }

    for (const vein of this.veins) {
      vein.sprite = this.scene.add
        .image(tileCenter(vein.tileX), tileCenter(vein.tileY), TILESET_KEY, vein.frame)
        .setDepth(DEPTH.object);
      this.updateVeinAlpha(vein);
    }
  }

  private updateVeinAlpha(vein: OreVein): void {
    vein.sprite?.setAlpha(vein.hitsLeft > 0 ? 1 : DEPLETED_VEIN_ALPHA);
  }

  private shakeVein(vein: OreVein): void {
    const sprite = vein.sprite;
    if (!sprite) {
      return;
    }

    const baseX = tileCenter(vein.tileX);
    this.scene.tweens.killTweensOf(sprite);
    sprite.setX(baseX - 1.5);

    this.scene.tweens.add({
      targets: sprite,
      x: baseX + 1.5,
      duration: 40,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        sprite.setX(baseX);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Очистка
  // ---------------------------------------------------------------------------

  private clearPlots(): void {
    for (const object of this.plotObjects) {
      this.scene.tweens.killTweensOf(object);
      object.destroy();
    }
    this.plotObjects = [];
  }

  private clearRigs(): void {
    for (const object of this.rigObjects) {
      object.destroy();
    }
    this.rigObjects = [];
  }

  private clearVeins(): void {
    for (const vein of this.veins) {
      if (vein.sprite) {
        this.scene.tweens.killTweensOf(vein.sprite);
        vein.sprite.destroy();
        vein.sprite = null;
      }
    }
  }

  private shutdown(): void {
    this.active = false;
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);

    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];

    this.clearPlots();
    this.clearRigs();
    this.clearVeins();

    this.plotsSignature = null;
    this.rigsSignature = null;
  }

  /**
   * Сохраняет функцию отписки, если eventBus.on её возвращает.
   * Если нет, обработчики после остановки сцены отключает флаг active.
   */
  private trackSubscription(result: unknown): void {
    if (typeof result === 'function') {
      this.unsubscribers.push(result as () => void);
    }
  }

  // ---------------------------------------------------------------------------
  // Вспомогательные методы
  // ---------------------------------------------------------------------------

  private findPlot(
    state: GameState,
    tileX: number,
    tileY: number,
  ): FarmPlotState | undefined {
    return state.farmPlots.find((plot) => plot.tileX === tileX && plot.tileY === tileY);
  }

  private findRig(
    state: GameState,
    tileX: number,
    tileY: number,
  ): MiningRigState | undefined {
    return state.miningRigs.find((rig) => rig.tileX === tileX && rig.tileY === tileY);
  }

  private hasEnergy(cost: number): boolean {
    if (gameStore.get().player.energy >= cost) {
      return true;
    }
    this.showToast(`Недостаточно энергии! Нужно: ${cost}`, 'error');
    return false;
  }

  private spendEnergy(state: GameState, cost: number): void {
    state.player.energy = Math.max(0, state.player.energy - cost);
  }

  /**
   * Начисляет опыт. При новом уровне повышает указанный навык.
   */
  private grantXp(amount: number, skill: SkillKey): boolean {
    const levelBefore = gameStore.get().player.level;

    gameStore.update((state) => {
      const { player } = state;
      const skills = getSkills(state);
      player.xp += amount;

      let required = Math.max(1, player.xpToNext);
      while (player.xp >= required) {
        player.xp -= required;
        player.level += 1;
        required = Math.ceil(required * LEVEL_XP_GROWTH);
        player.xpToNext = required;
        player.hp = player.maxHp;
        player.energy = player.maxEnergy;

        if (skills) {
          skills[skill] = (skills[skill] ?? 0) + 1;
        }
      }
    });

    return gameStore.get().player.level > levelBefore;
  }

  private showToast(message: string, type: ToastType): void {
    eventBus.emit('toast:show', { text: message, color: TOAST_COLORS[type] });
  }
}
