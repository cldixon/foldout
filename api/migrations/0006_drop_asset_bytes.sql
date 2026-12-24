-- Every file is in object storage now. This fails, and so keeps the bytes, if a
-- file was never copied there.
ALTER TABLE assets ALTER COLUMN object_key SET NOT NULL;
ALTER TABLE assets DROP COLUMN bytes;
