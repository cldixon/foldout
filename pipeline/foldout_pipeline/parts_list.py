"""Read Section II of a military parts catalog (RPSTL): one row per repair part."""

from __future__ import annotations

import re

from .text import line_text, lines, union

COLUMNS = ["item", "smr_army", "smr_air_force", "smr_usmc", "cagec", "part_number", "description"]
# Column starts, in points right of the item column. The listing is monospaced, so these hold.
OFFSETS = [0, 33.4, 78.7, 124.1, 172.8, 204.1]
ROW = re.compile(r"^(\.*)\s*(.+?)\s*\.+\s*(\d+|V|REF|AR)$")
GROUP = re.compile(r"^GROUP (\w+) (.+)$")
FIGURE = re.compile(r"^FIGURE (\d+)\.? (.+)$")
UOC = re.compile(r"UOC:\s*([A-Z0-9]{3}(?:\s*,\s*[A-Z0-9]{3})*)")
SEE_FIGURE = re.compile(r"SEE FIGURE (\d+)")
MAKE_FROM = re.compile(r"MAKE FROM (?:P/N )?(.+?)\s*\((\w{5})\)(?:,?\s*(.+))?")


def is_listing(page: dict) -> bool:
    text = [line_text(line) for line in lines([c for c in page["chars"] if 95 < c[2] < 160])]
    return any("CAGEC" in t and "QTY" in t for t in text)


def read_page(page: dict) -> list[dict]:
    """Return headings, rows and row continuations in reading order."""
    body = lines([c for c in page["chars"] if 148 < c[2] < 745])
    starts = [line[0][1] for line in body if re.match(r"^\d+ ", line_text(line))]
    left = min(starts, default=61.2)
    out: list[dict] = []
    for line in body:
        text = line_text(line)
        box = union(c[1:5] for c in line)
        if m := GROUP.match(text):
            out.append({"kind": "group", "code": m[1], "title": m[2], "text": text, "bbox": box})
        elif m := FIGURE.match(text):
            out.append({"kind": "figure", "figure": m[1], "title": m[2], "text": text, "bbox": box})
        elif text == "END OF FIGURE":
            out.append({"kind": "end", "text": text, "bbox": box})
        elif re.fullmatch(r"\d+-\d+", text):
            out.append({"kind": "folio", "text": text, "bbox": box})
        elif line[0][1] < left + 20:
            out.append({"kind": "row", **_row(line, left), "bbox": box})
        else:
            out.append({"kind": "more", "text": text, "bbox": box})
    return out


def _row(line: list[list], left: float) -> dict:
    # The description starts a little earlier on some pages; it is the last gap before x+296.
    desc = min((c[1] for c in line if c[1] > left + 288), default=left + 293.7)
    edges = [left + o - 4 for o in OFFSETS] + [desc - 0.5]
    cells = [[] for _ in edges]
    for c in line:
        cells[max(i for i, e in enumerate(edges) if c[1] >= e or i == 0)].append(c)
    row = {name: line_text(cell) for name, cell in zip(COLUMNS, cells)}
    m = ROW.match(row["description"])
    row["indent"] = len(m[1]) if m else 0
    row["quantity"] = m[3] if m else None
    raw = row["description"]
    row["description"] = m[2] if m else raw
    row["text"] = " ".join(v for v in [*(row[c] for c in COLUMNS[:-1]), raw] if v)
    row["notes"] = []
    return row


def parse_notes(notes: list[str]) -> dict:
    text = " ".join(notes)
    data: dict = {}
    if m := UOC.search(text):
        data["usable_on"] = [u.strip() for u in m[1].split(",")]
    if m := SEE_FIGURE.search(text):
        data["see_figure"] = m[1]
    if m := MAKE_FROM.search(text):
        data["make_from"] = {"part_number": m[1], "cagec": m[2]}
        if m[3]:
            data["make_from"]["amount"] = m[3]
    return data
