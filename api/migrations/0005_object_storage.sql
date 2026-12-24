-- Files are kept in object storage. The database says where each one is and who
-- may read it.

-- Null until the API has moved the file out of `bytes`, which it does when it
-- starts. A later migration drops `bytes`.
ALTER TABLE assets
    ADD COLUMN object_key text,
    ALTER COLUMN bytes DROP NOT NULL;

-- Files that are kept but never served: they can hold withheld pages and text.
-- They are apart from `assets` so that no query for a public file can find one.
CREATE TABLE manual_files (
    manual_id  text NOT NULL REFERENCES manuals (id) ON DELETE CASCADE,
    -- source is the original PDF; bundle is the parser's output as it was ingested.
    kind       text NOT NULL CHECK (kind IN ('source', 'bundle')),
    sha256     text NOT NULL,
    object_key text NOT NULL,
    stored_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (manual_id, kind)
);
