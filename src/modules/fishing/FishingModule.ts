// src/modules/fishing/FishingModule.ts
// Реалистичная рыбалка строго у воды пруда (x: 22..26, y: 13..16) с леской, поплавком и всплесками.

import type Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';

export const FISHING_STORAGE_KEY = 'pixel_frontier_fishing_v1';

export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export interface FishType {
  readonly id: string;
  readonly name: string;
  readonly rarity: FishRarity;
  readonly price: number;
  readonly energyRestore: number;
  readonly xp: number;
  readonly weight: number;
}

export interface RodTier {
  readonly tier: number;
  readonly name: string;
  readonly zoneHalfWidth: number;
  readonly rareBonus: number;
  readonly upgradeGold: number;
}

export interface FishCatch {
  readonly fish: FishType;
  readonly quantity: number;
}

export interface FishingOptions {
  scene?: Phaser.Scene;
  canFishAt?: (tileX: number, tileY: number) => boolean;
  canFishHere?: (tileX: number, tileY: number) => boolean;
}

interface StoredFishingState {
  rodTier: number;
  bag: Record<string, number>;
  totalCaught: number;
}

export const FISH_TYPES: readonly FishType[] = [
  { id: 'crucian', name: 'Карась', rarity: 'common', price: 14, energyRestore: 15, xp: 8, weight: 38 },
  { id: 'perch', name: 'Окунь', rarity: 'common', price: 20, energyRestore: 18, xp: 10, weight: 30 },
  { id: 'trout', name: 'Форель', rarity: 'uncommon', price: 36, energyRestore: 28, xp: 16, weight: 16 },
  { id: 'carp', name: 'Карп', rarity: 'uncommon', price: 48, energyRestore: 34, xp: 20, weight: 10 },
  { id: 'golden_fish', name: 'Золотая рыба', rarity: 'rare', price: 120, energyRestore: 50, xp: 38, weight: 4 },
  { id: 'river_pearl', name: 'Речной жемчуг', rarity: 'legendary', price: 210, energyRestore: 0, xp: 55, weight: 2 },
];

export const ROD_TIERS: readonly RodTier[] = [
  { tier: 1, name: 'Бамбуковая удочка', zoneHalfWidth: 0.14, rareBonus: 0, upgradeGold: 0 },
  { tier: 2, name: 'Стеклопластиковая удочка', zoneHalfWidth: 0.19, rareBonus: 0.25, upgradeGold: 180 },
  { tier: 3, name: 'Мастерский спиннинг', zoneHalfWidth: 0.25, rareBonus: 0.55, upgradeGold: 420 },
];

const POND = { x1: 22, y1: 13, x2: 26, y2: 16 } as const;
const TILE_SIZE = 16;
const CAST_ENERGY_COST = 5;
const STYLE_ID = 'pf-fishing-style';

const FISHING_CSS = `
.pf-fish-overlay {
  position: fixed; inset: 0; z-index: 88; display: flex; align-items: flex-end; justify-content: center;
  padding-bottom: calc(92px + env(safe-area-inset-bottom, 0px));
  background: rgba(8, 12, 24, 0.36); pointer-events: auto; font-family: 'Pixelify Sans', monospace;
}
.pf-fish-box {
  width: min(92vw, 340px); background: rgba(22, 29, 46, 0.96); border: 3px solid #38bdf8; border-radius: 10px;
  padding: 12px 14px; color: #f4f1ea; text-align: center; box-shadow: 0 10px 28px rgba(0,0,0,0.65);
}
.pf-fish-track {
  position: relative; height: 26px; background: #0c1220; border: 2px solid #475569;
  border-radius: 6px; margin: 12px 0; overflow: hidden;
}
.pf-fish-zone {
  position: absolute; top: 0; bottom: 0; background: rgba(74, 222, 128, 0.42);
  border-left: 2px solid #4ade80; border-right: 2px solid #4ade80;
}
.pf-fish-cursor {
  position: absolute; top: 0; bottom: 0; width: 6px; background: #fde047;
  transform: translateX(-50%); box-shadow: 0 0 8px #fde047;
}
.pf-fish-actions {
  display: flex; gap: 8px;
}
.pf-fish-pull {
  flex: 1; padding: 11px; font-size: 16px; font-weight: 700; border-radius: 8px;
  background: #0284c7; color: #fff; border: 2px solid #7dd3fc; cursor: pointer;
}
.pf-fish-cancel {
  padding: 11px 14px; font-size: 14px; font-weight: 700; border-radius: 8px;
  background: #334155; color: #e2e8f0; border: 2px solid #64748b; cursor: pointer;
}
.pf-fish-pull:active, .pf-fish-cancel:active { transform: scale(0.97); }
`;

/** Strictly returns true ONLY for water tiles inside the village pond. */
export function isWaterTile(tileX: number, tileY: number): boolean {
  return (
    Number.isInteger(tileX) &&
    Number.isInteger(tileY) &&
    tileX >= POND.x1 &&
    tileX <= POND.x2 &&
    tileY >= POND.y1 &&
    tileY <= POND.y2
  );
}

/** Returns true when standing on dry shore immediately adjacent to pond water. */
export function isOnPondShore(tileX: number, tileY: number): boolean {
  if (isWaterTile(tileX, tileY)) return false;
  return (
    isWaterTile(tileX + 1, tileY) ||
    isWaterTile(tileX - 1, tileY) ||
    isWaterTile(tileX, tileY + 1) ||
    isWaterTile(tileX, tileY - 1)
  );
}

/** Backwards-compatible alias: checks whether a tile is valid pond water to cast into. */
export function isNearPond(tileX: number, tileY: number): boolean {
  return isWaterTile(tileX, tileY);
}

export class FishingModule {
  private readonly scene?: Phaser.Scene;
  private readonly canFishAtFn?: (tileX: number, tileY: number) => boolean;
  private readonly canFishHereFn?: (tileX: number, tileY: number) => boolean;

  private state: StoredFishingState = { rodTier: 1, bag: {}, totalCaught: 0 };
  private unsubscribers: Array<() => void> = [];
  private overlayEl: HTMLDivElement | null = null;
  private bobberGfx: Phaser.GameObjects.Graphics | null = null;
  private rafId = 0;
  private cursorPos = 0.5;
  private cursorDir = 1;
  private lastFrameMs = 0;
  private activeWaterTile: { x: number; y: number } | null = null;

  constructor(options: FishingOptions = {}) {
    this.scene = options.scene;
    this.canFishAtFn = options.canFishAt;
    this.canFishHereFn = options.canFishHere;
  }

  create(): void {
    this.destroy();
    this.load();
    this.unsubscribers = [
      eventBus.on('player:interact', ({ tileX, tileY }) => {
        if (this.canCastInto(tileX, tileY)) {
          this.openMinigame(tileX, tileY);
        }
      }),
    ];
  }

  destroy(): void {
    this.closeMinigame();
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
  }

  reset(): void {
    this.closeMinigame();
    this.state = { rodTier: 1, bag: {}, totalCaught: 0 };
    try {
      localStorage.removeItem(FISHING_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  /** Checks that target tile is actual pond water and player is standing on adjacent dry shore. */
  canCastInto(targetTileX: number, targetTileY: number): boolean {
    if (this.canFishHereFn && !this.canFishHereFn(targetTileX, targetTileY)) return false;
    const waterAllowed = this.canFishAtFn
      ? this.canFishAtFn(targetTileX, targetTileY)
      : isWaterTile(targetTileX, targetTileY);
    if (!waterAllowed) return false;

    const p = gameStore.get().player;
    const playerTileX = Math.floor(p.x / TILE_SIZE);
    const playerTileY = Math.floor(p.y / TILE_SIZE);
    const manhattan = Math.abs(playerTileX - targetTileX) + Math.abs(playerTileY - targetTileY);
    return !isWaterTile(playerTileX, playerTileY) && manhattan <= 2;
  }

  isNearPond(tileX: number, tileY: number): boolean {
    return isWaterTile(tileX, tileY);
  }

  getRodTier(): RodTier {
    return ROD_TIERS.find((r) => r.tier === this.state.rodTier) ?? ROD_TIERS[0];
  }

  getTotalCaught(): number {
    return this.state.totalCaught;
  }

  upgradeRod(): boolean {
    const next = ROD_TIERS.find((r) => r.tier === this.state.rodTier + 1);
    if (!next) return false;
    const gold = gameStore.get().player.gold;
    if (gold < next.upgradeGold) {
      eventBus.emit('toast:show', { text: `Нужно ${next.upgradeGold}g для улучшения удочки`, color: '#f87171' });
      return false;
    }
    gameStore.update((s) => {
      s.player.gold -= next.upgradeGold;
    });
    this.state.rodTier = next.tier;
    this.save();
    gameStore.save();
    eventBus.emit('toast:show', { text: `Удочка улучшена: ${next.name}!`, color: '#38bdf8' });
    return true;
  }

  castAndCatch(cursorPos: number, rng: () => number = Math.random): FishCatch | null {
    const player = gameStore.get().player;
    if (player.energy < CAST_ENERGY_COST) {
      eventBus.emit('toast:show', { text: 'Недостаточно энергии для рыбалки!', color: '#f87171' });
      return null;
    }

    gameStore.update((s) => {
      s.player.energy = Math.max(0, s.player.energy - CAST_ENERGY_COST);
    });

    const rod = this.getRodTier();
    const inZone = Math.abs(cursorPos - 0.5) <= rod.zoneHalfWidth;
    if (!inZone) {
      eventBus.emit('toast:show', { text: 'Рыба сорвалась! Поймайте бегунок в зелёной зоне.', color: '#fbbf24' });
      return null;
    }

    const fish = this.pickFish(rng, rod.rareBonus);
    this.state.bag[fish.id] = (this.state.bag[fish.id] ?? 0) + 1;
    this.state.totalCaught += 1;

    gameStore.update((s) => {
      s.player.xp += fish.xp;
      while (s.player.xp >= s.player.xpToNext) {
        s.player.xp -= s.player.xpToNext;
        s.player.level += 1;
        s.player.xpToNext = Math.ceil(s.player.xpToNext * 1.5);
        s.player.energy = s.player.maxEnergy;
      }
    });

    this.save();
    gameStore.save();
    eventBus.emit('toast:show', { text: `Поймано: ${fish.name} (+${fish.xp} XP)!`, color: '#38bdf8' });
    return { fish, quantity: 1 };
  }

  getCatchBag(): FishCatch[] {
    const result: FishCatch[] = [];
    for (const fish of FISH_TYPES) {
      const qty = this.state.bag[fish.id] ?? 0;
      if (qty > 0) result.push({ fish, quantity: qty });
    }
    return result;
  }

  sellAllFish(): number {
    let earned = 0;
    let totalCount = 0;
    for (const fish of FISH_TYPES) {
      const qty = this.state.bag[fish.id] ?? 0;
      if (qty > 0) {
        earned += fish.price * qty;
        totalCount += qty;
        delete this.state.bag[fish.id];
      }
    }
    if (earned <= 0) return 0;

    gameStore.update((s) => {
      s.player.gold += earned;
    });
    this.save();
    gameStore.save();
    eventBus.emit('toast:show', { text: `Продано рыбы (${totalCount} шт.) за +${earned}g!`, color: '#4ade80' });
    return earned;
  }

  eatFish(fishId: string): boolean {
    const fish = FISH_TYPES.find((f) => f.id === fishId);
    const qty = this.state.bag[fishId] ?? 0;
    if (!fish || qty <= 0 || fish.energyRestore <= 0) return false;

    this.state.bag[fishId] = qty - 1;
    if (this.state.bag[fishId] <= 0) delete this.state.bag[fishId];

    gameStore.update((s) => {
      s.player.energy = Math.min(s.player.maxEnergy, s.player.energy + fish.energyRestore);
    });
    this.save();
    gameStore.save();
    eventBus.emit('toast:show', { text: `Съедено: ${fish.name} (+${fish.energyRestore} энергии)`, color: '#4ade80' });
    return true;
  }

  /** Opens the fishing minigame ONLY if targeting a valid water tile from the pond shore. */
  openMinigame(targetTileX?: number, targetTileY?: number): boolean {
    if (typeof document === 'undefined' || this.overlayEl) return false;

    if (
      targetTileX === undefined ||
      targetTileY === undefined ||
      !this.canCastInto(targetTileX, targetTileY)
    ) {
      eventBus.emit('toast:show', {
        text: 'Подойдите к берегу пруда и повернитесь к воде!',
        color: '#fbbf24',
      });
      return false;
    }

    if (gameStore.get().player.energy < CAST_ENERGY_COST) {
      eventBus.emit('toast:show', { text: 'Недостаточно энергии для рыбалки!', color: '#f87171' });
      return false;
    }

    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = FISHING_CSS;
      document.head.appendChild(st);
    }

    this.activeWaterTile = { x: targetTileX, y: targetTileY };

    const rod = this.getRodTier();
    const zoneLeft = (0.5 - rod.zoneHalfWidth) * 100;
    const zoneWidth = rod.zoneHalfWidth * 200;

    const overlay = document.createElement('div');
    overlay.className = 'pf-fish-overlay ui-interactive';
    overlay.innerHTML = `
      <div class="pf-fish-box">
        <div style="font-size:16px;font-weight:700;color:#7dd3fc">Рыбалка — ${rod.name}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:4px">Нажмите «Подсечь» в зелёной зоне</div>
        <div class="pf-fish-track">
          <div class="pf-fish-zone" style="left:${zoneLeft}%;width:${zoneWidth}%"></div>
          <div class="pf-fish-cursor" id="pf-fish-cursor" style="left:50%"></div>
        </div>
        <div class="pf-fish-actions">
          <button type="button" class="pf-fish-pull" id="pf-fish-pull">Подсечь (E / Тап)</button>
          <button type="button" class="pf-fish-cancel" id="pf-fish-cancel">Отмена</button>
        </div>
      </div>
    `;

    const host = document.getElementById('ui-root') ?? document.body;
    host.appendChild(overlay);
    this.overlayEl = overlay;
    this.cursorPos = 0.1;
    this.cursorDir = 1;
    this.lastFrameMs = performance.now();

    const pull = (): void => {
      const pos = this.cursorPos;
      this.closeMinigame();
      this.castAndCatch(pos);
    };

    overlay.querySelector('#pf-fish-pull')?.addEventListener('click', pull);
    overlay.querySelector('#pf-fish-cancel')?.addEventListener('click', () => this.closeMinigame());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeMinigame();
    });

    if (this.scene?.add) {
      this.bobberGfx = this.scene.add.graphics().setDepth(11);
    }

    const tick = (now: number): void => {
      if (!this.overlayEl) return;
      const dt = Math.min(0.05, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      this.cursorPos += this.cursorDir * dt * 1.35;
      if (this.cursorPos >= 0.98) {
        this.cursorPos = 0.98;
        this.cursorDir = -1;
      } else if (this.cursorPos <= 0.02) {
        this.cursorPos = 0.02;
        this.cursorDir = 1;
      }
      const cur = this.overlayEl.querySelector<HTMLElement>('#pf-fish-cursor');
      if (cur) cur.style.left = `${(this.cursorPos * 100).toFixed(1)}%`;
      this.drawBobber(now);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
    return true;
  }

  closeMinigame(): void {
    if (typeof window !== 'undefined' && this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.bobberGfx?.destroy();
    this.bobberGfx = null;
    this.activeWaterTile = null;
    this.overlayEl?.remove();
    this.overlayEl = null;
  }

  private drawBobber(nowMs: number): void {
    if (!this.bobberGfx || !this.activeWaterTile) return;
    const p = gameStore.get().player;
    const bx = (this.activeWaterTile.x + 0.5) * TILE_SIZE;
    const by = (this.activeWaterTile.y + 0.5) * TILE_SIZE + Math.sin(nowMs * 0.008) * 1.5;

    this.bobberGfx.clear();
    // Fishing line from hero hand to bobber
    this.bobberGfx.lineStyle(1, 0xe2e8f0, 0.85);
    this.bobberGfx.beginPath();
    this.bobberGfx.moveTo(p.x, p.y - 3);
    this.bobberGfx.lineTo(bx, by - 1);
    this.bobberGfx.strokePath();

    // Expanding water ripple ring
    const ripplePhase = (nowMs % 900) / 900;
    const radius = 2 + ripplePhase * 5;
    this.bobberGfx.lineStyle(1, 0xbae6fd, (1 - ripplePhase) * 0.8);
    this.bobberGfx.strokeCircle(bx, by + 1, radius);

    // Pixel bobber (red top, white bottom)
    this.bobberGfx.fillStyle(0xef4444, 1).fillRect(bx - 1.5, by - 2, 3, 2);
    this.bobberGfx.fillStyle(0xffffff, 1).fillRect(bx - 1.5, by, 3, 1.5);
  }

  private pickFish(rng: () => number, rareBonus: number): FishType {
    const weighted = FISH_TYPES.map((f) => {
      const mult = f.rarity === 'rare' || f.rarity === 'legendary' ? 1 + rareBonus : 1;
      return { fish: f, w: f.weight * mult };
    });
    const total = weighted.reduce((acc, x) => acc + x.w, 0);
    let roll = rng() * total;
    for (const entry of weighted) {
      roll -= entry.w;
      if (roll <= 0) return entry.fish;
    }
    return FISH_TYPES[0];
  }

  private save(): void {
    try {
      localStorage.setItem(FISHING_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(FISHING_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredFishingState>;
      this.state = {
        rodTier: typeof parsed.rodTier === 'number' ? Math.max(1, Math.min(3, parsed.rodTier)) : 1,
        bag: parsed.bag && typeof parsed.bag === 'object' ? { ...parsed.bag } : {},
        totalCaught: typeof parsed.totalCaught === 'number' ? parsed.totalCaught : 0,
      };
    } catch {
      this.state = { rodTier: 1, bag: {}, totalCaught: 0 };
    }
  }
}
