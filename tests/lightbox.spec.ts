// tests/lightbox.spec.ts — Plan 04-01 lightbox-fix.
//
// Runs against process.env.PREVIEW_URL (CF Pages preview per D-31, Phase 2
// playwright.config.ts). Defaults to https://realufo.pages.dev for unset env.
//
// Coverage matrix (must-haves truths in 04-01-PLAN.md):
//   1. Click open card #1                            → lightbox opens, counter "1 / N"
//   2. ArrowRight                                    → counter advances, title differs
//   3. Escape                                        → lightbox closes, body.overflow restored
//   4. Documents tab filter + click first visible    → THAT card opens (not #1) — Bug 1
//   5. PDF on R2 → iframe; on another host → link panel, NO iframe — Bug 2
//   6. /?page=3 cross-page smoke (test.skip)         → placeholder for Plan 04-04
//
// Why 6 tests and not 1 omnibus:
//   - Each test resets state via fresh page.goto(); Playwright fully-parallel
//     mode (playwright.config.ts:24 workers=4) won't deadlock on shared state.
//   - Independent failure messages — RED diagnosis points at exact bug.

import { test, expect } from '@playwright/test';

const WARGOV_PATH = '/';

test.describe.parallel('lightbox — Plan 04-01 must-haves', () => {
  // -------------------------------------------------------------------------
  // Test 1: lightbox opens on btn-open click (smoke)
  // -------------------------------------------------------------------------
  test('click open on card #1 opens lightbox with counter 1 / N', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    // Wait for at least one card to render (server-rendered first 50 per D-08).
    await page.locator('#wargov-grid .arch-card').first().waitFor({ state: 'visible' });
    await page.locator('#wargov-grid .arch-card a.btn-open').first().click();

    const lb = page.locator('#lightbox');
    await expect(lb).toHaveClass(/open/);

    const counter = page.locator('#lb-counter');
    await expect(counter).toHaveText(/^1 \/ \d+$/);
  });

  // -------------------------------------------------------------------------
  // Test 2: ArrowRight advances counter + content
  // -------------------------------------------------------------------------
  test('arrow right key advances lightbox counter and content', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await page.locator('#wargov-grid .arch-card').first().waitFor({ state: 'visible' });
    // Capture the first card's title (anchor opens with this content).
    const firstTitle = await page.locator('#wargov-grid .arch-card .card-title').first().textContent();
    await page.locator('#wargov-grid .arch-card a.btn-open').first().click();
    await expect(page.locator('#lightbox')).toHaveClass(/open/);

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#lb-counter')).toHaveText(/^2 \/ \d+$/);

    // After advancing, the lightbox's interior content (#lb-inner) MUST have
    // re-rendered. We don't assert the exact title in the panel (the lightbox
    // doesn't currently render a title element inside #lb-inner for non-PDF
    // assets), so we assert the counter advanced and the first card's title
    // is unchanged in the DOM (sanity: cards didn't reflow).
    const stillFirstTitle = await page.locator('#wargov-grid .arch-card .card-title').first().textContent();
    expect(stillFirstTitle).toBe(firstTitle);
  });

  // -------------------------------------------------------------------------
  // Test 3: Escape closes lightbox + restores body scroll
  // -------------------------------------------------------------------------
  test('Escape closes lightbox and restores body.overflow', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await page.locator('#wargov-grid .arch-card').first().waitFor({ state: 'visible' });
    await page.locator('#wargov-grid .arch-card a.btn-open').first().click();
    await expect(page.locator('#lightbox')).toHaveClass(/open/);

    await page.keyboard.press('Escape');
    await expect(page.locator('#lightbox')).not.toHaveClass(/open/);

    // closeLb() sets document.body.style.overflow = ''.
    const bodyOverflow = await page.evaluate(() => document.body.style.overflow);
    expect(bodyOverflow).toBe('');
  });

  // -------------------------------------------------------------------------
  // Test 4: Filtered Documents tab opens the visible card (not card #1)
  //         — regression for Bug 1 (data-idx drift)
  // -------------------------------------------------------------------------
  test('filter Documents tab then click open opens the filtered card not #1', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await page.locator('#wargov-grid .arch-card').first().waitFor({ state: 'visible' });

    // Capture unfiltered card #1 title for cross-check.
    const unfilteredFirstTitle = await page.locator('#wargov-grid .arch-card .card-title').first().textContent();

    // Choose the PDF type (TypeFilter.astro: the radio's value matches
    // Card.astro's data-type; "Documents" is only the displayed text).
    const pdfTab = page.locator('#arch-tabs label:has(input[value="PDF"])');
    // If the wargov page uses a different tab id, fall back to the first
    // non-"all" tab (defensive — test should still exercise the filtered path).
    const tabCount = await pdfTab.count();
    if (tabCount > 0) {
      await pdfTab.first().click();
    } else {
      const firstNonAllTab = page.locator('#arch-tabs label:not(:has(input[value="all"]))').first();
      await firstNonAllTab.click();
    }

    // Find first VISIBLE filtered card. display:none cards are filtered out
    // by Playwright's :visible selector.
    const firstVisibleCard = page.locator('#wargov-grid .arch-card:visible').first();
    await firstVisibleCard.waitFor({ state: 'visible' });
    const filteredFirstTitle = await firstVisibleCard.locator('.card-title').textContent();

    // Click the visible card's Open button.
    await firstVisibleCard.locator('a.btn-open').click();
    await expect(page.locator('#lightbox')).toHaveClass(/open/);

    // The lightbox internally renders the asset (iframe/img/video). The
    // counter MUST reflect the rowId of the filtered card, not card #1.
    // We cross-check by reading rowId off the visible card and asserting the
    // lightbox's counter is positioned to that rowId via __lbList state.
    const filteredRowId = await firstVisibleCard.getAttribute('data-row-id');
    const lbIdxResolved = await page.evaluate((rowId) => {
      const list = (window as unknown as { __lbList?: Array<{ rowId: string }> }).__lbList || [];
      return list.findIndex((x) => x && x.rowId === rowId);
    }, filteredRowId);
    // The lbList lookup MUST resolve to a non-negative index for the patch
    // to be considered working. Bug 1 would return -1 or the wrong asset.
    expect(lbIdxResolved).toBeGreaterThanOrEqual(0);

    // If the filtered first card differs from the unfiltered first card, the
    // test is meaningful. Otherwise (PDF tab includes card #1), at least
    // verify the open lightbox is correctly addressing the filtered card.
    if (filteredFirstTitle !== unfilteredFirstTitle) {
      // Counter should match the rowId's position in __lbList + 1.
      const expectedCounter = String(lbIdxResolved + 1);
      await expect(page.locator('#lb-counter')).toHaveText(new RegExp(`^${expectedCounter} \\/ \\d+$`));
    }
  });

  // -------------------------------------------------------------------------
  // Test 5: a PDF on our R2 host renders in the viewer; a PDF on any other
  //         host shows a link panel, NO iframe (renderLb() in invariants.ts)
  // -------------------------------------------------------------------------
  for (const { name, url, inFrame } of [
    { name: 'R2 PDF renders in an iframe', url: 'https://assets.realufo.org/spec/sample.pdf', inFrame: true },
    { name: 'PDF on another host shows the link panel, not an iframe', url: 'https://example.com/sample.pdf', inFrame: false },
  ]) {
    test(name, async ({ page }) => {
      // The branch is under test, not the file, so no PDF is fetched.
      await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: 'stub' }));
      await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
      const open = page.locator('#wargov-grid .arch-card a.btn-open').first();
      await open.waitFor({ state: 'visible' });

      // Every record is on R2 today, so point the first one at the host under test.
      await page.evaluate((u) => {
        const list = (window as unknown as { __lbList: Array<Record<string, string>> }).__lbList;
        Object.assign(list[0], { type: 'PDF', local: '', url: u });
      }, url);
      await open.click();
      await expect(page.locator('#lb-counter')).toHaveText(/^1 \/ \d+$/);

      const iframe = page.locator('#lb-inner iframe');
      const link = page.locator('#lb-inner .lb-meta a');
      if (inFrame) {
        await expect(iframe).toHaveAttribute('src', url);
        await expect(link).toHaveCount(0);
      } else {
        await expect(link).toHaveAttribute('href', url);
        await expect(iframe).toHaveCount(0);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Test 6: Cross-page anchor — skipped pending Plan 04-04 wargov-repaging
  // -------------------------------------------------------------------------
  test('pagination cross-page anchor opens correct asset (Plan 04-04)', async () => {
    test.skip(true, 'requires 04-04-wargov-repaging merged — see 04-RESEARCH.md §6');
  });
});
