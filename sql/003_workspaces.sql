CREATE TABLE IF NOT EXISTS dph.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dph.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dph.workspace_members (
  workspace_id uuid NOT NULL REFERENCES dph.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES dph.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS dph.login_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_tokens_email_idx ON dph.login_tokens (email, expires_at);

ALTER TABLE dph.periods ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES dph.workspaces(id) ON DELETE CASCADE;
ALTER TABLE dph.documents ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES dph.workspaces(id) ON DELETE CASCADE;
ALTER TABLE dph.layouts ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES dph.workspaces(id) ON DELETE CASCADE;

INSERT INTO dph.users (email, name) VALUES
  ('jmares666@gmail.com', 'Jaroslav Mares'),
  ('janazockova@gmail.com', 'Účetní'),
  ('jmufin777@gmail.com', 'Test'),
  ('jmufin777@yahoo.com', 'Test Yahoo')
ON CONFLICT (email) DO NOTHING;

INSERT INTO dph.workspaces (name, slug)
VALUES
  ('DPH Jaroslav', 'dph'),
  ('Testovací prostor', 'test')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO dph.workspace_members (workspace_id, user_id, role)
SELECT w.id, u.id, 'owner'
FROM dph.workspaces w, dph.users u
WHERE w.slug = 'dph' AND u.email = 'jmares666@gmail.com'
ON CONFLICT DO NOTHING;

INSERT INTO dph.workspace_members (workspace_id, user_id, role)
SELECT w.id, u.id, 'member'
FROM dph.workspaces w, dph.users u
WHERE w.slug = 'dph' AND u.email = 'janazockova@gmail.com'
ON CONFLICT DO NOTHING;

INSERT INTO dph.workspace_members (workspace_id, user_id, role)
SELECT w.id, u.id, 'owner'
FROM dph.workspaces w, dph.users u
WHERE w.slug = 'test' AND u.email IN ('jmufin777@gmail.com', 'jmufin777@yahoo.com')
ON CONFLICT DO NOTHING;

UPDATE dph.workspaces w
SET settings = coalesce((select value from dph.settings where key = 'app'), '{}'::jsonb)
WHERE w.slug = 'dph' AND (w.settings IS NULL OR w.settings = '{}'::jsonb);

UPDATE dph.periods p
SET workspace_id = w.id
FROM dph.workspaces w
WHERE p.workspace_id IS NULL AND w.slug = 'dph';

UPDATE dph.documents d
SET workspace_id = coalesce(
  (select p.workspace_id from dph.periods p where p.id = d.period_id),
  (select id from dph.workspaces where slug = 'dph')
)
WHERE d.workspace_id IS NULL;

UPDATE dph.layouts l
SET workspace_id = p.workspace_id
FROM dph.periods p
WHERE l.workspace_id IS NULL AND l.period_id = p.id;

ALTER TABLE dph.periods DROP CONSTRAINT IF EXISTS periods_year_month_key;
CREATE UNIQUE INDEX IF NOT EXISTS periods_workspace_year_month_idx
  ON dph.periods (workspace_id, year, month);

CREATE INDEX IF NOT EXISTS documents_workspace_idx ON dph.documents (workspace_id, period_id);
CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON dph.workspace_members (user_id);
