// Two workflow settings that fail silently: what triggers a deploy, and what the R2 sync may delete.
// Run: node --test tests/workflow-safety.test.mjs   (no build, no dependency)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: fileURLToPath(root), encoding: 'utf8' }).split('\0').filter(Boolean);

// Shipped by scripts/copy-legacy-archives.sh, but a push that changes only these does not deploy.
// Found 2026-12-29. The list only shrinks: add the path to deploy-cf-pages.yml, then delete it here.
const KNOWN_UNDEPLOYED = [
  '_redirects', 'api', 'assets', 'feeds', 'legacy',
  'slideshow', 'slideshow-2', 'slideshow-3', 'slideshow-4', 'slideshow-6',
];

test('a push that changes a shipped source triggers a deploy, beyond the known debt', () => {
  const copy = read('scripts/copy-legacy-archives.sh');
  const copied = [...copy.matchAll(/^for dir in ([\w -]+); do$/gm)].flatMap((m) => m[1].split(' '));
  assert.ok(copied.includes('assets') && copied.includes('api'), 'the copy loops moved: teach this test about them');
  assert.match(copy, /^cp _redirects dist\/_redirects$/m);
  assert.match(copy, /git ls-files "legacy\//);
  const paths = read('.github/workflows/deploy-cf-pages.yml').match(/\n    paths:\n((?:      - .*\n)+)/)[1];
  const covered = new Set([...paths.matchAll(/- '([^'*]+?)(?:\/\*\*)?'/g)].map((m) => m[1]));
  const sources = ['src', 'public', 'data', 'scripts', 'uap-data.csv', '_redirects', 'legacy', ...copied];
  assert.deepEqual([...new Set(sources)].filter((s) => !covered.has(s)).sort(), KNOWN_UNDEPLOYED);
});

test('no tracked file sits in a folder that r2-sync mirrors with a deleting sync', () => {
  // `rclone sync` deletes from R2 whatever the source folder lacks. The PDFs and videos are gitignored,
  // so on a runner one tracked file is enough to make the folder exist and empty the live bucket prefix.
  const yml = read('.github/workflows/r2-sync.yml');
  if (!/^\s*rclone sync /m.test(yml)) return; // `rclone copy` never deletes
  const slugs = yml.match(/for slug in ([\w ]+); do/)[1].split(' ');
  const mirrored = ['bundles', ...slugs.flatMap((s) => [`${s}/bundles`, `${s}/videos`])];
  assert.deepEqual(tracked.filter((f) => mirrored.some((d) => f.startsWith(`${d}/`))), []);
});
