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

-- Algunas bases de desarrollo contienen un formulario JSON anterior.
-- Conservar tanto la fuente original como las referencias a archivos históricos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'users'
               AND column_name = 'curriculum_vitae') THEN
    INSERT INTO curriculum_vitae (user_id, affiliation)
    SELECT id, left(coalesce(curriculum_vitae->>'affiliation', ''), 180)
    FROM users WHERE jsonb_typeof(curriculum_vitae) = 'object';

    INSERT INTO curriculum_education (user_id, position, degree, institution)
    SELECT u.id, e.ord - 1, left(coalesce(e.item->>'degree',''), 180),
           left(coalesce(e.item->>'institution',''), 180)
    FROM users u JOIN curriculum_vitae c ON c.user_id = u.id
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(u.curriculum_vitae->'education') = 'array'
           THEN u.curriculum_vitae->'education' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS e(item, ord);
  END IF;
END $$;
