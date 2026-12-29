// The docs and workflows name only files that exist. Needs no build and no dependency.
// Run: node --test tests/doc-drift.test.mjs   (CI: .github/workflows/doc-drift.yml)
//
// Why: scrape.yml called four build scripts that had been deleted, and failed every week
// without anyone noticing; README.md and CONTRIBUTING.md sent readers to a CLAUDE.md that
// is no longer in the repo.
//
// KNOWN is the debt found on 2026-12-29. It only shrinks: a new missing reference fails,
// and so does an entry that no longer applies (delete the entry when you fix one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const files = new Set(tracked);
const exists = (path) => files.has(path) || tracked.some((f) => f.startsWith(`${path}/`));

const KNOWN = new Set([
  '.github/workflows/scrape.yml -> scripts/build-aaro.py',
  '.github/workflows/scrape.yml -> scripts/build-details.py',
  '.github/workflows/scrape.yml -> scripts/build-nara.py',
  '.github/workflows/scrape.yml -> scripts/build-nasa.py',
  '.github/workflows/scrape.yml -> scripts/build-wargov.py',
  'CONTRIBUTING.md -> CLAUDE.md',
  'CONTRIBUTING.md -> glossary.html',
]);

// Markdown links to a file in this repo: [text](path), not URLs or #anchors.
function linkTargets(file, text) {
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1].split('#')[0])
    .filter((href) => href && !/^([a-z]+:|\/)/i.test(href))
    .map((href) => posix.normalize(posix.join(posix.dirname(file), href)).replace(/\/$/, ''));
}

// scripts/<name>.py|sh|mjs|js written out in full.
const scriptTargets = (text) =>
  [...text.matchAll(/(?<![\w/.-])scripts\/[\w.-]+\.(?:py|sh|mjs|js)\b/g)].map((m) => m[0]);

const withoutYamlComments = (text) => text.replace(/^\s*#.*$/gm, '');

function missingReferences() {
  const missing = new Set();
  const docs = tracked.filter((f) => f.endsWith('.md') && !/^(legacy|api|feeds)\//.test(f));
  const workflows = tracked.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f));
  assert.ok(docs.length > 0 && workflows.length > 0, 'found no docs or no workflows to check');
  for (const file of [...docs, ...workflows]) {
    const text = readFileSync(posix.join(root, file), 'utf8');
    const targets = file.endsWith('.md')
      ? [...linkTargets(file, text), ...scriptTargets(text)]
      : scriptTargets(withoutYamlComments(text));
    for (const target of targets) if (!exists(target)) missing.add(`${file} -> ${target}`);
  }
  return missing;
}

test('docs and workflows name no missing file beyond the known debt', () => {
  assert.deepEqual([...missingReferences()].filter((ref) => !KNOWN.has(ref)).sort(), []);
});

test('the known debt lists only references that are still broken', () => {
  const missing = missingReferences();
  assert.deepEqual([...KNOWN].filter((ref) => !missing.has(ref)).sort(), []);
});
