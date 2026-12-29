import { expect, test, type Page } from '@playwright/test';

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;

async function assertNoOverlaps(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const selectors = ['#pf-hud', '.pf2-bar', '#pf-hotbar', '.tc-dpad', '.tc-actions'];
    const rects: Record<string, { left: number; top: number; right: number; bottom: number }> = {};
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      rects[sel] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    const overlaps: string[] = [];
    const keys = Object.keys(rects);
    for (let i = 0; i < keys.length; i += 1) {
      for (let j = i + 1; j < keys.length; j += 1) {
        const a = rects[keys[i]];
        const b = rects[keys[j]];
        const hit = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        if (hit) overlaps.push(`${keys[i]} <-> ${keys[j]}`);
      }
    }
    return { rects, overlaps };
  });
  expect(result.overlaps, `UI overlaps detected: ${JSON.stringify(result)}`).toEqual([]);
}

async function assertNoEmojis(page: Page): Promise<void> {
  const text = await page.locator('#ui-root').innerText();
  const match = text.match(EMOJI_RE);
  expect(match, `Unexpected Unicode emoji in DOM: ${match?.[0] ?? ''} | text snippet: ${text.slice(0, 120)}`).toBeNull();
}

test.describe('Pixel Frontier RPG v0.3 QA', () => {
  test('mobile 390x844: clean HUD, no overlaps, no emojis, assets 200, honest fishing/mining, zone transition', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors: string[] = [];
    const assetStatuses: Record<string, number> = {};

    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('response', (res) => {
      const url = res.url();
      for (const name of ['tileset.png', 'characters.png', 'items.png', 'ui_icons.png']) {
        if (url.includes(name)) assetStatuses[name] = res.status();
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    const canvas = page.locator('#game-container canvas');
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);

    // Assets loaded cleanly
    for (const name of ['tileset.png', 'characters.png', 'items.png', 'ui_icons.png']) {
      expect(assetStatuses[name], `Asset ${name} status`).toBe(200);
    }

    // HUD & Zone badge
    const hud = page.locator('#pf-hud');
    await expect(hud).toContainText('День 1');
    await expect(hud).toContainText('150g');
    await expect(page.locator('.pf2-chip-zone')).toContainText('Деревня');
    await expect(page.locator('#pf-hotbar .pf-slot')).toHaveCount(6);
    await expect(page.locator('.touch-controls .tc-interact')).toBeVisible();

    await assertNoOverlaps(page);
    await assertNoEmojis(page);

    // Check Sprint 2 menu tabs: no cheat cast button, no village dungeon teleport, no emojis
    await page.locator('[data-bar="open-menu"]').click();
    for (const tab of ['village', 'mining', 'trade', 'hero', 'world']) {
      await page.locator(`[data-tab="${tab}"]`).click();
      await assertNoEmojis(page);
    }
    await expect(page.locator('[data-fish-start]')).toHaveCount(0);
    await expect(page.locator('[data-dungeon-enter]')).toHaveCount(0);
    await page.locator('[data-s2-close]').click();

    // Pressing E on grass near spawn must NOT open fishing overlay
    await page.keyboard.press('KeyE');
    await expect(page.locator('.pf-fish-overlay')).toHaveCount(0);

    // Inventory -> Craft -> Class -> Sleep
    await page.locator('[data-hud="inventory"]').click();
    await expect(page.locator('#pf-modal-body')).toContainText('Семена репы');
    await assertNoEmojis(page);
    await page.locator('#pf-modal-close').click();

    await page.locator('[data-hud="craft"]').click();
    await page.locator('[data-craft="smelt_copper"]').click();
    await page.locator('#pf-modal-close').click();

    await page.locator('[data-hud="class"]').click();
    await page.locator('[data-class="miner"]').click();
    await expect(hud).toContainText('Шахтёр');
    await page.locator('#pf-modal-close').click();

    await page.locator('[data-hud="sleep"]').click();
    await expect(hud).toContainText('День 2');

    // Walk up onto main road (y=9) then right to east gate (x=28, y=8..9) -> transition to Quarry
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(160);
    await page.keyboard.up('KeyW');

    await page.keyboard.down('KeyD');
    await page.waitForTimeout(4000);
    await page.keyboard.up('KeyD');

    await expect(page.locator('.pf2-chip-zone')).toContainText('Горный карьер', { timeout: 5_000 });
    await assertNoOverlaps(page);
    await assertNoEmojis(page);

    // Save Quarry screenshot
    await page.screenshot({ path: 'test-results/qa-mobile-quarry.png' });

    expect(errors).toEqual([]);
    await context.close();
  });

  test('desktop 1280x720: clean HUD, no overlaps, no emojis', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors: string[] = [];

    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('#game-container canvas')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);

    await expect(page.locator('.pf2-chip-zone')).toContainText('Деревня');
    await assertNoOverlaps(page);
    await assertNoEmojis(page);
    expect(errors).toEqual([]);
    await context.close();
  });
});
