INSERT INTO roles (name) VALUES ('representative') ON CONFLICT (name) DO NOTHING;

ALTER TABLE submissions
  ADD COLUMN representative_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  DROP CONSTRAINT submissions_classification_status_check,
  ADD CONSTRAINT submissions_classification_status_check CHECK (classification_status IN (
    'awaiting-consent', 'awaiting-assignment', 'awaiting-first', 'classified', 'cancelled'
  ));

CREATE INDEX idx_consent_load ON submissions(representative_id, classification_status);

CREATE TABLE consent_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  document_name VARCHAR(255) NOT NULL,
  document_path TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 15728640),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decision VARCHAR(24) CHECK (decision IN ('approved', 'corrections-required')),
  observations TEXT,
  decided_at TIMESTAMPTZ,
  CHECK ((decision IS NULL) = (decided_at IS NULL)),
  CHECK (decision <> 'corrections-required' OR length(trim(coalesce(observations, ''))) > 0),
  UNIQUE (submission_id, version)
);
