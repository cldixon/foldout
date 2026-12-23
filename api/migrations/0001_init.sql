-- What the parser decided about a document (blocks, block_links) is stored
-- apart from the document's own content (block_contents), so that annotations
-- can be reused while content stays with the tenant whose copy it came from.

CREATE TABLE manuals (
    id          text PRIMARY KEY,
    title       text NOT NULL,
    revision    text,
    -- 'public' manuals are the open library. Reads never return private ones.
    visibility  text NOT NULL CHECK (visibility IN ('public', 'private')),
    license     text NOT NULL,
    source_url  text,
    page_count  integer CHECK (page_count > 0),
    -- The manual record exactly as the pipeline sent it.
    record      jsonb NOT NULL,
    ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE blocks (
    id         text PRIMARY KEY,
    manual_id  text NOT NULL REFERENCES manuals (id) ON DELETE CASCADE,
    parent_id  text REFERENCES blocks (id) DEFERRABLE INITIALLY DEFERRED,
    type       text NOT NULL,
    ord        integer NOT NULL,
    page       integer,
    -- The annotation exactly as the pipeline sent it.
    annotation jsonb NOT NULL
);
CREATE INDEX blocks_manual_page ON blocks (manual_id, page, ord);
CREATE INDEX blocks_parent ON blocks (parent_id, ord);

-- target has no foreign key: a link to a missing block is a finding to show.
CREATE TABLE block_links (
    block_id text NOT NULL REFERENCES blocks (id) ON DELETE CASCADE,
    type     text NOT NULL,
    target   text NOT NULL,
    PRIMARY KEY (block_id, type, target)
);
CREATE INDEX block_links_target ON block_links (target);

CREATE TABLE block_contents (
    block_id    text NOT NULL REFERENCES blocks (id) ON DELETE CASCADE,
    tenant_id   text NOT NULL,
    content     jsonb NOT NULL,
    search_text text NOT NULL,
    search      tsvector NOT NULL GENERATED ALWAYS AS (to_tsvector('english', search_text)) STORED,
    PRIMARY KEY (block_id, tenant_id)
);
CREATE INDEX block_contents_search ON block_contents USING gin (search);

-- Part numbers, section numbers and codes, upper-cased with punctuation removed.
CREATE TABLE identifiers (
    block_id   text NOT NULL,
    tenant_id  text NOT NULL,
    normalized text NOT NULL,
    PRIMARY KEY (block_id, tenant_id, normalized),
    FOREIGN KEY (block_id, tenant_id) REFERENCES block_contents (block_id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX identifiers_normalized ON identifiers (normalized text_pattern_ops);

-- Page images and figure files.
CREATE TABLE assets (
    manual_id    text NOT NULL REFERENCES manuals (id) ON DELETE CASCADE,
    path         text NOT NULL,
    content_type text NOT NULL,
    sha256       text NOT NULL,
    bytes        bytea NOT NULL,
    PRIMARY KEY (manual_id, path)
);
