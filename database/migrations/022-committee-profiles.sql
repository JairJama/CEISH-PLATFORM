CREATE TABLE committee_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  membership_type VARCHAR(20) NOT NULL CHECK (membership_type IN ('permanent', 'temporary')),
  affiliation VARCHAR(180) NOT NULL,
  expected_end_date DATE,
  CHECK (membership_type = 'temporary' OR expected_end_date IS NULL)
);
