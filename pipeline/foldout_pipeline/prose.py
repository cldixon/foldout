"""Read ordinary pages: headings, paragraphs and column-aligned text."""

from __future__ import annotations

import re

from .text import Box, is_bold, line_text, lines, union, words

ENUMERATOR = re.compile(r"^(\(?\w{1,2}\)|\w{1,2}\.)$")
NUMBERED_HEADING = re.compile(r"^(\d+)\.\s+([A-Z][A-Z ,()&/-]+)\.")
SECTION_HEADING = re.compile(r"^SECTION (\w+)\.?\s+(.+)$")
FOLIO = re.compile(r"^([ivxl]+|[A-Z]?-?\d+(-\d+)?|[AB]/\([AB] blank\))$")
TOC_ENTRY = re.compile(r"^(GROUP|Figure) (\w+) (.+?)(?:\s*\.{3,}\s*(\S+))?$")


def read_page(page: dict, top: float, bottom: float = 745) -> list[dict]:
    """Return paragraphs as {text, bbox, bold, columns} in reading order."""
    body = lines([c for c in page["chars"] if top < c[2] < bottom])
    if body and FOLIO.match(line_text(body[-1])):
        body.pop()
    out: list[dict] = []
    previous = None
    for line in body:
        cells = [_cell(line, box) for _, box in words(line, 1.2)]
        columns = len(cells) > 1 and not (len(cells) == 2 and ENUMERATOR.match(cells[0]))
        text = " | ".join(cells) if columns else " ".join(cells)
        item = {"lines": [text], "bbox": union(c[1:5] for c in line), "bold": is_bold(line), "columns": columns}
        gap = line[0][2] - previous[0][2] if previous else 999
        same = previous is not None and gap < 1.6 * max(line[0][5], previous[0][5])
        if same and out and out[-1]["bold"] == item["bold"] and abs(line[0][5] - previous[0][5]) < 1:
            out[-1]["lines"].append(text)
            out[-1]["bbox"] = union([out[-1]["bbox"], item["bbox"]])
            out[-1]["columns"] |= columns
        else:
            out.append(item)
        previous = line
    for item in out:
        rows = item.pop("lines")
        item["text"] = "\n".join(rows) if item["columns"] else _unwrap(rows)
    return out


def read_toc(page: dict, top: float) -> list[dict]:
    out = []
    for line in lines([c for c in page["chars"] if top < c[2] < 745]):
        if m := TOC_ENTRY.match(line_text(line)):
            entry = {"kind": m[1].lower(), "number": m[2], "title": m[3].strip()}
            if m[4]:
                entry["folio"] = m[4]
            out.append({**entry, "text": line_text(line), "bbox": union(c[1:5] for c in line)})
        elif m := re.match(r"^(INDICES)\s*\.{3,}\s*(\S+)$", line_text(line)):
            entry = {"kind": "index", "number": "I", "title": m[1], "folio": m[2]}
            out.append({**entry, "text": line_text(line), "bbox": union(c[1:5] for c in line)})
        elif line_text(line) == "No Parts Authorized":
            if not out:  # it belongs to the last group on the page before
                out.append({"kind": "carried", "text": line_text(line), "bbox": union(c[1:5] for c in line)})
                continue
            out[-1]["no_parts"] = True
            out[-1]["text"] += "\nNo Parts Authorized"
            out[-1]["bbox"] = union([out[-1]["bbox"], *(c[1:5] for c in line)])
    return out


def heading(item: dict) -> tuple[int, str] | None:
    """(level, slug) if this paragraph is a heading."""
    if item["columns"]:
        return None
    if m := SECTION_HEADING.match(item["text"]):
        return 1, f"section-{m[1].lower()}"
    if m := NUMBERED_HEADING.match(item["text"]):
        return 2, f"para-{m[1]}"
    return None


def _cell(line: list[list], box: Box) -> str:
    return line_text([c for c in line if box[0] - 0.05 <= c[1] <= box[2]])


def _unwrap(rows: list[str]) -> str:
    out = rows[0]
    for row in rows[1:]:
        out += row if re.search(r"\w[-/]$", out) else " " + row
    return out
