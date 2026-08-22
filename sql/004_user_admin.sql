ALTER TABLE dph.users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

UPDATE dph.users
SET is_admin = true
WHERE email = 'jmares666@gmail.com';
