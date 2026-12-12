-- Estado visible de la cuenta: las cuentas eliminadas se conservan en la tabla.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

UPDATE users SET status = CASE WHEN is_active THEN 'active' ELSE 'deleted' END;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users
  ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'deleted'));
