// Nav popups (Stories, About) are placed by Floating UI through src/scripts/floatAt.ts.
//
// The live host 301s every page route, so run this on the source:
//   pnpm dev --port 4329
//   PREVIEW_URL=http://localhost:4329 pnpm exec playwright test -c tests/playwright.config.ts nav-popup
import { test, expect, type Page } from '@playwright/test';

const VIEWS = [320, 768, 1280].map((width) => ({ width, height: 800 }));

const open = async (page: Page, name: string) => {
  if (page.viewportSize()!.width < 720) await page.locator('#nav-toggle').click();
  const trigger = page.locator(`#nav-dd-${name}`);
  await trigger.click();
  const panel = page.locator(`#nav-dd-${name}-panel`);
  await expect(panel).toBeVisible();
  return { trigger, panel };
};

for (const viewport of VIEWS) {
  for (const name of ['stories', 'about']) {
    test(`${name} opens next to its trigger, inside the view, at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/about/', { waitUntil: 'networkidle' });
      const { trigger, panel } = await open(page, name);
      await expect(async () => {
        const t = (await trigger.boundingBox())!, p = (await panel.boundingBox())!;
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + p.width).toBeLessThanOrEqual(viewport.width);
        expect(p.x).toBeLessThan(t.x + t.width);
        expect(p.x + p.width).toBeGreaterThan(t.x);
        const gap = p.y - (t.y + t.height);
        expect(gap).toBeGreaterThanOrEqual(-1);
        expect(gap).toBeLessThanOrEqual(8);
      }).toPass({ timeout: 3000 });
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
    });
  }
}

test('a trigger at the left edge still opens inside the view (shift)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/about/', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.nav-dropdown[data-dropdown="about"]{position:fixed!important;left:0;top:10px}' });
  const { panel } = await open(page, 'about');
  await expect(async () => expect((await panel.boundingBox())!.x).toBeGreaterThanOrEqual(0)).toPass({ timeout: 3000 });
});

test('an outside click closes the popup', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/about/', { waitUntil: 'networkidle' });
  const { panel } = await open(page, 'stories');
  await page.mouse.click(20, 700);
  await expect(panel).toBeHidden();
});
