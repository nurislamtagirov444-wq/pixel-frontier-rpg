// src/modules/social_ui/Sprint2UiModule.ts
// Панель мира и меню Спринта 2/v0.3:
//  - Встроена прямо в общий flex-контейнер #pf-top-dock (НОЛЬ перекрытий с #pf-hud на телефоне);
//  - НОЛЬ Unicode-эмодзи: все иконки из public/assets/ui_icons.png через uiIcon();
//  - Честный геймплей: убран чит-заброс удочки из меню и телепорт в шахту из деревни.

import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { ITEMS } from '../../shared/itemDatabase';
import { uiIcon, type UiIconName } from '../../shared/uiIcons';
import type { DungeonModule } from '../dungeon/DungeonModule';
import type { ZoneId } from '../world/WorldModule';
import { getSeasonLabelRu, getWeatherLabelRu, type WeatherModule } from '../weather/WeatherModule';
import {
  GENERATORS,
  RIG_TIERS,
  type GeneratorType,
  type IndustrialMiningModule,
  type OreType,
  type RigTier,
} from '../estate/IndustrialMiningModule';
import { STALL_TIERS, type TradeEmpireModule } from '../trade/TradeEmpireModule';
import type { VillageLifeModule } from '../social/VillageLifeModule';
import { HOME_TIERS, type HeroProgressModule, type Modifiers } from '../progression/HeroProgressModule';
import { ROD_TIERS, type FishingModule } from '../fishing/FishingModule';
import type { MusicModule } from '../audio/MusicModule';
import { ensureTopDock } from './SocialUiModule';

export interface Sprint2Services {
  dungeon: DungeonModule;
  weather: WeatherModule;
  mining: IndustrialMiningModule;
  trade: TradeEmpireModule;
  village: VillageLifeModule;
  progress: HeroProgressModule;
  fishing: FishingModule;
  music: MusicModule;
}

type TabId = 'village' | 'mining' | 'trade' | 'hero' | 'world';

const STYLE_ID = 'pf-sprint2-ui-style';

const ZONE_LABELS: Record<ZoneId, string> = {
  village: 'Деревня',
  quarry: 'Горный карьер',
  dungeon: 'Подземелье',
};

const CSS = `
.pf2-bar {
  position: static;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 6px;
  padding: 4px 8px;
  background: rgba(20, 16, 32, 0.92);
  border: 2px solid #594b7d;
  border-radius: 7px;
  pointer-events: auto;
  font-family: 'Pixelify Sans', monospace;
}
.pf2-bar-left, .pf2-bar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.pf2-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  background: rgba(34, 28, 52, 0.92);
  color: #e2e8f0;
  border: 1px solid #6366f1;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.pf2-chip-zone {
  border-color: #38bdf8;
  color: #bae6fd;
}
.pf2-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  background: #312554;
  color: #fef08a;
  border: 2px solid #eab308;
  border-radius: 6px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.pf2-btn:active { transform: scale(0.96); }
.pf2-btn-sm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px 8px;
  font-size: 12px;
  background: #2b2342;
  color: #f8fafc;
  border: 2px solid #7c6bb0;
  border-radius: 6px;
  font-family: inherit;
  font-weight: 700;
  cursor: pointer;
}
.pf2-btn-sm:disabled { opacity: 0.45; cursor: not-allowed; }
.pf2-btn-gold { background: #594417; border-color: #eab308; color: #fff6d6; }
.pf2-btn-green { background: #1d4a2f; border-color: #4ade80; color: #dcfce7; }
.pf2-backdrop {
  position: fixed;
  inset: 0;
  z-index: 84;
  background: rgba(8, 6, 16, 0.78);
  display: none;
  align-items: center;
  justify-content: center;
  padding: 10px;
  pointer-events: auto;
  font-family: 'Pixelify Sans', monospace;
  color: #f4f1ea;
}
.pf2-backdrop.is-open { display: flex; }
.pf2-modal {
  width: min(96vw, 620px);
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  background: #1a1626;
  border: 3px solid #eab308;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.75);
}
.pf2-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  background: #261f38;
  border-bottom: 2px solid #594b7d;
}
.pf2-head-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 16px;
  font-weight: 700;
  color: #fde047;
}
.pf2-tabs {
  display: flex;
  gap: 5px;
  padding: 8px 10px;
  background: #211b30;
  border-bottom: 1px solid #453a63;
  overflow-x: auto;
}
.pf2-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  background: #2a2240;
  color: #cbd5e1;
  border: 2px solid #5a4b80;
  border-radius: 6px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.pf2-tab.is-active { background: #523e16; border-color: #eab308; color: #fde047; }
.pf2-body {
  padding: 12px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
}
.pf2-section {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: #fde047;
  margin-top: 2px;
}
.pf2-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(154, 134, 207, 0.3);
  border-radius: 7px;
  flex-wrap: wrap;
}
.pf2-muted { color: #b7accf; font-size: 12px; }
@media (max-width: 640px) {
  .pf2-bar { padding: 3px 5px; gap: 3px 4px; }
  .pf2-chip { font-size: 10px; padding: 2px 5px; }
  .pf2-btn { font-size: 11px; padding: 3px 6px; }
  .pf2-btn-sm { font-size: 11px; padding: 3px 6px; }
}
`;

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBonus(bonus: Partial<Modifiers>): string {
  const parts: string[] = [];
  if (bonus.cropYield) parts.push(`+${Math.round(bonus.cropYield * 100)}% урожая`);
  if (bonus.oreYield) parts.push(`+${Math.round(bonus.oreYield * 100)}% руды`);
  if (bonus.sellPrice) parts.push(`+${Math.round(bonus.sellPrice * 100)}% продаж`);
  if (bonus.xp) parts.push(`+${Math.round(bonus.xp * 100)}% XP`);
  if (bonus.maxEnergy) parts.push(`+${bonus.maxEnergy} макс. энергии`);
  return parts.join(', ');
}

function clampTier(tier: number): RigTier {
  if (tier <= 1) return 1;
  if (tier === 2) return 2;
  if (tier === 3) return 3;
  if (tier === 4) return 4;
  return 5;
}

export class Sprint2UiModule {
  private readonly scene: Phaser.Scene;
  private readonly svc: Sprint2Services;

  private zone: ZoneId = 'village';
  private barEl: HTMLDivElement | null = null;
  private backdropEl: HTMLDivElement | null = null;
  private tabsEl: HTMLDivElement | null = null;
  private bodyEl: HTMLDivElement | null = null;
  private activeTab: TabId = 'village';
  private isOpen = false;
  private unsubscribers: Array<() => void> = [];

  constructor(scene: Phaser.Scene, services: Sprint2Services) {
    this.scene = scene;
    this.svc = services;
  }

  create(): void {
    this.destroy();
    this.injectStyle();
    this.mount();

    this.unsubscribers = [
      eventBus.on('state:changed', () => {
        this.renderBar();
        if (this.isOpen) this.renderBody();
      }),
      eventBus.on('time:newDay', () => {
        this.renderBar();
        if (this.isOpen) this.renderBody();
      }),
    ];

    window.addEventListener('keydown', this.handleEsc);
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.destroy, this);
  }

  setZone(zone: ZoneId): void {
    this.zone = zone;
    this.renderBar();
    if (this.isOpen) this.renderBody();
  }

  private injectStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  private mount(): void {
    const host = document.getElementById('ui-root') ?? document.body;
    const dock = ensureTopDock();

    const bar = document.createElement('div');
    bar.className = 'pf2-bar ui-interactive';
    bar.addEventListener('click', this.handleBarClick);

    const toastEl = dock.querySelector('#pf-toast');
    if (toastEl) {
      dock.insertBefore(bar, toastEl);
    } else {
      dock.appendChild(bar);
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'pf2-backdrop ui-interactive';
    backdrop.innerHTML = `
      <div class="pf2-modal" role="dialog" aria-modal="true">
        <div class="pf2-head">
          <div class="pf2-head-title">${uiIcon('world_map', 18)} Мир Pixel Frontier v0.3</div>
          <button type="button" class="pf2-btn-sm" data-s2-close="1" aria-label="Закрыть">${uiIcon('close_x', 14)}</button>
        </div>
        <div class="pf2-tabs" id="pf2-tabs"></div>
        <div class="pf2-body" id="pf2-body"></div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.setOpen(false);
    });
    backdrop.querySelector('[data-s2-close]')?.addEventListener('click', () => this.setOpen(false));

    host.append(backdrop);
    this.barEl = bar;
    this.backdropEl = backdrop;
    this.tabsEl = backdrop.querySelector('#pf2-tabs');
    this.bodyEl = backdrop.querySelector('#pf2-body');

    this.tabsEl?.addEventListener('click', this.handleTabClick);
    this.bodyEl?.addEventListener('click', this.handleBodyClick);

    this.renderBar();
    this.renderTabs();
  }

  private setOpen(open: boolean): void {
    this.isOpen = open;
    if (!this.backdropEl) return;
    this.backdropEl.classList.toggle('is-open', open);
    if (open) {
      this.renderTabs();
      this.renderBody();
    }
  }

  private renderBar(): void {
    if (!this.barEl) return;
    const w = this.svc.weather.getState();
    const seasonRu = getSeasonLabelRu(w.season);
    const weatherRu = getWeatherLabelRu(w.weather);
    const musicOn = this.svc.music.isEnabled();
    const inDungeon = this.svc.dungeon.isActive();
    const title = this.svc.progress.getEquippedTitle();
    const zoneLabel = inDungeon ? `Шахта эт.${this.svc.dungeon.getFloor()}` : ZONE_LABELS[this.zone];

    this.barEl.innerHTML = `
      <div class="pf2-bar-left">
        <span class="pf2-chip pf2-chip-zone">${esc(zoneLabel)}</span>
        <span class="pf2-chip">${esc(seasonRu)} ${w.seasonDay}/14 · ${esc(weatherRu)}</span>
        ${title ? `<span class="pf2-chip" style="border-color:#eab308;color:#fde047">${uiIcon('trophy', 12)} ${esc(title)}</span>` : ''}
      </div>
      <div class="pf2-bar-right">
        ${inDungeon ? `<button type="button" class="pf2-btn" data-bar="exit-dungeon">В карьер</button>` : ''}
        <button type="button" class="pf2-btn" data-bar="open-menu">${uiIcon('world_map', 14)} Мир</button>
        <button type="button" class="pf2-btn-sm" data-bar="toggle-music" title="Музыка" aria-label="Музыка">${uiIcon(musicOn ? 'music_on' : 'music_off', 14)}</button>
      </div>
    `;
  }

  private renderTabs(): void {
    if (!this.tabsEl) return;
    const tabs: ReadonlyArray<{ id: TabId; icon: UiIconName; label: string }> = [
      { id: 'village', icon: 'quest_scroll', label: 'Деревня' },
      { id: 'mining', icon: 'pickaxe', label: 'Ферма' },
      { id: 'trade', icon: 'scales', label: 'Биржа' },
      { id: 'hero', icon: 'house', label: 'Герой' },
      { id: 'world', icon: 'rod', label: 'Рыбалка и Шахта' },
    ];
    this.tabsEl.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="pf2-tab${this.activeTab === t.id ? ' is-active' : ''}" data-tab="${t.id}">${uiIcon(t.icon, 14)} ${t.label}</button>`,
      )
      .join('');
  }

  private renderBody(): void {
    if (!this.bodyEl) return;
    if (this.activeTab === 'village') this.renderVillageTab();
    else if (this.activeTab === 'mining') this.renderMiningTab();
    else if (this.activeTab === 'trade') this.renderTradeTab();
    else if (this.activeTab === 'hero') this.renderHeroTab();
    else this.renderWorldTab();
  }

  private renderVillageTab(): void {
    if (!this.bodyEl) return;
    const quests = this.svc.village.getQuests();
    const day = gameStore.get().time.day;

    const questRows = quests
      .map((q) => {
        const itemName = ITEMS[q.itemId]?.name ?? q.itemId;
        const can = this.svc.village.canCompleteQuest(q.id);
        return `
          <div class="pf2-row">
            <div>
              <div><strong>${esc(q.title)}</strong> ${q.completed ? '<span style="color:#4ade80">[Выполнено]</span>' : ''}</div>
              <div class="pf2-muted">Нужно: ${esc(itemName)} ×${q.quantity} · Награда: ${q.rewardGold}g, +${q.rewardXp} XP, +${q.rewardAffinity} дружбы</div>
            </div>
            <button type="button" class="pf2-btn-sm pf2-btn-gold" data-quest="${esc(q.id)}" ${can ? '' : 'disabled'}>Сдать</button>
          </div>
        `;
      })
      .join('');

    const npcs = gameStore.get().npcs;
    const npcRows = npcs
      .map((npc) => {
        const rel = this.svc.village.getRelationshipInfo(npc.id);
        const bday = this.svc.village.isBirthday(npc.id, day);
        const heartEv = this.svc.village.getHeartEvent(npc.id);
        const dlg = this.svc.village.startDialogue(npc.id);
        const replies = dlg
          ? dlg.replies
              .map(
                (replyText, idx) =>
                  `<button type="button" class="pf2-btn-sm" data-reply-npc="${esc(npc.id)}" data-reply-idx="${idx}">${esc(replyText)}</button>`,
              )
              .join(' ')
          : '<span class="pf2-muted">Сегодня уже пообщались</span>';

        return `
          <div class="pf2-row">
            <div style="flex:1;min-width:200px">
              <div><strong>${esc(npc.name)}</strong> ${rel ? `· ${esc(rel.title)} (скидка ${rel.discountPercent}%)` : ''} ${bday ? '<span style="color:#fde047">[День рождения]</span>' : ''}</div>
              ${dlg ? `<div class="pf2-muted" style="margin:3px 0">${esc(dlg.text)}</div>` : ''}
              <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px">${replies}</div>
            </div>
            ${heartEv ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-heart-npc="${esc(npc.id)}">${uiIcon('heart_full', 12)} Событие (${heartEv.threshold})</button>` : ''}
          </div>
        `;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="pf2-section">${uiIcon('quest_scroll', 14)} Ежедневная доска заказов (День ${day})</div>
      ${questRows || '<div class="pf2-muted">Заказов пока нет.</div>'}
      <div class="pf2-section">${uiIcon('heart_full', 14)} Жители деревни</div>
      ${npcRows}
    `;
  }

  private renderMiningTab(): void {
    if (!this.bodyEl) return;
    const power = this.svc.mining.getPowerStatus();
    const rigs = gameStore.get().miningRigs;
    const proj = this.svc.mining.getDailyProjection();

    const genButtons = (Object.keys(GENERATORS) as GeneratorType[])
      .filter((t) => t !== 'hand_crank')
      .map((t) => {
        const g = GENERATORS[t];
        return `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-gen="${t}">+ ${esc(g.name)} (${g.power} кВт, ${g.gold}g)</button>`;
      })
      .join(' ');

    const rigRows = rigs
      .map((rig) => {
        const st = this.svc.mining.getRigStatus(rig.id);
        const tier = clampTier(rig.tier);
        const tierCfg = RIG_TIERS[tier];
        const repairCost = this.svc.mining.getRepairCost(rig.id);
        const oreBtns = tierCfg.unlockedOres
          .map(
            (ore: OreType) =>
              `<button type="button" class="pf2-btn-sm${rig.oreType === ore ? ' pf2-btn-gold' : ''}" data-rig-ore="${esc(rig.id)}" data-ore="${ore}">${ore.replace('_ore', '')}</button>`,
          )
          .join(' ');

        return `
          <div class="pf2-row">
            <div>
              <div><strong>Бур #${esc(rig.id)}</strong> · Tier ${tier} (${esc(tierCfg.name)}) · Руда: ${rig.storedAmount}/${rig.capacity}</div>
              <div class="pf2-muted">Прочность: ${st.durability}% · Разгон: ${st.overclocked ? 'ВКЛ (+50%)' : 'выкл'}</div>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${oreBtns}</div>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${tier < 5 ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-rig-up="${esc(rig.id)}">Улучшить</button>` : ''}
              <button type="button" class="pf2-btn-sm" data-rig-oc="${esc(rig.id)}">${st.overclocked ? 'Снять разгон' : 'Разгон'}</button>
              ${repairCost > 0 ? `<button type="button" class="pf2-btn-sm pf2-btn-green" data-rig-rep="${esc(rig.id)}">Ремонт (${repairCost}g)</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const projSummary = Object.entries(proj.totals)
      .map(([k, v]) => `${k}: +${v}`)
      .join(', ');

    this.bodyEl.innerHTML = `
      <div class="pf2-row">
        <div>
          <div>${uiIcon('energy', 13)} <strong>Энергосеть:</strong> ${power.generated} / ${power.consumed} кВт (КПД ${Math.round(power.efficiency * 100)}%)</div>
          <div class="pf2-muted">Прогноз добычи/день: ${esc(projSummary || 'пока нет буров')}</div>
        </div>
        <button type="button" class="pf2-btn-sm pf2-btn-green" data-collect-rigs="1">Собрать со всех буров</button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${genButtons}</div>
      <div class="pf2-section">${uiIcon('pickaxe', 14)} Авто-буры (${rigs.length})</div>
      ${rigRows || '<div class="pf2-muted">Идите через восточные ворота в горный карьер, чтобы добыть руду и поставить авто-буры.</div>'}
    `;
  }

  private renderTradeTab(): void {
    if (!this.bodyEl) return;
    const stall = this.svc.trade.getStall();
    const nextTier = STALL_TIERS.find((t) => t.tier === stall.tier + 1);
    const ev = this.svc.trade.getActiveEvent();
    const listings = this.svc.trade.getListings();
    const contracts = this.svc.trade.getContracts();
    const fin = this.svc.trade.getFinancialReport();
    const inv = gameStore.get().inventory;

    const listingRows = listings
      .map((l) => {
        const name = ITEMS[l.itemId]?.name ?? l.itemId;
        return `
          <div class="pf2-row">
            <div><strong>${esc(name)}</strong> ×${l.quantity} · наценка ${l.markupPercent}%</div>
            <button type="button" class="pf2-btn-sm" data-cancel-lot="${esc(l.id)}">Снять</button>
          </div>
        `;
      })
      .join('');

    const quickListRows = inv
      .slice(0, 6)
      .map((slot) => {
        const item = ITEMS[slot.itemId];
        if (!item) return '';
        const price = this.svc.trade.getEffectivePrice(slot.itemId);
        return `
          <div class="pf2-row">
            <div><strong>${esc(item.name)}</strong> ×${slot.quantity} <span class="pf2-muted">(рынок ~${price}g)</span></div>
            <button type="button" class="pf2-btn-sm pf2-btn-gold" data-list-item="${esc(slot.itemId)}">Выставить 1 шт. (115%)</button>
          </div>
        `;
      })
      .join('');

    const contractRows = contracts
      .map((c) => {
        const name = ITEMS[c.itemId]?.name ?? c.itemId;
        return `
          <div class="pf2-row">
            <div>
              <div><strong>${esc(c.client)}</strong> <span class="pf2-muted">[${c.status}]</span></div>
              <div class="pf2-muted">${esc(name)} ×${c.quantity}${c.deadlineDay ? ` до дня ${c.deadlineDay}` : ''} · Награда: ${c.reward}g</div>
            </div>
            ${
              c.status === 'offered'
                ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-accept-c="${esc(c.id)}">Взять</button>`
                : c.status === 'active'
                  ? `<button type="button" class="pf2-btn-sm pf2-btn-green" data-deliver-c="${esc(c.id)}">Доставить</button>`
                  : ''
            }
          </div>
        `;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="pf2-row">
        <div>
          <div>${uiIcon('scales', 13)} <strong>${esc(stall.name)}</strong> (Tier ${stall.tier}, слотов ${listings.length}/${stall.slots})</div>
          <div class="pf2-muted">Событие рынка: <strong>${ev ? esc(ev.title) : 'Обычный день'}</strong> · Чистая прибыль: ${fin.netProfit}g</div>
        </div>
        ${nextTier ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-up-stall="1">Улучшить (${nextTier.upgradeCost}g)</button>` : ''}
      </div>
      <div class="pf2-section">Витрина вашей лавки</div>
      ${listingRows || '<div class="pf2-muted">Витрина пуста. Выставите товар ниже — NPC купят его на следующий день.</div>'}
      ${quickListRows}
      <div class="pf2-section">Оптовые контракты</div>
      ${contractRows || '<div class="pf2-muted">Новые контракты появятся завтра.</div>'}
    `;
  }

  private renderHeroTab(): void {
    if (!this.bodyEl) return;
    const pts = this.svc.progress.getAvailablePoints();
    const talents = this.svc.progress.getTalentTree();
    const home = this.svc.progress.getHomeInfo();
    const achs = this.svc.progress.getAchievements();
    const titles = this.svc.progress.getUnlockedTitles();
    const equipped = this.svc.progress.getEquippedTitle();

    const talentRows = talents
      .map(
        (t) => `
          <div class="pf2-row">
            <div>
              <div><strong>${esc(t.name)}</strong> <span class="pf2-muted">[${t.branch}]</span> ${t.unlocked ? '<span style="color:#4ade80">[OK]</span>' : ''}</div>
              <div class="pf2-muted">${esc(formatBonus(t.bonus))}</div>
            </div>
            ${
              t.unlocked
                ? ''
                : `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-talent="${esc(t.id)}" ${t.available ? '' : 'disabled'}>Открыть</button>`
            }
          </div>
        `,
      )
      .join('');

    const furnRows = home.furniture
      .map(
        (f) => `
        <div class="pf2-row">
          <div>
            <div><strong>${esc(f.name)}</strong> ${f.owned ? '<span style="color:#4ade80">[Куплено]</span>' : ''}</div>
            <div class="pf2-muted">${esc(formatBonus(f.bonus))}</div>
          </div>
          ${f.owned ? '' : `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-furn="${esc(f.id)}">${f.cost}g</button>`}
        </div>
      `,
      )
      .join('');

    const titleBtns = titles
      .map(
        (t) =>
          `<button type="button" class="pf2-btn-sm${equipped === t ? ' pf2-btn-gold' : ''}" data-title="${esc(t)}">${esc(t)}</button>`,
      )
      .join(' ');

    const unlockedCount = achs.filter((a) => a.unlocked).length;

    this.bodyEl.innerHTML = `
      <div class="pf2-row">
        <div>
          <div>${uiIcon('house', 14)} <strong>${esc(home.tier.name)}</strong> (Ур. ${home.tier.level}/${HOME_TIERS.length})</div>
          <div class="pf2-muted">Очки талантов: <strong>${pts}</strong> · Достижения: ${unlockedCount}/${achs.length}</div>
        </div>
        <div style="display:flex;gap:5px">
          ${home.nextTier ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-up-home="1">Дом ур.${home.nextTier.level} (${home.nextTier.cost}g)</button>` : ''}
          <button type="button" class="pf2-btn-sm" data-respec="1">Сброс (120g)</button>
        </div>
      </div>
      ${titles.length > 0 ? `<div class="pf2-section">${uiIcon('trophy', 14)} Титулы</div><div style="display:flex;gap:5px;flex-wrap:wrap">${titleBtns}</div>` : ''}
      <div class="pf2-section">${uiIcon('house', 14)} Мебель дома</div>
      ${furnRows}
      <div class="pf2-section">${uiIcon('star', 14)} Дерево талантов (12)</div>
      ${talentRows}
    `;
  }

  private renderWorldTab(): void {
    if (!this.bodyEl) return;
    const rod = this.svc.fishing.getRodTier();
    const nextRod = ROD_TIERS.find((r) => r.tier === rod.tier + 1);
    const bag = this.svc.fishing.getCatchBag();
    const inDungeon = this.svc.dungeon.isActive();

    const bagRows = bag
      .map(
        ({ fish, quantity }) => `
          <div class="pf2-row">
            <div><strong>${esc(fish.name)}</strong> ×${quantity} <span class="pf2-muted">(${fish.price}g)</span></div>
            ${
              fish.energyRestore > 0
                ? `<button type="button" class="pf2-btn-sm pf2-btn-green" data-eat-fish="${esc(fish.id)}">Съесть +${fish.energyRestore}${uiIcon('energy', 12)}</button>`
                : ''
            }
          </div>
        `,
      )
      .join('');

    this.bodyEl.innerHTML = `
      <div class="pf2-section">${uiIcon('sword', 14)} Шахта и горный карьер</div>
      <div class="pf2-row">
        <div>
          <div>${inDungeon ? `<strong>Вы в подземелье на этаже ${this.svc.dungeon.getFloor()}</strong>` : '<strong>Отдельная горная локация</strong>'}</div>
          <div class="pf2-muted">
            ${
              inDungeon
                ? 'Поднимитесь по деревянной лестнице вверх (E), чтобы выйти в карьер, или спуститесь по каменной лестнице вниз.'
                : 'Идите через восточные ворота деревни («В КАРЬЕР ->»). В карьере находятся жилы руды, место под буры и вход в подземелье.'
            }
          </div>
        </div>
        ${inDungeon ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-dungeon-exit="1">Выйти в карьер</button>` : ''}
      </div>

      <div class="pf2-section">${uiIcon('rod', 14)} Рыбалка на пруду</div>
      <div class="pf2-row">
        <div>
          <div><strong>${esc(rod.name)}</strong> (Тир ${rod.tier}/3)</div>
          <div class="pf2-muted">Всего поймано: ${this.svc.fishing.getTotalCaught()} · Подойдите к деревянному причалу или берегу пруда в деревне и нажмите E, глядя на воду.</div>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          ${nextRod ? `<button type="button" class="pf2-btn-sm pf2-btn-gold" data-fish-up="1">Удочка Т${nextRod.tier} (${nextRod.upgradeGold}g)</button>` : ''}
          ${bag.length > 0 ? `<button type="button" class="pf2-btn-sm pf2-btn-green" data-fish-sell="1">Продать всю рыбу</button>` : ''}
        </div>
      </div>
      ${bagRows || '<div class="pf2-muted">Садок пуст.</div>'}
    `;
  }

  private readonly handleBarClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-bar]');
    if (!btn) return;
    const act = btn.dataset.bar;
    if (act === 'open-menu') {
      this.setOpen(!this.isOpen);
    } else if (act === 'toggle-music') {
      this.svc.music.toggle();
      this.renderBar();
    } else if (act === 'exit-dungeon') {
      this.svc.dungeon.exit();
      this.renderBar();
    }
  };

  private readonly handleTabClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!btn?.dataset.tab) return;
    this.activeTab = btn.dataset.tab as TabId;
    this.renderTabs();
    this.renderBody();
  };

  private readonly handleBodyClick = (e: Event): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!btn) return;

    if (btn.dataset.quest) {
      this.svc.village.completeQuest(btn.dataset.quest);
    } else if (btn.dataset.replyNpc && btn.dataset.replyIdx !== undefined) {
      this.svc.village.chooseReply(btn.dataset.replyNpc, Number(btn.dataset.replyIdx));
    } else if (btn.dataset.heartNpc) {
      this.svc.village.completeHeartEvent(btn.dataset.heartNpc);
    } else if (btn.dataset.gen) {
      this.svc.mining.buildGenerator(btn.dataset.gen as GeneratorType);
    } else if (btn.dataset.collectRigs) {
      this.svc.mining.collectAllRigs();
    } else if (btn.dataset.rigUp) {
      this.svc.mining.upgradeRig(btn.dataset.rigUp);
    } else if (btn.dataset.rigOc) {
      this.svc.mining.toggleOverclock(btn.dataset.rigOc);
    } else if (btn.dataset.rigRep) {
      this.svc.mining.repairRig(btn.dataset.rigRep);
    } else if (btn.dataset.rigOre && btn.dataset.ore) {
      this.svc.mining.setRigOreType(btn.dataset.rigOre, btn.dataset.ore as OreType);
    } else if (btn.dataset.upStall) {
      this.svc.trade.upgradeStall();
    } else if (btn.dataset.listItem) {
      this.svc.trade.listItem(btn.dataset.listItem, 1, 115);
    } else if (btn.dataset.cancelLot) {
      this.svc.trade.cancelListing(btn.dataset.cancelLot);
    } else if (btn.dataset.acceptC) {
      this.svc.trade.acceptContract(btn.dataset.acceptC);
    } else if (btn.dataset.deliverC) {
      this.svc.trade.deliverContract(btn.dataset.deliverC);
    } else if (btn.dataset.upHome) {
      this.svc.progress.upgradeHome();
    } else if (btn.dataset.respec) {
      this.svc.progress.respecTalents();
    } else if (btn.dataset.talent) {
      this.svc.progress.unlockTalent(btn.dataset.talent);
    } else if (btn.dataset.furn) {
      this.svc.progress.buyFurniture(btn.dataset.furn);
    } else if (btn.dataset.title) {
      this.svc.progress.equipTitle(btn.dataset.title);
    } else if (btn.dataset.dungeonExit) {
      this.setOpen(false);
      this.svc.dungeon.exit();
    } else if (btn.dataset.fishUp) {
      this.svc.fishing.upgradeRod();
    } else if (btn.dataset.fishSell) {
      this.svc.fishing.sellAllFish();
    } else if (btn.dataset.eatFish) {
      this.svc.fishing.eatFish(btn.dataset.eatFish);
    }

    this.renderBar();
    if (this.isOpen) this.renderBody();
  };

  private readonly handleEsc = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.isOpen) {
      this.setOpen(false);
    }
  };

  private destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleEsc);
    }
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers = [];
    this.barEl?.remove();
    this.backdropEl?.remove();
    this.barEl = null;
    this.backdropEl = null;
    this.tabsEl = null;
    this.bodyEl = null;
    this.isOpen = false;
  }
}
