-- The place of a block in its bundle, which is reading order. Sorting by
-- position on the page would mix up columns, and warnings with later steps.
ALTER TABLE blocks ADD COLUMN seq integer NOT NULL DEFAULT 0;
ALTER TABLE blocks ALTER COLUMN seq DROP DEFAULT;
CREATE INDEX blocks_manual_seq ON blocks (manual_id, seq);

CREATE OR REPLACE VIEW open_blocks AS
SELECT b.id, b.manual_id, b.parent_id, b.type, b.ord, b.page, b.key, b.annotation,
       c.content, c.search_text, c.search, b.seq
FROM blocks b
JOIN manuals m ON m.id = b.manual_id AND m.visibility = 'public'
LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = 'open_library'
WHERE b.public;
