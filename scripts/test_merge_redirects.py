#!/usr/bin/env python3
"""Phased 301-merge (2026-12-16): every canonical page route on
release.realufo.org 301s 1-to-1 to realufo.org; no 200 rewrites, no
redirect chains through this host. Pins the 33-route mapping."""
import pathlib, subprocess, sys
REPO = pathlib.Path(__file__).resolve().parent.parent
out = subprocess.run([sys.executable, str(REPO / "scripts/build-redirects.py"), "--stdout"],
                     capture_output=True, text=True, check=True).stdout
rules = {}
for line in out.splitlines():
    if line and not line.startswith("#"):
        src, dst, status = line.split()
        assert status == "301", f"non-301 rule after merge: {line}"
        assert dst.startswith("https://realufo.org"), f"chain/off-apex target: {line}"
        rules.setdefault(src, dst)

EXPECTED = {
    "/": "https://realufo.org/pursue",
    "/aaro/": "https://realufo.org/agency/aaro",
    "/about/": "https://realufo.org/about",
    "/argentina/": "https://realufo.org/archive/argentina",
    "/brazil/": "https://realufo.org/archive/brazil",
    "/canada/": "https://realufo.org/archive/canada",
    "/chile/": "https://realufo.org/archive/chile",
    "/foia/": "https://realufo.org/foia",
    "/geipan/": "https://realufo.org/archive/geipan",
    "/glossary/": "https://realufo.org/glossary",
    "/italy/": "https://realufo.org/archive/italy",
    "/map/": "https://realufo.org/map",
    "/nara/": "https://realufo.org/agency/nara",
    "/nasa/": "https://realufo.org/agency/nasa",
    "/peru/": "https://realufo.org/archive/peru",
    "/search/": "https://realufo.org/archive",
    "/spain/": "https://realufo.org/archive/spain",
    "/stories/": "https://realufo.org/cases",
    "/stories/argentina-overview/": "https://realufo.org/archive/argentina",
    "/stories/brazil-overview/": "https://realufo.org/archive/brazil",
    "/stories/canada-overview/": "https://realufo.org/archive/canada",
    "/stories/chile-overview/": "https://realufo.org/archive/chile",
    "/stories/geipan-overview/": "https://realufo.org/archive/geipan",
    "/stories/italy-overview/": "https://realufo.org/archive/italy",
    "/stories/nara-overview/": "https://realufo.org/agency/nara",
    "/stories/nz-overview/": "https://realufo.org/archive/nz",
    "/stories/peru-overview/": "https://realufo.org/archive/peru",
    "/stories/spain-overview/": "https://realufo.org/archive/spain",
    "/stories/uk-overview/": "https://realufo.org/archive/uk",
    "/stories/uruguay-overview/": "https://realufo.org/archive/uruguay",
    "/timeline/": "https://realufo.org/timeline",
    "/uk/": "https://realufo.org/archive/uk",
    "/whatsnew/": "https://realufo.org/releases",
}
assert len(EXPECTED) == 33
for src, dst in EXPECTED.items():
    assert rules.get(src) == dst, f"{src} -> {rules.get(src)}, expected {dst}"
    if src != "/":
        assert rules.get(src[:-1]) == dst, f"unslashed {src[:-1]} -> {rules.get(src[:-1])}"
# Legacy .html variants land on the apex directly (no chain).
for src, dst in {
    "/geipan/story.html": "https://realufo.org/archive/geipan",
    "/uk/story.html": "https://realufo.org/archive/uk",
    "/nara/story.html": "https://realufo.org/agency/nara",
    "/about.html": "https://realufo.org/about",
    "/whatsnew.html": "https://realufo.org/releases",
    "/search.html": "https://realufo.org/archive",
    "/nz/": "https://realufo.org/archive/nz",
    "/uruguay/": "https://realufo.org/archive/uruguay",
}.items():
    assert rules.get(src) == dst, f"{src} -> {rules.get(src)}, expected {dst}"
print(f"ok: 33 canonical routes + legacy variants 301 to realufo.org, {len(rules)} rules, no chains")
