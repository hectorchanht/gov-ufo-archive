#!/usr/bin/env python3
"""The static API and the Atom feeds, the two data products release.realufo.org still serves.

Runs build-api.py and build-feeds.py into a temp folder, so tracked api/ and feeds/ stay clean.
postbuild only warns when either script fails, and archive_records.py returns [] for a manifest
it cannot read, so an archive could vanish from both without a red build.

expectedFailure marks a bug found on 2026-12-29 and not fixed yet. Fixing it turns the test into
an "unexpected success", which fails: delete the decorator then.

Run: python3 -W ignore tests/test_api_feeds.py   (stdlib only, no build needed)
"""
import contextlib
import csv
import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

REPO = pathlib.Path(__file__).resolve().parent.parent
SCRIPTS = REPO / 'scripts'
sys.path.insert(0, str(SCRIPTS))
ATOM = '{http://www.w3.org/2005/Atom}'
RECORD_TYPES = {'PDF', 'VID', 'IMG', 'CASE', 'PAGE', 'CATALOG'}


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), SCRIPTS / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def setUpModule():
    global tmp, api, feeds, records, stats, by_archive, atom
    tmp = tempfile.TemporaryDirectory()
    out = pathlib.Path(tmp.name)
    api, feeds = script('build-api'), script('build-feeds')
    api.API_DIR, feeds.FEEDS_DIR = str(out / 'api'), str(out / 'feeds')
    with contextlib.redirect_stdout(io.StringIO()):
        assert api.main() == 0 and feeds.main() == 0
    records = json.loads((out / 'api/all.json').read_text())['records']
    by_archive = json.loads((out / 'api/by-archive.json').read_text())['archives']
    stats = json.loads((out / 'api/stats.json').read_text())
    atom = {p.stem: ET.parse(p).getroot() for p in (out / 'feeds').glob('*.xml')}


def tearDownModule():
    tmp.cleanup()


def entries(root):
    return root.findall(f'{ATOM}entry')


def text(node, tag):
    return node.find(ATOM + tag).text


class Api(unittest.TestCase):
    def test_no_archive_is_empty(self):
        self.assertEqual(len(api.ARCHIVES), 15)
        self.assertEqual([a for a, *_ in api.ARCHIVES if not by_archive[a]], [])

    def test_wargov_has_every_titled_csv_row(self):
        with open(REPO / 'uap-data.csv', encoding='utf-8-sig', newline='') as fh:
            titled = [r for r in csv.DictReader(fh) if (r['Title'] or '').strip()]
        self.assertGreater(len(titled), 0)
        self.assertEqual(len(by_archive['wargov']), len(titled))

    def test_the_three_files_agree(self):
        self.assertEqual(records, [r for a, *_ in api.ARCHIVES for r in by_archive[a]])
        self.assertEqual({p['id']: p['count'] for p in stats['perArchive']},
                         {a: len(v) for a, v in by_archive.items()})
        self.assertEqual(stats['totals']['records'], len(records))

    def test_every_record_has_a_title_and_the_documented_fields(self):
        fields = {'archive', 'archiveLabel', 'archiveDir', 'title', 'description', 'agency', 'category',
                  'classification', 'date', 'region', 'url', 'src', 'local', 'thumb', 'type'}
        self.assertEqual([r for r in records if set(r) != fields or not r['title'].strip()], [])

    @unittest.expectedFailure
    def test_date_is_never_the_record_type(self):
        # build-api.py normalise(): g('date', 't', ...) falls back to `t`, which is the type.
        self.assertEqual([r['title'] for r in records if r['date'] in RECORD_TYPES][:3], [])


class Feeds(unittest.TestCase):
    def test_one_feed_per_archive_plus_all(self):
        self.assertEqual(set(atom), {a for a, *_ in feeds.ARCHIVES} | {'all'})
        for slug, root in atom.items():
            with self.subTest(slug):
                expected = 100 if slug == 'all' else min(50, len(by_archive[slug]))
                self.assertEqual(len(entries(root)), expected)

    def test_entries_are_valid_atom_with_absolute_links(self):
        for slug, root in atom.items():
            for e in entries(root):
                with self.subTest(slug, id=text(e, 'id')):
                    self.assertTrue(text(e, 'title').strip())
                    self.assertRegex(text(e, 'updated'), r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$')
                    self.assertRegex(e.find(f'{ATOM}link').get('href'), r'^https?://[^/]+/')

    def test_all_feed_is_newest_first(self):
        dates = [text(e, 'updated') for e in entries(atom['all'])]
        self.assertEqual(dates, sorted(dates, reverse=True))
        # Undated records carry the build time, so an all-undated feed would look sorted too.
        newest = max(filter(None, (feeds.parse_date(r) for a, *_ in feeds.ARCHIVES for r in feeds.load(a))))
        self.assertEqual(dates[0], newest)

    def test_ids_are_unique_outside_nasa(self):
        for slug, root in atom.items():
            if slug == 'nasa':
                continue
            ids = [text(e, 'id') for e in entries(root)]
            self.assertEqual(len(ids), len(set(ids)), slug)

    @unittest.expectedFailure
    def test_ids_are_unique_in_nasa(self):
        # data/nasa.json lists two PDFs twice, so two entries share an id (Atom forbids it).
        ids = [text(e, 'id') for e in entries(atom['nasa'])]
        self.assertEqual(len(ids), len(set(ids)))

    @unittest.expectedFailure
    def test_an_undated_record_is_not_stamped_with_the_build_time(self):
        # build-feeds.py: `parse_date(r) or NOW_ISO`, so every deploy marks old records as new.
        stamped = {s: n for s, root in atom.items()
                   if (n := sum(text(e, 'updated') == feeds.NOW_ISO for e in entries(root)))}
        self.assertEqual(stamped, {})


if __name__ == '__main__':
    unittest.main()
