// What the deploy uploads (dist/) since the 2026-12-16 merge into realufo.org: redirects, api/, feeds/,
// data and assets, and no old page. Needs a build: pnpm build && node --test tests/dist-contract.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
assert.ok(existsSync(dist), 'dist/ is missing: run pnpm build first');
const read = (p) => readFileSync(new URL(p, dist), 'utf8');
const files = readdirSync(dist, { recursive: true }).filter((f) => statSync(new URL(encodeURI(f), dist)).isFile());
const shipped = new Set(files);
const rules = read('_redirects').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' '));

test('no shipped file answers a URL that _redirects sends to realufo.org', () => {
  assert.ok(rules.length > 100, `only ${rules.length} rules`);
  const shadows = rules.flatMap(([src]) => {
    const p = src.slice(1);
    return (p === '' || p.endsWith('/') ? [`${p}index.html`] : [p, `${p}.html`, `${p}/index.html`])
      .filter((f) => shipped.has(f)).map((f) => `${f} shadows ${src}`);
  });
  assert.deepEqual(shadows, []);
});

test('the only pages shipped are the api/ and feeds/ listings, and each lists its files', () => {
  assert.deepEqual(files.filter((f) => f.endsWith('.html')).sort(), ['api/index.html', 'feeds/index.html']);
  for (const dir of ['api', 'feeds']) {
    const inDir = files.filter((f) => f.startsWith(`${dir}/`) && f !== `${dir}/index.html`).map((f) => f.slice(dir.length + 1));
    assert.ok(inDir.length > 0);
    const linked = [...read(`${dir}/index.html`).matchAll(/<li><a href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(linked.sort(), inDir.sort());
  }
});

test('no redirect rule takes a URL this host still serves', () => {
  const kept = ['/api/', '/api/all.json', '/feeds/', '/feeds/all.xml', '/data/wargov.json', '/watchdog.json', '/sw.js', '/robots.txt'];
  for (const url of kept) {
    assert.ok(shipped.has(url.endsWith('/') ? `${url.slice(1)}index.html` : url.slice(1)), `${url} is not shipped`);
    const taken = rules.filter(([src]) => (src.endsWith('*') ? url.startsWith(src.slice(0, -1)) : src === url));
    assert.deepEqual(taken, [], url);
  }
});

test('Cloudflare Pages accepts every rule and file', () => {
  for (const r of rules) {
    assert.equal(r.length, 3, `Pages drops a malformed rule: ${r.join(' ')}`);
    assert.match(r[2], /^(200|301)$/);
  }
  assert.ok(rules.length <= 2000);
  assert.deepEqual(files.filter((f) => statSync(new URL(encodeURI(f), dist)).size > 25 * 1024 * 1024), []);
  // The adapter's Worker answers 404 before _redirects can fire (seen live on 2026-12-16).
  assert.deepEqual(files.filter((f) => /^(_worker\.js|_routes\.json)/.test(f)), []);
});

test('sw.js clears every cache, unregisters itself and reloads open tabs', async () => {
  const handlers = {}, log = [];
  const self = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: () => log.push('skipWaiting'),
    registration: { unregister: async () => log.push('unregister') },
    clients: { matchAll: async () => [{ url: 'https://release.realufo.org/aaro/', navigate: (u) => log.push(`navigate ${u}`) }] },
  };
  const caches = { keys: async () => ['a', 'b'], delete: async (k) => log.push(`delete ${k}`) };
  runInNewContext(read('sw.js'), { self, caches, Promise });
  handlers.install({});
  let done;
  handlers.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual(log, ['skipWaiting', 'delete a', 'delete b', 'unregister', 'navigate https://release.realufo.org/aaro/']);
  assert.equal(handlers.fetch, undefined, 'a fetch handler could serve stale pages');
});

test('_headers keeps sw.js out of every cache, so the kill-switch reaches returning visitors', () => {
  assert.match(read('_headers'), /^\/sw\.js\n  Cache-Control: no-cache, no-store, must-revalidate$/m);
});

test('watchdog.json lists every R2 file the shipped data links to, and every release date', () => {
  const { assets, wargovReleaseDates } = JSON.parse(read('watchdog.json'));
  const known = new Set(assets);
  const linked = new Set();
  for (const f of files.filter((p) => /^(data|api)\/.*\.json$/.test(p))) {
    JSON.parse(read(f), (_, v) => {
      if (typeof v === 'string') {
        for (const [, key] of v.matchAll(/https:\/\/assets\.realufo\.org\/([^"<>\n?#]+)/g)) linked.add(decodeURIComponent(key.trim()));
      }
      return v;
    });
  }
  assert.ok(linked.size > 100, `only ${linked.size} linked files found`);
  assert.deepEqual([...linked].filter((k) => !known.has(k)), []);
  const dates = JSON.parse(read('api/all.json')).records.filter((r) => r.archive === 'wargov').map((r) => r.date);
  const iso = wargovReleaseDates.map((d) => { const [m, day, y] = d.split('/'); return `20${y}-${m.padStart(2, '0')}-${day.padStart(2, '0')}`; });
  assert.deepEqual([...new Set(iso)].sort(), [...new Set(dates)].sort());
});
