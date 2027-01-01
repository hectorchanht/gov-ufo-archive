#!/usr/bin/env python3
"""build-sitemap.py — emit dist/sitemap.xml. Since the 2026-12-16 phased
301-merge every page route 301s to realufo.org, so this host advertises
no canonical URLs: the sitemap is an intentionally empty urlset.

Run as a postbuild step (invoked from scripts/copy-legacy-archives.sh).

CLAUDE.md §13 — this is in the Phase-4 Python carve-out (verification +
infra scripts that survive Python retirement).
"""

from pathlib import Path
import sys

REPO = Path(__file__).resolve().parent.parent
DIST = REPO / "dist"
EMPTY_SITEMAP = """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>
"""


def main() -> int:
    if not DIST.exists():
        print(f"build-sitemap: {DIST} does not exist; skipping (was astro build run?)", file=sys.stderr)
        return 0
    out = DIST / "sitemap.xml"
    out.write_text(EMPTY_SITEMAP, encoding="utf-8")
    print(f"build-sitemap: wrote {out} (0 urls)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
