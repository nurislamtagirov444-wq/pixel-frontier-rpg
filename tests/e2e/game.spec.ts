import { expect, test } from '@playwright/test';

test.describe('Pixel Frontier RPG E2E', () => {
  test('renders canvas, HUD, hotbar, touch controls and modal interactions without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');

    // Phaser canvas rendered
    const canvas = page.locator('#game-container canvas');
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(200);
    expect(box?.height ?? 0).toBeGreaterThan(200);

    // HUD, Hotbar, and TouchControls mounted
    const hud = page.locator('#pf-hud');
    await expect(hud).toContainText('День 1');
    await expect(hud).toContainText('150g');
    await expect(page.locator('#pf-hotbar .pf-slot')).toHaveCount(6);
    await expect(page.locator('.touch-controls .tc-interact')).toBeVisible();

    // Open Inventory modal
    await page.locator('[data-hud="inventory"]').click();
    await expect(page.locator('#pf-modal-title')).toContainText('Инвентарь');
    await expect(page.locator('#pf-modal-body')).toContainText('Семена репы');
    await page.locator('#pf-modal-close').click();

    // Open Craft modal and smelt copper ingot
    await page.locator('[data-hud="craft"]').click();
    await expect(page.locator('#pf-modal-title')).toContainText('Ремёсла');
    await page.locator('[data-craft="smelt_copper"]').click();
    await page.locator('#pf-modal-close').click();

    // Open Class modal and switch to Miner
    await page.locator('[data-hud="class"]').click();
    await expect(page.locator('#pf-modal-title')).toContainText('Классы');
    await page.locator('[data-class="miner"]').click();
    await expect(hud).toContainText('Шахтёр');
    await page.locator('#pf-modal-close').click();

    // Sleep advances to Day 2
    await page.locator('[data-hud="sleep"]').click();
    await expect(hud).toContainText('День 2');

    expect(errors).toEqual([]);
  });
});
