"""Reader tests on small hand-made pages, so they run without the PDF."""

from foldout_pipeline import figures, part_index, parts_list
from foldout_pipeline.model import Block, Document, normalize_part_number
from foldout_pipeline.text import line_text, lines

BOLD = "LetterGothic,Bold"


def put(text: str, x: float, y: float, size: float = 10, width: float = 5.04) -> list[list]:
    out = []
    for i, ch in enumerate(text):
        if ch != " ":
            space = i + 1 < len(text) and text[i + 1] == " "
            out.append([ch, x + i * width, y, x + (i + 1) * width, y + size, size, BOLD, space])
    return out


def row(y, item, army, air_force, usmc, cagec, part, description):
    xs = (61.2, 94.6, 139.9, 185.3, 234, 269.3, 354.9)
    return [c for x, t in zip(xs, (item, army, air_force, usmc, cagec, part, description)) for c in put(t, x, y)]


def listing(*rows):
    return {"page": 1, "width": 612, "height": 792, "chars": [c for r in rows for c in r], "lines": [], "triangles": []}


def test_row_columns_dots_and_quantity():
    page = listing(row(214, "2", "PAOZZ", "PAOOO", "PAOZZ", "98410", "H-780-38", ".TERMINAL,LUG........................2"))
    [r] = parts_list.read_page(page)
    assert (r["item"], r["cagec"], r["part_number"]) == ("2", "98410", "H-780-38")
    assert (r["description"], r["indent"], r["quantity"]) == ("TERMINAL,LUG", 1, "2")
    assert (r["smr_army"], r["smr_air_force"], r["smr_usmc"]) == ("PAOZZ", "PAOOO", "PAOZZ")


def test_long_part_number_touching_the_description():
    page = listing(
        row(214, "21", "PAOZZ", "PAOOO", "PAOZZ", "78189", "501P06080000AMB", "NUT,PLAIN,ASSEMBLED.................19")
    )
    [r] = parts_list.read_page(page)
    assert (r["part_number"], r["description"], r["quantity"]) == ("501P06080000AMB", "NUT,PLAIN,ASSEMBLED", "19")


def test_one_dot_leader_and_letter_quantity():
    a = parts_list.ROW.match("PLATE,INSTRUCTION,BATTERY CONNECTION.1")
    b = parts_list.ROW.match("..CABLE ASSEMBLY,BATT................REF")
    assert a.groups() == ("", "PLATE,INSTRUCTION,BATTERY CONNECTION", "1")
    assert b.groups() == ("..", "CABLE ASSEMBLY,BATT", "REF")


def test_notes():
    assert parts_list.parse_notes(["UOC: LTV"]) == {"usable_on": ["LTV"]}
    assert parts_list.parse_notes(["(SEE FIGURE 25 FOR PARTS BREAKDOWN)"]) == {"see_figure": "25"}
    assert parts_list.parse_notes(["MAKE FROM P/N 1/0SGT (5G996), 57.0", "INCHES"]) == {
        "make_from": {"part_number": "1/0SGT", "cagec": "5G996", "amount": "57.0 INCHES"}
    }


def drawing(chars, segments, triangles):
    return {"page": 1, "width": 612, "height": 792, "chars": chars, "lines": segments, "triangles": triangles}


CAPTION = put("Figure 5. Box (Sheet 3 of 11)", 180, 688)


def test_caption():
    cap = figures.caption(drawing(CAPTION, [], []))
    assert (cap["figure"], cap["title"], cap["sheet"], cap["sheets"]) == ("5", "Box", 3, 11)


def test_part_of_above_the_number_and_leader_target():
    chars = put("P/O", 354, 200, 8.5, 4.4) + put("16", 354, 208.8, 8.5, 4.9) + CAPTION
    page = drawing(chars, [[352, 220, 332, 243]], [[(330, 242), (333, 244), (327, 249)]])
    [c], other = figures.read_sheet(page, figures.caption(page), 90)
    assert (c["item"], c["part_of"], other) == ("16", True, [])
    assert c["targets"] == [{"point": [327, 249], "arrow": True}]


def test_sheet_references_are_not_callouts():
    chars = put("TO SHEET 2", 100, 200, 8.5) + put("2OF2", 300, 300, 8.5) + CAPTION
    page = drawing(chars, [], [])
    callouts, _ = figures.read_sheet(page, figures.caption(page), 90)
    assert callouts == []


def test_part_index_wraps_and_second_stock_number():
    page = listing(
        put("PART NUMBER INDEX", 200, 90),
        put("CAGEC PART NUMBER STOCK NUMBER FIG. ITEM", 60, 104),
        put("83330", 60, 140) + put("800-1030-0337-50", 138, 140) + put("5", 440, 140) + put("7", 490, 140),
        put("4", 138, 150),
        put("5305-01-467-1561", 270, 160) + put("5", 440, 160) + put("22", 490, 160),
    )
    first, second = part_index.read_part_page(page)
    assert (first["part_number"], first["refs"]) == ("800-1030-0337-504", [{"figure": "5", "item": "7"}])
    assert (second["part_number"], second["nsn"]) == ("800-1030-0337-504", "5305-01-467-1561")


def test_ids_are_stable_and_keys_unique():
    def make():
        doc = Document("d", "r")
        return [doc.add(Block("fig-1/parts/6", "part_row", 1, [0, 0, 1, 1], "x")) for _ in range(2)]

    a, b = make(), make()
    assert [x.id for x in a] == [x.id for x in b]
    assert [x.key for x in a] == ["fig-1/parts/6", "fig-1/parts/6~2"]


def test_normalize_part_number():
    assert normalize_part_number("88-20260-22") == normalize_part_number("88 20260 22") == "882026022"


def test_line_text_uses_real_spaces():
    [line] = lines(put("TO IT", 10, 10, width=2))
    assert line_text(line, gap=9) == "TO IT"
