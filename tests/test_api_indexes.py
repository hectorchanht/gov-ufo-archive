#!/usr/bin/env python3
"""api/geo.json and api/pages-index.json: shipped as committed, rebuilt only by hand or by scrape.yml.

expectedFailure marks a known bug. Fixing it turns the test into an "unexpected success",
which fails: delete the decorator then.

Run: python3 -W ignore tests/test_api_indexes.py   (stdlib only, no build needed)
"""
import contextlib
import importlib.util
import io
import json
import os
import pathlib
import sys
import tempfile
import unittest

REPO = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / 'scripts'))
geo = json.loads((REPO / 'api/geo.json').read_text())
pages = json.loads((REPO / 'api/pages-index.json').read_text())
rules = {line.split()[0] for line in (REPO / '_redirects').read_text().splitlines()
         if line and not line.startswith('#')}


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), REPO / f'scripts/{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def rebuild(name):
    """Run the build script into a temp file and return what it wrote."""
    module = script(name)
    with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
        module.OUT = os.path.join(tmp, 'out.json')
        cwd = os.getcwd()
        os.chdir(REPO)
        try:
            assert module.main() == 0
        finally:
            os.chdir(cwd)
        return json.loads(pathlib.Path(module.OUT).read_text())


class Committed(unittest.TestCase):
    def test_every_archive_has_one_map_pin(self):
        self.assertEqual(sorted(a['archive'] for a in geo['archives']),
                         sorted(slug for slug, *_ in script('build-api').ARCHIVES))

    def test_every_pin_is_a_real_place(self):
        self.assertGreater(len(geo['cases']), 0)
        for p in geo['cases'] + geo['archives']:
            with self.subTest(p['href']):
                self.assertTrue(p['title'].strip())
                self.assertTrue(-90 <= p['lat'] <= 90 and -180 <= p['lon'] <= 180)
                self.assertNotEqual((p['lat'], p['lon']), (0, 0))

    def test_every_link_still_redirects(self):
        # No page ships from this host, so a link without a rule is a 404.
        links = [p['href'] for p in geo['cases'] + geo['archives']] + [r['url'] for r in pages['records']]
        self.assertEqual([u for u in links if u not in rules], [])

    def test_the_page_count_is_right(self):
        self.assertGreater(len(pages['records']), 0)
        self.assertEqual(pages['_meta']['count'], len(pages['records']))


class Rebuild(unittest.TestCase):
    # Both scripts look for <archive>/<page>.html, but the pages moved to legacy/<archive>/.
    # A re-run exits 0 and empties the file.
    @unittest.expectedFailure
    def test_geo_keeps_its_case_pins(self):
        self.assertGreaterEqual(len(rebuild('build-geo')['cases']), len(geo['cases']))

    @unittest.expectedFailure
    def test_pages_index_keeps_its_records(self):
        self.assertGreaterEqual(len(rebuild('build-pages-index')['records']), len(pages['records']))


if __name__ == '__main__':
    unittest.main()
