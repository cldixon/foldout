# Foldout

Foldout turns PDF maintenance manuals into structured, searchable data. The
prototype serves public-domain US military manuals.

| Folder | What it is |
| --- | --- |
| `api/` | HTTP API in Rust (axum, sqlx) on Postgres |
| `web/` | Website in TypeScript with SvelteKit, run by Bun |
| `schema/` | The shape of a parsed manual |
| `pipeline/` | Reads PDFs offline and writes parsed manuals to `pipeline/bundles/` |
| `loader/` | Sends those bundles to the API |

## Run it locally

You need Rust, Bun and Docker.

```sh
docker compose up -d

cd api
DATABASE_URL=postgres://foldout:foldout@localhost/foldout INGEST_TOKEN=dev cargo run

cd web
bun install
bun run dev

# From the repository's root, to fill the library:
INGEST_TOKEN=dev bun loader/load.ts
```

The API listens on port 8080 and applies its own migrations when it starts. Run
its tests with `cargo test`, with `DATABASE_URL` set as above.

## API

| Request | Returns |
| --- | --- |
| `GET /v1/manuals` | The library |
| `GET /v1/manuals/{id}` | One manual and its pages |
| `GET /v1/manuals/{id}/blocks` | Its blocks. Filters: `page`, `type`, `key`, `offset`, `limit` |
| `GET /v1/manuals/{id}/figures/{figure}/sheets/{sheet}` | A drawing, its callouts and the figure's parts list |
| `GET /v1/blocks/{id}` | A block with its ancestors, children and links both ways |
| `GET /v1/search?q=` | Exact part numbers first, then prefixes, then text ranked by BM25. `"a phrase"` must be there and `-word` must not. Filters: `manual`, `limit` |
| `GET /v1/parts/{number}` | Parts-list rows with that part or stock number, with or without dashes |
| `GET /v1/manuals/{id}/assets/{path}` | A page image or figure file |

These need `Authorization: Bearer $INGEST_TOKEN`:

| Request | Does |
| --- | --- |
| `POST /v1/ingest` | Replaces a manual's blocks with a parsed bundle |
| `PUT /v1/manuals/{id}/assets/{path}` | Stores a page image or figure file |

The body of an ingest is `{ "document": ..., "blocks": [...] }`: the contents of
`document.json` and the lines of `blocks.ndjson`, as [`/schema`](schema) describes
them. Only the images that the manual lists as public can be stored.

What the parser decided (`annotation`) is stored apart from the manual's own
words (`content`). Private manuals, and blocks marked `public: false`, are stored
but never returned. The library holds one revision of each manual: loading
another one replaces it.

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
| `get_figure` | A figure sheet as an image, with its callouts and their parts |
| `resolve_part` | Parts-list rows for a part or stock number, and the sheets that show them |

Results cite the manual, revision, page and position. The tools are in
`api/src/mcp.rs` and call the handlers behind `/v1`, so a change to search
reaches both.

## Settings

| Service | Variable | Meaning |
| --- | --- | --- |
| api | `DATABASE_URL` | Postgres connection string |
| api, loader | `INGEST_TOKEN` | Secret for loading manuals. Ingest is off without it |
| api | `WEB_URL` | Base URL of the website, for the source links in MCP results. Left out without it |
| web, loader | `API_URL` | Base URL of the API |
| api, web | `PORT` | Port to listen on |

## Deployment

The Railway project Foldout has the services `web`, `api`, `loader` and a managed
Postgres. A push deploys the services whose folders changed. `loader` runs once
per deploy and stops, so a changed bundle reaches the library by itself.
