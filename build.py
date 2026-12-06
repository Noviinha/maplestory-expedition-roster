#!/usr/bin/env python3
"""Builds dist/worker.js: the Worker code in src/worker.js with the page in src/index.html embedded.
Run:  python3 build.py   then paste dist/worker.js into your Cloudflare Worker (or deploy it with wrangler)."""
import json
from pathlib import Path

here = Path(__file__).resolve().parent
worker = (here / "src" / "worker.js").read_text(encoding="utf-8")
page = (here / "src" / "index.html").read_text(encoding="utf-8")
out = worker + "\n// ---- roster page (embedded by build.py) ----\nconst PAGE = " + json.dumps(page, ensure_ascii=False) + ";\n"
(here / "dist").mkdir(exist_ok=True)
(here / "dist" / "worker.js").write_text(out, encoding="utf-8")
print("Wrote dist/worker.js (%d KB)" % (len(out) // 1024))
