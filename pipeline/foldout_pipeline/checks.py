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
from .technical_manual import MARKERS, TechnicalManual
from .text import inside, line_text, lines, union

SMR_ARMY = re.compile(r"^[A-Z][A-Z][A-Z][A-Z][A-Z]$")
SMR_AIR_FORCE = re.compile(r"^([A-Z]{2}|[A-Z]{4,5})$")
RUNNING_TEXT = {"ENDOFFIGURE", "TABLEOFCONTENTS-continued", "Group/FigureTitlePage"}
Result = tuple[int, list[dict]]


def issue(message: str, block: Block | None = None, page: int | None = None, **extra) -> dict:
    out: dict = {"message": message, "page": page or (block.page if block else None)}
    if block:
        out |= {"block_id": block.id, "key": block.key}
    return out | extra


def run(cat: Catalog | TechnicalManual) -> list[dict]:
    out = []
    checks = CATALOG_CHECKS if isinstance(cat, Catalog) else MANUAL_CHECKS
    for name, (description, check) in checks.items():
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


# Technical manuals


def contents_found(man: TechnicalManual) -> Result:
    entries = man.doc.of("toc_entry")
    return len(entries), [
        issue(f"{e.data['kind']} {e.data['number']} is in the contents but was not found", e)
        for e in entries
        if not e.links[0]["target"]
    ]


def contents_agree(man: TechnicalManual) -> Result:
    blocks = {b.id: b for b in man.doc.blocks}
    entries, issues = [e for e in man.doc.of("toc_entry") if e.links[0]["target"]], []
    for e in entries:
        target = blocks[e.links[0]["target"].id]
        folio = man.folios.get(target.page)
        if folio and folio != e.data["folio"]:
            issues.append(issue(f"{e.links[0]['ref']} is on page {folio}; the contents say {e.data['folio']}", target))
        elif _letters(target.data["title"]) != _letters(e.data["title"]):
            issues.append(issue(f"title is {target.data['title']!r}; the contents say {e.data['title']!r}", target))
    return len(entries), issues


def _letters(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def contents_complete(man: TechnicalManual) -> Result:
    listed = {link["target"].id for e in man.doc.of("toc_entry") for link in e.links if link["target"]}
    found = [*man.doc.of("table", "figure"), *(s for s in man.doc.of("section") if s.data["level"] == 2)]
    return len(found), [issue("not listed in the contents", b) for b in found if b.id not in listed]


def markers_in_sequence(man: TechnicalManual) -> Result:
    """a, b, c and (1), (2), (3) run without gaps under each heading."""
    issues, checked = [], 0
    last: dict[tuple, str] = {}
    for b in man.doc.of("paragraph"):
        if "marker" not in b.data:
            continue
        checked += 1
        level, mark = b.data["level"], MARKERS[b.data["level"] - 1].match(b.data["marker"] + " ")[1]
        before = last.get((b.parent.key, level))
        expected = _after(before) if before else ("1" if mark.isdigit() else "a")
        if mark != expected:
            issues.append(issue(f"expected {expected}, found {b.data['marker']}", b))
        last[(b.parent.key, level)] = mark
    return checked, issues


def _after(mark: str) -> str:
    if mark.isdigit():
        return str(int(mark) + 1)
    return "aa" if mark == "z" else mark[:-1] + chr(ord(mark[-1]) + 1)


def regions_read(man: TechnicalManual) -> Result:
    blocks = man.doc.of("table", "figure")
    inside_of = {b.parent.id for b in man.doc.of("table_row", "figure_sheet", "notice")}
    issues = [issue("nothing was read from it", b) for b in blocks if b.public and b.id not in inside_of]
    return len(blocks), issues + [issue(message, page=n) for n, message in man.unread]


def task_has_frequency(man: TechnicalManual) -> Result:
    def table(b: Block) -> Block:
        while b.type != "table":
            b = b.parent
        return b

    rows = [r for r in man.doc.of("table_row") if r.data["kind"] == "row" and "Frequency" in table(r).data["columns"]]
    leads = {r.parent.id for r in rows}
    return len(rows), [
        issue(f"no frequency: {r.text[:80]!r}", r) for r in rows if "frequency" not in r.data and r.id not in leads
    ]


def manual_reference_resolves(man: TechnicalManual) -> Result:
    links = [(b, link) for b in man.doc.blocks for link in b.links if link["type"] == "reference"]
    return len(links), [issue(f"{link['ref']} was not found", b) for b, link in links if link["target"] is None]


def manual_text_is_covered(man: TechnicalManual) -> Result:
    boxes = defaultdict(list)
    for b in man.doc.blocks:
        if b.type in ("table", "figure_sheet") or b.data.get("implied"):
            if b.type == "table":  # only its caption counts, so that a lost row shows up
                for n, box in getattr(b, "captions", []):
                    boxes[n].append(box)
            boxes[b.page] += [label["bbox"] for label in b.data.get("labels", [])]
            continue
        for a in [{"page": b.page, "bbox": b.bbox}, *b.continued]:
            boxes[a["page"]].append(a["bbox"])
    checked, issues = 0, []
    for page in man.pages:
        n = page["page"]
        if man.page_kind[n] in ("withheld", "blank", "scan"):
            continue
        bottom = 700 if n in man.folios else page["height"]
        chars = [c for c in page["chars"] if man.top < c[2] < bottom and c[0] != "_"]
        chars = [c for c in chars if not any(inside(c[1:5], r, 1) for r in man.redacted.get(n, []))]
        checked += len(chars)
        loose = [c for c in chars if not any(inside(c[1:5], b, 1.5) for b in boxes[n])]
        if loose:
            text = "".join(c[0] for c in loose)
            issues.append(issue(f"{len(loose)} characters are in no block: {text[:80]!r}", page=n, characters=len(loose)))
    return checked, issues


def withheld_text_is_absent(man: TechnicalManual) -> Result:
    """Nothing printed inside a withheld region appears in any block."""
    text = "\n".join(
        [b.text for b in man.doc.blocks] + [label["text"] for b in man.doc.blocks for label in b.data.get("labels", [])]
    )
    checked, issues = 0, []
    for page in man.pages:
        n = page["page"]
        whole = man.page_kind[n] == "withheld"
        for line in lines([c for c in page["chars"] if whole or any(inside(c[1:5], r) for r in man.redacted.get(n, []))]):
            printed = line_text(line)
            if len(printed) > 30:
                checked += 1
                if printed in text:
                    issues.append(issue(f"withheld text appears in a block: {printed[:60]!r}", page=n))
    return checked, issues


CATALOG_CHECKS: dict[str, tuple[str, Callable[[Catalog], Result]]] = {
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

MANUAL_CHECKS: dict[str, tuple[str, Callable[[TechnicalManual], Result]]] = {
    "contents_found": ("Everything in the table of contents was found", contents_found),
    "contents_agree": ("Titles and page numbers match the table of contents", contents_agree),
    "contents_complete": ("Every numbered paragraph, table and figure is in the table of contents", contents_complete),
    "markers_in_sequence": ("Lettered and numbered paragraphs run in order", markers_in_sequence),
    "regions_read": ("Every table and figure has content", regions_read),
    "task_has_frequency": ("Every maintenance task has a frequency", task_has_frequency),
    "reference_resolves": ("References to paragraphs, tables and figures lead somewhere", manual_reference_resolves),
    "text_is_covered": ("Every printed character belongs to a block, unless withheld", manual_text_is_covered),
    "withheld_text_is_absent": ("No withheld text appears in any block", withheld_text_is_absent),
}
