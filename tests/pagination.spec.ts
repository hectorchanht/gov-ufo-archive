// tests/pagination.spec.ts — Plan 04-04 wargov-repaging.
//
// Runs against process.env.PREVIEW_URL (CF Pages preview per Phase 2 D-31,
// playwright.config.ts). Defaults to https://realufo.pages.dev for unset env.
//
// Coverage matrix (must-haves truths in 04-04-PLAN.md, success criteria
// "Page 1..19 ... bookmarkable ... popstate ... hash ... lightbox cross-page"):
//   1. `/` shows exactly 24 visible cards (the #filter-perpage default)
//   2. `/?page=2` shows cards 25..48 (first visible is r025)
//   3. Footer on a phone is at most a tenth as far as without pagination (D-31)
//   4. Click pagination link updates URL via pushState — no full reload
//   5. Browser back (popstate) restores prior page state
//   6. `/#card-<slug>` resolves to the page containing that anchor (D-29)
//   7. Lightbox arrow advances across page boundary — lbList includes hidden
//      cards regardless of display:none (Pitfall #6)
//
// Why each test resets via fresh page.goto():
//   - Playwright fully-parallel mode (workers=4 in playwright.config.ts:25)
//     would deadlock on shared state.
//   - Independent failure messages — RED diagnosis points at exact bug.
//
// Helper note: each test waits for grid.dataset.fullyLoaded === '1' which the
// Plan 04-04 pagination handler sets after Promise.all(shards) resolves and
// all TOTAL_CARDS cards are materialised via insertAdjacentHTML (D-10 LOCKED).

import { test, expect, type Page } from '@playwright/test';

const WARGOV_PATH = '/';
const PAGE_SIZE = 24; // the option #filter-perpage ships selected (12/24/48/96)
const TOTAL_CARDS = 450; // 50 SSR + 8 shards (wargov-shard-2..9) at Release 06 (D-32)
// Total pages = 19 (Math.ceil(450 / 24)); not asserted directly but the
// rendered nav must contain anchors for pages 2..19 + Next on page 1.

// Wait until the pagination handler has materialised all TOTAL_CARDS cards into the
// grid AND laid out the first page. Returns the visible-card count for
// callers that want to assert on it.
async function waitForFullyLoaded(page: Page): Promise<number> {
  await page.locator('#wargov-grid').waitFor({ state: 'attached' });
  await page.waitForFunction(
    () => document.getElementById('wargov-grid')?.dataset?.fullyLoaded === '1',
    null,
    { timeout: 15000 },
  );
  // Pagination nav must also be populated (renderPaginationNav fires after
  // ensureCardsMaterialised in the same microtask).
  await page.locator('#wargov-pagination a, #wargov-pagination span').first().waitFor({
    state: 'attached',
    timeout: 5000,
  });
  return page.locator('#wargov-grid .arch-card:visible').count();
}

test.describe.parallel('Pagination — Plan 04-04 wargov-repaging', () => {
  // -------------------------------------------------------------------------
  // Test 1: page 1 shows exactly 24 visible cards (the #filter-perpage default)
  // -------------------------------------------------------------------------
  test('page 1 shows exactly 24 visible cards', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    const visible = await waitForFullyLoaded(page);
    expect(visible).toBe(PAGE_SIZE);

    // Total card universe is all TOTAL_CARDS (sanity — guards against shard fetch failure).
    const total = await page.locator('#wargov-grid .arch-card').count();
    expect(total).toBe(TOTAL_CARDS);
  });

  // -------------------------------------------------------------------------
  // Test 2: ?page=2 shows cards 25..48 — first visible has data-row-id="r025"
  // -------------------------------------------------------------------------
  test('?page=2 shows cards 25..48 with r025 first', async ({ page }) => {
    await page.goto(`${WARGOV_PATH}?page=2`, { waitUntil: 'networkidle' });
    const visible = await waitForFullyLoaded(page);
    expect(visible).toBe(PAGE_SIZE);

    const firstVisibleRowId = await page
      .locator('#wargov-grid .arch-card:visible')
      .first()
      .getAttribute('data-row-id');
    expect(firstVisibleRowId).toBe('r025');

    const lastVisibleRowId = await page
      .locator('#wargov-grid .arch-card:visible')
      .last()
      .getAttribute('data-row-id');
    expect(lastVisibleRowId).toBe('r048');

    // URL bar should still show ?page=2 (no rewrite by handler).
    expect(page.url()).toContain('page=2');
  });

  // -------------------------------------------------------------------------
  // Test 3: pagination keeps the footer near on a phone (D-31)
  // -------------------------------------------------------------------------
  test('footer on mobile is at most a tenth as far as with every card shown', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    const footerY = () =>
      page.evaluate(() => document.querySelector('footer')!.getBoundingClientRect().top + window.scrollY);
    const paged = await footerY();
    await page.evaluate(() => {
      document.querySelectorAll<HTMLElement>('#wargov-grid .arch-card').forEach((c) => (c.style.display = ''));
    });
    const unpaged = await footerY();
    expect(paged).toBeLessThan(unpaged / 10);
  });

  // -------------------------------------------------------------------------
  // Test 4: clicking pagination link uses pushState — no full reload
  // -------------------------------------------------------------------------
  test('pagination link click updates URL via pushState (no full reload)', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    // Plant a sentinel on window — a full page navigation would wipe it; a
    // pushState SPA-style nav preserves it.
    await page.evaluate(() => {
      (window as unknown as { __spaSentinel?: number }).__spaSentinel = 0xdead;
    });

    // Click the ?page=2 anchor in the pagination nav.
    // By name: "Next" on page 1 has the same href.
    await page.locator('#wargov-pagination').getByRole('link', { name: 'Page 2', exact: true }).click();

    // URL bar reflects pushState immediately.
    await expect.poll(() => page.url(), { timeout: 3000 }).toContain('page=2');

    // First visible card is now r025 (page 2 starts at idx 24 = r025).
    const firstVisibleRowId = await page
      .locator('#wargov-grid .arch-card:visible')
      .first()
      .getAttribute('data-row-id');
    expect(firstVisibleRowId).toBe('r025');

    // Sentinel survives — proves no full document navigation occurred.
    const sentinelStillSet = await page.evaluate(
      () => (window as unknown as { __spaSentinel?: number }).__spaSentinel === 0xdead,
    );
    expect(sentinelStillSet).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Test 5: browser back (popstate) restores prior page state
  // -------------------------------------------------------------------------
  test('popstate restores prior page after browser back', async ({ page }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    // Navigate to page 3 via pagination click → pushState push.
    await page.locator('#wargov-pagination a[href="?page=3"]').click();
    await expect.poll(() => page.url(), { timeout: 3000 }).toContain('page=3');
    const firstAfterClick = await page
      .locator('#wargov-grid .arch-card:visible')
      .first()
      .getAttribute('data-row-id');
    expect(firstAfterClick).toBe('r049');

    // Browser back — popstate listener replays URLSearchParams.get('page') = null
    // → readPage() returns 1 → first visible card is r001.
    await page.goBack();
    await expect.poll(() => page.url(), { timeout: 3000 }).not.toContain('page=3');

    // After popstate fires, the page-rendered event re-derives visibility.
    await page.waitForFunction(
      () =>
        document
          .querySelector('#wargov-grid .arch-card:not([style*="display: none"])')
          ?.getAttribute('data-row-id') === 'r001',
      null,
      { timeout: 3000 },
    );
    const firstAfterBack = await page
      .locator('#wargov-grid .arch-card:visible')
      .first()
      .getAttribute('data-row-id');
    expect(firstAfterBack).toBe('r001');
  });

  // -------------------------------------------------------------------------
  // Test 6: /#card-<slug> resolves to the page containing the anchor
  // -------------------------------------------------------------------------
  test('hash link resolves to the page containing the card', async ({ page }) => {
    // First load page 1 to harvest a card slug from page 3 (cards 49..72).
    // Server-renders the first 50 rows (D-08); card #49 (idx 48) lives in
    // the SSR'd grid and we can read its id.
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    // Pick the card at idx 48 (row #49, page 3 first card per PAGE_SIZE=24).
    const slug = await page.evaluate(() => {
      const cards = document.querySelectorAll('#wargov-grid .arch-card');
      const c = cards[48]; // 0-indexed → row 49
      if (!c) return null;
      const id = c.getAttribute('id') || ''; // 'card-<slug>'
      return id.startsWith('card-') ? id : null;
    });
    expect(slug, 'card #49 must have a `card-<slug>` id').not.toBeNull();

    // Now deep-link to /#card-<slug>.
    await page.goto(`${WARGOV_PATH}#${slug}`, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    // The pagination handler's hash-handling branch should re-render to page 3
    // (idx 48 = page 3). Wait for the target card to become visible.
    await page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel) as HTMLElement | null;
        if (!el) return false;
        return el.style.display !== 'none' && el.offsetParent !== null;
      },
      `#${slug}`,
      { timeout: 5000 },
    );

    const targetVisible = await page.locator(`#${slug}`).isVisible();
    expect(targetVisible).toBe(true);

    // First visible card on page 3 is r049.
    const firstVisibleRowId = await page
      .locator('#wargov-grid .arch-card:visible')
      .first()
      .getAttribute('data-row-id');
    expect(firstVisibleRowId).toBe('r049');

    // Hash preserved in URL.
    expect(page.url()).toContain(`#${slug}`);
  });

  // -------------------------------------------------------------------------
  // Test 7: lightbox arrow advances across page boundary (Pitfall #6)
  // -------------------------------------------------------------------------
  test('lightbox arrow advances across page boundary (lbList includes hidden)', async ({
    page,
  }) => {
    await page.goto(WARGOV_PATH, { waitUntil: 'networkidle' });
    await waitForFullyLoaded(page);

    // Open the 24th card (last on page 1, data-row-id="r024").
    await page.locator('#wargov-grid .arch-card[data-row-id="r024"] a.btn-open').click();
    await expect(page.locator('#lightbox')).toHaveClass(/open/);
    // Counter "24 / TOTAL_CARDS" — confirms __lbList walked all TOTAL_CARDS cards regardless
    // of display:none (Pitfall #6).
    await expect(page.locator('#lb-counter')).toHaveText(new RegExp(`^24 \\/ ${TOTAL_CARDS}$`));

    // ArrowRight → counter advances to 25 (the first card of page 2 which is
    // currently display:none — the lightbox MUST be able to surface it).
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#lb-counter')).toHaveText(new RegExp(`^25 \\/ ${TOTAL_CARDS}$`));

    // Cross-verify via __lbList — the lbList entry at idx 24 must have rowId
    // 'r025' (the card the lightbox now displays).
    const lbList24RowId = await page.evaluate(() => {
      const list = (window as unknown as { __lbList?: Array<{ rowId: string }> }).__lbList || [];
      return list[24]?.rowId ?? null;
    });
    expect(lbList24RowId).toBe('r025');

    await page.keyboard.press('Escape');
    await expect(page.locator('#lightbox')).not.toHaveClass(/open/);
  });
});

// Sanity: this file ships >= 7 test() blocks. Plan acceptance criterion:
//   grep -c "test('" tests/pagination.spec.ts returns >= 7
