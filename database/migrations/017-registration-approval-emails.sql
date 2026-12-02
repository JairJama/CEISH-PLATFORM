CREATE TABLE IF NOT EXISTS registration_approval_emails (
  registration_request_id UUID PRIMARY KEY REFERENCES registration_requests(id) ON DELETE CASCADE,
  next_attempt_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_registration_approval_emails_due
  ON registration_approval_emails(sent_at, next_attempt_at);
