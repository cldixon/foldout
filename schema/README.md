# Schema

A parsed manual is a folder, `pipeline/bundles/<document_id>/`:

| File | Holds |
| --- | --- |
| `document.json` | The manual, its revision, rights and every page. [`document.schema.json`](document.schema.json) |
| `blocks.ndjson` | One block per line, parents before children. [`block.schema.json`](block.schema.json) |
| `report.json` | Rule check results. Issues name blocks by `block_id` |
| `pages/0048.webp` | Each page at 150 dpi |
| `figures/` | Each figure sheet: an SVG of the full page, or for scanned drawings a WebP cropped to `view_box` |

## Blocks

Each line has two halves. `annotation` is what the parser decided: type, place in the hierarchy, position on the page, links and facts such as part numbers. `content` is the manual's own wording and belongs to a tenant. Storing them separately lets a second copy of a manual reuse the annotations.

- **`block_id`** is unique everywhere and the same on every run. **`key`** is a readable address, such as `fig-5/parts/14`, for matching a block between revisions.
- **`links`** run between blocks in the same bundle. A null `target` means the manual refers to something that was not found.
- **`public: false`** on a block or page means never serve it from the open library. The public bundle holds only its caption and the reason. A withheld figure sheet has a null `image`, and `redacted` on a page lists the regions greyed out in its image.
- **`implied: true`** marks a grouping the manual does not print. Don't highlight its anchor.

## Text, tables and warnings

- A **`paragraph`** with a `marker` such as `a.` or `(3)` is the parent of the paragraphs under it.
- A **`table_row`** has its text by column in `content.fields.cells`. A heading, or a task that introduces others, is the parent of the rows below it. `frequency` says how often to do a maintenance task.
- A **`notice`** (danger, warning, caution, note) applies to the siblings after it. Always show it before them.
- A **`reference`** link runs from text that names a paragraph, table or figure to that block.

## Coordinates

Every `bbox`, `point` and `view_box` is in PDF points from the top left of the page. The figure SVGs use the same units, so an overlay with the sheet's `view_box` lines up without scaling. For a page image, multiply by image width / page width.

SVGs reuse the same internal ids, so load them with `<img>` or inline one at a time.

## Linking a drawing to its parts

```
figure  ─ figure_sheet ─ callout ──callout──▶ part_row ─ parts_list
                         callout "P/O 14" ──component_of──▶ part_row 14
```

A callout can link to two rows, because one item number can have a row for each generator model (`usable_on`).
