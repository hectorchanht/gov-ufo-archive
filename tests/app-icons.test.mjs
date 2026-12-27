// App icons survive a circle crop. Runs in `prebuild` (node --test, no dependencies), so a clipped icon cannot deploy.
// A maskable icon may lose everything outside a circle of 40% of its width (W3C manifest safe zone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SAFE = 0.4;
// Any other launcher crop: the inscribed circle less 4% padding (Dawn design-lint T39).
const CROP = 0.46;

// All three places that write a manifest. The Astro one is live; the shell one is its fallback.
const iconsOf = {
  'manifest.webmanifest': () => JSON.parse(read('manifest.webmanifest')).icons,
  'astro.config.mjs': () => {
    const block = read('astro.config.mjs').match(/icons: \[([\s\S]*?)\]/)[1];
    return [...block.matchAll(/\{[^}]*\}/g)].map(([o]) =>
      Object.fromEntries([...o.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]])));
  },
  'scripts/copy-legacy-archives.sh': () =>
    JSON.parse(read('scripts/copy-legacy-archives.sh').match(/<< 'MANIFEST'\n([\s\S]*?)\nMANIFEST/)[1]).icons,
};
const file = (src) => src.split('?')[0];
const maskable = (icons) => icons.filter((i) => /maskable/.test(i.purpose || ''));
const regular = (icons) => icons.filter((i) => /any/.test(i.purpose || 'any'));

// Farthest point of any shape from the centre, as a share of the width. Bounding boxes and control points: never too small
// for the shapes used here. The full-size backdrop rect is the field, not the mark.
function reach(svg) {
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  assert.equal(w, h, 'square icon');
  assert.match(svg, new RegExp(`<rect width="${w}" height="${h}" fill="#[0-9a-f]{6}"/>`), 'one dark field to the edge');
  let max = 0;
  let move = (x, y) => [x, y];
  for (const [tag, name] of svg.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<\/?(\w+)[^>]*>/g)) {
    if (tag === '</g>') { move = (x, y) => [x, y]; continue; }
    if (tag.startsWith('</') || name === 'svg') continue;
    const attr = (k) => (tag.match(new RegExp(`\\s${k}="([^"]*)"`)) || [])[1];
    const n = (k) => Number(attr(k) || 0);
    let pts;
    if (name === 'g') {
      const m = attr('transform').match(/^translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)$/);
      assert.ok(m, 'group transform is translate(x y) scale(s)');
      const [tx, ty, s] = m.slice(1).map(Number);
      move = (x, y) => [tx + s * x, ty + s * y];
      continue;
    } else if (name === 'rect') {
      if (n('width') === w) continue;
      pts = [[n('x'), n('y')], [n('x') + n('width'), n('y') + n('height')], [n('x') + n('width'), n('y')], [n('x'), n('y') + n('height')]];
    } else if (name === 'circle' || name === 'ellipse') {
      const rx = n('rx') || n('r'), ry = n('ry') || n('r');
      pts = Array.from({ length: 72 }, (_, i) => [n('cx') + rx * Math.cos((i * Math.PI) / 36), n('cy') + ry * Math.sin((i * Math.PI) / 36)]);
    } else if (name === 'path') {
      pts = [...attr('d').matchAll(/([MLQAZ])([^MLQAZ]*)/g)].flatMap(([, c, args]) => {
        let v = (args.match(/-?[\d.]+/g) || []).map(Number);
        if (c === 'A') v = v.slice(5);
        return v.flatMap((x, i) => (i % 2 ? [] : [[x, v[i + 1]]]));
      });
    } else assert.fail(`<${name}> is not measured: teach reach() about it`);
    for (const [x, y] of pts.map((p) => move(...p))) max = Math.max(max, Math.hypot(x - w / 2, y - h / 2) / w);
  }
  return max;
}

for (const [source, icons] of Object.entries(iconsOf)) {
  test(`${source}: a maskable icon with its own file`, () => {
    const mask = maskable(icons()), any = regular(icons());
    assert.ok(mask.length, 'no icon with purpose "maskable"');
    assert.ok(any.length, 'no regular icon');
    for (const m of mask) {
      const path = file(m.src);
      assert.ok(!any.some((a) => file(a.src) === path), `${path} is also the regular icon`);
      assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), `public${path} is missing: Pages would serve 404`);
      assert.equal(read(`public${path}`), read(path.slice(1)), 'the root copy and the deployed copy differ');
      const r = reach(read(`public${path}`));
      assert.ok(r <= SAFE, `${path} reaches ${(r * 100).toFixed(1)}% from the centre, limit ${SAFE * 100}%`);
    }
  });

  // _headers caches /assets/* for a year as immutable, so a changed icon needs a new URL to reach anyone.
  test(`${source}: icon URLs carry the hash of the file`, () => {
    for (const { src } of icons()) {
      const v = createHash('md5').update(read(`public${file(src)}`)).digest('hex').slice(0, 8);
      assert.equal(src, `${file(src)}?v=${v}`);
    }
  });
}

test('the regular icon keeps its art inside a plain circle crop, in every copy', () => {
  const icon = read('assets/favicon.svg'), r = reach(icon);
  assert.ok(r <= CROP, `favicon.svg reaches ${(r * 100).toFixed(1)}% from the centre, limit ${CROP * 100}%`);
  assert.ok(r > SAFE, 'the measure is real: this art is too wide for the maskable circle');
  const legacy = readdirSync(new URL('../legacy/', import.meta.url)).map((d) => `legacy/${d}/assets/favicon.svg`)
    .filter((p) => existsSync(new URL(`../${p}`, import.meta.url)));
  assert.ok(legacy.length, 'no legacy copies found');
  for (const p of ['public/assets/favicon.svg', ...legacy]) assert.equal(read(p), icon, `${p} differs from assets/favicon.svg`);
});
