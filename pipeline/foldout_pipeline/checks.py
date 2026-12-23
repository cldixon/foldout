"""Rule checks. Each one compares the parse with something the manual says elsewhere.

An issue is either the parser's fault or the manual's. Neither is hidden: every
issue names the block and what was expected.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Callable

from .catalog import BULK, Catalog
from .figures import caption
from .model import Block
from .text import union

SMR_ARMY = re.compile(r"^[A-Z][A-Z][A-Z][A-Z][A-Z]$")
SMR_AIR_FORCE = re.compile(r"^([A-Z]{2}|[A-Z]{4,5})$")
RUNNING_TEXT = {"ENDOFFIGURE", "TABLEOFCONTENTS-continued", "Group/FigureTitlePage"}
Result = tuple[int, list[dict]]


def issue(message: str, block: Block | None = None, page: int | None = None, **extra) -> dict:
    out: dict = {"message": message, "page": page or (block.page if block else None)}
    if block:
        out |= {"block_id": block.id, "key": block.key}
    return out | extra


def run(cat: Catalog) -> list[dict]:
    out = []
    for name, (description, check) in CHECKS.items():
        checked, issues = check(cat)
        out.append(
            {"check": name, "description": description, "checked": checked, "passed": checked - len(issues), "issues": issues}
        )
    return out


def items_in_sequence(cat: Catalog) -> Result:
    issues, checked = [], 0
    for table in cat.doc.of("parts_list"):
        expected = 1
        for row in [r for r in cat.doc.of("part_row") if r.parent is table]:
            checked += 1
            item = int(row.data["item"])
            if item not in (expected, expected - 1):
                issues.append(issue(f"expected item {expected}, found {item}", row))
            expected = item + 1
    return checked, issues


def row_is_complete(cat: Catalog) -> Result:
    issues, rows = [], cat.doc.of("part_row")
    for row in rows:
        d, wrong = row.data, []
        if not re.fullmatch(r"[0-9A-Z]{5}", d["cagec"]):
            wrong.append(f"manufacturer code {d['cagec']!r}")
        if not d["part_number"]:
            wrong.append("part number missing")
        if d["quantity"] is None:
            wrong.append("quantity missing")
        smr = d["smr"]
        if not (SMR_ARMY.match(smr["army"]) and SMR_ARMY.match(smr["usmc"]) and SMR_AIR_FORCE.match(smr["air_force"])):
            wrong.append(f"SMR codes {smr}")
        if wrong:
            issues.append(issue("; ".join(wrong), row))
    return len(rows), issues


def callout_has_row(cat: Catalog) -> Result:
    callouts = cat.doc.of("callout")
    return len(callouts), [
        issue(f"no item {c.data['item']} in the figure {c.parent.data['figure']} parts list", c)
        for c in callouts
        if any(link["target"] is None for link in c.links)
    ]


def row_has_callout(cat: Catalog) -> Result:
    shown = defaultdict(set)
    for c in cat.doc.of("callout"):
        shown[c.parent.data["figure"]].add(c.data["item"])
    rows = [r for r in cat.doc.of("part_row") if r.data["figure"] != BULK]
    return len(rows), [
        issue(f"item {r.data['item']} is not called out on any sheet of figure {r.data['figure']}", r)
        for r in rows
        if r.data["item"] not in shown[r.data["figure"]]
    ]


def callout_reaches_drawing(cat: Catalog) -> Result:
    callouts = cat.doc.of("callout")
    return len(callouts), [issue("no leader line found for this number", c) for c in callouts if not c.data["targets"]]


def sheets_are_complete(cat: Catalog) -> Result:
    figures = cat.doc.of("figure")
    issues = []
    for f in figures:
        sheets = [s.data for s in cat.doc.of("figure_sheet") if s.parent is f]
        if [s["sheet"] for s in sheets] != list(range(1, sheets[0]["sheets"] + 1)):
            issues.append(issue(f"found sheets {[s['sheet'] for s in sheets]} of {sheets[0]['sheets']}", f))
    return len(figures), issues


def row_in_part_index(cat: Catalog) -> Result:
    printed = defaultdict(list)
    for e in cat.doc.of("index_entry"):
        if e.data["index"] == "part_number":
            for ref in e.data["refs"]:
                printed[(ref["figure"], ref["item"])].append(e)
    rows, issues = cat.doc.of("part_row"), []
    for r in rows:
        entries = printed[(r.data["figure"], r.data["item"])]
        if any(cat.same_part(e, r) for e in entries):
            continue
        mine = f"{r.data['part_number']} ({r.data['cagec']})"
        theirs = sorted({f"{e.data['part_number']} ({e.data['cagec']})" for e in entries})
        text = (
            f"parts list says {mine}; part number index says {' or '.join(theirs)}" if theirs else f"{mine} is not in the index"
        )
        issues.append(issue(text, r, index_block_ids=[e.id for e in entries]))
    return len(rows), issues


def index_points_to_row(cat: Catalog) -> Result:
    checked, issues = 0, []
    for e in cat.doc.of("index_entry"):
        checked += len(e.data["refs"]) or 1
        if not e.data["complete"]:
            issues.append(issue("index entry could not be read in full", e))
        for ref in e.data["refs"]:
            if (ref["figure"], ref["item"]) not in cat.rows:
                issues.append(issue(f"no row for figure {ref['figure']} item {ref['item']}", e))
    return checked, issues


def indexes_agree(cat: Catalog) -> Result:
    seen: dict[str, dict[tuple, Block]] = {"nsn": {}, "part_number": {}}
    for e in cat.doc.of("index_entry"):
        for ref in e.data["refs"] if e.data["nsn"] else []:
            seen[e.data["index"]][(e.data["nsn"], ref["figure"], ref["item"])] = e
    a, b = seen["nsn"], seen["part_number"]
    only = [(k, a[k], "stock number") for k in a.keys() - b.keys()] + [(k, b[k], "part number") for k in b.keys() - a.keys()]
    return len(a.keys() | b.keys()), [
        issue(f"{k[0]} at figure {k[1]} item {k[2]} is only in the {where} index", e)
        for k, e, where in sorted(only, key=lambda o: o[0])
    ]


def reference_resolves(cat: Catalog) -> Result:
    links = [
        (b, link)
        for b in cat.doc.of("part_row")
        for link in b.links
        if link["type"] in ("breakdown", "made_from", "component_of")
    ]
    return len(links), [
        issue(f"{link['type'].replace('_', ' ')} {link['ref']} was not found", b) for b, link in links if link["target"] is None
    ]


def contents_match(cat: Catalog) -> Result:
    entries = [e for e in cat.doc.of("toc_entry") if e.data["kind"] == "figure"]
    listed = {e.data["number"] for e in entries}
    issues = [
        issue(f"figure {e.data['number']} is in the table of contents but was not found", e) for e in entries if not e.links
    ]
    issues += [issue(f"figure {n} is missing from the table of contents", f) for n, f in cat.figures.items() if n not in listed]
    return len(listed | set(cat.figures)), issues


def text_is_covered(cat: Catalog) -> Result:
    """Every printed character sits inside a block, apart from running heads, folios and column titles."""
    boxes = defaultdict(list)
    pages = {p["page"]: p for p in cat.pages}
    for b in cat.doc.blocks:
        if b.data.get("implied"):
            continue
        if b.type == "figure_sheet":  # its outline covers the whole drawing, which would hide gaps
            boxes[b.page] += [label["bbox"] for label in b.data["labels"]] + [caption(pages[b.page])["bbox"]]
            continue
        for anchor in [{"page": b.page, "bbox": b.bbox}, *b.continued]:
            boxes[anchor["page"]].append(anchor["bbox"])
    checked, issues = 0, []
    for page in cat.pages:
        kind = cat.page_kind[page["page"]]
        if kind in ("withheld", "blank"):
            continue
        top = {"parts_list": 148, "index": 130, "form": 0, "prose": cat.top if cat._has_header(page) else 0}.get(kind, cat.top)
        chars = [c for c in page["chars"] if top < c[2] < 700]
        checked += len(chars)
        loose = [
            c
            for c in chars
            if not any(
                b[0] - 1 <= (c[1] + c[3]) / 2 <= b[2] + 1 and b[1] - 1 <= (c[2] + c[4]) / 2 <= b[3] + 1
                for b in boxes[page["page"]]
            )
        ]
        loose = [c for c in loose if "".join(x[0] for x in loose if abs(x[2] - c[2]) < 3) not in RUNNING_TEXT]
        if loose:
            text = "".join(c[0] for c in loose)
            issues.append(
                issue(
                    f"{len(loose)} characters are in no block: {text[:80]!r}",
                    page=page["page"],
                    characters=len(loose),
                    bbox=union(c[1:5] for c in loose),
                )
            )
    return checked, issues


CHECKS: dict[str, tuple[str, Callable[[Catalog], Result]]] = {
    "items_in_sequence": ("Item numbers in each parts list run in order", items_in_sequence),
    "row_is_complete": ("Every parts row has a manufacturer code, part number, quantity and valid SMR codes", row_is_complete),
    "callout_has_row": ("Every callout number on a drawing has a row in that figure's parts list", callout_has_row),
    "row_has_callout": ("Every parts row is called out on at least one sheet", row_has_callout),
    "callout_reaches_drawing": ("Every callout has a leader line to a point on the drawing", callout_reaches_drawing),
    "sheets_are_complete": ("Every sheet of every figure was found", sheets_are_complete),
    "row_in_part_index": ("Every parts row matches the part number index at the back of the manual", row_in_part_index),
    "index_points_to_row": ("Every index reference leads to a parts row", index_points_to_row),
    "indexes_agree": ("The stock number index and part number index agree", indexes_agree),
    "reference_resolves": ("Assembly, 'see figure' and 'make from' references lead somewhere", reference_resolves),
    "contents_match": ("Figures match the table of contents", contents_match),
    "text_is_covered": ("Every printed character belongs to a block", text_is_covered),
}
