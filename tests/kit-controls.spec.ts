// The type filter, selects, story search and archive viewer come from @dawn-studio/components.
// These tests hold the behaviour a reader gets from them, at 320px, whatever the device theme.
//
//   pnpm exec astro build && python3 -m http.server 4329 --directory dist
//   PREVIEW_URL=http://localhost:4329 pnpm exec playwright test -c tests/playwright.config.ts kit-controls
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 320, height: 700 }, serviceWorkers: 'block' });

const ARCHIVES = [
  { path: '/', grid: '#wargov-grid', second: 'PDF' },
  { path: '/aaro/', grid: '#aaro-grid', second: 'VID' },
  { path: '/nasa/', grid: '#nasa-grid', second: 'PDF' },
  { path: '/nara/', grid: '#nara-grid', second: 'PDF' },
  { path: '/nz/', grid: '#nz-grid', second: 'PDF' },
  { path: '/uruguay/', grid: '#uruguay-grid', second: 'CATALOG' },
];

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const focusIsInside = (page: Page) =>
  page.evaluate(() => !!document.activeElement?.closest('dialog#lb-dialog'));

/** Open the viewer from the first visible card and give back its Open link. */
async function openViewer(page: Page, path = '/', grid = '#wargov-grid') {
  await page.goto(path);
  const opener = page.locator(`${grid} .arch-card:visible a.btn-open`).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#lightbox')).toBeVisible();
  return opener;
}

for (const { path, grid, second } of ARCHIVES) {
  test(`${path} type filter is one radio group that the arrow keys move`, async ({ page }) => {
    await page.goto(path);
    const group = page.getByRole('radiogroup', { name: 'Record type' });
    await expect(group).toHaveClass(/dc-segmented/);
    const radios = group.getByRole('radio');
    await expect(radios.first()).toBeChecked();
    await radios.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(radios.nth(1)).toBeChecked();
    await expect(radios.nth(1)).toBeFocused();
    const types = () => page.locator(`${grid} .arch-card:visible`).evaluateAll((cards) => [...new Set(cards.map((c) => c.getAttribute('data-type')))]);
    await expect.poll(types).toEqual([second]);
    await page.keyboard.press('ArrowLeft');
    await expect(radios.first()).toBeChecked();
    expect(await noSidewaysScroll(page)).toBe(0);
  });

  test(`${path} selects are kit fields with a name and a 44px target`, async ({ page }) => {
    await page.goto(path);
    for (const name of ['Sort:', 'Agency:', 'Per page:']) {
      const select = page.locator('.archive').getByLabel(name).first();
      await expect(select).toBeVisible();
      expect(await select.evaluate((el) => !!el.closest('.dc-field') && getComputedStyle(el).appearance)).toBe('none');
      expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
}

for (const colorScheme of ['dark', 'light'] as const) {
  test(`the chosen type follows the page accent and stays readable (${colorScheme} device)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const chosen = page.locator('.dc-segmented__item:has(:checked)');
    const colours = () => chosen.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.color]; });
    await expect.poll(async () => (await colours())[0]).toBe('rgb(212, 160, 23)');
    await page.evaluate(() => document.documentElement.style.setProperty('--caution', '#12307a'));
    await expect.poll(async () => (await colours())[0]).toBe('rgb(18, 48, 122)');
    // A dark accent needs light text on it. Polled: the text colour has a transition.
    await expect.poll(() => chosen.evaluate((el) => {
      const c = document.createElement('canvas').getContext('2d')!;
      c.fillStyle = getComputedStyle(el).color;
      c.fillRect(0, 0, 1, 1);
      return c.getImageData(0, 0, 1, 1).data[0];
    })).toBeGreaterThan(200);
  });
}

test('the viewer is a modal dialog: focus goes in, Tab stays in, Escape gives it back', async ({ page }) => {
  const opener = await openViewer(page);
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate((el) => el.matches('dialog:modal'))).toBe(true);
  await expect(page.locator('#lb-close')).toBeFocused();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(key);
      expect(await focusIsInside(page)).toBe(true);
    }
  }
  expect(await noSidewaysScroll(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(page.locator('body')).not.toHaveClass(/lb-open/);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('the viewer is named after the record it shows, and arrow keys change both', async ({ page }) => {
  await openViewer(page);
  const title = async () => (await page.locator('#lb-meta h3').textContent())!;
  const first = await title();
  await expect(page.getByRole('dialog', { name: first, exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#lb-counter')).toHaveText(/^2 \/ \d+$/);
  await expect(page.getByRole('dialog', { name: await title(), exact: true })).toBeVisible();
});

test('Enter on the close button closes the viewer', async ({ page }) => {
  const opener = await openViewer(page);
  await page.locator('#lb-close').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#lightbox')).toBeHidden();
  await expect(opener).toBeFocused();
});

test('a click on the empty space closes the viewer', async ({ page }) => {
  await openViewer(page);
  await page.locator('.lb-frame').click({ position: { x: 160, y: 4 } });
  await expect(page.locator('#lightbox')).toBeHidden();
});

test('a click on the card body opens the viewer, and closing focuses that card', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('#wargov-grid .arch-card:visible').nth(1);
  await card.locator('.card-title').click();
  await expect(page.locator('#lightbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox')).toBeHidden();
  await expect(card.locator('a.btn-open')).toBeFocused();
});

test('fullscreen works from inside the dialog', async ({ page }) => {
  await openViewer(page);
  await page.locator('#lb-fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('lightbox');
  await page.locator('#lb-close').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null);
  await expect(page.locator('#lightbox')).toBeHidden();
});

test('the story search clears with its own button and keeps focus', async ({ page }) => {
  await page.goto('/stories/');
  const search = page.getByRole('searchbox', { name: 'Filter stories' });
  const shown = page.locator('#stories-grid .arch-card:visible');
  const all = await shown.count();
  await search.fill('phoenix');
  await expect.poll(() => shown.count()).toBeLessThan(all);
  await expect(page).toHaveURL(/q=phoenix/);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect.poll(() => shown.count()).toBe(all);
  await expect(page).not.toHaveURL(/q=/);
  const sort = page.getByLabel('Sort stories');
  expect(await sort.evaluate((el) => !!el.closest('.dc-field'))).toBe(true);
  expect(await noSidewaysScroll(page)).toBe(0);
});
