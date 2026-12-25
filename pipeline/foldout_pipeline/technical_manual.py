"""Build blocks for an Army technical manual: chapters, lettered paragraphs, tables, notices and figures."""

from __future__ import annotations

import re
from itertools import pairwise

from .model import Block, Document
from .text import Box, inside, is_bold, line_text, lines, union, words

CAPTION = re.compile(r"^(Table|Figure) ?(\w+) ?(?:-(\d+)\.|\.(\d+))\s*(.+)$")
CONTINUED = re.compile(r"\s*\(continued\)\.?$", re.IGNORECASE)
CHAPTER = re.compile(r"^(CHAPTER|APPENDIX) (\w+)$")
BACK = re.compile(r"^(GLOSSARY|INDEX)$")
PARAGRAPH = re.compile(r"^(\d+|[A-Z])-(\d+)\.\s+(.+)$")
MARKERS = [re.compile(p) for p in (r"^([a-z]{1,2})\.\s", r"^\((\d+)\)\s", r"^\(([a-z]{1,2})\)\s", r"^(\d+)\.\s", r"^(\d+)\)\s")]
NOTICE = re.compile(r"^(WARNING|CAUTION|DANGER|NOTE)S?\s?[!:]?$")
REFERENCE = re.compile(
    r"\b(figure|table|chapter|appendix|paragraph)s?\s+(\w{1,2}-\d+|[A-Z]\b|\d+)((?:[a-z]\b)?(?:\(\w{1,2}\))*)", re.IGNORECASE
)
TOC_FOLIO = re.compile(r"^([A-Z]|\d+)-\d+$")


class TechnicalManual:
    def __init__(self, doc: Document, extracted: dict, profile: dict):
        self.doc = doc
        self.pages = extracted["pages"]
        self.profile = profile
        self.top = profile["header_bottom"]
        self.sections: dict[str, Block] = {}
        self.tables: dict[str, Block] = {}
        self.figures: dict[str, Block] = {}
        self.page_kind: dict[int, str] = {}
        self.folios: dict[int, str] = {}
        self.redacted: dict[int, list[Box]] = {}
        self.unread: list[tuple[int, str]] = []
        self.withheld = {(w["kind"], w["number"]): w["reason"] for w in profile.get("withheld", [])}
        self.section: Block | None = None
        self.open: list[tuple[int, Block]] = []  # lettered paragraphs still open, by level
        self.last: Block | None = None
        self.counts: dict[str, int] = {}

    def _numbered(self, base: str) -> str:
        self.counts[base] = self.counts.get(base, 0) + 1
        return f"{base}-{self.counts[base]}"

    def build(self) -> Document:
        first, last = self.profile["pages"]["toc"]
        self.section = self._add_section("front", "Front matter", 1, [0, 0, 0, 0], "", 0, None, implied=True)
        hidden = {n: w for w in self.profile.get("withheld", []) for n in w.get("pages", [])}
        first_chapter = min(p["page"] for p in self.pages if p["page"] > last and p["chars"])
        for page in self.pages:
            n = page["page"]
            if n in hidden:
                self.page_kind[n] = "withheld"
                self._withheld_table(page, hidden[n])
                continue
            if not page["chars"]:
                self.page_kind[n] = "scan" if page["images"] else "blank"
                continue
            self.page_kind[n] = "toc" if first <= n <= last else "prose"
            page["chars"] = _single_strike(page["chars"])
            body = _raise(lines([c for c in page["chars"] if c[2] > self.top]))
            if body and body[-1][0][2] > 700 and re.fullmatch(r"([A-Z]|\d+)-\d+|[ivx]+", line_text(body[-1])):
                self.folios[n] = line_text(body.pop())
            if self.page_kind[n] == "toc":
                self._contents(n, body)
            else:
                self._page(page, body, n >= first_chapter)
        self._link()
        return self.doc

    # Contents

    def _contents(self, n: int, body: list) -> None:
        entry = None
        for line in body:
            cells = [line_text(c) for c in _cells(line)]
            text, box = " | ".join(cells), union(c[1:5] for c in line)
            data = None
            if TOC_FOLIO.match(cells[-1]) and len(cells) > 1:
                folio = cells[-1]
                if m := re.match(r"^(Table|Figure) (\w+-\d+)\.?\s*(.*)$", " ".join(cells[:-1])):
                    data = {"kind": m[1].lower(), "number": m[2], "title": m[3], "folio": folio}
                elif len(cells) == 3 and TOC_FOLIO.match(cells[1]):
                    data = {"kind": "paragraph", "number": cells[1], "title": cells[0], "folio": folio}
            if data:
                entry = self.doc.add(Block(f"toc/{data['kind']}-{data['number']}", "toc_entry", n, box, text, self.section, data))
            elif entry and entry.page == n and box[1] - entry.bbox[3] < 4 and not re.match(r"[A-Z]{4}", cells[0]):
                entry.text += "\n" + text  # a title that ran over
                entry.bbox = union([entry.bbox, box])
                entry.data["title"] += " " + cells[0]
            else:
                key = f"front/contents-{n}-{round(box[1])}"
                self.doc.add(Block(key, "paragraph", n, box, text, self.section, {"columns": True} if len(cells) > 1 else {}))
                entry = None

    # Body pages

    def _page(self, page: dict, body: list, in_chapters: bool) -> None:
        n = page["page"]
        captions = []
        for i, line in enumerate(body):
            if in_chapters and (m := CAPTION.match(line_text(line))):
                rows = [line]
                while i + 1 < len(body) and body[i + 1][0][2] - rows[-1][0][2] < 14 and _same_style(line, body[i + 1]):
                    i += 1
                    rows.append(body[i])
                captions.append((m, rows, union(c[1:5] for r in rows for c in r)))
        items: list[tuple[float, str, object]] = []
        claimed: list[Box] = [c[2] for c in captions]
        floor = self.top
        for k, (m, rows, box) in enumerate(captions):
            limit = captions[k + 1][2][1] if k + 1 < len(captions) else page["height"]
            number, title = f"{m[2]}-{m[3] or m[4]}", CAPTION.match(" ".join(line_text(r) for r in rows))[5]
            if m[1] == "Table":
                region = _table_region(page, box, limit)
                if region is None:
                    self.unread.append((n, f"table {number} has no ruled grid"))
                items.append((box[1], "table", (number, title, box, region)))
                floor = region[3] if region else box[3]
            else:
                region = _figure_region(page, box, floor)
                if region is None:
                    self.unread.append((n, f"figure {number} has no drawing above its caption"))
                items.append((region[1] if region else box[1], "figure", (number, title, box, region)))
                floor = box[3]
            if region:
                claimed.append(region)
        rest = [ln for ln in body if not any(inside(union(c[1:5] for c in ln), b, 2) for b in claimed)]
        index = self.section.key == "index" or any(line_text(ln) == "INDEX" and is_bold(ln) for ln in rest)
        items += [(p["bbox"][1], "text", p) for p in _paragraphs(rest, hanging=index)]
        for _, kind, item in sorted(items, key=lambda i: i[0]):
            if kind == "table":
                self._table(page, *item)
            elif kind == "figure":
                self._figure(page, *item)
            else:
                self._text(n, item, in_chapters)

    def _text(self, n: int, p: dict, in_chapters: bool) -> None:
        text, box = p["text"], p["bbox"]
        if set(text) <= {"_", " "}:  # a line drawn with underscores under a chapter title
            return
        if in_chapters and p["bold"]:
            if (m := CHAPTER.match(text)) or (b := BACK.match(text)):
                key = f"{m[1].lower()}-{m[2].lower()}" if m else b[1].lower()
                self._add_section(key, "" if m else b[1].capitalize(), n, box, text, 1, None)
                return
            if self.last is self.section and self.section.data["level"] == 1 and not self.section.data["title"]:
                self.section.data["title"] = text  # the title is printed under CHAPTER n
                self.section.text += "\n" + text
                self.section.bbox = union([self.section.bbox, box])
                return
            if m := PARAGRAPH.match(text):
                chapter = next((s for s in (f"chapter-{m[1]}", f"appendix-{m[1].lower()}") if s in self.sections), None)
                self._add_section(f"para-{m[1]}-{m[2]}", m[3], n, box, text, 2, self.sections.get(chapter))
                return
        if m := NOTICE.match(p["rows"][0]):
            self._notice(n, m[1], "\n".join(p["rows"]), box, self.section)
            return
        if (
            self.section.key == "glossary"
            and not p["bold"]
            and self.last
            and self.last.page == n
            and self.last.data.get("emphasis")
        ):
            self.last.data = {"term": self.last.text}
            self.last.text += "\n" + text
            self.last.bbox = union([self.last.bbox, box])
            return
        level = next((i + 1 for i, r in enumerate(MARKERS) if r.match(text)), 0)
        if self._continues(n, text, level):
            self.last.text += (" " if not self.last.text.endswith("-") else "") + text
            self.last.continued.append({"page": n, "bbox": box})
            return
        data: dict = {}
        if p["columns"]:
            data["columns"] = True
        if p["bold"]:
            data["emphasis"] = True
        parent, key = self.section, ""
        if level and not p["columns"]:
            marker = MARKERS[level - 1].match(text)[1]
            while self.open and self.open[-1][0] >= level:
                self.open.pop()
            parent = self.open[-1][1] if self.open else self.section
            data |= {"marker": MARKERS[level - 1].match(text)[0].strip(), "level": level}
            key = f"{parent.key}/{marker}"
        key = key or self._numbered(f"{self.section.key}/text")
        self.last = self.doc.add(Block(key, "paragraph", n, box, text, parent, data))
        if level and not p["columns"]:
            self.open.append((level, self.last))

    def _continues(self, n: int, text: str, level: int) -> bool:
        """The rest of a sentence that began on the page before."""
        last = self.last
        if level or last is None or last.type != "paragraph" or last.data.get("columns"):
            return False
        end = last.continued[-1]["page"] if last.continued else last.page
        return end == n - 1 and not re.search(r"[.:;!?)\]”\"]$", last.text) and not last.data.get("emphasis")

    def _add_section(self, key, title, page, box, text, level, parent, implied=False) -> Block:
        data = {"level": level, "title": title} | ({"implied": True} if implied else {})
        self.section = self.sections[key] = self.doc.add(Block(key, "section", page, box, text, parent, data))
        self.open, self.last = [], self.section
        return self.section

    def _notice(self, n: int, severity: str, text: str, box: Box, parent: Block) -> None:
        self.doc.add(Block(f"{parent.key}/{severity.lower()}", "notice", n, box, text, parent, {"severity": severity.lower()}))

    # Figures

    def _figure(self, page: dict, number: str, title: str, box: Box, region: Box | None) -> None:
        n, reason = page["page"], self.withheld.get(("figure", number))
        caption = f"Figure {number}. {title}"
        data = {"figure": number, "title": title, "sheets": 1}
        figure = self.doc.add(Block(f"fig-{number}", "figure", n, box, caption, self.section, data))
        self.figures[number] = figure
        if region is None:
            return
        labels = []
        if not reason:
            for line in lines([c for c in page["chars"] if inside(c[1:5], region)]):
                labels += [{"text": t, "bbox": b} for t, b in ((line_text(c), union(x[1:5] for x in c)) for c in _cells(line))]
        data = {"figure": number, "sheet": 1, "sheets": 1, "image": None if reason else f"figures/fig-{number}.webp"}
        data |= {"view_box": region, "labels": labels}
        sheet = self.doc.add(Block(f"fig-{number}/sheet-1", "figure_sheet", n, region, caption, figure, data))
        if reason:
            for b in (figure, sheet):
                b.public, b.rights_note = False, reason
            self.redacted.setdefault(n, []).append(region)

    # Tables

    def _withheld_table(self, page: dict, rule: dict) -> None:
        """A table that fills whole pages, all of them held back."""
        number, box = rule["number"], [0, 0, page["width"], page["height"]]
        if table := self.tables.get(number):
            table.continued.append({"page": page["page"], "bbox": box})
            return
        data = {"table": number, "title": rule["title"], "columns": []}
        text = f"Table {number}. {rule['title']}"
        table = self.doc.add(Block(f"table-{number}", "table", page["page"], box, text, self.section, data))
        table.public, table.rights_note = False, rule["reason"]
        self.tables[number] = table

    def _table(self, page: dict, number: str, title: str, box: Box, region: Box | None) -> None:
        n, reason = page["page"], self.withheld.get(("table", number))
        title = CONTINUED.sub("", title)
        whole = union([box, region]) if region else box
        if table := self.tables.get(number):
            table.continued.append({"page": n, "bbox": whole})
        else:
            data = {"table": number, "title": title, "columns": []}
            table = self.doc.add(Block(f"table-{number}", "table", n, whole, f"Table {number}. {title}", self.section, data))
            self.tables[number] = table
            table.rows, table.heads, table.captions = [], [], []
        table.captions.append((n, box))
        if region is None:
            return
        if reason:
            table.public, table.rights_note = False, reason
            self.redacted.setdefault(n, []).append(region)
            return
        bands = _bands(page, region)
        if (
            len(bands) > 1
            and bands[1]["bold"]
            and len([c for c in bands[1]["cells"] if c]) > 1
            and len(list(filter(None, bands[0]["cells"]))) == 1
        ):
            bands[0]["bold"] = True  # the table's own title row, set in roman on some pages
        for band in bands:
            self._row(n, table, band)

    def _row(self, n: int, table: Block, band: dict) -> None:
        wrap = "\n" if band["list"] else " "
        cells, filled = band["cells"], [c for c in band["cells"] if c]
        if not filled:
            return
        first = filled[0].split("\n")[0]
        if m := NOTICE.match(first):
            self._notice(n, m[1], filled[0], band["bbox"], table)
            return
        text = " | ".join(re.sub(r"\s*\n", wrap, c) for c in cells)
        cells = [re.sub(r"\s*\n", wrap, c) for c in cells]
        if band["bold"] and len(filled) > 1 and (not table.data["columns"] or cells == table.data["columns"]):
            table.data["columns"] = cells
            kind = "header"
        elif band["bold"] and len(filled) == 1:
            kind = "heading"
        else:
            kind = "row"
        if kind != "row" and n != table.page:  # headings printed again at the top of a continued table
            again = next((h for h in table.heads if h.text == text), None)
            if again and band["bbox"][1] < self._page_top(n) + 100:
                again.continued.append({"page": n, "bbox": band["bbox"]})
                return
        data: dict = {"kind": kind}
        names = [c.lower() for c in table.data["columns"]]
        tasks = kind == "row" and "frequency" in names
        if tasks and len(cells) == len(names) and cells[names.index("frequency")]:
            data["frequency"] = cells[names.index("frequency")]
        if tasks and self._finishes_row(n, table, band, cells, data):
            return
        parent = table
        if kind == "row":
            table.rows = [(x, r) for x, r in table.rows if x < band["x"] - 6]
            parent = table.rows[-1][1] if table.rows else table
        else:
            table.rows = []
        key = self._numbered(f"{table.key}/{kind}")
        row = self.doc.add(Block(key, "table_row", n, band["bbox"], text, parent, data, {"cells": cells}))
        if kind != "row" and n == table.page:
            table.heads.append(row)
        introduces = len(filled) == 1 and (filled[0].rstrip().endswith(":") or tasks)
        if kind == "heading" or (kind == "row" and introduces):
            table.rows.append((-1 if kind == "heading" else band["x"], row))

    def _finishes_row(self, n: int, table: Block, band: dict, cells: list[str], data: dict) -> bool:
        """Add this band to the row above when that row stops in the middle of a sentence."""
        if not table.rows or not cells[0][:1].islower():
            return False
        x, above = table.rows[-1]
        if above.page != n or abs(x - band["x"]) > 6 or above.text.rstrip(" |")[-1] in ".:":
            return False
        above.fields["cells"] = [f"{above.fields['cells'][0]} {cells[0]}", *cells[1:]]
        above.text = " | ".join(above.fields["cells"])
        above.bbox = union([above.bbox, band["bbox"]])
        above.data.update(data)
        table.rows.pop()
        return True

    def _page_top(self, n: int) -> float:
        return next(t.continued[-1]["bbox"][1] for t in self.tables.values() if t.continued and t.continued[-1]["page"] == n)

    # Links

    def _link(self) -> None:
        for e in self.doc.of("toc_entry"):
            target = self._find(e.data["kind"], e.data["number"])
            e.link("contents", target, f"{e.data['kind']} {e.data['number']}")
        for b in self.doc.of("paragraph", "table_row"):
            if b.key.startswith("front/"):
                continue
            seen = set()
            for m in REFERENCE.finditer(b.text):
                before, after = b.text[max(0, m.start() - 30) : m.start()], b.text[m.end() : m.end() + 12]
                if re.search(r"(IEEE|NFPA|ANSI|TM|AR|NEC)[^.]*$", before) or re.match(r"\s*of (the )?(NFPA|IEEE|TM)", after):
                    continue
                kind, number, rest = m[1].lower(), m[2], m[3]
                if (kind in ("figure", "table", "paragraph")) != ("-" in number) or (kind, number, rest) in seen:
                    continue
                seen.add((kind, number, rest))
                b.link("reference", self._find(kind, number, rest), f"{kind} {number}{rest}")

    def _find(self, kind: str, number: str, rest: str = "") -> Block | None:
        if kind in ("figure", "table"):
            return {"figure": self.figures, "table": self.tables}[kind].get(number)
        if kind in ("chapter", "appendix"):
            return self.sections.get(f"{kind}-{number.lower()}")
        path = "".join(f"/{p}" for p in re.findall(r"\w+", re.sub(r"^([a-z])", r"\1 ", rest)))
        by_key = {b.key: b for b in self.doc.of("section", "paragraph")} if path else self.sections
        return by_key.get(f"para-{number}{path}")


def _cells(line: list[list], gap: float = 1.2) -> list[list[list]]:
    """Split a line into pieces separated by wide gaps."""
    return [[c for c in line if b[0] - 0.05 <= c[1] <= b[2]] for _, b in words(line, gap)]


def _same_style(a: list[list], b: list[list]) -> bool:
    return a[0][6] == b[0][6] and abs(a[0][5] - b[0][5]) < 0.5 and "Italic" in a[0][6]


def _paragraphs(body: list, hanging: bool = False) -> list[dict]:
    out: list[dict] = []
    previous = None
    for line in body:
        cells = [line_text(c) for c in _cells(line, 1.6)]
        marker = len(cells) == 2 and any(r.match(cells[0] + " ") for r in MARKERS) or PARAGRAPH.match(cells[0] + " x")
        columns = len(cells) > 1 and not marker
        text = " | ".join(cells) if columns else " ".join(cells)
        bold, box, size = is_bold(line), union(c[1:5] for c in line), line[0][5]
        gap = line[0][2] - previous[0][2] if previous else 999
        title = size > 12.5  # chapter titles run over two or three widely spaced lines
        joined = gap < (1.65 if title else 1.45) * size and out and out[-1]["bold"] == bold and abs(size - previous[0][5]) < 1.5
        if hanging and out and line[0][1] < out[-1]["bbox"][0] + 4:  # each index entry starts at the margin
            joined = False
        if joined and not CHAPTER.match(out[-1]["text"]) and not BACK.match(out[-1]["text"]):
            out[-1]["rows"].append(text)
            out[-1]["bbox"] = union([out[-1]["bbox"], box])
            out[-1]["columns"] |= columns
        elif out and NOTICE.match(out[-1]["text"]) and gap < 40:
            out[-1]["rows"].append(text)
            out[-1]["bbox"], out[-1]["bold"] = union([out[-1]["bbox"], box]), bold
        else:
            out.append({"rows": [text], "bbox": box, "bold": bold, "columns": columns, "text": text})
            previous = line
            continue
        out[-1]["text"] = "\n".join(out[-1]["rows"])
        previous = line
    for p in out:
        p["text"] = ("\n" if p["columns"] else " ").join(p["rows"])
    return out


def _table_region(page: dict, caption: Box, limit: float) -> Box | None:
    """The ruled grid under a caption, followed down from its top line."""
    across = [r for r in page["rules"]["horizontal"] if caption[3] - 2 < r[0] < limit]
    down = [r for r in page["rules"]["vertical"] if r[1] > caption[3] - 6 and r[1] < limit]
    start = min([r[0] for r in across] + [r[1] for r in down], default=None)
    if start is None or start > caption[3] + 60:
        return None
    end, used = start, []
    for _ in range(200):
        reach = max([r[2] for r in down if r[1] <= end + 4] + [r[0] for r in across if r[0] <= end + 4], default=end)
        if reach <= end:
            break
        end = min(reach, limit)
    used = [r for r in across if start - 1 <= r[0] <= end + 1]
    xs = [v for r in used for v in r[1:]] + [r[0] for r in down if r[1] <= end]
    if end - start < 12 or not xs:
        return None
    return [round(min(xs), 2), round(start, 2), round(max(xs), 2), round(end, 2)]


def _figure_region(page: dict, caption: Box, floor: float) -> Box | None:
    shapes = [b for b in [*page["images"], *page["drawn"]] if b[1] >= floor - 6 and b[3] <= caption[1] + 6]
    # Skip the rule under a chapter title, then keep what sits together above the caption.
    shapes = sorted((b for b in shapes if not (b[3] - b[1] < 2.5 and b[2] - b[0] > 300)), key=lambda b: -b[3])
    if not shapes:
        return None
    kept, top = [], caption[1]
    for b in shapes:
        if top - b[3] > 60:
            break
        kept.append(b)
        top = min(top, b[1])
    shapes = kept
    x0, y0, x1, y1 = union(shapes)
    if y1 - y0 < 20:
        return None
    # Vector drawings carry their own words, some just past the outline.
    y0, y1 = max(y0, floor), min(y1, caption[1])
    near = [c[1:5] for c in page["chars"] if y0 <= (c[2] + c[4]) / 2 <= y1]
    return union([[x0, y0, x1, y1], *near])


def _bands(page: dict, region: Box) -> list[dict]:
    """Table rows: lines of text separated by a rule, or by space where there is no rule."""
    body = lines([c for c in page["chars"] if inside(c[1:5], region, 1)])
    across = [r for r in page["rules"]["horizontal"] if region[1] - 1 <= r[0] <= region[3] + 1]
    groups: list[list] = []
    for line in body:
        y = (line[0][2] + line[0][4]) / 2
        if groups:
            before = groups[-1][-1]
            top = (before[0][2] + before[0][4]) / 2
            ruled = any(top < r[0] < y and r[2] - r[1] > 20 for r in across)
            notice = NOTICE.match(line_text(groups[-1][0]))
            if not ruled and (notice or line[0][2] - before[0][2] < 1.45 * line[0][5]):
                groups[-1].append(line)
                continue
        groups.append([line])
    out = []
    for group in groups:
        box = union(c[1:5] for ln in group for c in ln)
        middle = (box[1] + box[3]) / 2
        edges = sorted(
            {r[0] for r in page["rules"]["vertical"] if r[1] - 1 <= middle <= r[2] + 1 and region[0] + 6 < r[0] < region[2] - 6}
        )
        edges = [e for i, e in enumerate(edges) if i == 0 or e - edges[i - 1] > 4]
        cells: list[list[str]] = [[] for _ in range(len(edges) + 1)]
        for line in group:
            parts: list[list] = [[] for _ in cells]
            for c in line:
                parts[sum((c[1] + c[3]) / 2 > e for e in edges)].append(c)
            for cell, part in zip(cells, parts):
                if part:
                    cell.append(line_text(part))
        spaced = [_cells(ln) for ln in group]
        spread = sum(len(c) > 1 for c in spaced)
        if not edges and spread * 2 > len(group):  # columns set by space alone, one row to a line
            rows = [([line_text(c) for c in cs], [ln]) for cs, ln in zip(spaced, group)]
        elif len(group) > 3 and edges and _aligned(group, edges) * 5 >= len(group) * 3:  # a list of values inside one ruled box
            rows = [(_by_column(ln, edges), [ln]) for ln in group]
        elif not edges and len(items := _checklist(group, region[2])) > 1:
            rows = [(["\n".join(map(line_text, item))], item) for item in items]
        else:
            rows = [(["\n".join(c) for c in cells], group)]
        # Several short lines in one box are a list, so their line breaks matter.
        listed = len(rows) == 1 and len(group) > 2 and sum(len(line_text(ln)) for ln in group) < 60 * len(group)
        for texts, own in rows:
            bold = all(any(k in c[6] for k in ("Bold", "Italic")) for ln in own for c in ln)
            out.append(
                {"cells": texts, "bbox": union(c[1:5] for ln in own for c in ln), "x": own[0][0][1], "bold": bold, "list": listed}
            )
    return out


def _checklist(group: list[list], right: float) -> list[list]:
    """The tasks printed one to a line in a single ruled box, or the box as it is if it holds prose.

    Lines of prose stop only where the next word would not fit. In a list, many stop before that.
    """

    def broken(line: list, after: list) -> bool:
        word = next((i for i, c in enumerate(after) if i and c[1] - after[i - 1][3] > 1.5), len(after)) - 1
        return line[-1][3] + (after[word][3] - after[0][1]) + 6 < right and line_text(after)[0].isupper()

    pairs = list(pairwise(group))
    # Warnings are set in the middle of the box, so their lines start at different places.
    centered = any(abs(line[0][1] - group[0][0][1]) > 2 for line in group)
    if centered or NOTICE.match(line_text(group[0])) or sum(broken(a, b) for a, b in pairs) < 3:
        return [group]
    items = [[group[0]]]
    for above, line in pairs:
        # A task that fills its line does not show that it ends there, but the next one still starts with a capital.
        if broken(above, line) or re.match(r"[A-Z][a-z]", line_text(line)):
            items.append([line])
        else:
            items[-1].append(line)
    return items


def _by_column(line: list[list], edges: list[float]) -> list[str]:
    parts: list[list] = [[] for _ in range(len(edges) + 1)]
    for c in line:
        parts[sum((c[1] + c[3]) / 2 > e for e in edges)].append(c)
    return [line_text(p) for p in parts]


def _aligned(group: list, edges: list[float]) -> int:
    return sum(sum(1 for t in _by_column(ln, edges) if t) > 1 for ln in group)


def _single_strike(chars: list[list]) -> list[list]:
    """Drop characters printed twice in almost the same place to look bold."""
    seen: set[tuple] = set()
    out = []
    for c in chars:
        spot = (c[0], round(c[1] / 1.5), round(c[2] / 1.5))
        if spot not in seen:
            seen.add(spot)
            out.append(c)
    return out


def _raise(body: list) -> list:
    """Put superscripts back on their line, marked with ^ as in e^-2t."""
    out: list = []
    for i, line in enumerate(body):
        if i + 1 < len(body) and all(c[5] < 0.75 * body[i + 1][0][5] for c in line) and body[i + 1][0][2] - line[0][2] < 7:
            below, x0, x1 = body[i + 1], body[i + 1][0][1], body[i + 1][-1][3]
            if all(x0 < c[1] <= x1 + 3 * len(line) for c in line) and "^" not in "".join(c[0] for c in below):
                for j, c in enumerate(line):
                    if j == 0 or c[1] - line[j - 1][3] > 3:
                        c[0] = "^" + c[0]
                    c[2], c[4] = below[0][2], below[0][4]
                body[i + 1] = sorted([*line, *below], key=lambda c: c[1])
                continue
        out.append(line)
    return out
