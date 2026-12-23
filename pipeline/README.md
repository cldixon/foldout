# Pipeline

Reads a manual's PDF offline and writes a bundle of blocks for the app to ingest. The block shape is in [`/schema`](../schema).

```sh
cd pipeline
uv sync
uv run python -m foldout_pipeline.build manuals/tm-9-6115-672-24p.toml path/to/TM-9-6115-672-24P.pdf
uv run pytest
```

It needs `pdftocairo` from poppler for the images. The source PDFs are not in the repository; each profile in `manuals/` records the hash of the file it was written for, and the build refuses any other file. `--no-images` skips rendering.

## How it works

| Step | Module |
| --- | --- |
| Positioned characters, lines and arrowheads for every page | `extract.py` |
| Drawings: caption, callout numbers, `P/O`, where each leader line ends | `figures.py` |
| Parts lists: columns, assembly dots, notes | `parts_list.py` |
| Stock number and part number indexes | `part_index.py` |
| Everything else: headings, paragraphs, contents | `prose.py` |
| Blocks, hierarchy and links | `catalog.py`, `model.py` |
| Rule checks | `checks.py` |

No model is involved in reading this family. The PDF has real text and vector drawings, so the readers are ordinary code and give the same result every time.

## Rule checks

`report.json` lists every check, how many things it looked at, and each one that failed. A failure is the parser's fault or the manual's, and both are kept. In TM 9-6115-672-24P the listed failures are places where the manual disagrees with itself, for example a part number spelled one way in the parts list and another in the index.

## Adding a manual

Write a profile in `manuals/` with what the PDF cannot tell you: identifiers, revision, rights, and pages to withhold. A manual of another family also needs a reader; only `military-parts-catalog` exists so far.
