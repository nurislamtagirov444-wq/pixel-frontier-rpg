// src/modules/player/TouchControls.ts
import { uiIcon, type UiIconName } from '../../shared/uiIcons';

export type TouchDirection = 'up' | 'down' | 'left' | 'right';

type PanelName = 'inventory' | 'craft' | 'class';

interface TouchControlsCallbacks {
  onInteract?: () => void;
  onOpenPanel?: (panel: PanelName) => void;
}

interface HeldPointer {
  el: HTMLButtonElement;
  dir: TouchDirection | null;
}

const STYLE_ID = 'touch-controls-style';

const VECTORS: Record<TouchDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const DPAD: ReadonlyArray<{ dir: TouchDirection; label: string; title: string }> = [
  { dir: 'up', label: '↑', title: 'Вверх' },
  { dir: 'left', label: '←', title: 'Влево' },
  { dir: 'right', label: '→', title: 'Вправо' },
  { dir: 'down', label: '↓', title: 'Вниз' },
];

const PANELS: ReadonlyArray<{ panel: PanelName; icon: UiIconName; title: string }> = [
  { panel: 'inventory', icon: 'bag', title: 'Инвентарь' },
  { panel: 'craft', icon: 'anvil', title: 'Крафт' },
  { panel: 'class', icon: 'star', title: 'Класс' },
];

const CSS = `
.touch-controls { --tc-pad: 52px; --tc-act: 76px; --tc-mini: 44px; --tc-side: 24px;
  position: fixed; inset: 0; z-index: 50; }
.touch-controls, .touch-controls * { box-sizing: border-box; user-select: none;
  -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
.tc-dpad, .tc-actions, .tc-minis { pointer-events: none !important; }
.tc-dpad, .tc-actions { position: absolute; bottom: calc(74px + env(safe-area-inset-bottom, 0px)); }
.tc-dpad { left: calc(var(--tc-side) + env(safe-area-inset-left, 0px)); display: grid;
  grid-template: repeat(3, var(--tc-pad)) / repeat(3, var(--tc-pad)); }
.tc-actions { right: calc(var(--tc-side) + env(safe-area-inset-right, 0px)); display: flex;
  flex-direction: column; align-items: flex-end; gap: 10px; }
.tc-minis { display: flex; gap: 8px; }
.tc-btn { pointer-events: auto !important; display: flex; align-items: center;
  justify-content: center; margin: 0; padding: 0; color: #f5e6c0; cursor: pointer;
  background: rgba(20, 22, 34, 0.58); border: 2px solid rgba(255, 215, 120, 0.45);
  font: bold 22px/1 monospace; outline: none; -webkit-tap-highlight-color: transparent; }
.tc-btn.is-active { background: rgba(255, 205, 90, 0.65); color: #1c1508; }
.tc-up { grid-area: 1 / 2; border-radius: 10px 10px 0 0; }
.tc-left { grid-area: 2 / 1; border-radius: 10px 0 0 10px; }
.tc-right { grid-area: 2 / 3; border-radius: 0 10px 10px 0; }
.tc-down { grid-area: 3 / 2; border-radius: 0 0 10px 10px; }
.tc-mini { width: var(--tc-mini); height: var(--tc-mini); border-radius: 50%; }
.tc-interact { width: var(--tc-act); height: var(--tc-act); border-radius: 50%; font-size: 28px;
  color: #3a2600; border: 3px solid #fff0b0; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45);
  background: radial-gradient(circle at 35% 30%, #ffe89a, #e6ac2c 60%, #a86f10); }
.tc-interact.is-active { background: #ffe89a; transform: scale(0.93); }
@media (max-width: 768px) {
  .touch-controls { --tc-pad: 44px; --tc-act: 64px; --tc-mini: 40px; --tc-side: 12px; }
  .tc-btn { font-size: 19px; }
  .tc-interact { font-size: 24px; }
}`;

export class TouchControls {
  private readonly callbacks: TouchControlsCallbacks;
  private readonly held = new Map<number, HeldPointer>();
  private root: HTMLDivElement | null = null;
  private listeners: AbortController | null = null;

  constructor(callbacks: TouchControlsCallbacks = {}) {
    this.callbacks = callbacks;
  }

  mount(parentId = 'ui-root'): void {
    if (this.root) return;
    this.injectStyle();
    this.listeners = new AbortController();
    const { signal } = this.listeners;

    const root = this.createBox('ui-interactive touch-controls');
    // Inline !important: общий стиль .ui-interactive не должен перекрыть canvas обёрткой
    root.style.setProperty('pointer-events', 'none', 'important');

    const dpad = this.createBox('tc-dpad');
    for (const { dir, label, title } of DPAD) {
      dpad.append(this.createButton(`tc-${dir}`, label, title, signal, dir));
    }

    const minis = this.createBox('tc-minis');
    for (const { panel, icon, title } of PANELS) {
      minis.append(
        this.createButton('tc-mini', '', title, signal, null, () => {
          this.callbacks.onOpenPanel?.(panel);
        }, uiIcon(icon, 20)),
      );
    }

    const actions = this.createBox('tc-actions');
    actions.append(minis, this.createButton('tc-interact', 'E', 'Действие', signal, null, () => {
      this.callbacks.onInteract?.();
    }));

    root.append(dpad, actions);
    root.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    window.addEventListener('blur', () => this.releaseAll(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    }, { signal });

    (document.getElementById(parentId) ?? document.body).append(root);
    this.root = root;
  }

  getDirection(): { dx: number; dy: number } {
    // Set: два пальца на одной стрелке не должны удваивать её вклад
    const dirs = new Set<TouchDirection>();
    for (const { dir } of this.held.values()) if (dir) dirs.add(dir);
    let dx = 0;
    let dy = 0;
    for (const dir of dirs) {
      dx += VECTORS[dir].x;
      dy += VECTORS[dir].y;
    }
    const length = Math.hypot(dx, dy);
    return length > 0 ? { dx: dx / length, dy: dy / length } : { dx: 0, dy: 0 };
  }

  destroy(): void {
    this.releaseAll();
    this.listeners?.abort();
    this.listeners = null;
    this.root?.remove();
    this.root = null;
    // Стиль общий: удаляем, только если других экземпляров не осталось
    if (!document.querySelector('.touch-controls')) document.getElementById(STYLE_ID)?.remove();
  }

  private createBox(className: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    return el;
  }

  private createButton(
    className: string, label: string, title: string, signal: AbortSignal,
    dir: TouchDirection | null, onPress?: () => void, htmlContent?: string,
  ): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.tabIndex = -1;
    el.className = `tc-btn ${className}`;
    if (htmlContent) {
      el.innerHTML = htmlContent;
    } else {
      el.textContent = label;
    }
    el.setAttribute('aria-label', title);
    el.setAttribute('title', title);

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      // Снимаем неявный захват touch, чтобы палец мог скользить между стрелками
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      this.press(e.pointerId, { el, dir });
      onPress?.();
    }, { signal });

    if (dir) {
      el.addEventListener('pointerenter', (e) => {
        if (e.buttons & 1) this.press(e.pointerId, { el, dir });
      }, { signal });
    }

    const release = (e: PointerEvent): void => {
      if (this.held.get(e.pointerId)?.el === el) this.release(e.pointerId);
    };
    el.addEventListener('pointerup', release, { signal });
    el.addEventListener('pointercancel', release, { signal });
    el.addEventListener('pointerleave', release, { signal });
    return el;
  }

  private press(pointerId: number, pointer: HeldPointer): void {
    this.release(pointerId);
    this.held.set(pointerId, pointer);
    pointer.el.classList.add('is-active');
  }

  private release(pointerId: number): void {
    const pointer = this.held.get(pointerId);
    if (!pointer) return;
    this.held.delete(pointerId);
    const stillHeld = [...this.held.values()].some(({ el }) => el === pointer.el);
    if (!stillHeld) pointer.el.classList.remove('is-active');
  }

  private releaseAll(): void {
    for (const pointerId of [...this.held.keys()]) this.release(pointerId);
  }

  private injectStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
  }
}
