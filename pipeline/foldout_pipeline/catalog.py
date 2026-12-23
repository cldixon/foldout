"""Build blocks for a military parts catalog from the page readers."""

from __future__ import annotations

from . import figures, part_index, parts_list, prose
from .model import Block, Document, normalize_part_number
from .text import line_text, lines, union

BULK = "BULK"


class Catalog:
    def __init__(self, doc: Document, extracted: dict, profile: dict):
        self.doc = doc
        self.pages = extracted["pages"]
        self.top = profile["header_bottom"]
        self.profile = profile
        self.groups: dict[str, Block] = {}
        self.figures: dict[str, Block] = {}
        self.rows: dict[tuple[str, str], list[Block]] = {}
        self.page_kind: dict[int, str] = {}

    def build(self) -> Document:
        toc = range(self.profile["pages"]["toc"][0], self.profile["pages"]["toc"][1] + 1)
        forms = range(self.profile["pages"]["forms"][0], self.profile["pages"]["forms"][1] + 1)
        withheld = {w["page"] for w in self.profile["pages"].get("withheld", [])}
        kinds = {}
        for page in self.pages:
            n = page["page"]
            if n in withheld:
                kinds[n] = "withheld"
            elif not page["chars"]:
                kinds[n] = "blank"
            elif figures.caption(page):
                kinds[n] = "figure"
            elif parts_list.is_listing(page):
                kinds[n] = "parts_list"
            elif part_index.kind(page):
                kinds[n] = "index"
            elif n in toc:
                kinds[n] = "toc"
            else:
                kinds[n] = "form" if n in forms else "prose"
        self.page_kind = kinds
        first_figure = min(n for n, k in kinds.items() if k == "figure")

        self._prose([p for p in self.pages if p["page"] < first_figure and kinds[p["page"]] in ("prose", "toc")], "front")
        self._parts_section([p for p in self.pages if kinds[p["page"]] in ("figure", "parts_list")])
        self._indexes([p for p in self.pages if kinds[p["page"]] == "index"])
        self._prose([p for p in self.pages if p["page"] > first_figure and kinds[p["page"]] in ("prose", "form")], "back")
        self._link()
        return self.doc

    # Ordinary pages

    def _prose(self, pages: list[dict], where: str) -> None:
        titles = {"front": "Front matter", "back": "Back matter"}
        root = self._container(where, "section", pages, titles[where])
        stack = [(0, root)]
        for page in pages:
            n = page["page"]
            if self.page_kind[n] == "toc":
                for e in prose.read_toc(page, self.top):
                    if e["kind"] == "carried":
                        last = self.doc.of("toc_entry")[-1]
                        last.data["no_parts"] = True
                        last.text += "\n" + e["text"]
                        last.continued.append({"page": n, "bbox": e["bbox"]})
                        continue
                    data = {k: e[k] for k in ("kind", "number", "title", "folio", "no_parts") if k in e}
                    self.doc.add(Block(f"toc/{e['kind']}-{e['number']}", "toc_entry", n, e["bbox"], e["text"], root, data))
                if n != self.profile["pages"]["toc"][0]:
                    continue
            if self.page_kind[n] == "form":
                box = union(c[1:5] for c in page["chars"])
                text = "\n".join(line_text(line) for line in lines(page["chars"]))
                self.doc.add(Block(f"{where}/form-{n}", "form", n, box, text, root))
                continue
            top = self.top if self._has_header(page) else 0
            for i, item in enumerate(prose.read_page(page, top)):
                if self.page_kind[n] == "toc" and prose.TOC_ENTRY.match(item["text"].replace(" | ", " ")):
                    continue
                if h := prose.heading(item):
                    level, slug = h
                    while stack[-1][0] >= level:
                        stack.pop()
                    block = Block(slug, "section", n, item["bbox"], item["text"], stack[-1][1], {"level": level})
                    stack.append((level, self.doc.add(block)))
                    continue
                data = {"columns": True} if item["columns"] else {}
                if item["bold"]:
                    data["emphasis"] = True
                self.doc.add(Block(f"{where}/p{n}-{i + 1}", "paragraph", n, item["bbox"], item["text"], stack[-1][1], data))

    def _has_header(self, page: dict) -> bool:
        first = line_text(lines(page["chars"])[0])
        return first.startswith("ARMY TM") and page["page"] != 1

    def _container(self, key: str, type_: str, pages: list[dict], title: str, parent: Block | None = None) -> Block:
        """A grouping the manual implies but does not print as a heading."""
        box = union(c[1:5] for c in pages[0]["chars"])
        block = Block(key, type_, pages[0]["page"], box, "", parent, {"level": 0, "title": title, "implied": True})
        return self.doc.add(block)

    # Figures and parts lists

    def _parts_section(self, pages: list[dict]) -> None:
        root = self._container("parts", "section", pages, "Repair parts list")
        # The drawings come before the listing that names their group, so read listings first.
        listings: dict[str, list[tuple[int, dict]]] = {}
        heads: dict[str, tuple[dict, dict, int]] = {}
        group = figure = None
        for page in pages:
            if self.page_kind[page["page"]] != "parts_list":
                continue
            for item in parts_list.read_page(page):
                if item["kind"] == "group":
                    group, figure = item, BULK if item["code"] == "99" else None
                    if figure:
                        heads[figure] = (group, item, page["page"])
                elif item["kind"] == "figure":
                    figure = item["figure"]
                    heads[figure] = (group, item, page["page"])
                elif item["kind"] in ("row", "more"):
                    listings.setdefault(figure, []).append((page["page"], item))
        sheets: dict[str, list[tuple[dict, dict]]] = {}
        for page in pages:
            if self.page_kind[page["page"]] == "figure":
                cap = figures.caption(page)
                sheets.setdefault(cap["figure"], []).append((page, cap))

        for fig, (group, head, page_no) in heads.items():
            section = self._group(group, page_no, root)
            if fig in sheets:
                self._figure(fig, sheets[fig], section)
            self._listing(fig, head, page_no, listings.get(fig, []), section)

    def _group(self, group: dict, page: int, root: Block) -> Block:
        code = group["code"]
        if code not in self.groups:
            parent = self.groups.get(code[:2], root)
            data = {"level": 2 if parent is root else 3, "group": code, "title": group["title"]}
            self.groups[code] = self.doc.add(Block(f"group-{code}", "section", page, group["bbox"], group["text"], parent, data))
        else:  # the manual repeats the heading above each figure in the group
            self.groups[code].continued.append({"page": page, "bbox": group["bbox"]})
        return self.groups[code]

    def _figure(self, fig: str, sheets: list[tuple[dict, dict]], section: Block) -> None:
        page, cap = sheets[0]
        data = {"figure": fig, "title": cap["title"], "sheets": len(sheets)}
        figure = self.doc.add(Block(f"fig-{fig}", "figure", page["page"], cap["bbox"], cap["text"], section, data))
        self.figures[fig] = figure
        for page, cap in sheets:
            n = page["page"]
            callouts, other = figures.read_sheet(page, cap, self.top)
            data = {
                "figure": fig,
                "sheet": cap["sheet"],
                "sheets": cap["sheets"],
                "image": f"figures/fig-{fig}-sheet-{cap['sheet']}.svg",
                "view_box": [0, 0, page["width"], page["height"]],
                "labels": [{"text": t, "bbox": b} for t, b in other],
            }
            box = union([c[1:5] for c in page["chars"] if c[2] > self.top] + [[s[0], s[1], s[0], s[1]] for s in page["lines"]])
            sheet = self.doc.add(Block(f"fig-{fig}/sheet-{cap['sheet']}", "figure_sheet", n, box, cap["text"], figure, data))
            for c in callouts:
                prefix, suffix = ("P/O " if c["part_of"] else ""), (" REF" if c["reference"] else "")
                data = {k: c[k] for k in ("item", "part_of", "reference", "targets")}
                key = f"{sheet.key}/callout-{'po-' if c['part_of'] else ''}{c['item']}"
                self.doc.add(Block(key, "callout", n, c["bbox"], f"{prefix}{c['item']}{suffix}", sheet, data))

    def _listing(self, fig: str, head: dict, page: int, items: list[tuple[int, dict]], section: Block) -> None:
        key = "bulk/parts" if fig == BULK else f"fig-{fig}/parts"
        data = {"figure": fig, "title": head["title"]}
        table = self.doc.add(Block(key, "parts_list", page, head["bbox"], head["text"], section, data))
        rows: list[tuple[int, dict]] = []
        for n, item in items:
            if item["kind"] == "row":
                rows.append((n, {**item, "boxes": {n: [item["bbox"]]}}))
            else:
                row = rows[-1][1]
                row["text"] += "\n" + item["text"]
                row["boxes"].setdefault(n, []).append(item["bbox"])
                if item["text"].startswith(","):  # the description itself ran over
                    row["description"] += item["text"]
                else:
                    row["notes"].append(item["text"])
        parents: list[list[Block]] = []
        for n, row in rows:
            data = {
                "figure": fig,
                "item": row["item"],
                "indent": row["indent"],
                "quantity": row["quantity"],
                "part_number": row["part_number"],
                "part_number_normalized": normalize_part_number(row["part_number"]),
                "cagec": row["cagec"],
                "nsns": [],
                "smr": {k: row[f"smr_{k}"] for k in ("army", "air_force", "usmc")},
                **parts_list.parse_notes(row["notes"]),
            }
            fields = {"description": row["description"], "notes": row["notes"]}
            block = Block(f"{key}/{row['item']}", "part_row", n, union(row["boxes"][n]), row["text"], table, data, fields)
            block.continued = [{"page": p, "bbox": union(b)} for p, b in row["boxes"].items() if p != n]
            self.doc.add(block)
            self.rows.setdefault((fig, row["item"]), []).append(block)
            depth = row["indent"]
            for parent in parents[depth - 1] if 0 < depth <= len(parents) else []:
                block.link("component_of", parent)
            if depth and depth > len(parents):
                block.link("component_of", None, "no assembly row above this one")
            # Two rows can share an item number, one per generator model. Both are parents.
            siblings = parents[depth] if depth < len(parents) else []
            keep = siblings if siblings and siblings[0].data["item"] == row["item"] else []
            parents = [*parents[:depth], [*keep, block]]

    # Indexes

    def _indexes(self, pages: list[dict]) -> None:
        readers = {"nsn": part_index.read_nsn_page, "part_number": part_index.read_part_page}
        titles = {"nsn": "National stock number index", "part_number": "Part number index"}
        for kind, reader in readers.items():
            mine = [p for p in pages if part_index.kind(p) == kind]
            root = self._container(f"index-{kind.replace('_', '-')}", "index", mine, titles[kind])
            for page in mine:
                for e in reader(page):
                    data = {
                        "index": kind,
                        "nsn": e.get("nsn"),
                        "refs": e["refs"],
                        "complete": not e["bad"] and not e.get("orphan"),
                    }
                    if kind == "part_number":
                        data |= {
                            "cagec": e.get("cagec"),
                            "part_number": e.get("part_number"),
                            "part_number_normalized": normalize_part_number(e.get("part_number", "")),
                        }
                    name = e.get("part_number") or e.get("nsn") or "entry"
                    slug = f"{e['cagec']}-{normalize_part_number(name)}" if kind == "part_number" and e.get("cagec") else name
                    self.doc.add(Block(f"{root.key}/{slug}", "index_entry", page["page"], e["bbox"], e["text"], root, data))

    # Links between blocks

    def _link(self) -> None:
        bulk = {(r.data["cagec"], r.data["part_number_normalized"]): r for r in self.rows_of(BULK)}
        for c in self.doc.of("callout"):
            fig = c.parent.data["figure"]
            rows = self.rows.get((fig, c.data["item"]), [])
            type_ = "component_of" if c.data["part_of"] else "callout"
            for row in rows:
                c.link(type_, row)
                if not c.data["part_of"]:
                    row.link("callout", c)
            if not rows:
                c.link(type_, None, f"figure {fig} item {c.data['item']}")
        for row in self.doc.of("part_row"):
            if fig := row.data.get("see_figure"):
                row.link("breakdown", self.figures.get(fig), f"figure {fig}")
            if made := row.data.get("make_from"):
                target = bulk.get((made["cagec"], normalize_part_number(made["part_number"])))
                row.link("made_from", target, f"{made['part_number']} ({made['cagec']})")
        for entry in self.doc.of("index_entry"):
            for ref in entry.data["refs"]:
                rows = self.rows.get((ref["figure"], ref["item"]), [])
                label = f"figure {ref['figure']} item {ref['item']}"
                if entry.data["index"] == "part_number":
                    same = [r for r in rows if self.same_part(entry, r)]
                    for row in same:
                        if entry.data["nsn"] and entry.data["nsn"] not in row.data["nsns"]:
                            row.data["nsns"].append(entry.data["nsn"])
                    rows = same
                for row in rows:
                    entry.link("index", row, label)
                if not rows:
                    entry.link("index", None, label)
        for entry in self.doc.of("toc_entry"):
            targets = {"figure": self.figures, "group": self.groups}.get(entry.data["kind"], {})
            if target := targets.get(entry.data["number"]):
                entry.link("contents", target)

    def rows_of(self, fig: str) -> list[Block]:
        return [r for (f, _), rows in self.rows.items() if f == fig for r in rows]

    @staticmethod
    def same_part(entry: Block, row: Block) -> bool:
        return (entry.data["cagec"], entry.data["part_number_normalized"]) == (
            row.data["cagec"],
            row.data["part_number_normalized"],
        )
