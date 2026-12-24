-- The BM25 index. Postgres ranks without knowing how rare a word is, and
-- Railway's Postgres has no BM25 extension, so the index is an ordinary table.
-- src/index.rs fills it and says what the terms are.
CREATE TABLE search_terms (
    block_id  text NOT NULL,
    tenant_id text NOT NULL,
    term      text NOT NULL,
    -- How often the term occurs. Words from the headings above count for less.
    weight    real NOT NULL,
    -- False when the term is only in the headings above.
    own       boolean NOT NULL,
    -- The block's length in words, counted the same way as weight.
    length    real NOT NULL,
    PRIMARY KEY (tenant_id, term, block_id) INCLUDE (weight, own, length),
    FOREIGN KEY (block_id, tenant_id) REFERENCES block_contents (block_id, tenant_id) ON DELETE CASCADE
);
-- For the cascade.
CREATE INDEX search_terms_block ON search_terms (block_id, tenant_id);

ALTER TABLE manuals
    -- Which version of the index the manual has. The API rebuilds old ones as it starts.
    ADD COLUMN index_version integer NOT NULL DEFAULT 0,
    ADD COLUMN indexed_blocks integer NOT NULL DEFAULT 0,
    ADD COLUMN indexed_length double precision NOT NULL DEFAULT 0;
