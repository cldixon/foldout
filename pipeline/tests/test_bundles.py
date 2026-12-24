"""Checks the parsed manuals in the repository, because a deploy loads them as they are."""

import json
import re
import subprocess
from pathlib import Path

import pytest
from PIL import Image

from foldout_pipeline.build import ROOT, validate

BUNDLES = sorted((ROOT / "pipeline" / "bundles").iterdir())


def read(folder: Path) -> tuple[dict, list[dict]]:
    lines = (folder / "blocks.ndjson").read_text().splitlines()
    return json.loads((folder / "document.json").read_text()), [json.loads(line) for line in lines]


@pytest.fixture(params=BUNDLES, ids=lambda folder: folder.name, scope="module")
def bundle(request):
    return request.param, *read(request.param)


def test_matches_the_schema(bundle):
    folder, document, records = bundle
    assert document["document_id"] == folder.name
    assert validate(document, records) == []


def test_parents_come_before_their_children(bundle):
    _, _, records = bundle
    seen = {None}
    for record in records:
        assert record["annotation"]["parent_id"] in seen, record["annotation"]["key"]
        seen.add(record["annotation"]["block_id"])


def test_images_are_exactly_the_public_ones(bundle):
    """A file that nothing names could be a page that was meant to be withheld."""
    folder, document, records = bundle
    named = {p["image"] for p in document["pages"] if p["public"]}
    named |= {r["annotation"]["data"].get("image") for r in records if r["annotation"]["public"]}
    listed = subprocess.run(["git", "ls-files", "pages", "figures"], cwd=folder, check=True, capture_output=True, text=True)
    assert set(listed.stdout.split()) == named - {None}


def test_images_can_be_opened(bundle):
    folder, _, _ = bundle
    for path in [*folder.glob("pages/*"), *folder.glob("figures/*")]:
        if path.suffix == ".svg":
            assert "<svg" in path.read_text()[:500], path.name
        else:
            Image.open(path).verify()


def test_withheld_material_is_not_there(bundle):
    _, document, records = bundle
    for page in document["pages"]:
        if not page["public"]:
            assert page["image"] is None and page["reason"]
    for record in records:
        annotation = record["annotation"]
        if not annotation["public"]:
            assert annotation["data"].get("image") is None, annotation["key"]
            assert annotation["rights_note"], annotation["key"]


# How many of each check may fail. The rest of report.json's issues are the manuals' own mistakes.
# Lower these when the parser gets better. A rise means that it got worse.
KNOWN_ISSUES = {
    "tm-5-692-1": {
        "contents_agree": 5,
        "contents_complete": 2,
        "markers_in_sequence": 2,
        "task_has_frequency": 6,
        "reference_resolves": 1,
    },
    "tm-5-693": {"contents_agree": 2, "reference_resolves": 1},
    "tm-9-6115-672-24p": {"callout_has_row": 1, "row_has_callout": 11, "row_in_part_index": 46, "reference_resolves": 2},
}


def test_no_new_parse_issues(bundle):
    folder, _, _ = bundle
    report = json.loads((folder / "report.json").read_text())
    failed = {check["check"]: len(check["issues"]) for check in report if check["issues"]}
    assert failed == KNOWN_ISSUES.get(folder.name, {})


def test_every_manual_has_its_profile():
    profiles = {path.stem for path in (ROOT / "pipeline" / "manuals").glob("*.toml")}
    assert profiles == {folder.name for folder in BUNDLES}


def test_links_to_a_part_agree_with_its_number(bundle):
    """A callout must lead to the item with its own number, or a mechanic orders the wrong part."""
    _, _, records = bundle
    by_id = {r["annotation"]["block_id"]: r["annotation"] for r in records}
    for a in by_id.values():
        if a["type"] != "callout":
            continue
        figure = re.match(r"fig-(.+)/sheet-", a["key"])[1]
        for link in a["links"]:
            if link["type"] == "callout" and link["target"]:
                row = by_id[link["target"]]["data"]
                assert (row["figure"], row["item"]) == (figure, a["data"]["item"]), a["key"]
