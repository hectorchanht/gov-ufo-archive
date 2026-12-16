#!/usr/bin/env python3
"""Moved stories (stories.json movedTo) 301 to the apex before any 200 rewrite."""
import json, pathlib, subprocess, sys
REPO = pathlib.Path(__file__).resolve().parent.parent
stories = json.loads((REPO / "src/data/stories.json").read_text())
moved = {s["slug"]: s["movedTo"] for s in stories if s.get("movedTo")}
assert len(moved) == 46, f"expected 46 moved stories (all, post 2026-12-16 merge), got {len(moved)}"
out = subprocess.run([sys.executable, str(REPO / "scripts/build-redirects.py"), "--stdout"], capture_output=True, text=True, check=True).stdout
lines = [l for l in out.splitlines() if l and not l.startswith("#")]
first200 = next((i for i, l in enumerate(lines) if l.endswith(" 200")), len(lines))
for slug, target in moved.items():
    for src in (f"/stories/{slug}/", f"/stories/{slug}"):
        rule = f"{src} {target} 301"
        assert rule in lines, f"missing: {rule}"
        assert lines.index(rule) < first200, f"after the 200 block: {rule}"
    assert f"/stories/{slug}/ /stories/{slug}/ 200" not in lines, f"still rewritten: {slug}"
    hops = [l for l in lines if l.split()[1] in (f"/stories/{slug}/", f"/stories/{slug}")]
    assert not hops, f"still routed through the old story URL: {hops}"
print(f"ok: {len(moved)} moved stories redirect to the apex")

# The deploy uploads dist/ only (deploy-cf-pages.yml: `pages deploy dist/`), so the
# generated _redirects must be copied into dist by the build.
dist = REPO / "dist"
if dist.exists():
    shipped = dist / "_redirects"
    assert shipped.exists(), "dist/_redirects missing — the build doesn't ship the redirect rules"
    assert shipped.read_text() == (REPO / "_redirects").read_text(), "dist/_redirects differs from the generated _redirects"
    print("ok: dist/_redirects matches the generated file")

    # CF Pages serves a static asset before its _redirects rule: a moved story's
    # legacy page in dist/ would shadow its 301 (stale duplicate, status 200).
    gone = subprocess.run([sys.executable, str(REPO / "scripts/build-redirects.py"), "--moved-legacy-files"], capture_output=True, text=True, check=True).stdout.split()
    assert len(gone) == len(moved) + 1 and "legacy/aaro/details.html" in gone, gone
    for f in gone:
        assert not (dist / f.removeprefix("legacy/")).exists(), f"moved story's legacy page still shipped: {f}"
        assert f"/{f.removeprefix('legacy/')} " in out, f"no 301 for the dropped page: {f}"
    for s in stories:
        if not s.get("movedTo"):
            assert (dist / s["legacyPath"].removeprefix("legacy/")).exists(), f"unmoved story dropped: {s['legacyPath']}"
    print(f"ok: {len(gone)} moved legacy pages kept out of dist/, unmoved stories still shipped")
