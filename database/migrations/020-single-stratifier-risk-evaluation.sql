-- Flujo de estratificación y evaluación con un solo miembro CEISH.
--
-- Reemplaza el flujo de dos estratificadores introducido en 019: cualquiera sea
-- la categoría de riesgo del Anexo 27, el miembro que estratificó continúa como
-- evaluador único del caso. Desaparecen el segundo estratificador, las rondas de
-- Anexo 23, el consenso sobre el Anexo 27 y el segundo evaluador.

-- ----------------------------------------------------------------------------
-- 1. Asignaciones del segundo estratificador
-- ----------------------------------------------------------------------------

-- Sus Anexos 23 y 27 quedan en el expediente (assignment_id pasa a NULL por la
-- clave foránea ON DELETE SET NULL) y siguen siendo descargables del historial.
-- El bloque se salta cuando round_number ya no existe: esta migración se vuelve
-- a ejecutar cada vez que se corre scripts/migrate.mjs.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_name = 'stratification_assignments'
       AND column_name = 'round_number'
  ) THEN
    EXECUTE 'DELETE FROM stratification_assignments WHERE round_number <> 1';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Investigaciones en vuelo
-- ----------------------------------------------------------------------------

-- Las que esperaban el segundo dictamen o el consenso ya tienen un Anexo 27
-- emitido por su estratificador: con la regla nueva esa categoría es definitiva.
UPDATE submissions s
   SET classification_status = 'classified',
       risk_level = sa.risk_level,
       classified_at = COALESCE(s.classified_at, sa.decided_at, NOW())
  FROM stratification_assignments sa
 WHERE sa.submission_id = s.id
   AND sa.risk_level IS NOT NULL
   AND s.classification_status IN ('awaiting-second', 'awaiting-consensus');

-- Sin dictamen vigente vuelven a la estratificación del miembro asignado.
UPDATE submissions
   SET classification_status = 'awaiting-first'
 WHERE classification_status IN ('awaiting-second', 'awaiting-consensus');

-- ----------------------------------------------------------------------------
-- 3. El estratificador continúa como evaluador único
-- ----------------------------------------------------------------------------

INSERT INTO qualification_cases (submission_id, qualifier_id)
SELECT s.id, sa.stratifier_id
  FROM submissions s
  JOIN stratification_assignments sa ON sa.submission_id = s.id
 WHERE s.classification_status = 'classified'
ON CONFLICT (submission_id) DO NOTHING;

INSERT INTO qualification_cycles (qualification_id, cycle_number)
SELECT qc.id, 1
  FROM qualification_cases qc
ON CONFLICT (qualification_id, cycle_number) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Columnas del flujo de dos estratificadores
-- ----------------------------------------------------------------------------

DROP INDEX IF EXISTS idx_stratification_active;

ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_round_unique;
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_status_check;
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_conflict_round_check;
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_assignments_agreement_check;

ALTER TABLE stratification_assignments
  DROP COLUMN IF EXISTS round_number,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS conflict_round,
  DROP COLUMN IF EXISTS agreement,
  DROP COLUMN IF EXISTS agreement_at;

-- Una investigación tiene exactamente un estratificador: al declarar conflicto
-- la misma fila pasa al miembro que lo reemplaza.
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_member_unique;
ALTER TABLE stratification_assignments
  DROP CONSTRAINT IF EXISTS stratification_submission_unique;
ALTER TABLE stratification_assignments
  ADD CONSTRAINT stratification_submission_unique UNIQUE (submission_id);

-- ----------------------------------------------------------------------------
-- 5. Un solo evaluador por caso
-- ----------------------------------------------------------------------------

DROP INDEX IF EXISTS idx_qualification_second_qualifier;

ALTER TABLE qualification_cases
  DROP CONSTRAINT IF EXISTS qualification_cases_distinct_qualifiers_check;
ALTER TABLE qualification_cases
  DROP COLUMN IF EXISTS second_qualifier_id;

-- ----------------------------------------------------------------------------
-- 6. Estados de clasificación vigentes
-- ----------------------------------------------------------------------------

ALTER TABLE submissions
  DROP CONSTRAINT IF EXISTS submissions_classification_status_check;
ALTER TABLE submissions
  ADD CONSTRAINT submissions_classification_status_check
  CHECK (classification_status IN (
    'awaiting-assignment', 'awaiting-first', 'classified', 'cancelled'
  ));
