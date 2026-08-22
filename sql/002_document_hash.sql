ALTER TABLE dph.documents
  ADD COLUMN IF NOT EXISTS content_hash text,
  ADD COLUMN IF NOT EXISTS file_size bigint,
  ADD COLUMN IF NOT EXISTS file_mtime timestamptz;

CREATE INDEX IF NOT EXISTS documents_content_hash_idx ON dph.documents (content_hash);
CREATE INDEX IF NOT EXISTS documents_file_meta_idx ON dph.documents (file_size, mime_type, file_name);
