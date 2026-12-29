// src/modules/fishing/FishingModule.ts
// Рыбалка на пруду (тайлы x: 22..26, y: 13..16) с сенсорной DOM-мини-игрой и садком.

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
const CAST_ENERGY_COST = 5;
const STYLE_ID = 'pf-fishing-style';

const FISHING_CSS = `
.pf-fish-overlay {
  position: fixed; inset: 0; z-index: 88; display: flex; align-items: center; justify-content: center;
  background: rgba(8, 12, 24, 0.72); pointer-events: auto; font-family: 'Pixelify Sans', monospace;
}
.pf-fish-box {
  width: min(92vw, 340px); background: #161d2e; border: 3px solid #38bdf8; border-radius: 10px;
  padding: 14px; color: #f4f1ea; text-align: center; box-shadow: 0 10px 28px rgba(0,0,0,0.65);
}
.pf-fish-track {
  position: relative; height: 26px; background: #0c1220; border: 2px solid #475569;
  border-radius: 6px; margin: 14px 0; overflow: hidden;
}
.pf-fish-zone {
  position: absolute; top: 0; bottom: 0; background: rgba(74, 222, 128, 0.42);
  border-left: 2px solid #4ade80; border-right: 2px solid #4ade80;
}
.pf-fish-cursor {
  position: absolute; top: 0; bottom: 0; width: 6px; background: #fde047;
  transform: translateX(-50%); box-shadow: 0 0 8px #fde047;
}
.pf-fish-pull {
  width: 100%; padding: 12px; font-size: 17px; font-weight: 700; border-radius: 8px;
  background: #0284c7; color: #fff; border: 2px solid #7dd3fc; cursor: pointer;
}
.pf-fish-pull:active { transform: scale(0.97); }
`;

export function isNearPond(tileX: number, tileY: number): boolean {
  return (
    tileX >= POND.x1 - 1 &&
    tileX <= POND.x2 + 1 &&
    tileY >= POND.y1 - 1 &&
    tileY <= POND.y2 + 1
  );
}

export class FishingModule {
  private state: StoredFishingState = { rodTier: 1, bag: {}, totalCaught: 0 };
  private unsubscribers: Array<() => void> = [];
  private overlayEl: HTMLDivElement | null = null;
  private rafId = 0;
  private cursorPos = 0.5;
  private cursorDir = 1;
  private lastFrameMs = 0;

  create(): void {
    this.destroy();
    this.load();
    this.unsubscribers = [
      eventBus.on('player:interact', ({ tileX, tileY }) => {
        if (this.isNearPond(tileX, tileY)) {
          this.openMinigame();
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

  isNearPond(tileX: number, tileY: number): boolean {
    return isNearPond(tileX, tileY);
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
      eventBus.emit('toast:show', { text: 'Рыба сорвалась! Попробуйте поймать зелёную зону.', color: '#fbbf24' });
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
    eventBus.emit('toast:show', { text: `Съедено: ${fish.name} (+${fish.energyRestore}⚡)`, color: '#4ade80' });
    return true;
  }

  openMinigame(): boolean {
    if (typeof document === 'undefined' || this.overlayEl) return false;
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

    const rod = this.getRodTier();
    const zoneLeft = (0.5 - rod.zoneHalfWidth) * 100;
    const zoneWidth = rod.zoneHalfWidth * 200;

    const overlay = document.createElement('div');
    overlay.className = 'pf-fish-overlay ui-interactive';
    overlay.innerHTML = `
      <div class="pf-fish-box">
        <div style="font-size:17px;font-weight:700;color:#7dd3fc">🎣 Рыбалка — ${rod.name}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:4px">Нажмите «Подсечь!» в зелёной зоне</div>
        <div class="pf-fish-track">
          <div class="pf-fish-zone" style="left:${zoneLeft}%;width:${zoneWidth}%"></div>
          <div class="pf-fish-cursor" id="pf-fish-cursor" style="left:50%"></div>
        </div>
        <button type="button" class="pf-fish-pull" id="pf-fish-pull">Подсечь! (E / Тап)</button>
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
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeMinigame();
    });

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
    this.overlayEl?.remove();
    this.overlayEl = null;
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
