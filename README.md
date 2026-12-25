# Foldout

Foldout turns PDF maintenance manuals into structured, searchable data. The
prototype serves public-domain US military manuals.

| Folder | What it is |
| --- | --- |
| `api/` | HTTP API in Rust (axum, sqlx) on Postgres |
| `web/` | Website in TypeScript with SvelteKit, run by Bun |
| `web/packages/design-system/` | Design tokens: color, type and spacing, in TypeScript and as CSS |
| `schema/` | The shape of a parsed manual |
| `pipeline/` | Reads PDFs offline and writes parsed manuals to `pipeline/bundles/` |
| `loader/` | Sends those bundles to the API |

## Run it locally

You need Rust, Bun and Docker.

```sh
docker compose up -d

cd api
DATABASE_URL=postgres://foldout:foldout@localhost/foldout FILES_DIR=../.files INGEST_TOKEN=dev cargo run

cd web
bun install
bun run dev

# From the repository's root, to fill the library:
INGEST_TOKEN=dev bun loader/load.ts
```

The API listens on port 8080 and applies its own migrations when it starts. Run
its tests with `cargo test`, with `DATABASE_URL` set as above.

## Tests

CI runs all of these on every pull request.

| Where | Command | Checks |
| --- | --- | --- |
| `api/` | `cargo test` | The API and MCP server on a real Postgres, and how well search ranks |
| `web/` | `bun run test` | The reader, search results and links, also for every block of the real manuals |
| `web/` | `bun run build && bun run test:e2e` | The API, loader and site together, in a browser. Loads the manuals into `DATABASE_URL` |
| `web/packages/design-system/` | `bun test` | The tokens and their contrast |
| `pipeline/` | `uv run pytest` | The PDF readers, and that the parsed manuals match `/schema` and got no worse |

The browser tests use Playwright's own browser (`bunx playwright install chromium`), or the one
that `CHROME_PATH` names.

## API

| Request | Returns |
| --- | --- |
| `GET /v1/manuals` | The library |
| `GET /v1/manuals/{id}` | One manual and its pages |
| `GET /v1/manuals/{id}/blocks` | Its blocks. Filters: `page`, `type`, `key`, `offset`, `limit` |
| `GET /v1/manuals/{id}/figures/{figure}/sheets/{sheet}` | A drawing, its callouts and the figure's parts list |
| `GET /v1/blocks/{id}` | A block with its ancestors, children and links both ways |
| `GET /v1/search?q=` | Exact part numbers first, then prefixes, then text ranked by BM25. `"a phrase"` must be there and `-word` must not. Filters: `manual`, `limit`. `listed` says how many parts-list rows a part has and which models they are for |
| `GET /v1/parts/{number}` | Parts-list rows with that part or stock number, with or without dashes |
| `GET /v1/parts/{number}/close` | Part and stock numbers that are one character away from one that is not there. Also `manual` |
| `GET /v1/connections/parts` | Part numbers in more than one figure or manual, with counts and places. `manual` counts within one manual, `min_manuals=2` keeps parts that manuals share, and both keep the parts that one manual shares. Also `limit` |
| `GET /v1/connections/publications` | Publications that the manuals cite, by library identifier or US military number, whether the library has each, and the citing passages. Filter: `manual` |
| `GET /v1/manuals/{id}/assets/{path}` | A page image or figure file |

These need `Authorization: Bearer $INGEST_TOKEN`:

| Request | Does |
| --- | --- |
| `POST /v1/ingest` | Replaces a manual's blocks with a parsed bundle |
| `PUT /v1/manuals/{id}/assets/{path}` | Stores a page image or figure file |
| `PUT /v1/manuals/{id}/source` | Keeps the original PDF. It must be the file that the manual was read from |

The body of an ingest is `{ "document": ..., "blocks": [...] }`: the contents of
`document.json` and the lines of `blocks.ndjson`, as [`/schema`](schema) describes
them. Only the images that the manual lists as public can be stored.

What the parser decided (`annotation`) is stored apart from the manual's own
words (`content`). Private manuals, and blocks marked `public: false`, are stored
but never returned. The library holds one revision of each manual: loading
another one replaces it.

### Where files are kept

Files are in a private bucket. Postgres says where each one is and who may read
it, and the API passes on the ones that are public. For local work, `FILES_DIR`
names a folder to use in place of the bucket.

| Key | What it is | Served |
| --- | --- | --- |
| `manuals/{id}/assets/...` | Page images and drawings | Yes, if the manual is public |
| `manuals/{id}/source/...` | The original PDF. It can hold withheld pages | Never |
| `manuals/{id}/bundle/...` | The parser's output, as it was ingested | Never |

Each name includes part of the file's hash, so a stored file never changes. A file
is deleted once nothing in the database names it. The loader does not send
original PDFs, because they are not in the repository. To add one:

```sh
curl -X PUT --data-binary @TM-5-693.pdf -H "Authorization: Bearer $INGEST_TOKEN" \
  "$API_URL/v1/manuals/tm-5-693/source"
```

### How search ranks

`api/src/tokens.rs` decides what counts as the same word, and `api/src/index.rs`
builds the index. A code such as `MS25036-153` is found as printed, without
punctuation and by its parts. A block is also found by words in the headings above
it, which count for less, if it matches some of the query itself.

`api/tests/questions.tsv` holds questions a technician might ask, with the blocks
that answer them. After changing the ranking, see how each one does:

```sh
cargo test --test search_quality -- --nocapture
```

After changing the terms or weights in the index, raise `VERSION` in `index.rs`.
The API then rebuilds the index when it starts.

## Website

The site shows a manual as its own content, not as pages of a PDF. The page that
something was read from opens in a drawer beside it, with the place outlined.

| Address | Shows |
| --- | --- |
| `/` | Search, what was opened lately, the library, and how agents connect |
| `/library` | Every manual, with filters. `/library/add` says what upload will do; it is not built |
| `/search?q=` | Results sorted into manuals, parts, figures, sections and text. Ctrl+K, ⌘K or `/` opens the same search on any page |
| `/agents` | The MCP server's address, how to connect, and the tools it lists |
| `/manuals/{id}` | A manual's cover: what it covers, its contents and the ways into it |
| `/manuals/{id}/read/{section}` | The reader, one chapter or parts group at a time. Any heading's key works as `{section}`, and `#{block id}` marks one block |
| `/manuals/{id}/figures/{figure}/{sheet}` | A drawing with its callouts linked to the parts list, which shows the parts of an assembly under it. It zooms, finds an item by its number and fills the screen. `?part={block id}` opens it at one part |
| `/manuals/{id}/parts`, `/tables`, `/notices` | Every parts-list row, table and warning in the manual |
| `/manuals/{id}/schedule` | Maintenance tasks by how often they are done, for manuals that have them. The filters are in the address: `every`, `equipment`, `part`, `q`. A filtered list is a round to work through: tick what is fine, note problems, then print it or send it as a link |
| `/manuals/{id}/details` | Identity, parse and trust, revisions, access, activity and the source PDF |
| `/manuals/{id}/source/{page}` | A page of the PDF, with what was read from it |
| `/parts/{number}` | A part across the library, by part number or stock number: how to get it, what it is part of, what it contains and what it is made from |
| `/connections` | Parts that manuals share, the parts used most within a manual, and the publications that manuals cite. `?manual={id}` narrows it to one manual |
| `/jobs`, `/jobs/{id}` | Jobs: parts to pull or order, with the pages that explain the work and the warnings that apply. They are kept in the browser |
| `/jobs/shared#{job}` | A job that someone sent as a link, which holds all of it |
| `/rounds/shared#{round}` | A round that someone sent as a link, with every check, problem and note |
| `/blocks/{id}` | The lasting address of a block. It leads to wherever the block is shown |

How to get a part is read from its source, maintenance and recoverability (SMR) codes
in `web/src/lib/smr.ts`, with the meanings that the parts catalog's introduction gives.
A letter that the catalog does not explain is shown as printed. `bun run test` in `web`
tests it.

`/manuals/{id}/pages/{page}`, the reader's old address, leads to the source page.

The reader needs all of a chapter's blocks, and the API can only list blocks by
page or type. So the site reads a manual's blocks once and keeps them in memory
(`web/src/lib/server/library.ts`), up to 12 manuals, until the manual is loaded
again. What was opened lately is kept in the browser, because there are no
accounts. Places for upload, revisions, teams and usage say that they are not
built.

## MCP server

The API is also an MCP server, at `/mcp` over Streamable HTTP. It is read-only,
needs no sign-in, and serves only what the public API does. To use it in Claude
Code:

```sh
claude mcp add --transport http foldout http://localhost:8080/mcp
```

| Tool | Returns |
| --- | --- |
| `list_manuals` | The library, with the equipment that each manual covers |
| `search` | The API's search, with each result's section and its approximate size |
| `get_section` | The section, table or parts list around a block, and the warnings that apply to it. Long ones come in parts |
| `get_figure` | A figure sheet as an image, with the parts that its callouts point to |
| `resolve_part` | Parts-list rows for a part or stock number, and the sheets that show them |

Results cite the manual, revision and page, and `url_of_block` makes the link to
the printed passage. The tools are in `api/src/mcp.rs` and call the handlers
behind `/v1`, so a change to search reaches both.

An agent pays for every word it is sent, so results leave out what only matters
for drawing a page, and a test limits the size of the tool definitions. One call
of `get_section` returns at most about 20,000 characters.

### Views in the chat

Three more tools show something to the person, through the
[MCP Apps](https://modelcontextprotocol.io/extensions/apps) extension. A chat
that supports it, such as claude.ai or the Claude desktop app, draws them as part
of the conversation. Elsewhere the agent gets a link to the website instead.

| Tool | Shows | What goes back to the chat |
| --- | --- | --- |
| `show_figure` | A drawing with its callouts linked to the parts, with zoom and the other sheets. The agent can light item numbers | The item that the person selected |
| `show_parts` | Parts from a figure or from several manuals, with a filter and quantities | A pick list |
| `show_checklist` | A maintenance table as checks to tick off, by frequency, with its warnings | A report of what was done, and of problems |

The views are in `web/src/views`. They use the design system and the site's own
components, and are built into one file, `api/views/view.html`, which is
committed because the API is built from its own folder. After changing them, or
anything of the site's that they use:

```sh
cd web && bun run build:views
```

What a view draws travels in the result's `_meta`, so it costs the agent nothing.
Drawings are loaded from the website, so the views need `WEB_URL`.

## Settings

| Service | Variable | Meaning |
| --- | --- | --- |
| api | `DATABASE_URL` | Postgres connection string |
| api | `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_REGION`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` | The S3-compatible bucket for files |
| api | `FILES_DIR` | A folder to keep files in, in place of a bucket |
| api, loader | `INGEST_TOKEN` | Secret for loading manuals. Ingest is off without it |
| api | `WEB_URL` | Base URL of the website, for the source links in MCP results and the drawings in chat views. Left out without it |
| web, loader | `API_URL` | Base URL of the API |
| web | `API_PUBLIC_URL` | Base URL of the API from outside, for the MCP address that the site shows. Needed only when `API_URL` is a private address |
| api, web | `PORT` | Port to listen on |

## Deployment

The Railway project Foldout has the services `web`, `api` and `loader`, a managed
Postgres, and the bucket `manual-files`. A push deploys the services whose folders
changed. `loader` runs once per deploy and stops, so a changed bundle reaches the
library by itself.
