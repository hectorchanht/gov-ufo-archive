#!/usr/bin/env python3
"""scripts/copy-legacy-archives.sh, the postbuild step that decides what dist/ holds.

Runs the real script in a throwaway git repo with stub helpers, so it can make the helpers fail.
tests/dist-contract.test.mjs checks the result of a real, healthy build.

Run: python3 tests/test_postbuild.py   (needs git and bash; no build, no network)
"""
import os
import pathlib
import subprocess
import tempfile
import unittest

REPO = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = 'scripts/copy-legacy-archives.sh'
HELPERS = ('build-api', 'build-feeds', 'build-dir-index', 'rewrite-dist-legacy-links',
           'build-sitemap', 'build-watchdog-index')
FAIL = 'raise SystemExit(1)\n'
MIB = 1024 * 1024


class Postbuild(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = pathlib.Path(tmp.name) / 'repo'
        self.bin = pathlib.Path(tmp.name) / 'bin'
        self.put(SCRIPT, (REPO / SCRIPT).read_text())
        for h in HELPERS:
            self.put(f'scripts/{h}.py', '')
        self.put('scripts/build-redirects.py', 'print("legacy/aaro/moved.html")\n')
        self.put('_redirects', '/a https://realufo.org/a 301\n')
        self.put('api/all.json', 'committed')
        self.put('feeds/all.xml', 'committed')
        self.put('legacy/aaro/index.html', 'old index')
        self.put('legacy/aaro/moved.html', 'moved')
        self.put('legacy/aaro/kept.html', 'kept')
        self.put('legacy/uk/assets/og.svg', 'svg')
        self.put('dist/index.html', 'home')
        self.put('dist/_worker.js/index.js', 'worker')
        self.put('dist/_routes.json', '{}')
        self.bin.mkdir()
        (self.bin / 'pnpm').write_text('#!/bin/sh\nexit 0\n')
        (self.bin / 'pnpm').chmod(0o755)

    def put(self, path, text):
        p = self.root / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)

    def run_script(self):
        # A GIT_DIR inherited from a hook would point git at the real repo.
        env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
        env['PATH'] = f'{self.bin}{os.pathsep}{env["PATH"]}'
        for cmd in (['git', 'init', '-q'], ['git', 'add', '--', 'legacy', 'api', 'feeds', '_redirects']):
            subprocess.run(cmd, cwd=self.root, env=env, check=True)
        return subprocess.run(['bash', SCRIPT], cwd=self.root, env=env, capture_output=True, text=True)

    def dist(self, path):
        return self.root / 'dist' / path

    def test_legacy_files_land_at_their_public_url(self):
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.dist('aaro/kept.html').read_text(), 'kept')
        self.assertEqual(self.dist('uk/assets/og.svg').read_text(), 'svg')
        self.assertFalse(self.dist('legacy').exists())
        self.assertEqual(self.dist('_redirects').read_text(), '/a https://realufo.org/a 301\n')

    def test_what_would_block_a_redirect_is_not_shipped(self):
        self.assertEqual(self.run_script().returncode, 0)
        for path in ('index.html', 'aaro/index.html', 'aaro/moved.html', '_worker.js', '_routes.json'):
            self.assertFalse(self.dist(path).exists(), path)

    def test_a_file_over_the_pages_limit_is_skipped_and_named(self):
        for name, size in (('big', 25 * MIB + 1), ('fits', 25 * MIB)):
            self.put(f'legacy/uk/{name}.png', '')
            os.truncate(self.root / f'legacy/uk/{name}.png', size)
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(self.dist('uk/big.png').exists())
        self.assertTrue(self.dist('uk/fits.png').exists())
        self.assertIn('SKIP legacy/uk/big.png', r.stderr)

    def test_an_api_file_nobody_committed_still_ships(self):
        self.put('scripts/build-api.py', 'open("api/new.json", "w").write("fresh")\n')
        self.assertEqual(self.run_script().returncode, 0)
        self.assertEqual(self.dist('api/new.json').read_text(), 'fresh')

    def test_a_failed_api_or_feed_build_warns_and_ships_the_committed_copy(self):
        # The build stays green, so this warning is the only sign that stale data went out.
        for helper in ('build-api', 'build-feeds'):
            with self.subTest(helper):
                self.put('scripts/build-api.py', '')
                self.put(f'scripts/{helper}.py', FAIL)
                r = self.run_script()
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertIn('WARN build-api/build-feeds failed', r.stderr)
                self.assertEqual(self.dist('api/all.json').read_text(), 'committed')
                self.assertEqual(self.dist('feeds/all.xml').read_text(), 'committed')

    def test_the_build_fails_when_the_redirect_or_watchdog_helper_fails(self):
        for helper in ('build-redirects', 'build-watchdog-index'):
            with self.subTest(helper):
                path = f'scripts/{helper}.py'
                before = (self.root / path).read_text()
                self.put(path, FAIL)
                self.assertNotEqual(self.run_script().returncode, 0)
                self.put(path, before)


if __name__ == '__main__':
    unittest.main()
