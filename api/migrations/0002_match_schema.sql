-- Follows /schema version 0.1.

ALTER TABLE manuals
    DROP COLUMN license,
    DROP COLUMN source_url,
    -- The files that may be served: images of public pages and figure sheets.
    ADD COLUMN asset_paths text[] NOT NULL DEFAULT '{}',
    ALTER COLUMN revision SET NOT NULL;
ALTER TABLE manuals RENAME COLUMN record TO document;

ALTER TABLE blocks
    ADD COLUMN key text NOT NULL,
    ADD COLUMN public boolean NOT NULL,
    ADD CONSTRAINT blocks_manual_key UNIQUE (manual_id, key);
CREATE INDEX blocks_manual_type ON blocks (manual_id, type);

-- A null target is a reference that the manual makes to something missing.
DROP TABLE block_links;
CREATE TABLE block_links (
    block_id text NOT NULL REFERENCES blocks (id) ON DELETE CASCADE,
    ord      integer NOT NULL,
    type     text NOT NULL,
    target   text,
    ref      text,
    PRIMARY KEY (block_id, ord)
);
CREATE INDEX block_links_target ON block_links (target);

ALTER TABLE identifiers
    -- part_number and nsn are facts the parser stated; text is any code-like word.
    ADD COLUMN kind text NOT NULL CHECK (kind IN ('part_number', 'nsn', 'text')),
    DROP CONSTRAINT identifiers_pkey,
    ADD PRIMARY KEY (block_id, tenant_id, kind, normalized);

-- What anyone may read. Every query that serves blocks goes through this view.
CREATE VIEW open_blocks AS
SELECT b.id, b.manual_id, b.parent_id, b.type, b.ord, b.page, b.key, b.annotation,
       c.content, c.search_text, c.search
FROM blocks b
JOIN manuals m ON m.id = b.manual_id AND m.visibility = 'public'
LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = 'open_library'
WHERE b.public;
