// src/modules/social_ui/SocialUiModule.ts
// Рабочий №5 (собрано Координатором):
//  - NPC спрайты и подписи имён в Phaser;
//  - пиксельный HUD, Hotbar (6 слотов), модальные окна (Инвентарь, Крафт, NPC Магазин/Подарки, Классы);
//  - кнопка звука, кнопка сна, кнопка сохранения, всплывающие тосты;
//  - адаптивная вёрстка для ПК и мобильных экранов.

import Phaser from 'phaser';
import type { NpcState, PlayerClassId, PlayerState } from '../../shared/types';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS, RECIPES } from '../../shared/itemDatabase';
import { TILE_SIZE } from '../world/WorldModule';
import { CLASS_BONUSES } from '../player/PlayerModule';
import type { SoundId } from '../audio/AudioModule';

export interface EconomyBridge {
  getPrice(itemId: string): number;
  getSellPrice(itemId: string): number;
  getPriceTrend(itemId: string): 'up' | 'down' | 'flat';
  getShopCatalog(role: NpcState['role']): string[];
  buyItem(itemId: string, quantity?: number): boolean;
  sellItem(itemId: string, quantity?: number): boolean;
  canCraft(recipeId: string): boolean;
  craft(recipeId: string): boolean;
  consumeItem(itemId: string): boolean;
  giveGift(npcId: string, itemId: string): boolean;
  sleepToNextDay(): void;
}

export interface SocialAudioBridge {
  isMuted(): boolean;
  toggleMute(): boolean;
  play(id: SoundId): void;
}

export interface SocialPlayerBridge {
  selectClass(classId: PlayerClassId): void;
}

type PanelId = 'inventory' | 'craft' | 'shop' | 'npc' | 'class' | null;
type NpcTab = 'buy' | 'sell' | 'gift';

const STYLE_ID = 'social-ui-style';
const ROLE_LABELS: Record<NpcState['role'], string> = {
  seed_trader: 'Торговка семенами',
  blacksmith: 'Кузнец и мастер',
  tavern_keeper: 'Хозяин таверны',
  miner_guide: 'Проводник шахты',
};

const STATION_LABELS: Record<'workbench' | 'furnace' | 'kitchen', string> = {
  workbench: 'Верстак',
  furnace: 'Печь',
  kitchen: 'Кухня',
};

const SKILL_LABELS: Record<keyof PlayerState['skills'], string> = {
  farming: 'Фермерство',
  mining: 'Горное дело',
  crafting: 'Ремесло',
  trading: 'Торговля',
  combat: 'Бой',
};

const CSS = `
#social-ui-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 60;
  font-family: 'Pixelify Sans', monospace;
  color: #f4f1ea;
}
#social-ui-layer button {
  font-family: inherit;
  cursor: pointer;
}
.pf-hud {
  pointer-events: auto;
  position: fixed;
  top: 8px;
  left: 8px;
  right: 8px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: rgba(24, 20, 36, 0.92);
  border: 2px solid #8a74bd;
  border-radius: 8px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
  font-size: 14px;
}
.pf-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.pf-stat-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(186, 166, 232, 0.25);
  border-radius: 5px;
}
.pf-bar {
  width: 68px;
  height: 10px;
  background: #120f1c;
  border: 1px solid #5d4f80;
  border-radius: 3px;
  overflow: hidden;
  display: inline-block;
}
.pf-bar-fill {
  height: 100%;
  transition: width 0.2s ease;
}
.pf-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pf-btn {
  padding: 5px 10px;
  background: #2e2645;
  color: #f6eedc;
  border: 2px solid #7d6bb0;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 700;
  transition: transform 0.08s ease, background 0.15s ease;
}
.pf-btn:hover { background: #3e345c; border-color: #facc15; }
.pf-btn:active { transform: scale(0.96); }
.pf-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pf-btn-gold { background: #594417; border-color: #eab308; color: #fff6d6; }
.pf-btn-gold:hover { background: #73581d; }
.pf-btn-green { background: #1d4a2f; border-color: #4ade80; color: #dcfce7; }
.pf-btn-green:hover { background: #26613e; }

.pf-hotbar {
  pointer-events: auto;
  position: fixed;
  bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  padding: 6px;
  background: rgba(24, 20, 36, 0.92);
  border: 2px solid #8a74bd;
  border-radius: 8px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5);
  z-index: 65;
}
.pf-slot {
  position: relative;
  width: 46px;
  height: 46px;
  background: #14111f;
  border: 2px solid #534673;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.pf-slot.is-selected {
  border-color: #facc15;
  box-shadow: 0 0 10px rgba(250, 204, 21, 0.45);
  background: #28213d;
}
.pf-slot-num {
  position: absolute;
  top: 2px;
  left: 4px;
  font-size: 10px;
  color: #a99bc9;
}
.pf-slot-qty {
  position: absolute;
  right: 3px;
  bottom: 1px;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  text-shadow: 1px 1px 0 #000;
}
.pf-item-icon {
  width: 24px;
  height: 24px;
  background-image: url('./assets/items.png');
  background-size: 264px 24px;
  background-repeat: no-repeat;
  image-rendering: pixelated;
  flex-shrink: 0;
}
.pf-npc-portrait {
  width: 48px;
  height: 48px;
  background-image: url('./assets/characters.png');
  background-size: 288px 48px;
  background-repeat: no-repeat;
  image-rendering: pixelated;
  border: 2px solid #eab308;
  border-radius: 6px;
  background-color: #14111f;
  flex-shrink: 0;
}
.pf-toast {
  position: fixed;
  top: 66px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  background: rgba(20, 17, 31, 0.96);
  border: 2px solid #facc15;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
  max-width: min(92vw, 460px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55);
  z-index: 90;
  display: none;
}
.pf-backdrop {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  background: rgba(8, 6, 14, 0.72);
  display: none;
  align-items: center;
  justify-content: center;
  padding: 12px;
  z-index: 80;
}
.pf-backdrop.is-open { display: flex; }
.pf-modal {
  width: min(94vw, 560px);
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  background: #1b1726;
  border: 3px solid #eab308;
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.7);
  overflow: hidden;
}
.pf-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: #272038;
  border-bottom: 2px solid #594b7d;
}
.pf-modal-title {
  font-size: 18px;
  font-weight: 700;
  color: #fde047;
}
.pf-close {
  width: 30px;
  height: 30px;
  background: #3b2a4a;
  color: #fff;
  border: 2px solid #a78bfa;
  border-radius: 6px;
  font-size: 18px;
  line-height: 1;
}
.pf-modal-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(154, 134, 207, 0.3);
  border-radius: 7px;
}
.pf-row-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pf-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.pf-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.pf-tab {
  padding: 6px 12px;
  background: #262038;
  color: #d8d0eb;
  border: 2px solid #5a4b80;
  border-radius: 6px;
  font-weight: 700;
}
.pf-tab.is-active {
  background: #4e3b17;
  color: #fde047;
  border-color: #eab308;
}
.pf-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}
.pf-card {
  padding: 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 2px solid #534673;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pf-card.is-active {
  border-color: #facc15;
  background: rgba(250, 204, 21, 0.08);
}
.pf-muted { color: #b7accf; font-size: 13px; }
@media (max-width: 640px) {
  .pf-hud { font-size: 12px; padding: 6px 8px; gap: 6px; }
  .pf-btn { font-size: 12px; padding: 4px 7px; }
  .pf-slot { width: 40px; height: 40px; }
  .pf-toast { top: 96px; font-size: 13px; }
}
`;

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function itemIconHtml(iconIndex: number): string {
  return `<span class="pf-item-icon" style="background-position:-${iconIndex * 24}px 0"></span>`;
}

function npcGreeting(npc: NpcState): string {
  const hearts = Math.floor(npc.affinity / 10);
  if (hearts >= 7) return '«Лучший друг! Заходи почаще, всегда тебе рад(а)!»';
  if (hearts >= 4) return '«Рад(а) тебя видеть! Как идут дела в саду и в шахте?»';
  if (hearts >= 2) return '«Привет! Чем могу помочь сегодня?»';
  return '«Добро пожаловать! Посмотри товары или загляни поболтать.»';
}

export class SocialUiModule {
  private readonly scene: Phaser.Scene;
  private readonly economy: EconomyBridge;
  private readonly audio?: SocialAudioBridge;
  private readonly player?: SocialPlayerBridge;

  private npcObjects: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [];
  private unsubscribers: Array<() => void> = [];

  private layerEl: HTMLDivElement | null = null;
  private hudEl: HTMLDivElement | null = null;
  private hotbarEl: HTMLDivElement | null = null;
  private toastEl: HTMLDivElement | null = null;
  private backdropEl: HTMLDivElement | null = null;
  private modalTitleEl: HTMLDivElement | null = null;
  private modalBodyEl: HTMLDivElement | null = null;

  private activePanel: PanelId = null;
  private panelContextId: string | undefined;
  private npcTab: NpcTab = 'buy';
  private toastTimer = 0;

  constructor(
    scene: Phaser.Scene,
    economy: EconomyBridge,
    audio?: SocialAudioBridge,
    player?: SocialPlayerBridge,
  ) {
    this.scene = scene;
    this.economy = economy;
    this.audio = audio;
    this.player = player;
  }

  create(): void {
    this.destroy();
    this.injectStyle();
    this.spawnNpcs();
    this.mountDom();

    this.unsubscribers = [
      eventBus.on('state:changed', () => {
        this.renderHud();
        this.renderHotbar();
        if (this.activePanel) this.renderModal();
      }),
      eventBus.on('time:tick', () => this.renderHud()),
      eventBus.on('toast:show', ({ text, color }) => this.showToast(text, color)),
      eventBus.on('ui:openPanel', ({ panel, contextId }) => {
        this.openPanel(panel, contextId);
      }),
      eventBus.on('player:interact', ({ tileX, tileY }) => {
        const npc = gameStore
          .get()
          .npcs.find((n) => Math.max(Math.abs(n.tileX - tileX), Math.abs(n.tileY - tileY)) <= 1);
        if (npc) {
          this.audio?.play('click');
          this.openPanel('npc', npc.id);
        }
      }),
    ];

    window.addEventListener('keydown', this.handleEscape);
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.destroy, this);
  }

  private injectStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  private spawnNpcs(): void {
    for (const npc of gameStore.get().npcs) {
      const x = npc.tileX * TILE_SIZE + TILE_SIZE / 2;
      const y = npc.tileY * TILE_SIZE + TILE_SIZE / 2;
      const spr = this.scene.add.image(x, y, 'characters', npc.spriteIndex).setDepth(9);
      const label = this.scene.add
        .text(x, y - 10, npc.name, {
          fontFamily: 'monospace',
          fontSize: '7px',
          color: '#ffe89a',
          stroke: '#1b1426',
          strokeThickness: 2,
        })
        .setOrigin(0.5, 1)
        .setResolution(4)
        .setDepth(12);
      this.npcObjects.push(spr, label);
    }
  }

  private mountDom(): void {
    const host = document.getElementById('ui-root') ?? document.body;
    const layer = document.createElement('div');
    layer.id = 'social-ui-layer';

    layer.innerHTML = `
      <div class="pf-hud ui-interactive" id="pf-hud"></div>
      <div class="pf-toast" id="pf-toast"></div>
      <div class="pf-hotbar ui-interactive" id="pf-hotbar"></div>
      <div class="pf-backdrop ui-interactive" id="pf-backdrop">
        <div class="pf-modal" role="dialog" aria-modal="true">
          <div class="pf-modal-head">
            <div class="pf-modal-title" id="pf-modal-title"></div>
            <button type="button" class="pf-close" id="pf-modal-close" aria-label="Закрыть">×</button>
          </div>
          <div class="pf-modal-body" id="pf-modal-body"></div>
        </div>
      </div>
    `;

    host.appendChild(layer);
    this.layerEl = layer;
    this.hudEl = layer.querySelector('#pf-hud');
    this.hotbarEl = layer.querySelector('#pf-hotbar');
    this.toastEl = layer.querySelector('#pf-toast');
    this.backdropEl = layer.querySelector('#pf-backdrop');
    this.modalTitleEl = layer.querySelector('#pf-modal-title');
    this.modalBodyEl = layer.querySelector('#pf-modal-body');

    layer.querySelector('#pf-modal-close')?.addEventListener('click', () => this.openPanel(null));
    this.backdropEl?.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.openPanel(null);
    });

    this.hudEl?.addEventListener('click', this.handleHudClick);
    this.hotbarEl?.addEventListener('click', this.handleHotbarClick);
    this.modalBodyEl?.addEventListener('click', this.handleModalClick);

    this.renderHud();
    this.renderHotbar();
  }

  private renderHud(): void {
    if (!this.hudEl) return;
    const s = gameStore.get();
    const hh = String(s.time.hour).padStart(2, '0');
    const mm = String(s.time.minute).padStart(2, '0');
    const className = CLASS_BONUSES[s.player.classId]?.name ?? s.player.classId;
    const energyPct = Math.round((s.player.energy / Math.max(1, s.player.maxEnergy)) * 100);
    const xpPct = Math.round((s.player.xp / Math.max(1, s.player.xpToNext)) * 100);
    const muted = this.audio?.isMuted() ?? false;

    this.hudEl.innerHTML = `
      <div class="pf-stats">
        <span class="pf-stat-chip"><strong>День ${s.time.day}</strong> · ${hh}:${mm}</span>
        <span class="pf-stat-chip">${esc(className)} · Ур.${s.player.level}
          <span class="pf-bar" title="Опыт: ${s.player.xp}/${s.player.xpToNext}">
            <span class="pf-bar-fill" style="width:${xpPct}%;background:#a855f7"></span>
          </span>
        </span>
        <span class="pf-stat-chip">⚡ ${s.player.energy}/${s.player.maxEnergy}
          <span class="pf-bar">
            <span class="pf-bar-fill" style="width:${energyPct}%;background:#4ade80"></span>
          </span>
        </span>
        <span class="pf-stat-chip" style="color:#fde047">🪙 <strong>${s.player.gold}g</strong></span>
      </div>
      <div class="pf-actions">
        <button type="button" class="pf-btn" data-hud="inventory">Инвентарь</button>
        <button type="button" class="pf-btn" data-hud="craft">Крафт</button>
        <button type="button" class="pf-btn" data-hud="class">Классы</button>
        <button type="button" class="pf-btn pf-btn-gold" data-hud="sleep">Спать ☀</button>
        <button type="button" class="pf-btn" data-hud="save">Сохранить</button>
        <button type="button" class="pf-btn" data-hud="mute" title="Звук">${muted ? '🔇' : '🔊'}</button>
      </div>
    `;
  }

  private renderHotbar(): void {
    if (!this.hotbarEl) return;
    const s = gameStore.get();
    let html = '';
    for (let i = 0; i < 6; i += 1) {
      const slot = s.inventory[i];
      const item = slot ? ITEMS[slot.itemId] : undefined;
      const selected = s.selectedSlot === i ? ' is-selected' : '';
      const title = item ? `${item.name} (${slot.quantity})` : `Пустой слот ${i + 1}`;
      html += `
        <button type="button" class="pf-slot${selected}" data-slot="${i}" title="${esc(title)}">
          <span class="pf-slot-num">${i + 1}</span>
          ${item ? itemIconHtml(item.iconIndex) : ''}
          ${slot ? `<span class="pf-slot-qty">${slot.quantity}</span>` : ''}
        </button>
      `;
    }
    this.hotbarEl.innerHTML = html;
  }

  private openPanel(panel: PanelId, contextId?: string): void {
    if (panel && this.activePanel === panel && this.panelContextId === contextId) {
      this.activePanel = null;
      this.panelContextId = undefined;
    } else {
      this.activePanel = panel === 'shop' ? 'npc' : panel;
      this.panelContextId = contextId;
      if (this.activePanel === 'npc') this.npcTab = 'buy';
    }

    if (!this.backdropEl) return;
    if (this.activePanel) {
      this.backdropEl.classList.add('is-open');
      this.renderModal();
    } else {
      this.backdropEl.classList.remove('is-open');
    }
  }

  private renderModal(): void {
    if (!this.modalTitleEl || !this.modalBodyEl || !this.activePanel) return;

    if (this.activePanel === 'inventory') {
      this.modalTitleEl.textContent = '🎒 Инвентарь';
      this.renderInventoryModal();
    } else if (this.activePanel === 'craft') {
      this.modalTitleEl.textContent = '⚒ Ремёсла и крафт';
      this.renderCraftModal();
    } else if (this.activePanel === 'npc') {
      this.renderNpcModal();
    } else if (this.activePanel === 'class') {
      this.modalTitleEl.textContent = '★ Классы и навыки';
      this.renderClassModal();
    }
  }

  private renderInventoryModal(): void {
    if (!this.modalBodyEl) return;
    const s = gameStore.get();
    if (s.inventory.length === 0) {
      this.modalBodyEl.innerHTML = '<p class="pf-muted">Инвентарь пуст. Соберите урожай, руду или купите семена в лавке.</p>';
      return;
    }

    this.modalBodyEl.innerHTML = s.inventory
      .map((slot, index) => {
        const item = ITEMS[slot.itemId];
        if (!item) return '';
        const isEquipped = s.selectedSlot === index;
        return `
          <div class="pf-row">
            <div class="pf-row-left">
              ${itemIconHtml(item.iconIndex)}
              <div>
                <div><strong>${esc(item.name)}</strong> ×${slot.quantity} ${isEquipped ? '<span style="color:#fde047">[В руке]</span>' : ''}</div>
                <div class="pf-muted">${esc(item.description)}</div>
              </div>
            </div>
            <div class="pf-row-actions">
              <button type="button" class="pf-btn" data-equip="${index}">В руку</button>
              ${
                item.energyRestore
                  ? `<button type="button" class="pf-btn pf-btn-green" data-eat="${esc(item.id)}">Съесть +${item.energyRestore}⚡</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  private renderCraftModal(): void {
    if (!this.modalBodyEl) return;
    const s = gameStore.get();
    const qtyOf = (itemId: string): number =>
      s.inventory.find((slot) => slot.itemId === itemId)?.quantity ?? 0;

    const filterNote =
      this.panelContextId && this.panelContextId in STATION_LABELS
        ? `<div class="pf-muted">Станция рядом: <strong>${STATION_LABELS[this.panelContextId as keyof typeof STATION_LABELS]}</strong> (показаны все рецепты)</div>`
        : '';

    const rows = RECIPES.map((recipe) => {
      const outItem = ITEMS[recipe.output.itemId];
      const can = this.economy.canCraft(recipe.id);
      const ingHtml = recipe.ingredients
        .map((ing) => {
          const have = qtyOf(ing.itemId);
          const ok = have >= ing.quantity;
          const name = ITEMS[ing.itemId]?.name ?? ing.itemId;
          return `<span style="color:${ok ? '#4ade80' : '#f87171'}">${esc(name)} ${have}/${ing.quantity}</span>`;
        })
        .join(' · ');

      return `
        <div class="pf-row">
          <div class="pf-row-left">
            ${outItem ? itemIconHtml(outItem.iconIndex) : ''}
            <div>
              <div><strong>${esc(recipe.name)}</strong> <span class="pf-muted">[${STATION_LABELS[recipe.station]}]</span></div>
              <div class="pf-muted">${ingHtml} · +${recipe.craftXp} XP</div>
            </div>
          </div>
          <div class="pf-row-actions">
            <button type="button" class="pf-btn pf-btn-gold" data-craft="${esc(recipe.id)}" ${can ? '' : 'disabled'}>Создать</button>
          </div>
        </div>
      `;
    }).join('');

    this.modalBodyEl.innerHTML = filterNote + rows;
  }

  private renderNpcModal(): void {
    if (!this.modalTitleEl || !this.modalBodyEl) return;
    const s = gameStore.get();
    const npc = s.npcs.find((n) => n.id === this.panelContextId) ?? s.npcs[0];
    if (!npc) return;

    this.modalTitleEl.textContent = `${npc.name} — ${ROLE_LABELS[npc.role]}`;
    const hearts = Math.min(10, Math.floor(npc.affinity / 10));
    const heartStr = '♥'.repeat(hearts) + '♡'.repeat(10 - hearts);

    let tabBody = '';
    if (this.npcTab === 'buy') {
      const catalog = this.economy.getShopCatalog(npc.role);
      tabBody = catalog
        .map((itemId) => {
          const item = ITEMS[itemId];
          if (!item) return '';
          const price = this.economy.getPrice(itemId);
          const trend = this.economy.getPriceTrend(itemId);
          const trendHtml =
            trend === 'up'
              ? '<span style="color:#4ade80">▲</span>'
              : trend === 'down'
                ? '<span style="color:#f87171">▼</span>'
                : '<span style="color:#9ca3af">•</span>';
          const canBuy = s.player.gold >= price;
          return `
            <div class="pf-row">
              <div class="pf-row-left">
                ${itemIconHtml(item.iconIndex)}
                <div>
                  <div><strong>${esc(item.name)}</strong> ${trendHtml}</div>
                  <div class="pf-muted">${esc(item.description)}</div>
                </div>
              </div>
              <div class="pf-row-actions">
                <button type="button" class="pf-btn pf-btn-gold" data-buy="${esc(itemId)}" ${canBuy ? '' : 'disabled'}>${price}g</button>
              </div>
            </div>
          `;
        })
        .join('');
    } else if (this.npcTab === 'sell') {
      if (s.inventory.length === 0) {
        tabBody = '<p class="pf-muted">Нечего продать.</p>';
      } else {
        tabBody = s.inventory
          .map((slot) => {
            const item = ITEMS[slot.itemId];
            if (!item) return '';
            const price = this.economy.getSellPrice(slot.itemId);
            return `
              <div class="pf-row">
                <div class="pf-row-left">
                  ${itemIconHtml(item.iconIndex)}
                  <div>
                    <div><strong>${esc(item.name)}</strong> ×${slot.quantity}</div>
                    <div class="pf-muted">Цена продажи: ${price}g за шт.</div>
                  </div>
                </div>
                <div class="pf-row-actions">
                  <button type="button" class="pf-btn pf-btn-green" data-sell="${esc(slot.itemId)}" data-qty="1">1 (${price}g)</button>
                  ${
                    slot.quantity > 1
                      ? `<button type="button" class="pf-btn pf-btn-gold" data-sell="${esc(slot.itemId)}" data-qty="${slot.quantity}">Всё (${price * slot.quantity}g)</button>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('');
      }
    } else {
      if (npc.giftedToday) {
        tabBody = '<p class="pf-muted">Сегодня вы уже дарили подарок этому жителю. Попробуйте завтра!</p>';
      } else if (s.inventory.length === 0) {
        tabBody = '<p class="pf-muted">У вас нет предметов для подарка.</p>';
      } else {
        tabBody = s.inventory
          .map((slot) => {
            const item = ITEMS[slot.itemId];
            if (!item) return '';
            return `
              <div class="pf-row">
                <div class="pf-row-left">
                  ${itemIconHtml(item.iconIndex)}
                  <div><strong>${esc(item.name)}</strong> ×${slot.quantity}</div>
                </div>
                <div class="pf-row-actions">
                  <button type="button" class="pf-btn pf-btn-gold" data-gift-npc="${esc(npc.id)}" data-gift-item="${esc(slot.itemId)}">Подарить</button>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    this.modalBodyEl.innerHTML = `
      <div class="pf-row">
        <div class="pf-row-left">
          <span class="pf-npc-portrait" style="background-position:-${npc.spriteIndex * 48}px 0"></span>
          <div>
            <div style="color:#f472b6;letter-spacing:1px">${heartStr} <span class="pf-muted">(${npc.affinity}/100)</span></div>
            <div style="margin-top:4px">${esc(npcGreeting(npc))}</div>
          </div>
        </div>
      </div>
      <div class="pf-tabs">
        <button type="button" class="pf-tab${this.npcTab === 'buy' ? ' is-active' : ''}" data-npc-tab="buy">Купить</button>
        <button type="button" class="pf-tab${this.npcTab === 'sell' ? ' is-active' : ''}" data-npc-tab="sell">Продать</button>
        <button type="button" class="pf-tab${this.npcTab === 'gift' ? ' is-active' : ''}" data-npc-tab="gift">Подарить 🎁</button>
      </div>
      ${tabBody}
    `;
  }

  private renderClassModal(): void {
    if (!this.modalBodyEl) return;
    const p = gameStore.get().player;
    const classes: PlayerClassId[] = ['farmer', 'miner', 'merchant', 'artisan'];

    const cards = classes
      .map((id) => {
        const info = CLASS_BONUSES[id];
        const active = p.classId === id;
        return `
          <div class="pf-card${active ? ' is-active' : ''}">
            <div><strong>${esc(info.name)}</strong> ${active ? '<span style="color:#fde047">[Активен]</span>' : ''}</div>
            <div class="pf-muted">${esc(info.description)}</div>
            <button type="button" class="pf-btn ${active ? '' : 'pf-btn-gold'}" data-class="${id}" ${active ? 'disabled' : ''}>
              ${active ? 'Выбран' : 'Выбрать'}
            </button>
          </div>
        `;
      })
      .join('');

    const skills = (Object.keys(SKILL_LABELS) as Array<keyof PlayerState['skills']>)
      .map((key) => {
        const lvl = p.skills[key];
        const pct = Math.min(100, lvl * 10);
        return `
          <div class="pf-row">
            <span>${SKILL_LABELS[key]}</span>
            <div class="pf-row-actions">
              <span class="pf-bar" style="width:110px"><span class="pf-bar-fill" style="width:${pct}%;background:#38bdf8"></span></span>
              <strong>Ур. ${lvl}</strong>
            </div>
          </div>
        `;
      })
      .join('');

    this.modalBodyEl.innerHTML = `
      <div class="pf-grid-2">${cards}</div>
      <div style="font-weight:700;color:#fde047;margin-top:4px">Навыки персонажа</div>
      ${skills}
    `;
  }

  private readonly handleHudClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-hud]');
    if (!btn) return;
    const action = btn.dataset.hud;
    this.audio?.play('click');

    if (action === 'inventory' || action === 'craft' || action === 'class') {
      this.openPanel(action);
    } else if (action === 'sleep') {
      this.openPanel(null);
      this.economy.sleepToNextDay();
    } else if (action === 'save') {
      gameStore.save();
      this.showToast('Игра сохранена!', '#4ade80');
    } else if (action === 'mute') {
      this.audio?.toggleMute();
      this.renderHud();
    }
  };

  private readonly handleHotbarClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
    if (!btn) return;
    const idx = Number(btn.dataset.slot);
    if (!Number.isInteger(idx) || idx < 0 || idx > 5) return;
    this.audio?.play('click');
    gameStore.update((s) => {
      s.selectedSlot = idx;
    });
  };

  private readonly handleModalClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!btn) return;

    if (btn.dataset.equip !== undefined) {
      const idx = Number(btn.dataset.equip);
      gameStore.update((s) => {
        if (idx >= 6 && idx < s.inventory.length) {
          const [picked] = s.inventory.splice(idx, 1);
          s.inventory.unshift(picked);
          s.selectedSlot = 0;
        } else {
          s.selectedSlot = Math.max(0, Math.min(5, idx));
        }
      });
      this.audio?.play('click');
      return;
    }

    if (btn.dataset.eat) {
      this.economy.consumeItem(btn.dataset.eat);
      return;
    }

    if (btn.dataset.craft) {
      this.economy.craft(btn.dataset.craft);
      return;
    }

    if (btn.dataset.npcTab) {
      this.npcTab = btn.dataset.npcTab as NpcTab;
      this.audio?.play('click');
      this.renderModal();
      return;
    }

    if (btn.dataset.buy) {
      this.economy.buyItem(btn.dataset.buy, 1);
      return;
    }

    if (btn.dataset.sell) {
      const qty = Number(btn.dataset.qty ?? 1);
      this.economy.sellItem(btn.dataset.sell, qty);
      return;
    }

    if (btn.dataset.giftNpc && btn.dataset.giftItem) {
      this.economy.giveGift(btn.dataset.giftNpc, btn.dataset.giftItem);
      return;
    }

    if (btn.dataset.class) {
      const classId = btn.dataset.class as PlayerClassId;
      if (this.player) {
        this.player.selectClass(classId);
      } else {
        const bonus = CLASS_BONUSES[classId];
        gameStore.update((s) => {
          s.player.classId = classId;
          s.player.maxEnergy = 100 + bonus.maxEnergyBonus;
          s.player.energy = Math.min(s.player.energy, s.player.maxEnergy);
        });
        gameStore.save();
        eventBus.emit('toast:show', { text: `Выбран класс: ${bonus.name}`, color: '#ffd54a' });
      }
    }
  };

  private readonly handleEscape = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.activePanel) {
      this.openPanel(null);
    }
  };

  private showToast(text: string, color = '#facc15'): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.style.borderColor = color;
    this.toastEl.style.display = 'block';
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = 'none';
    }, 2600);
  }

  private destroy(): void {
    window.clearTimeout(this.toastTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleEscape);
    }
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
    this.npcObjects.forEach((obj) => obj.destroy());
    this.npcObjects = [];
    this.layerEl?.remove();
    this.layerEl = null;
    this.hudEl = null;
    this.hotbarEl = null;
    this.toastEl = null;
    this.backdropEl = null;
    this.modalTitleEl = null;
    this.modalBodyEl = null;
    this.activePanel = null;
  }
}
