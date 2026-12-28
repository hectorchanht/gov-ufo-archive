// Lighthouse CI audits what the build ships. Runs in lighthouse.yml after `pnpm build`.
// It was red from 2026-06-02 to 2026-12-28: the config listed URLs on a port nothing served,
// and later pages the build no longer ships (merged into realufo.org).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { collect } = JSON.parse(readFileSync(new URL('.lighthouserc.json', root), 'utf8')).ci;

test('Lighthouse CI serves the build output itself, with no hand-kept host or port', () => {
  assert.equal(collect.staticDistDir, './dist');
  for (const url of collect.url ?? []) assert.doesNotMatch(url, /:\d+/, `${url} pins a port`);
});

test('the build ships at least one page to audit, and every listed page', () => {
  const dist = new URL('dist/', root);
  assert.ok(existsSync(dist), 'dist/ is missing: run pnpm build first');
  const pages = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length > 0, 'dist/ has no HTML page: retire the Lighthouse workflow');
  for (const url of collect.url ?? []) {
    const path = new URL(url, 'http://localhost').pathname.slice(1);
    const file = path === '' || path.endsWith('/') ? `${path}index.html` : path;
    assert.ok(pages.includes(file), `${url} is not in dist/`);
  }
});
