// The watchdog Worker is the only monitor of the live site (R2 assets + new war.gov releases).
// If it goes blind, nothing else notices, so this drives the real module against fake fetch and R2.
// Run: node --test tests/watchdog-worker.test.mjs   (Node >= 22.18 strips the types; no install, no network)
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/watchdog/src/index.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const KEYS = ['pdfs/wargov/a.pdf', 'videos/wargov/b.mp4', "pdfs/nara/it's c.pdf"];
const SITE_DATES = ['5/22/26', '9/18/26'];
// A quoted multi-line blurb that holds a comma and a fake date: a naive split reads the wrong column.
const csv = (...dates) =>
  `\ufeffTitle,Description Blurb,Release Date\r\n${dates.map((d, i) => `T${i},"line one, ""x""\nline two,1/1/99",${d}`).join('\r\n')}\r\n`;

/** Fake world. Anything not listed here throws, so an unexpected request fails the test. */
function world({
  sizes = Object.fromEntries(KEYS.map((k) => [k, 10])),
  index = () => Response.json({ assets: KEYS, wargovReleaseDates: SITE_DATES }),
  wargov = () => new Response(csv(...SITE_DATES)),
  wayback = () => Response.json({ archived_snapshots: {} }),
  snapshot = () => new Response('', { status: 404 }),
  probe = () => new Response(null, { status: 200 }),
  issues = [],
  token = 'test-token',
  pageSize = 2,
} = {}) {
  const writes = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === 'https://site.test/watchdog.json') return index();
    if (url.startsWith('https://assets.test/')) { assert.equal(init.method, 'HEAD'); return probe(url); }
    if (url.startsWith('https://www.war.gov/')) return wargov();
    if (url.startsWith('https://archive.org/wayback/available')) return wayback();
    if (url.startsWith('https://web.archive.org/web/')) return snapshot(url);
    if (url.startsWith('https://api.github.com/repos/o/r/issues')) {
      if (!init.method) return Response.json(issues);
      writes.push({ method: init.method, path: url.slice('https://api.github.com/repos/o/r'.length), ...JSON.parse(init.body) });
      return Response.json({});
    }
    throw new Error(`unexpected request: ${url}`);
  };
  const entries = Object.entries(sizes).map(([key, size]) => ({ key, size }));
  const env = {
    SITE: 'https://site.test',
    ASSETS_ORIGIN: 'https://assets.test',
    GITHUB_REPO: 'o/r',
    GITHUB_TOKEN: token,
    BUCKET: {
      async list({ cursor }) {
        const start = Number(cursor ?? 0), end = start + pageSize;
        return { objects: entries.slice(start, end), truncated: end < entries.length, cursor: String(end) };
      },
    },
  };
  return {
    writes,
    report: async () => (await worker.fetch(new Request('https://w.test/'), env)).json(),
    cron: async () => {
      let job;
      await worker.scheduled({}, env, { waitUntil: (p) => { job = p; } });
      await job;
    },
  };
}

test('a healthy site reports ok, reading every page of the bucket listing', async () => {
  const r = await world().report();
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.match(r.notes.join('\n'), /3\/3 linked assets present in R2 \(3 objects/);
});

test('a linked asset missing from R2 is reported by name', async () => {
  const r = await world({ sizes: { [KEYS[0]]: 1, [KEYS[1]]: 1 } }).report();
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /1 linked assets missing/);
  assert.ok(r.problems.join('\n').includes(KEYS[2]));
});

test('a 0-byte asset is reported', async () => {
  const r = await world({ sizes: { [KEYS[0]]: 1, [KEYS[1]]: 0, [KEYS[2]]: 1 } }).report();
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /1 assets are 0 bytes/);
});

test('a broken public asset domain is reported although R2 holds the object', async () => {
  const r = await world({ probe: () => new Response(null, { status: 522 }) }).report();
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /Public asset domain broken.*522/);
});

test('an unreachable watchdog.json is a problem, not a pass', async () => {
  const r = await world({ index: () => new Response('', { status: 404 }) }).report();
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /watchdog\.json` returned 404/);
});

test('a new war.gov release date is reported, and only the new one', async () => {
  const r = await world({ wargov: () => new Response(csv(...SITE_DATES, '12/25/26')) }).report();
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /New war\.gov release detected:\*\* release date\(s\) `12\/25\/26` are/);
});

test('when war.gov blocks the Worker, the latest Wayback snapshot is read instead', async () => {
  const asked = [];
  const r = await world({
    wargov: () => new Response('', { status: 403 }),
    wayback: () => Response.json({ archived_snapshots: { closest: { available: true, timestamp: '20261201000000' } } }),
    snapshot: (url) => { asked.push(url); return new Response(csv(...SITE_DATES, '12/25/26')); },
  }).report();
  assert.ok(asked[0].startsWith('https://web.archive.org/web/20261201000000id_/https://www.war.gov/'));
  assert.match(r.problems.join('\n'), /12\/25\/26.*Wayback snapshot 20261201000000/);
});

test('a release check that cannot run is a problem, not a pass', async () => {
  const blocked = await world({ wargov: () => new Response('', { status: 403 }) }).report();
  assert.match(blocked.problems.join('\n'), /release check failed.*403.*no snapshot/);
  const html = await world({ wargov: () => new Response('<html>Access Denied</html>') }).report();
  assert.match(html.problems.join('\n'), /release check failed.*no 'Release Date' column/);
});

const broken = { sizes: { [KEYS[0]]: 1, [KEYS[1]]: 1 } };

/** The issue the cron files for the `broken` world. */
async function filedIssue() {
  const w = world(broken);
  await w.cron();
  return w.writes;
}

test('cron: a problem opens one labelled issue that names it', async () => {
  const writes = await filedIssue();
  assert.equal(writes.length, 1);
  assert.deepEqual([writes[0].method, writes[0].path, writes[0].labels], ['POST', '/issues', ['watchdog']]);
  assert.ok(writes[0].body.includes(KEYS[2]));
});

test('cron: the same problem next day is silent; a changed one updates the issue and comments', async () => {
  const [{ body }] = await filedIssue();
  const same = world({ ...broken, issues: [{ number: 7, body }] });
  await same.cron();
  assert.deepEqual(same.writes, []);

  const changed = world({ sizes: { [KEYS[0]]: 1 }, issues: [{ number: 7, body }] });
  await changed.cron();
  assert.deepEqual(changed.writes.map((w) => `${w.method} ${w.path}`), ['PATCH /issues/7', 'POST /issues/7/comments']);
  assert.ok(changed.writes[0].body.includes(KEYS[1]));
});

test('cron: a clean run closes the open issue, and writes nothing when there is none', async () => {
  const w = world({ issues: [{ number: 7, body: 'old' }] });
  await w.cron();
  assert.ok(w.writes.some((x) => x.method === 'PATCH' && x.path === '/issues/7' && x.state === 'closed'));
  const quiet = world();
  await quiet.cron();
  assert.deepEqual(quiet.writes, []);
});

test('cron: a missing GitHub token fails the run instead of dropping the report', async () => {
  await assert.rejects(world({ ...broken, token: '' }).cron(), /GITHUB_TOKEN secret not set/);
});
