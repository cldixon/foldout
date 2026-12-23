# Foldout

Foldout turns PDF maintenance manuals into structured, searchable data. The
prototype serves public-domain US military manuals.

| Folder | What it is |
| --- | --- |
| `api/` | HTTP API in Rust (axum, sqlx) on Postgres |
| `web/` | Website in TypeScript with SvelteKit, run by Bun |

Manuals are parsed offline, and the result is loaded through the API.

## Run it locally

You need Rust, Bun and Docker.

```sh
docker compose up -d

cd api
DATABASE_URL=postgres://foldout:foldout@localhost/foldout INGEST_TOKEN=dev cargo run

cd web
bun install
bun run dev
```

The API listens on port 8080 and applies its own migrations when it starts. Run
its tests with `cargo test`, with `DATABASE_URL` set as above.

## API

| Request | Returns |
| --- | --- |
| `GET /v1/manuals` | The library |
| `GET /v1/manuals/{id}` | One manual |
| `GET /v1/manuals/{id}/blocks` | Its blocks. Filters: `page`, `type`, `offset`, `limit` |
| `GET /v1/blocks/{id}` | A block with its ancestors, children and links both ways |
| `GET /v1/search?q=` | Exact part numbers first, then prefixes, then text matches. Filters: `manual`, `limit` |
| `GET /v1/parts/{number}` | Parts-list rows with that number, with or without dashes |
| `GET /v1/manuals/{id}/assets/{path}` | A page image or figure file |

These need `Authorization: Bearer $INGEST_TOKEN`:

| Request | Does |
| --- | --- |
| `POST /v1/ingest` | Replaces a manual's blocks with a parsed bundle |
| `PUT /v1/manuals/{id}/assets/{path}` | Stores a page image or figure file |

A bundle looks like this. Fields that the API does not use are stored and
returned unchanged.

```json
{
  "manual": {
    "id": "tm-9-6115-672-24p",
    "title": "...",
    "visibility": "public",
    "license": "...",
    "page_count": 162
  },
  "blocks": [
    {
      "annotation": {
        "id": "...", "type": "part_row", "parent_id": "...", "order": 2,
        "anchor": { "page": 29, "bbox": [0, 0, 0, 0] },
        "links": [{ "type": "callout", "target": "..." }]
      },
      "content": { "block_id": "...", "tenant_id": "open_library", "text": "..." }
    }
  ]
}
```

What the parser decided (`annotation`) is stored apart from the manual's own
words (`content`). Manuals marked `private` are stored but never returned.

## Settings

| Service | Variable | Meaning |
| --- | --- | --- |
| api | `DATABASE_URL` | Postgres connection string |
| api | `INGEST_TOKEN` | Secret for loading manuals. Ingest is off without it |
| web | `API_URL` | Base URL of the API |
| both | `PORT` | Port to listen on |
