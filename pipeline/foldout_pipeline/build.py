"""Parse one manual into a bundle the app can ingest.

python -m foldout_pipeline.build manuals/<id>.toml path/to/manual.pdf
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tomllib
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

from jsonschema import Draft202012Validator
from PIL import Image

from . import checks
from .catalog import Catalog
from .extract import extract
from .model import Document

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "schema"
PAGE_DPI = 150


def parse(profile_path: Path, pdf: Path, cache: Path) -> Catalog:
    profile = tomllib.loads(profile_path.read_text())
    extracted = extract(pdf, cache)
    if not extracted["sha256"].startswith(profile["sha256"]):
        sys.exit(f"{pdf} is not the file {profile_path.name} was written for (sha256 {extracted['sha256']})")
    if profile["family"] != "military-parts-catalog":
        sys.exit(f"no reader for family {profile['family']!r}")
    catalog = Catalog(Document(profile["document_id"], profile["revision"]), extracted, profile)
    catalog.sha256 = extracted["sha256"]
    catalog.build()
    return catalog


def document_record(cat: Catalog) -> dict:
    p = cat.profile
    withheld = {w["page"]: w["reason"] for w in p["pages"].get("withheld", [])}
    pages = []
    for page in cat.pages:
        n = page["page"]
        entry = {
            "page": n,
            "width": page["width"],
            "height": page["height"],
            "kind": cat.page_kind[n],
            "image": None if n in withheld else f"pages/{n:04d}.webp",
            "public": n not in withheld,
        }
        if n in withheld:
            entry["reason"] = withheld[n]
        pages.append(entry)
    keep = ("title", "short_title", "publisher", "family", "revision_label", "identifiers", "equipment", "rights")
    return {
        "schema_version": "0.1",
        "document_id": p["document_id"],
        "revision": p["revision"],
        "published": p["published"].isoformat(),
        **{k: p[k] for k in keep if k in p},
        "source": {"sha256": cat.sha256, "page_count": len(cat.pages), "visibility": "public"},
        "pages": pages,
        "block_counts": dict(Counter(b.type for b in cat.doc.blocks)),
    }


def validate(document: dict, records: list[dict]) -> list[str]:
    errors = []
    for name, items in (("document", [document]), ("block", records)):
        validator = Draft202012Validator(json.loads((SCHEMA / f"{name}.schema.json").read_text()))
        for item in items:
            label = item["annotation"]["key"] if name == "block" else item["document_id"]
            errors += [f"{label}: {e.json_path}: {e.message}" for e in validator.iter_errors(item)]
    ids = {r["annotation"]["block_id"] for r in records}
    if len(ids) != len(records):
        errors.append("block ids are not unique")
    for r in records:
        a = r["annotation"]
        for target in [a["parent_id"], *(link["target"] for link in a["links"])]:
            if target and target not in ids:
                errors.append(f"{a['key']}: points at {target}, which does not exist")
    return errors


def render(pdf: Path, cat: Catalog, document: dict, out: Path) -> None:
    (out / "pages").mkdir()
    (out / "figures").mkdir()

    def page_image(entry: dict) -> None:
        n = str(entry["page"])
        png = subprocess.run(
            ["pdftocairo", "-png", "-gray", "-r", str(PAGE_DPI), "-f", n, "-l", n, "-singlefile", str(pdf), "-"],
            check=True,
            capture_output=True,
        ).stdout
        Image.open(BytesIO(png)).quantize(16).convert("L").save(out / entry["image"], lossless=True, method=4)

    def figure_image(sheet) -> None:
        n = str(sheet.page)
        subprocess.run(["pdftocairo", "-svg", "-f", n, "-l", n, str(pdf), str(out / sheet.data["image"])], check=True)

    with ThreadPoolExecutor(os.cpu_count()) as pool:
        list(pool.map(page_image, [e for e in document["pages"] if e["image"]]))
        list(pool.map(figure_image, cat.doc.of("figure_sheet")))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("profile", type=Path)
    ap.add_argument("pdf", type=Path)
    ap.add_argument("--out", type=Path, default=ROOT / "pipeline" / "bundles")
    ap.add_argument("--cache", type=Path, default=ROOT / "pipeline" / ".cache")
    ap.add_argument("--no-images", action="store_true", help="keep the images from the last run")
    args = ap.parse_args()

    cat = parse(args.profile, args.pdf, args.cache)
    document, records, report = document_record(cat), cat.doc.records(), checks.run(cat)
    if errors := validate(document, records):
        sys.exit("The output does not match /schema:\n" + "\n".join(errors[:20]))

    out = args.out / document["document_id"]
    out.mkdir(parents=True, exist_ok=True)
    (out / "document.json").write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n")
    with (out / "blocks.ndjson").open("w") as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in records)
    (out / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    if not args.no_images:
        for name in ("pages", "figures"):
            shutil.rmtree(out / name, ignore_errors=True)
        render(args.pdf, cat, document, out)

    print(f"{out}: {len(records)} blocks {document['block_counts']}")
    for r in report:
        print(f"  {r['passed']:>6}/{r['checked']:<6} {r['description']}")


if __name__ == "__main__":
    main()
