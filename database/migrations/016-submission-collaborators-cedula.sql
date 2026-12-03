-- Ejecutar una sola vez en instalaciones ya creadas antes de esta funcionalidad.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cedula VARCHAR(10);
CREATE UNIQUE INDEX IF NOT EXISTS users_cedula_key ON users(cedula);

ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS cedula VARCHAR(10);
CREATE UNIQUE INDEX IF NOT EXISTS registration_requests_cedula_key ON registration_requests(cedula);

CREATE TABLE IF NOT EXISTS submission_collaborators (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  cedula        VARCHAR(10) NOT NULL,
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  linked_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT submission_collaborators_unique UNIQUE (submission_id, cedula)
);

CREATE INDEX IF NOT EXISTS idx_submission_collaborators_cedula ON submission_collaborators(cedula);
CREATE INDEX IF NOT EXISTS idx_submission_collaborators_user ON submission_collaborators(user_id);
