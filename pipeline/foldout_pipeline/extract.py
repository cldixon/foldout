"""Pull positioned text and vector geometry out of a PDF, one page per process.

Everything downstream works from this output, so it is cached by file hash.
Coordinates are PDF points with the origin at the top left of the page.
"""

from __future__ import annotations

import hashlib
import json
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pdfplumber

EXTRACT_VERSION = 3


def sha256_file(path: Path) -> str:
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _page_numbers(args: tuple[str, list[int]]) -> list[dict]:
    path, numbers = args
    with pdfplumber.open(path) as pdf:
        return [_extract_page(pdf.pages[n - 1], n) for n in numbers]


def _extract_page(page, number: int) -> dict:
    chars: list[list] = []
    for c in page.chars:
        if c["text"].strip():
            box = (round(c[k], 2) for k in ("x0", "top", "x1", "bottom"))
            # The last value records whether the PDF puts a real space after this character.
            chars.append([c["text"], *box, round(c["size"], 2), c["fontname"], False])
        elif chars:
            chars[-1][7] = True
    lines = [[round(v, 2) for p in ln["pts"] for v in p] for ln in page.lines]
    # Arrowheads are small filled triangles, drawn either as one closed path or as two halves.
    triangles = []
    for c in page.curves:
        pts = [(round(x, 2), round(y, 2)) for x, y in c["pts"]]
        if c["fill"] and len(set(pts)) == 3:
            triangles.append(list(dict.fromkeys(pts)))
        elif not c["fill"] and len(pts) == 3:
            # A leader line with one bend.
            lines += [[*pts[0], *pts[1]], [*pts[1], *pts[2]]]
    return {
        "page": number,
        "width": float(page.width),
        "height": float(page.height),
        "chars": chars,
        "lines": lines,
        "triangles": triangles,
    }


def extract(pdf_path: Path, cache_dir: Path) -> dict:
    digest = sha256_file(pdf_path)
    cache = cache_dir / f"{digest[:16]}-v{EXTRACT_VERSION}.json"
    if cache.exists():
        return json.loads(cache.read_text())
    with pdfplumber.open(pdf_path) as pdf:
        count = len(pdf.pages)
    workers = os.cpu_count() or 1
    # Dense drawings sit next to each other, so deal pages out round-robin.
    jobs = [(str(pdf_path), list(range(i + 1, count + 1, workers * 4))) for i in range(workers * 4)]
    with ProcessPoolExecutor(workers) as pool:
        pages = [p for chunk in pool.map(_page_numbers, jobs) for p in chunk]
    pages.sort(key=lambda p: p["page"])
    out = {"sha256": digest, "page_count": count, "pages": pages}
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(out))
    return out
