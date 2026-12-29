// src/modules/player/PlayerModule.ts
// Рабочий №2 + интеграция Координатора:
//  - управление ПК (WASD/стрелки, E/Пробел, 1..6, I/K/C — работает и в русской раскладке);
//  - сенсорное управление через TouchControls.ts;
//  - анимация шага по кадрам 0, 3, 4 characters.png + покачивание + звуки шагов;
//  - подсветка целевого тайла 16x16 перед персонажем;
//  - 4 класса с бонусами и прокачка уровней/навыков.

import Phaser from 'phaser';
import type { PlayerClassId, PlayerState } from '../../shared/types';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { TILE_SIZE } from '../world/WorldModule';
import { TouchControls } from './TouchControls';
import type { SoundId } from '../audio/AudioModule';

type Facing = PlayerState['facing'];
type SkillId = keyof PlayerState['skills'];
type Direction = 'up' | 'down' | 'left' | 'right';
type HotkeyPanel = 'inventory' | 'craft' | 'class';

export interface PlayerAudioBridge {
  play(id: SoundId): void;
}

export interface ClassBonus {
  name: string;
  description: string;
  maxEnergyBonus: number;
  oreBonus: number;
  sellMultiplier: number;
  craftXpMultiplier: number;
}

export const CLASS_BONUSES: Record<PlayerClassId, ClassBonus> = {
  farmer: {
    name: 'Фермер',
    description: 'Вынослив и привык к долгой работе в поле: +20 к максимальной энергии.',
    maxEnergyBonus: 20,
    oreBonus: 0,
    sellMultiplier: 1,
    craftXpMultiplier: 1,
  },
  miner: {
    name: 'Шахтёр',
    description: 'Знает, где бить киркой: +1 руда с каждой добычи.',
    maxEnergyBonus: 0,
    oreBonus: 1,
    sellMultiplier: 1,
    craftXpMultiplier: 1,
  },
  merchant: {
    name: 'Торговец',
    description: 'Умеет договориться о цене: +15% к выручке от продажи.',
    maxEnergyBonus: 0,
    oreBonus: 0,
    sellMultiplier: 1.15,
    craftXpMultiplier: 1,
  },
  artisan: {
    name: 'Ремесленник',
    description: 'Учится на каждом изделии: +25% к опыту крафта.',
    maxEnergyBonus: 0,
    oreBonus: 0,
    sellMultiplier: 1,
    craftXpMultiplier: 1.25,
  },
};

const SKILL_NAMES: Record<SkillId, string> = {
  farming: 'Фермерство',
  mining: 'Горное дело',
  crafting: 'Ремесло',
  trading: 'Торговля',
  combat: 'Бой',
};

const PLAYER_SPEED = 86;
const BASE_MAX_ENERGY = 100;
const XP_PER_SKILL_LEVEL = 60;
const LEVEL_XP_GROWTH = 1.5;

const PLAYER_DEPTH = 10;
const HIGHLIGHT_DEPTH = 8;
const BODY_WIDTH = 10;
const BODY_HEIGHT = 8;
const BOB_ANGLE = 3;
const BOB_SPEED = 0.014;
const STEP_FRAME_MS = 170;
const STEP_SOUND_MS = 280;
const ACTION_FLASH_MS = 150;
const GOLD_COLOR = '#ffd54a';

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

const DIRECTION_VECTORS: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

// KeyboardEvent.code работает независимо от раскладки клавиатуры (RU/EN).
const MOVE_KEYS: Readonly<Record<string, Direction | undefined>> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

const PANEL_KEYS: Readonly<Record<string, HotkeyPanel | undefined>> = {
  KeyI: 'inventory',
  KeyK: 'craft',
  KeyC: 'class',
};

const SLOT_KEYS: Readonly<Record<string, number | undefined>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
};

export class PlayerModule {
  public sprite!: Phaser.Physics.Arcade.Sprite;

  private readonly scene: Phaser.Scene;
  private readonly audio?: PlayerAudioBridge;
  private highlight: Phaser.GameObjects.Graphics | null = null;
  private touchControls: TouchControls | null = null;
  private active = false;

  private facing: Facing = 'down';
  private storedTileX = 0;
  private storedTileY = 0;
  private storedFacing: Facing = 'down';

  private bobPhase = 0;
  private bobStrength = 0;
  private stepTimer = 0;
  private stepToggle = false;
  private lastStepSoundAt = 0;
  private flashUntil = 0;

  private readonly heldKeys = new Set<string>();
  private readonly skillXp: Record<SkillId, number> = {
    farming: 0,
    mining: 0,
    crafting: 0,
    trading: 0,
    combat: 0,
  };

  constructor(scene: Phaser.Scene, audio?: PlayerAudioBridge) {
    this.scene = scene;
    this.audio = audio;
  }

  create(collisionLayer: Phaser.Physics.Arcade.StaticGroup): void {
    this.destroy();

    const player = gameStore.get().player;
    this.facing = player.facing;

    this.sprite = this.scene.physics.add.sprite(player.x, player.y, 'characters', 0);
    this.sprite.setDepth(PLAYER_DEPTH);
    this.sprite.setFlipX(this.facing === 'left');

    // Компактный хитбокс у ног, чтобы герой легко проходил в проёмы в 1 тайл.
    const body = this.getBody();
    body.setSize(BODY_WIDTH, BODY_HEIGHT, false);
    body.setOffset((this.sprite.width - BODY_WIDTH) / 2, this.sprite.height - BODY_HEIGHT - 1);
    body.setCollideWorldBounds(true);

    this.scene.physics.add.collider(this.sprite, collisionLayer);
    this.scene.cameras.main.startFollow(this.sprite, true, 0.16, 0.16);

    this.storedTileX = this.toTile(this.sprite.x);
    this.storedTileY = this.toTile(this.sprite.y);
    this.storedFacing = this.facing;
    this.bobPhase = 0;
    this.bobStrength = 0;
    this.stepTimer = 0;
    this.stepToggle = false;
    this.flashUntil = 0;

    this.createHighlight();
    this.touchControls = new TouchControls({
      onInteract: () => this.triggerInteract(),
      onOpenPanel: (panel) => {
        this.audio?.play('click');
        eventBus.emit('ui:openPanel', { panel });
      },
    });
    this.touchControls.mount('ui-root');

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.releaseAllInput);
    document.addEventListener('visibilitychange', this.releaseAllInput);

    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.destroy, this);

    this.active = true;
    this.updateHighlight();
  }

  update(): void {
    if (!this.active || !this.sprite.active) {
      return;
    }

    let dx = 0;
    let dy = 0;
    for (const direction of DIRECTIONS) {
      if (this.isKeyDirectionHeld(direction)) {
        dx += DIRECTION_VECTORS[direction].x;
        dy += DIRECTION_VECTORS[direction].y;
      }
    }

    const touch = this.touchControls?.getDirection();
    if (touch && (touch.dx !== 0 || touch.dy !== 0)) {
      dx += touch.dx;
      dy += touch.dy;
    }

    const length = Math.hypot(dx, dy);
    const moving = length > 0.01;

    if (moving) {
      this.sprite.setVelocity((dx / length) * PLAYER_SPEED, (dy / length) * PLAYER_SPEED);
      this.updateFacing(dx, dy);
    } else {
      this.sprite.setVelocity(0, 0);
    }

    this.updateWalkVisuals(moving);
    this.syncPosition(moving);
    this.updateHighlight();
  }

  public selectClass(classId: PlayerClassId): void {
    const bonus = CLASS_BONUSES[classId];
    gameStore.update((s) => {
      s.player.classId = classId;
      s.player.maxEnergy = BASE_MAX_ENERGY + bonus.maxEnergyBonus;
      s.player.energy = Math.min(s.player.energy, s.player.maxEnergy);
    });
    gameStore.save();
    this.audio?.play('click');
    eventBus.emit('toast:show', {
      text: `Выбран класс: ${bonus.name}`,
      color: GOLD_COLOR,
    });
  }

  public gainXp(amount: number, skill?: keyof PlayerState['skills']): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const player = gameStore.get().player;
    const multiplier =
      skill === 'crafting' ? CLASS_BONUSES[player.classId].craftXpMultiplier : 1;
    const gained = Math.max(1, Math.round(amount * multiplier));

    let skillLevelsGained = 0;
    if (skill) {
      const total = this.skillXp[skill] + gained;
      skillLevelsGained = Math.floor(total / XP_PER_SKILL_LEVEL);
      this.skillXp[skill] = total % XP_PER_SKILL_LEVEL;
    }

    let xp = player.xp + gained;
    let level = player.level;
    let xpToNext = Math.max(1, player.xpToNext);
    let leveledUp = false;
    while (xp >= xpToNext) {
      xp -= xpToNext;
      level += 1;
      xpToNext = Math.ceil(xpToNext * LEVEL_XP_GROWTH);
      leveledUp = true;
    }

    gameStore.update((s) => {
      s.player.xp = xp;
      s.player.level = level;
      s.player.xpToNext = xpToNext;
      if (skill && skillLevelsGained > 0) {
        s.player.skills[skill] += skillLevelsGained;
      }
      if (leveledUp) {
        s.player.hp = s.player.maxHp;
        s.player.energy = s.player.maxEnergy;
      }
    });

    if (skill && skillLevelsGained > 0) {
      const skillLevel = gameStore.get().player.skills[skill];
      eventBus.emit('toast:show', {
        text: `Навык «${SKILL_NAMES[skill]}» повышен: ${skillLevel}`,
      });
    }
    if (leveledUp) {
      eventBus.emit('toast:show', {
        text: `Новый уровень! Теперь у вас ${level} уровень`,
        color: GOLD_COLOR,
      });
    }
  }

  private getBody(): Phaser.Physics.Arcade.Body {
    return this.sprite.body as Phaser.Physics.Arcade.Body;
  }

  private toTile(value: number): number {
    return Math.floor(value / TILE_SIZE);
  }

  private isKeyDirectionHeld(direction: Direction): boolean {
    for (const code of this.heldKeys) {
      if (MOVE_KEYS[code] === direction) {
        return true;
      }
    }
    return false;
  }

  private updateFacing(dx: number, dy: number): void {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX >= absY) {
      this.facing = dx < 0 ? 'left' : 'right';
    } else {
      this.facing = dy < 0 ? 'up' : 'down';
    }
    if (absX > 0.05) {
      this.sprite.setFlipX(dx < 0);
    }
  }

  private updateWalkVisuals(moving: boolean): void {
    const delta = Math.min(this.scene.game.loop.delta, 50);
    const target = moving ? 1 : 0;
    this.bobStrength += (target - this.bobStrength) * Math.min(1, delta * 0.015);

    if (moving) {
      this.bobPhase += delta * BOB_SPEED;
      this.stepTimer += delta;
      if (this.stepTimer >= STEP_FRAME_MS) {
        this.stepTimer -= STEP_FRAME_MS;
        this.stepToggle = !this.stepToggle;
      }
      // Кадры 3 и 4 — анимация шага из characters.png (96x16, 6 кадров)
      const frameCount = this.sprite.texture.frameTotal;
      const walkFrame = frameCount >= 5 ? (this.stepToggle ? 3 : 4) : 0;
      if (this.sprite.frame.name !== String(walkFrame)) {
        this.sprite.setFrame(walkFrame);
      }

      const now = performance.now();
      if (now - this.lastStepSoundAt >= STEP_SOUND_MS) {
        this.lastStepSoundAt = now;
        this.audio?.play('step');
      }
    } else {
      this.stepTimer = 0;
      if (this.sprite.frame.name !== '0') {
        this.sprite.setFrame(0);
      }
    }

    const angle = Math.sin(this.bobPhase) * BOB_ANGLE * this.bobStrength;
    this.sprite.setAngle(Math.abs(angle) < 0.05 ? 0 : angle);
  }

  private syncPosition(moving: boolean): void {
    const player = gameStore.get().player;
    player.x = this.sprite.x;
    player.y = this.sprite.y;
    player.facing = this.facing;

    const tileX = this.toTile(this.sprite.x);
    const tileY = this.toTile(this.sprite.y);
    if (moving || tileX !== this.storedTileX || tileY !== this.storedTileY || this.facing !== this.storedFacing) {
      this.storedTileX = tileX;
      this.storedTileY = tileY;
      this.storedFacing = this.facing;
      eventBus.emit('player:moved', { x: this.sprite.x, y: this.sprite.y, tileX, tileY });
    }
  }

  private getTargetTile(): { tileX: number; tileY: number } {
    const vec = DIRECTION_VECTORS[this.facing];
    return {
      tileX: this.toTile(this.sprite.x) + vec.x,
      tileY: this.toTile(this.sprite.y) + vec.y,
    };
  }

  private createHighlight(): void {
    this.highlight = this.scene.add.graphics().setDepth(HIGHLIGHT_DEPTH);
  }

  private updateHighlight(): void {
    if (!this.highlight) return;
    const { tileX, tileY } = this.getTargetTile();
    const x = tileX * TILE_SIZE;
    const y = tileY * TILE_SIZE;
    const flashing = performance.now() < this.flashUntil;

    this.highlight.clear();
    this.highlight.fillStyle(flashing ? 0xffe066 : 0xffffff, flashing ? 0.28 : 0.08);
    this.highlight.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    this.highlight.lineStyle(1, flashing ? 0xffd54a : 0xfff3c4, flashing ? 0.95 : 0.65);
    this.highlight.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
  }

  private triggerInteract(): void {
    if (!this.active) return;
    this.flashUntil = performance.now() + ACTION_FLASH_MS;
    const { tileX, tileY } = this.getTargetTile();
    eventBus.emit('player:interact', { tileX, tileY, facing: this.facing });
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.active) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    const code = event.code;
    if (MOVE_KEYS[code]) {
      this.heldKeys.add(code);
      return;
    }

    if (event.repeat) return;

    if (code === 'KeyE' || code === 'Space') {
      event.preventDefault();
      this.triggerInteract();
      return;
    }

    const slot = SLOT_KEYS[code];
    if (slot !== undefined) {
      gameStore.update((s) => {
        s.selectedSlot = slot;
      });
      this.audio?.play('click');
      return;
    }

    const panel = PANEL_KEYS[code];
    if (panel) {
      this.audio?.play('click');
      eventBus.emit('ui:openPanel', { panel });
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
  };

  private readonly releaseAllInput = (): void => {
    this.heldKeys.clear();
  };

  private destroy(): void {
    this.active = false;
    this.heldKeys.clear();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('blur', this.releaseAllInput);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.releaseAllInput);
    }
    this.touchControls?.destroy();
    this.touchControls = null;
    this.highlight?.destroy();
    this.highlight = null;
  }
}
