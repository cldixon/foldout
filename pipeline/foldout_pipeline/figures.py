"""Read figure sheets: the caption, each callout number, and what its leader line points at."""

from __future__ import annotations

import math
import re

from .text import Box, line_text, lines, union, words

CAPTION = re.compile(r"^Figure (\d+)\.\s+(.+?)(?:\s*\(Sheet (\d+) of (\d+)\))?$")
Point = tuple[float, float]


def caption(page: dict) -> dict | None:
    for line in lines([c for c in page["chars"] if c[2] > 600]):
        if m := CAPTION.match(line_text(line)):
            return {
                "figure": m[1],
                "title": m[2],
                "sheet": int(m[3] or 1),
                "sheets": int(m[4] or 1),
                "text": line_text(line),
                "bbox": union(c[1:5] for c in line),
            }
    return None


def read_sheet(page: dict, cap: dict, header_bottom: float) -> tuple[list[dict], list[tuple[str, Box]]]:
    """Return the callouts on a sheet and any other words drawn on it."""
    top = cap["bbox"][1]
    chars = [c for c in page["chars"] if c[2] > header_bottom and c[4] < top]
    tokens = [t for line in lines(chars) for w in words(line) for t in _split_token(*w)]
    numbers = [i for i, (t, _) in enumerate(tokens) if t.isdigit() and not _is_sheet_number(i, tokens)]
    callouts = {i: {"item": tokens[i][0], "part_of": False, "reference": False, "bbox": tokens[i][1]} for i in numbers}
    used = set(numbers)
    for i, (t, box) in enumerate(tokens):
        flag = {"P/O": "part_of", "REF": "reference"}.get(t)
        if not flag:
            continue
        free = [n for n in numbers if not callouts[n][flag]]
        best = min(free, key=lambda n: _qualifier_distance(flag, box, tokens[n][1]), default=None)
        if best is not None and _qualifier_distance(flag, box, tokens[best][1]) < 12:
            callouts[best][flag] = True
            callouts[best]["bbox"] = union([callouts[best]["bbox"], box])
            used.add(i)
    result = list(callouts.values())
    _attach_leaders(page, result)
    return result, [tokens[i] for i in range(len(tokens)) if i not in used]


def _split_token(text: str, box: Box) -> list[tuple[str, Box]]:
    """Some sheets set `6 REF`, `P/O 12` and `2 OF 2` with almost no space."""
    parts = re.findall(r"\d+|P/O|REF|OF", text)
    if len(parts) < 2 or "".join(parts) != text:
        return [(text, box)]
    width = (box[2] - box[0]) / len(text)
    out, x = [], box[0]
    for part in parts:
        out.append((part, [round(x, 2), box[1], round(x + width * len(part), 2), box[3]]))
        x += width * len(part)
    return out


def _is_sheet_number(i: int, tokens: list[tuple[str, Box]]) -> bool:
    """`TO SHEET 3` and `2 OF 2` are cross-references, not callouts."""
    x0, y0, x1, _ = tokens[i][1]
    for text, (a0, b0, a1, b1) in tokens:
        if text in ("SHEET", "OF") and abs(b0 - y0) < 3 and (-0.1 <= x0 - a1 < 9 or -0.1 <= a0 - x1 < 9):
            return True
        if text == "SHEET" and 0 < y0 - b0 < 12 and a0 - 2 <= x0 <= a1 + 2:
            return True
    return False


def _qualifier_distance(flag: str, q: Box, n: Box) -> float:
    dy = n[1] - q[1]
    if flag == "part_of":  # sits left of the number, or on the line above it
        if abs(dy) < 3 and -1 <= n[0] - q[2] < 8:
            return n[0] - q[2]
        if 5 < dy < 12 and abs((n[0] + n[2]) / 2 - (q[0] + q[2]) / 2) < 8:
            return abs(n[0] - q[0]) + 1
    else:  # sits right of the number, or on the line below it
        if abs(dy) < 3 and -1 <= q[0] - n[2] < 8:
            return q[0] - n[2]
        if 5 < -dy < 12 and abs((n[0] + n[2]) / 2 - (q[0] + q[2]) / 2) < 8:
            return abs(n[0] - q[0]) + 1
    return math.inf


def _box_distance(p: Point, b: Box) -> float:
    return math.hypot(max(b[0] - p[0], 0, p[0] - b[2]), max(b[1] - p[1], 0, p[1] - b[3]))


def _off_axis(tip: Point, start: Point, b: Box) -> float:
    """How far the line from tip through start misses the middle of a box."""
    dx, dy = start[0] - tip[0], start[1] - tip[1]
    cx, cy = (b[0] + b[2]) / 2 - tip[0], (b[1] + b[3]) / 2 - tip[1]
    return abs(dx * cy - dy * cx) / (math.hypot(dx, dy) or 1)


def arrowheads(triangles: list[list[Point]]) -> list[tuple[Point, Point]]:
    """(tip, tail) for each distinct arrowhead. Two halves of one arrowhead share a tip."""
    out: list[tuple[Point, Point]] = []
    for tri in triangles:
        # The tip is the corner opposite the shortest side.
        sides = [(math.dist(tri[(i + 1) % 3], tri[(i + 2) % 3]), i) for i in range(3)]
        base, i = min(sides)
        tip = tuple(tri[i])
        a, b = tri[(i + 1) % 3], tri[(i + 2) % 3]
        tail = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if 3 < math.dist(tip, tail) < 14 and base < 7 and all(math.dist(tip, t) > 1.5 for t, _ in out):
            out.append((tip, tail))
    return out


def _attach_leaders(page: dict, callouts: list[dict]) -> None:
    """Give each callout the points its leader lines reach, in page coordinates.

    Leaders with an arrowhead are matched first. A callout left over gets the
    plain line that starts at its number, if there is exactly one candidate end.
    """
    segments = [((s[0], s[1]), (s[2], s[3])) for s in page["lines"]]
    for c in callouts:
        c["targets"] = []
    for tip, tail in arrowheads(page["triangles"]):
        best: tuple[float, dict] | None = None
        for start in _leader_starts(tip, tail, segments):
            for c in callouts:
                d = _box_distance(start, c["bbox"])
                if d >= 12:
                    continue
                # Numbers can sit close together. A leader aims at its own number.
                off = _off_axis(tip, start, c["bbox"])
                if off > 12:
                    continue
                cost = d + off / 2
                if best is None or cost < best[0]:
                    best = (cost, c)
        if best:
            best[1]["targets"].append({"point": list(tip), "arrow": True})
    for c in callouts:
        if c["targets"]:
            continue
        ends = []
        for a, b in segments:
            for near, far in ((a, b), (b, a)):
                if _box_distance(near, c["bbox"]) < 9 and _box_distance(far, c["bbox"]) > 6:
                    ends.append((_box_distance(near, c["bbox"]), far))
        if ends:
            c["targets"].append({"point": list(min(ends)[1]), "arrow": False})


def _leader_starts(tip: Point, tail: Point, segments: list) -> list[Point]:
    """Follow the line behind an arrowhead back to where it starts, allowing one bend."""
    ux, uy = tail[0] - tip[0], tail[1] - tip[1]
    norm = math.hypot(ux, uy)
    starts = []
    for a, b in segments:
        for near, far in ((a, b), (b, a)):
            if min(math.dist(near, tail), math.dist(near, tip)) > 2:
                continue
            length = math.dist(near, far)
            if length < 3:
                continue
            cos = ((far[0] - near[0]) * ux + (far[1] - near[1]) * uy) / (length * norm)
            if cos > 0.94:
                starts.append(far)
                for p, q in segments:
                    for n2, f2 in ((p, q), (q, p)):
                        if math.dist(n2, far) < 0.6 and math.dist(f2, tip) > length:
                            starts.append(f2)
    return starts
