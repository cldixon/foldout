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

EXTRACT_VERSION = 4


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
        "rules": _rules([*page.rects, *page.lines, *page.curves, *page.images]),
        "images": [_box(i) for i in page.images if i["width"] > 30 and i["height"] > 30],
        "drawn": _extent([*page.rects, *page.lines, *page.curves]),
    }


def _box(o: dict) -> list[float]:
    return [round(o[k], 2) for k in ("x0", "top", "x1", "bottom")]


def _extent(objects: list[dict]) -> list[list[float]]:
    """Boxes of drawn shapes, without duplicates and specks."""
    return [list(b) for b in sorted({tuple(_box(o)) for o in objects}) if b[2] - b[0] > 3 or b[3] - b[1] > 3]


def _rules(objects: list[dict]) -> dict:
    """Straight table lines. Some files draw one line as hundreds of dots, so join what touches."""
    out: dict[str, list[list[float]]] = {}
    for name, (a0, a1, b0, b1) in {"horizontal": (0, 2, 1, 3), "vertical": (1, 3, 0, 2)}.items():
        tracks: dict[int, list[tuple[float, float]]] = {}
        for o in objects:
            box = _box(o)
            if box[b1] - box[b0] < 2.5:
                tracks.setdefault(round((box[b0] + box[b1]) / 2), []).append((box[a0], box[a1]))
        rules = []
        for at, spans in tracks.items():
            spans.sort()
            start, end = spans[0]
            for lo, hi in [*spans[1:], (1e9, 1e9)]:
                if lo <= end + 2.5:
                    end = max(end, hi)
                    continue
                if end - start > 8:
                    rules.append([at, start, end])
                start, end = lo, hi
        out[name] = sorted(rules)
    return out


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
