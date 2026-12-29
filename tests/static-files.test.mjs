// The hand-written files in public/ that Astro ships as they are. No build needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const fields = (text) => text.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
  const i = l.indexOf(':');
  return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()];
});

test('security.txt has a contact, its own URL, and an expiry date that has not passed', () => {
  const all = fields(read('.well-known/security.txt'));
  const get = (name) => all.filter(([k]) => k === name).map(([, v]) => v);
  assert.ok(get('contact').length > 0);
  for (const c of get('contact')) assert.match(c, /^(mailto:[^@\s]+@[^@\s]+|https:\/\/\S+)$/);
  assert.deepEqual(get('canonical'), ['https://release.realufo.org/.well-known/security.txt']);
  assert.equal(get('expires').length, 1, 'RFC 9116 allows exactly one Expires');
  assert.ok(Date.parse(get('expires')[0]) > Date.now(), `security.txt expired on ${get('expires')[0]}: renew it`);
});

test('robots.txt lets crawlers reach the redirects, the API and the feeds', () => {
  const all = fields(read('robots.txt'));
  assert.deepEqual(all.filter(([k]) => k === 'user-agent').map(([, v]) => v), ['*']);
  const blocked = all.filter(([k, v]) => k === 'disallow' && v).map(([, v]) => v);
  for (const url of ['/', '/aaro/', '/stories/roswell/', '/api/all.json', '/feeds/all.xml', '/data/wargov.json', '/assets/favicon.svg']) {
    assert.deepEqual(blocked.filter((p) => url.startsWith(p)), [], url);
  }
});
