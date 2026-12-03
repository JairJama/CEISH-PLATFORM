-- Flujo de riesgo mínimo / riesgo mayor al mínimo.
--
-- Cuando el primer estratificador clasifica la investigación en una de esas dos
-- categorías se agrega un segundo miembro CEISH. Ambos vuelven a declarar
-- conflicto de interés (Anexo 23 por ronda) y el miembro agregado debe estar de
-- acuerdo con el Anexo 27 original antes de pasar a la evaluación, que queda a
-- cargo de los dos como evaluadores.

-- Una asignación retirada (el riesgo volvió a "sin riesgo") conserva su
-- historial de anexos pero deja de ser una tarea activa del miembro.
ALTER TABLE stratification_assignments
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_status_check;
ALTER TABLE stratification_assignments
  ADD CONSTRAINT stratification_assignments_status_check
  CHECK (status IN ('active', 'withdrawn'));

-- Ronda vigente de declaración de conflicto. Se incrementa cada vez que un
-- miembro declara conflicto y entra un reemplazo: los dos firman un Anexo 23
-- nuevo en la ronda siguiente.
ALTER TABLE stratification_assignments
  ADD COLUMN IF NOT EXISTS conflict_round SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_conflict_round_check;
ALTER TABLE stratification_assignments
  ADD CONSTRAINT stratification_assignments_conflict_round_check
  CHECK (conflict_round >= 1);

-- Acuerdo del miembro agregado (ronda 2) con la estratificación vigente.
ALTER TABLE stratification_assignments
  ADD COLUMN IF NOT EXISTS agreement VARCHAR(20);
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_agreement_check;
ALTER TABLE stratification_assignments
  ADD CONSTRAINT stratification_assignments_agreement_check
  CHECK (agreement IS NULL OR agreement IN ('agree', 'disagree'));

ALTER TABLE stratification_assignments
  ADD COLUMN IF NOT EXISTS agreement_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_stratification_active
  ON stratification_assignments(submission_id, status, round_number);

-- Segundo evaluador del caso (solo riesgo mínimo o mayor al mínimo).
ALTER TABLE qualification_cases
  ADD COLUMN IF NOT EXISTS second_qualifier_id UUID REFERENCES users(id);

ALTER TABLE qualification_cases
  DROP CONSTRAINT IF EXISTS qualification_cases_distinct_qualifiers_check;
ALTER TABLE qualification_cases
  ADD CONSTRAINT qualification_cases_distinct_qualifiers_check
  CHECK (second_qualifier_id IS NULL OR second_qualifier_id <> qualifier_id);

CREATE INDEX IF NOT EXISTS idx_qualification_second_qualifier
  ON qualification_cases(second_qualifier_id, status);
