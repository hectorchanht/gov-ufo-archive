#!/usr/bin/env python3
"""CSV to data/wargov*.json: scripts/normalize-csv.py, which prebuild runs on every deploy.

Reads the real CSV and the committed JSON. Writes nothing in the repo.

expectedFailure marks a known bug. Fixing it turns the test into an "unexpected success",
which fails: delete the decorator then.

Run: python3 -W ignore tests/test_wargov_normalize.py   (stdlib only, no build needed)
"""
import contextlib
import csv
import doctest
import importlib.util
import io
import json
import pathlib
import re
import sys
import tempfile
import unittest
from html.parser import HTMLParser

REPO = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / 'scripts'))
import _archive_common  # noqa: E402

spec = importlib.util.spec_from_file_location('normalize_csv', REPO / 'scripts/normalize-csv.py')
norm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(norm)

HEADER = ['Title', 'Type', 'Release Date', 'Agency', 'Incident Date', 'Description Blurb',
          'DVIDS Video ID', 'PDF | Image Link', 'Modal Image']


def read_rows(path):
    with contextlib.redirect_stderr(io.StringIO()):
        return norm._read_rows(path)


def row_from(**fields):
    """One CSV row, through the real reader."""
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / 'one.csv'
        with open(path, 'w', encoding='utf-8', newline='') as fh:
            writer = csv.DictWriter(fh, HEADER, restval='')
            writer.writeheader()
            writer.writerow({'Title': 'T', **fields})
        return read_rows(path)[0]


class Card(HTMLParser):
    """The attributes of the <article>, the tags seen, and the text per tag."""

    def __init__(self, html):
        super().__init__()
        self.article, self.tags, self.text, self.open = {}, [], {}, []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        self.open.append(tag)
        if tag == 'article':
            self.article = dict(attrs)

    def handle_endtag(self, tag):
        self.open.pop()

    def handle_data(self, data):
        self.text[self.open[-1]] = self.text.get(self.open[-1], '') + data


def setUpModule():
    global source, rows, primary, cards
    with open(REPO / 'uap-data.csv', encoding='utf-8-sig', newline='') as fh:
        source = [r for r in csv.DictReader(fh) if (r['Title'] or '').strip()]
    rows = read_rows(REPO / 'uap-data.csv')
    primary = json.loads((REPO / 'data/wargov.json').read_text())['v1']
    cards = [c for s in primary['shards'] for c in json.loads((REPO / s['file']).read_text())['cards']]


class CommittedData(unittest.TestCase):
    def test_the_json_is_what_the_csv_produces(self):
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = norm.main(['--check'])
        self.assertEqual(code, 0, err.getvalue())

    def test_public_data_is_the_same_as_data(self):
        # public/ is what ships, and --check reads data/ only.
        shipped = {p.name: p.read_bytes() for p in (REPO / 'public/data').glob('wargov*.json')}
        built = {p.name: p.read_bytes() for p in (REPO / 'data').glob('wargov*.json')}
        self.assertEqual(set(shipped), set(built))
        self.assertEqual([n for n in built if shipped[n] != built[n]], [])

    def test_every_csv_row_is_present_once_and_in_order(self):
        self.assertGreater(len(source), 400)
        parsed = [Card(c['html']) for c in cards]
        titles = [r['Title'] for r in primary['rows']] + [p.text['h3'] for p in parsed]
        self.assertEqual(titles, [r['Title'] for r in source])
        first = len(primary['rows'])
        self.assertEqual([p.article['data-idx'] for p in parsed],
                         [str(i) for i in range(first, len(source))])

    def test_card_ids_are_unique_and_match_the_markup(self):
        ids = ['card-' + norm._slugify(r['Title']) for r in primary['rows']] + [c['id'] for c in cards]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual([c['id'] for c in cards], [Card(c['html']).article['id'] for c in cards])


class Rows(unittest.TestCase):
    def test_every_release_date_has_a_batch_number(self):
        # render_card_html() has one hard-coded branch per release and gives '' to a new date,
        # so those cards would drop out of the release filter without an error.
        batches = {}
        for r in rows:
            batches.setdefault(r['Release Date'], Card(norm.render_card_html(r, 0)).article['data-release'])
        self.assertEqual([d for d, b in batches.items() if not b], [])
        self.assertEqual(len(set(batches.values())), len(batches))

    def test_every_video_and_audio_row_plays_an_mp4(self):
        # Without an entry in dvids2dod-rNN.json a row gets no link at all.
        media = [r for r in rows if r['Type'].strip() in ('VID', 'AUD')]
        self.assertGreater(len(media), 100)
        bad = [r['Title'] for r in media if not re.fullmatch(
            r'https://assets\.realufo\.org/videos/wargov/DOD_\d+\.mp4', r['PDF | Image Link'])]
        self.assertEqual(bad, [])

    def test_every_pdf_row_uses_the_mirror_and_its_own_thumbnail(self):
        # war.gov answers 403 to anything but a browser.
        pdfs = [r for r in rows if r['Type'].strip() == 'PDF']
        self.assertGreater(len(pdfs), 200)
        for r in pdfs:
            with self.subTest(r['Title']):
                m = re.fullmatch(r'https://assets\.realufo\.org/pdfs/wargov/([^/]+)\.pdf',
                                 r['PDF | Image Link'], re.I)
                self.assertIsNotNone(m, r['PDF | Image Link'])
                self.assertEqual(r['Modal Image'],
                                 f'https://assets.realufo.org/pdf-thumbs/wargov/{m[1]}.jpg')

    def test_local_thumbnails_exist_and_belong_to_the_row(self):
        # Matching is by PR number alone, but FBI, DOW and LLE each number from PR001.
        local = [r for r in rows if r['Modal Image'].startswith('/')]
        self.assertGreater(len(local), 0)
        code = re.compile(r'([A-Z]+-UAP)-PR0*(\d+)')
        for r in local:
            with self.subTest(r['Title']):
                self.assertTrue((REPO / r['Modal Image'][1:]).is_file(), r['Modal Image'])
                self.assertEqual(code.search(r['Title']).groups(), code.search(r['Modal Image']).groups())

    @unittest.expectedFailure
    def test_every_video_with_a_shipped_still_uses_it(self):
        # SLIDESHOW_DIRS stops at slideshow-2, so stills in slideshow-3, -4 and -6 are never matched.
        code = re.compile(r'[A-Z]+-UAP-PR\d+')
        stills = {m[0] for d in REPO.glob('slideshow*') for f in d.iterdir() if (m := code.match(f.name))}
        bare = [m[0] for r in rows if r['Type'].strip() == 'VID' and not r['Modal Image']
                and (m := code.match(r['Title'])) and m[0] in stills]
        self.assertEqual(bare, [])


class Reader(unittest.TestCase):
    def test_a_video_without_a_mapping_loses_its_paired_pdf_link(self):
        # Kept, it would become videos/wargov/<name>.pdf, which is always a 404.
        r = row_from(Type='VID', **{'DVIDS Video ID': '0', 'PDF | Image Link': 'https://www.war.gov/a/b.pdf'})
        self.assertEqual(r['PDF | Image Link'], '')
        self.assertNotIn('btn-open', norm.render_card_html(r, 0))

    def test_a_direct_mp4_link_is_kept(self):
        r = row_from(Type='VID', **{'DVIDS Video ID': '0', 'PDF | Image Link': 'https://x.test/a/clip.mp4'})
        self.assertEqual(r['PDF | Image Link'], 'https://assets.realufo.org/videos/wargov/clip.mp4')

    def test_an_image_row_keeps_its_source(self):
        url = 'https://www.war.gov/medialink/a.png'
        r = row_from(Type='IMG', **{'PDF | Image Link': url, 'Modal Image': url})
        self.assertEqual((r['PDF | Image Link'], r['Modal Image']), (url, url))

    def test_only_a_war_gov_thumbnail_is_replaced_on_a_pdf(self):
        link = {'PDF | Image Link': 'https://www.war.gov/medialink/a.pdf'}
        own = 'https://x.test/own.jpg'
        self.assertEqual(row_from(Type='PDF', **link, **{'Modal Image': own})['Modal Image'], own)
        self.assertEqual(
            row_from(Type='PDF', **link, **{'Modal Image': 'https://www.war.gov/medialink/a.jpg'})['Modal Image'],
            'https://assets.realufo.org/pdf-thumbs/wargov/a.jpg')

    def test_csv_text_cannot_inject_markup(self):
        evil = '"><script>alert(1)</script>\'&'
        r = row_from(**{k: evil for k in HEADER})
        card = Card(norm.render_card_html(r, 0))
        self.assertNotIn('script', card.tags)
        self.assertEqual(card.text['h3'], evil)
        self.assertEqual(card.article['data-desc'], evil)
        self.assertFalse([a for a in card.article if a.startswith('on')])


class Helpers(unittest.TestCase):
    def test_the_documented_examples_hold(self):
        result = doctest.testmod(_archive_common)
        self.assertGreater(result.attempted, 10)
        self.assertEqual(result.failed, 0)

    def test_the_two_slugify_copies_agree(self):
        for r in source:
            self.assertEqual(norm._slugify(r['Title']), _archive_common.slugify(r['Title']))


if __name__ == '__main__':
    unittest.main()
