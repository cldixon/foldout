"""Technical manual tests on a small hand-made manual, so they run without the PDF."""

from test_readers import put

from foldout_pipeline import checks
from foldout_pipeline.model import Document
from foldout_pipeline.technical_manual import TechnicalManual


def region_band(x, *cells, bold=False, y=100):
    return {"cells": list(cells), "bbox": [x, y, 500, y + 10], "x": x, "bold": bold, "list": False}


def manual():
    profile = {"document_id": "t", "revision": "1", "header_bottom": 46, "pages": {"toc": [1, 1]}}
    return TechnicalManual(Document("t", "1"), {"pages": []}, profile)


def table(man, *bands):
    man.section = man._add_section("chapter-1", "One", 1, [0, 0, 1, 1], "One", 1, None)
    man._table({"page": 1}, "1-1", "Pumps", [72, 80, 500, 90], None)
    for band in bands:
        man._row(1, man.tables["1-1"], band)
    return {b.key.split("/")[-1]: b for b in man.doc.of("table_row", "notice")}


HEADER = region_band(72, "Action", "Frequency", bold=True)


def test_task_without_a_frequency_introduces_the_indented_ones():
    rows = table(manual(), HEADER, region_band(72, "Load test generator.", ""), region_band(79.2, "Verify output.", "yr"))
    assert rows["row-2"].parent is rows["row-1"]
    assert rows["row-2"].data["frequency"] == "yr"


def test_row_split_in_the_middle_of_a_sentence_is_joined():
    man = manual()
    rows = table(man, HEADER, region_band(72, "Remove the cover over each", ""), region_band(72, "locking pin.", "2 yrs", y=112))
    assert rows["row-1"].text == "Remove the cover over each locking pin. | 2 yrs"
    assert rows["row-1"].data["frequency"] == "2 yrs"
    assert "row-2" not in rows


def test_warning_in_a_table_is_a_notice():
    rows = table(manual(), HEADER, region_band(99, "WARNING!\nLOCKOUT EQUIPMENT"), region_band(72, "Clean.", "mo"))
    assert rows["warning"].type == "notice"
    assert rows["warning"].data["severity"] == "warning"


def test_withheld_check_catches_text_that_got_through():
    man = manual()
    line = "This sentence is copyrighted by someone else"
    man.pages = [{"page": 1, "width": 612, "height": 792, "chars": put(line, 72, 200)}]
    man.page_kind = {1: "text"}
    man.redacted = {1: [[60, 190, 400, 220]]}
    assert checks.withheld_text_is_absent(man) == (1, [])
    man._add_section("chapter-1", "One", 1, [0, 0, 1, 1], line, 1, None)
    assert len(checks.withheld_text_is_absent(man)[1]) == 1
