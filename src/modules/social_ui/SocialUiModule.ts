import Phaser from 'phaser';
import { eventBus } from '../../shared/eventBus';
import { gameStore } from '../../shared/gameState';
import { TILE_SIZE } from '../world/WorldModule';

export class SocialUiModule {
  private scene: Phaser.Scene;
  private uiRoot: HTMLElement | null = null;
  private hudEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  create(): void {
    this.spawnNpcs();
    this.mountHud();

    eventBus.on('state:changed', () => this.renderHud());
    eventBus.on('toast:show', ({ text, color }) => this.showToast(text, color));
    eventBus.on('player:interact', ({ tileX, tileY }) => {
      const npc = gameStore.get().npcs.find((n) => Math.abs(n.tileX - tileX) <= 1 && Math.abs(n.tileY - tileY) <= 1);
      if (npc) {
        this.showToast(`${npc.name}: «Добро пожаловать! Отношения: ${Math.floor(npc.affinity / 10)}/10 ♥»`);
      }
    });
  }

  private spawnNpcs(): void {
    for (const npc of gameStore.get().npcs) {
      const spr = this.scene.add.image(
        npc.tileX * TILE_SIZE + TILE_SIZE / 2,
        npc.tileY * TILE_SIZE + TILE_SIZE / 2,
        'characters',
        npc.spriteIndex
      );
      spr.setDepth(9);
    }
  }

  private mountHud(): void {
    this.uiRoot = document.getElementById('ui-root');
    if (!this.uiRoot) return;
    this.uiRoot.innerHTML = `
      <div id="hud-bar" class="ui-interactive" style="
        position:fixed; top:12px; left:12px; right:12px;
        display:flex; justify-content:space-between; align-items:center;
        background:rgba(20,18,29,0.88); border:2px solid #6b5b95; padding:8px 14px;
        font-size:15px; border-radius:6px; gap:12px; flex-wrap:wrap;
      "></div>
      <div id="toast-box" style="
        position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
        background:rgba(20,18,29,0.92); border:2px solid #eab308; padding:8px 16px;
        border-radius:6px; display:none; font-size:15px;
      "></div>
    `;
    this.hudEl = document.getElementById('hud-bar');
    this.toastEl = document.getElementById('toast-box');
    this.renderHud();
  }

  private renderHud(): void {
    if (!this.hudEl) return;
    const s = gameStore.get();
    const hh = String(s.time.hour).padStart(2, '0');
    const mm = String(s.time.minute).padStart(2, '0');
    this.hudEl.innerHTML = `
      <div><strong>День ${s.time.day}</strong> · ${hh}:${mm}</div>
      <div>Класс: <strong>${s.player.classId}</strong> · Ур. ${s.player.level}</div>
      <div>Золото: <strong style="color:#facc15">${s.player.gold}g</strong> · Энергия: <strong>${s.player.energy}/${s.player.maxEnergy}</strong></div>
      <div style="opacity:0.8">WASD/стрелки — ходьба · E/Пробел — действие</div>
    `;
  }

  private showToast(text: string, color = '#facc15'): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.style.borderColor = color;
    this.toastEl.style.display = 'block';
    window.clearTimeout((this.toastEl as unknown as { _t?: number })._t);
    (this.toastEl as unknown as { _t?: number })._t = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = 'none';
    }, 2600);
  }
}
