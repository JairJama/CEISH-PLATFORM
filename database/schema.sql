-- ============================================================================
-- CEISH Platform — Esquema de base de datos
-- PostgreSQL 16
-- Se ejecuta automáticamente al crear el contenedor (volumen vacío).
-- ============================================================================

-- Extensión para generar UUIDs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- roles
-- ----------------------------------------------------------------------------
CREATE TABLE roles (
  id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(40) NOT NULL UNIQUE
);

-- ----------------------------------------------------------------------------
-- users
-- ----------------------------------------------------------------------------
INSERT INTO roles (name) VALUES ('representative') ON CONFLICT (name) DO NOTHING;

CREATE TABLE users (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(120) NOT NULL,
  email      VARCHAR(255) NOT NULL UNIQUE,
  password   VARCHAR(255) NOT NULL,           -- hash scrypt: scrypt$salt$hash
  cedula     VARCHAR(10),              -- número de cédula; vincula colaboradores agregados por cédula
  auth_session_version INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  status     VARCHAR(20) NOT NULL DEFAULT 'active'
               CHECK (status IN ('active', 'deleted')),  -- 'deleted' = cuenta eliminada (se conserva el registro)
  role_id    UUID NOT NULL REFERENCES roles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role ON users(role_id);
CREATE INDEX idx_users_cedula ON users(cedula);

-- ----------------------------------------------------------------------------
-- registration_requests
-- Solicitudes públicas de acceso. No crean una sesión ni una cuenta activa
-- hasta que el equipo administrador las revise.
-- ----------------------------------------------------------------------------
CREATE TABLE registration_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(255) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  cedula          VARCHAR(10) UNIQUE,
  researcher_type VARCHAR(20) NOT NULL
                    CHECK (researcher_type IN ('internal', 'external')),
  affiliation     VARCHAR(180) NOT NULL DEFAULT '',
  status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at     TIMESTAMPTZ,
  reviewed_by     UUID REFERENCES users(id)
);

CREATE INDEX idx_registration_requests_status ON registration_requests(status);

CREATE TABLE registration_approval_emails (
  registration_request_id UUID PRIMARY KEY REFERENCES registration_requests(id) ON DELETE CASCADE,
  next_attempt_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX idx_registration_approval_emails_due
  ON registration_approval_emails(sent_at, next_attempt_at);

CREATE TABLE researcher_profiles (
  user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  researcher_type VARCHAR(20) NOT NULL
                    CHECK (researcher_type IN ('internal', 'external')),
  affiliation     VARCHAR(180) NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE account_identity_links (
  committee_user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  researcher_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  CHECK (committee_user_id <> researcher_user_id)
);

CREATE TABLE committee_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  membership_type VARCHAR(20) NOT NULL CHECK (membership_type IN ('permanent', 'temporary')),
  affiliation VARCHAR(180) NOT NULL,
  expected_end_date DATE,
  CHECK (membership_type = 'temporary' OR expected_end_date IS NULL)
);

-- ----------------------------------------------------------------------------
-- submissions  (entrega de documentos)
-- ----------------------------------------------------------------------------
CREATE TABLE submissions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  research_code VARCHAR(11) NOT NULL UNIQUE,
  research_type VARCHAR(30) NOT NULL DEFAULT 'general'
                  CHECK (research_type IN ('general', 'scientific', 'clinical', 'social')),
  questionnaire JSONB NOT NULL DEFAULT '{}'::jsonb,  -- respuestas del cuestionario del investigador
  title         TEXT NOT NULL,
  document_name VARCHAR(255) NOT NULL,           -- nombre original del archivo
  document_path TEXT,                            -- clave del objeto en MinIO (bucket "documents")
  comment       TEXT NOT NULL DEFAULT '',
  status        VARCHAR(20) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'submitted', 'reviewed')),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at   TIMESTAMPTZ,
  grade         NUMERIC(4,2) CHECK (grade >= 0 AND grade <= 10),
  final_comment TEXT,                                -- retroalimentación anónima para el estudiante
  representative_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  classification_status VARCHAR(30) NOT NULL DEFAULT 'awaiting-assignment'
                    CHECK (classification_status IN (
                      'awaiting-consent', 'awaiting-assignment', 'awaiting-first', 'classified', 'cancelled'
                  )),
  risk_level VARCHAR(30)
                  CHECK (risk_level IN ('no-risk', 'minimal-risk', 'greater-than-minimal')),
  classified_at TIMESTAMPTZ
);

CREATE INDEX idx_submissions_student ON submissions(student_id);
CREATE INDEX idx_submissions_status  ON submissions(status);
CREATE INDEX idx_submissions_research_type ON submissions(research_type);

-- Anexo 3 y carga de los representantes de la comunidad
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

-- Documentos del protocolo y versión aprobada del Anexo 3
CREATE TABLE submission_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  document_name VARCHAR(255) NOT NULL,
  document_path TEXT NOT NULL,
  mime_type     VARCHAR(120) NOT NULL,
  size_bytes    BIGINT NOT NULL CHECK (size_bytes > 0),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT submission_documents_path_unique UNIQUE (submission_id, document_path)
);

CREATE INDEX idx_submission_documents_submission
  ON submission_documents(submission_id, uploaded_at);

-- ----------------------------------------------------------------------------
-- submission_collaborators
-- Vincula una investigación con otros investigadores identificados por cédula
-- en la pregunta 8 del cuestionario. user_id queda NULL hasta que esa cédula
-- se registre en el sistema (se completa automáticamente al aprobar su
-- solicitud de registro).
-- ----------------------------------------------------------------------------
CREATE TABLE submission_collaborators (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  cedula        VARCHAR(10) NOT NULL,
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  linked_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT submission_collaborators_unique UNIQUE (submission_id, cedula)
);

CREATE INDEX idx_submission_collaborators_cedula ON submission_collaborators(cedula);
CREATE INDEX idx_submission_collaborators_user ON submission_collaborators(user_id);

-- ----------------------------------------------------------------------------
-- stratification_assignments
-- Dictamen de riesgo de la investigación. Hay exactamente un estratificador por
-- entrega: cuando declara conflicto de interés, la misma fila pasa al miembro
-- CEISH que lo reemplaza.
-- ----------------------------------------------------------------------------
CREATE TABLE stratification_assignments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id   UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  stratifier_id   UUID NOT NULL REFERENCES users(id),
  risk_level      VARCHAR(30)
                    CHECK (risk_level IN ('no-risk', 'minimal-risk', 'greater-than-minimal')),
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at      TIMESTAMPTZ,
  CONSTRAINT stratification_submission_unique UNIQUE (submission_id)
);

CREATE INDEX idx_stratification_member
  ON stratification_assignments(stratifier_id, decided_at);
CREATE INDEX idx_stratification_submission
  ON stratification_assignments(submission_id);

-- ----------------------------------------------------------------------------
-- research_annexes
-- Instancias editables y auditables de los anexos 11, 12, 13, 23 y 27.
-- ----------------------------------------------------------------------------
CREATE TABLE research_annexes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  assignment_id UUID REFERENCES stratification_assignments(id) ON DELETE SET NULL,
  annex_number  SMALLINT NOT NULL CHECK (annex_number IN (11, 12, 13, 23, 27)),
  qualification_cycle_id UUID,
  status        VARCHAR(20) NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'completed', 'voided')),
  data          JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_name VARCHAR(255),
  document_path TEXT,
  document_updated_at TIMESTAMPTZ,
  created_by    UUID NOT NULL REFERENCES users(id),
  completed_by  UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ
);

CREATE INDEX idx_research_annexes_submission
  ON research_annexes(submission_id, annex_number, created_at DESC);
CREATE INDEX idx_research_annexes_assignment
  ON research_annexes(assignment_id, annex_number, created_at DESC);
CREATE INDEX idx_research_annexes_completed_by
  ON research_annexes(completed_by, annex_number);
CREATE INDEX idx_research_annexes_qualification_cycle
  ON research_annexes(qualification_cycle_id, annex_number, created_at DESC);
CREATE UNIQUE INDEX idx_research_annexes_active_11
  ON research_annexes(submission_id, annex_number)
  WHERE annex_number = 11 AND status <> 'voided';
CREATE UNIQUE INDEX idx_research_annexes_active_27
  ON research_annexes(assignment_id, annex_number)
  WHERE annex_number = 27 AND status <> 'voided';
CREATE UNIQUE INDEX idx_research_annexes_active_13
  ON research_annexes(submission_id, annex_number)
  WHERE annex_number = 13 AND status <> 'voided';
CREATE INDEX idx_research_annexes_document
  ON research_annexes(id)
  WHERE document_path IS NOT NULL;

-- ----------------------------------------------------------------------------
-- qualification_cases / qualification_cycles
-- El miembro que estratificó la investigación continúa como evaluador único del
-- caso, sea cual sea su categoría de riesgo. Cada ciclo conserva observaciones y
-- el informe de corrección.
-- ----------------------------------------------------------------------------
CREATE TABLE qualification_cases (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id  UUID NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  qualifier_id   UUID NOT NULL REFERENCES users(id),
  status         VARCHAR(30) NOT NULL DEFAULT 'pending-review'
                   CHECK (status IN (
                     'pending-review', 'corrections-required', 'resubmitted',
                     'approved', 'cancelled', 'expired'
                   )),
  current_cycle  SMALLINT NOT NULL DEFAULT 1 CHECK (current_cycle >= 1),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at   TIMESTAMPTZ,
  cancelled_at   TIMESTAMPTZ
);

CREATE INDEX idx_qualification_qualifier
  ON qualification_cases(qualifier_id, status);

CREATE TABLE qualification_cycles (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qualification_id         UUID NOT NULL REFERENCES qualification_cases(id) ON DELETE CASCADE,
  cycle_number             SMALLINT NOT NULL CHECK (cycle_number >= 1),
  status                   VARCHAR(30) NOT NULL DEFAULT 'pending-review'
                             CHECK (status IN (
                               'pending-review', 'corrections-required', 'resubmitted',
                               'reviewed', 'approved'
                             )),
  observations             TEXT NOT NULL DEFAULT '',
  correction_due_at        TIMESTAMPTZ,
  correction_document_name VARCHAR(255),
  correction_document_path TEXT,
  correction_submitted_at  TIMESTAMPTZ,
  reviewed_at              TIMESTAMPTZ,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT qualification_cycle_unique UNIQUE (qualification_id, cycle_number)
);

CREATE INDEX idx_qualification_cycles_case
  ON qualification_cycles(qualification_id, cycle_number);

ALTER TABLE research_annexes
  ADD CONSTRAINT research_annexes_qualification_cycle_fk
  FOREIGN KEY (qualification_cycle_id) REFERENCES qualification_cycles(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- assignments  (relación profesor - estudiante)
-- ----------------------------------------------------------------------------
CREATE TABLE assignments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT assignments_unique UNIQUE (teacher_id, student_id),
  CONSTRAINT assignments_distinct CHECK (teacher_id <> student_id)
);

CREATE INDEX idx_assignments_teacher ON assignments(teacher_id);
CREATE INDEX idx_assignments_student ON assignments(student_id);

-- ----------------------------------------------------------------------------
-- reviews
-- ----------------------------------------------------------------------------
CREATE TABLE reviews (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  reviewer_id   UUID NOT NULL REFERENCES users(id),
  comment       TEXT NOT NULL DEFAULT '',
  grade         NUMERIC(4,2) CHECK (grade >= 0 AND grade <= 10),
  status        VARCHAR(20) NOT NULL DEFAULT 'in-progress'
                  CHECK (status IN ('in-progress', 'completed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT reviews_submission_unique UNIQUE (submission_id)
);

CREATE INDEX idx_reviews_reviewer ON reviews(reviewer_id);

-- ----------------------------------------------------------------------------
-- review_stages  (evaluación dividida en etapas)
-- ----------------------------------------------------------------------------
CREATE TABLE review_stages (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id    UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  stage_number SMALLINT NOT NULL CHECK (stage_number BETWEEN 1 AND 4),
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'in-progress', 'completed')),
  completed_at TIMESTAMPTZ,

  CONSTRAINT review_stages_unique UNIQUE (review_id, stage_number)
);

CREATE INDEX idx_review_stages_review ON review_stages(review_id);

-- ----------------------------------------------------------------------------
-- criteria_evaluations
-- ----------------------------------------------------------------------------
CREATE TABLE criteria_evaluations (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id  UUID NOT NULL REFERENCES review_stages(id) ON DELETE CASCADE,
  criterion TEXT NOT NULL,
  status    VARCHAR(20) NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected')),
  comment   TEXT NOT NULL DEFAULT ''
);

CREATE INDEX idx_criteria_stage ON criteria_evaluations(stage_id);

-- ----------------------------------------------------------------------------
-- annotations  (observaciones ubicadas dentro del PDF)
-- ----------------------------------------------------------------------------
CREATE TABLE annotations (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  criteria_evaluation_id UUID NOT NULL REFERENCES criteria_evaluations(id) ON DELETE CASCADE,
  page_number            SMALLINT NOT NULL CHECK (page_number >= 1),
  x                      NUMERIC(8,4) NOT NULL,   -- % del ancho de página (0-100)
  y                      NUMERIC(8,4) NOT NULL,   -- % del alto de página (0-100)
  width                  NUMERIC(8,4) NOT NULL,
  height                 NUMERIC(8,4) NOT NULL,
  comment                TEXT NOT NULL DEFAULT ''
);

CREATE INDEX idx_annotations_criteria ON annotations(criteria_evaluation_id);

-- Hoja de vida y formaciones académicas en orden de presentación.
CREATE TABLE curriculum_vitae (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  cedula VARCHAR(10) NOT NULL DEFAULT '',
  phone VARCHAR(24) NOT NULL DEFAULT '',
  address VARCHAR(250) NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  affiliation VARCHAR(180) NOT NULL DEFAULT '',
  photo_path TEXT,
  draft BOOLEAN NOT NULL DEFAULT TRUE,
  revision UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE curriculum_education (
  user_id UUID NOT NULL REFERENCES curriculum_vitae(user_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  level VARCHAR(60) NOT NULL DEFAULT '',
  degree VARCHAR(180) NOT NULL DEFAULT '',
  institution VARCHAR(180) NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '',
  study_status VARCHAR(16) NOT NULL DEFAULT '' CHECK (study_status IN ('', 'studying', 'graduated')),
  graduation_year INTEGER,
  senescyt VARCHAR(80) NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, position),
  CHECK (study_status = 'graduated' OR (graduation_year IS NULL AND senescyt = ''))
);

-- ----------------------------------------------------------------------------
-- schema_migrations
-- Registro de migraciones aplicadas que lee scripts/migrate.mjs. Este archivo
-- describe el estado vigente del esquema, así que una base creada desde aquí ya
-- tiene todas las migraciones aplicadas y el script no reaplica ninguna.
-- Al agregar una migración nueva, sumar su nombre a este listado.
-- ----------------------------------------------------------------------------
CREATE TABLE schema_migrations (
  filename   TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (filename) VALUES
  ('001-registration-requests.sql'),
  ('002-researcher-stratification-flow.sql'),
  ('003-additional-ceish-members.sql'),
  ('004-no-risk-qualification-flow.sql'),
  ('005-admin-research-management.sql'),
  ('006-annexes-and-multiple-documents.sql'),
  ('007-generated-annex-documents.sql'),
  ('008-backfill-qualification-cases.sql'),
  ('009-qualification-annex-history.sql'),
  ('010-auth-session-version.sql'),
  ('010-submission-research-type.sql'),
  ('011-repair-upload-filename-encoding.sql'),
  ('012-general-research-type.sql'),
  ('013-submission-questionnaire.sql'),
  ('014-repair-research-utf8.sql'),
  ('015-submission-research-type.sql'),
  ('016-submission-collaborators-cedula.sql'),
  ('017-registration-approval-emails.sql'),
  ('018-user-account-status.sql'),
  ('019-dual-stratification-risk-evaluation.sql'),
  ('020-single-stratifier-risk-evaluation.sql'),
  ('021-user-status-column.sql'),
  ('022-committee-profiles.sql'),
  ('023-account-identity-links.sql'),
  ('024-community-consent.sql'),
  ('025-shared-curriculum.sql');
