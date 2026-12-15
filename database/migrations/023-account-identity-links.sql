CREATE TABLE account_identity_links (
  committee_user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  researcher_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  CHECK (committee_user_id <> researcher_user_id)
);

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_cedula_key;
DROP INDEX IF EXISTS users_cedula_key;
CREATE INDEX idx_users_cedula ON users(cedula);
