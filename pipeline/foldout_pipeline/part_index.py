"""Read Section IV: the stock number index and the part number index.

The manual prints every part a second time here, which makes these pages an
independent check on the parts lists.
"""

from __future__ import annotations

import re

from .text import line_text, lines, union, words

NSN = re.compile(r"^\d{4}-\d{2}-\d{3}-\d{4}$")
FIG = re.compile(r"^(\d{1,2}|BULK)$")


def kind(page: dict) -> str | None:
    head = " ".join(line_text(line) for line in lines([c for c in page["chars"] if 78 < c[2] < 130]))
    if "NATIONAL STOCK NUMBER INDEX" in head:
        return "nsn"
    if "PART NUMBER INDEX" in head:
        return "part_number"
    return None


def read_nsn_page(page: dict) -> list[dict]:
    body = _body(page)
    out: list[dict] = []
    for side in (0, 1):
        for line in body:
            half = [c for c in line if (c[1] >= page["width"] / 2) == bool(side)]
            if not half:
                continue
            cells = [w for w, _ in words(half, 0.6)]
            box = union(c[1:5] for c in half)
            nsn = cells.pop(0) if NSN.match(cells[0]) else None
            _append(out, {"nsn": nsn} if nsn else None, cells, box, line_text(half))
    return out


def read_part_page(page: dict) -> list[dict]:
    out: list[dict] = []
    body = _body(page)
    left = min(line[0][1] for line in body)
    for line in body:
        cells = [w for w, _ in words(line, 0.6)]
        box = union(c[1:5] for c in line)
        ref = cells[-2:] if len(cells) >= 2 and FIG.match(cells[-2]) and cells[-1].isdigit() else []
        rest = cells[: len(cells) - len(ref)]
        head = None
        if rest and line[0][1] > left + 40 and out:
            if NSN.match(rest[0]):  # the same part under a second stock number
                head = {**{k: out[-1][k] for k in ("cagec", "part_number")}, "nsn": rest[0]}
            else:  # a long part number wrapped onto its own line
                out[-1]["part_number"] += line_text(line)
                out[-1]["bbox"] = union([out[-1]["bbox"], box])
                out[-1]["text"] += "\n" + line_text(line)
                continue
        elif rest:
            head = {"cagec": rest.pop(0), "nsn": rest.pop() if rest and NSN.match(rest[-1]) else None}
            head["part_number"] = " ".join(rest)
        _append(out, head, ref, box, line_text(line))
    return out


def _body(page: dict) -> list[list[list]]:
    all_lines = lines([c for c in page["chars"] if 78 < c[2] < 745])
    head = max(
        (i for i, line in enumerate(all_lines) if "STOCK NUMBER" in line_text(line) and "ITEM" in line_text(line)), default=-1
    )
    return [ln for ln in all_lines[head + 1 :] if not re.fullmatch(r"I-\d+", line_text(ln))]


def _append(out: list[dict], head: dict | None, ref: list[str], box: list[float], text: str) -> None:
    if head is not None:
        out.append({**head, "refs": [], "bbox": box, "text": text, "bad": False})
    elif not out:
        # A page can open in the middle of an entry that began on the page before.
        out.append({"orphan": True, "refs": [], "bbox": box, "text": text, "bad": False})
    else:
        out[-1]["bbox"] = union([out[-1]["bbox"], box])
        out[-1]["text"] += "\n" + text
    if len(ref) == 2 and FIG.match(ref[0]) and ref[1].isdigit():
        out[-1]["refs"].append({"figure": ref[0], "item": ref[1]})
    else:
        out[-1]["bad"] = True
