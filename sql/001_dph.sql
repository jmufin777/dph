-- Schéma evidence DPH v databázi dbfx
-- Připojení: /usr/local/bin/.db  (postgresql://cover:cover-dev-pass@127.0.0.1:5433/dbfx)

CREATE SCHEMA IF NOT EXISTS dph;

CREATE TABLE IF NOT EXISTS dph.periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year int NOT NULL,
  month int NOT NULL,
  status text NOT NULL DEFAULT 'open',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (year, month)
);

CREATE TABLE IF NOT EXISTS dph.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid REFERENCES dph.periods(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'upload',
  kind text NOT NULL DEFAULT 'received',
  file_name text,
  mime_type text,
  storage_path text NOT NULL,
  thumbnail_path text,
  page_count int NOT NULL DEFAULT 1,
  width_px int,
  height_px int,
  duzp date,
  issue_date date,
  doc_number text,
  counterparty_name text,
  ico text,
  dic text,
  currency text NOT NULL DEFAULT 'CZK',
  amount_net numeric(14,2),
  amount_vat numeric(14,2),
  amount_gross numeric(14,2),
  vat_rate numeric(6,2),
  ocr_text text,
  analysis jsonb,
  idoklad_id bigint,
  idoklad_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dph.document_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES dph.documents(id) ON DELETE CASCADE,
  page_index int NOT NULL DEFAULT 0,
  storage_path text NOT NULL,
  mime_type text,
  width_px int,
  height_px int,
  UNIQUE (document_id, page_index)
);

CREATE TABLE IF NOT EXISTS dph.layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid NOT NULL REFERENCES dph.periods(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Sestava',
  page_width int NOT NULL DEFAULT 595,
  page_height int NOT NULL DEFAULT 842,
  pages jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (period_id)
);

CREATE TABLE IF NOT EXISTS dph.settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS documents_period_idx ON dph.documents (period_id, duzp);
CREATE INDEX IF NOT EXISTS documents_idoklad_idx ON dph.documents (idoklad_type, idoklad_id);
