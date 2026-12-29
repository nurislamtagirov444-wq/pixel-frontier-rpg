import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TouchControls } from '../../src/modules/player/TouchControls';
import { AudioModule } from '../../src/modules/audio/AudioModule';

describe('TouchControls', () => {
  let root: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = '<div id="ui-root"></div>';
    root = document.getElementById('ui-root') as HTMLDivElement;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    document.getElementById('touch-controls-style')?.remove();
  });

  it('mounts D-pad, action button, and mini panel buttons, then cleans up on destroy', () => {
    const onInteract = vi.fn();
    const onOpenPanel = vi.fn();
    const tc = new TouchControls({ onInteract, onOpenPanel });

    tc.mount('ui-root');
    expect(root.querySelector('.touch-controls')).not.toBeNull();
    expect(root.querySelectorAll('.tc-btn').length).toBe(8);

    const interactBtn = root.querySelector('.tc-interact') as HTMLButtonElement;
    interactBtn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1 }));
    expect(onInteract).toHaveBeenCalledTimes(1);

    const upBtn = root.querySelector('.tc-up') as HTMLButtonElement;
    const rightBtn = root.querySelector('.tc-right') as HTMLButtonElement;
    upBtn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 2 }));
    rightBtn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 3 }));

    const dir = tc.getDirection();
    expect(dir.dx).toBeCloseTo(Math.SQRT1_2, 4);
    expect(dir.dy).toBeCloseTo(-Math.SQRT1_2, 4);

    upBtn.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 }));
    rightBtn.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3 }));
    expect(tc.getDirection()).toEqual({ dx: 0, dy: 0 });

    tc.destroy();
    expect(root.querySelector('.touch-controls')).toBeNull();
  });
});

describe('AudioModule', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists mute state and safely toggles without crashing in headless DOM', () => {
    const audio = new AudioModule();
    audio.create();

    expect(audio.isMuted()).toBe(false);
    expect(audio.toggleMute()).toBe(true);
    expect(localStorage.getItem('pixel_frontier_muted')).toBe('true');

    const audio2 = new AudioModule();
    expect(audio2.isMuted()).toBe(true);

    audio.play('coin');
    audio.destroy();
    audio2.destroy();
  });
});
