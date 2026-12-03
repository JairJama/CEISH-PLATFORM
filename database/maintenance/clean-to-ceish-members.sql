-- ==========================================================================
-- CEISH Platform — Limpieza operativa
--
-- Elimina datos generados durante las pruebas y conserva las doce cuentas
-- demo iniciales: un administrador, ocho miembros CEISH y tres investigadores.
-- No modifica el esquema, las migraciones ni roles.
--
-- IMPORTANTE: este archivo elimina datos de forma permanente. Ejecútalo solo
-- en el entorno que se desea reiniciar, después de realizar un respaldo si los
-- datos tienen valor institucional.
-- ==========================================================================

BEGIN;

-- Repara las cuentas demo aunque el volumen se haya creado antes de las
-- migraciones. Todas usan la contraseña demo123. La actualización restablece
-- también el rol y la contraseña si una limpieza anterior las alteró.
INSERT INTO users (id, name, email, password, role_id)
SELECT accounts.id::uuid,
       accounts.name,
       accounts.email,
       accounts.password,
       roles.id
  FROM (VALUES
    ('a0000000-0000-0000-0000-000000000001', 'Admin Demo', 'admin@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'admin'),
    ('b0000000-0000-0000-0000-000000000002', 'Annabell Cedeño', 'annabell@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000003', 'Mabel Sánchez', 'mabel@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000004', 'Verónica Franco', 'veronica@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000005', 'Yuri Medrano', 'yuri@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000006', 'José Hualpa', 'jose@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000007', 'Holger Vélez', 'holger@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000008', 'Yessica Álvarez', 'yessica@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('b0000000-0000-0000-0000-000000000009', 'Juan Sierra', 'sierra@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'teacher'),
    ('c0000000-0000-0000-0000-000000000001', 'Juan Pérez', 'juan@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'student'),
    ('c0000000-0000-0000-0000-000000000002', 'María López', 'maria@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'student'),
    ('c0000000-0000-0000-0000-000000000003', 'Carlos Ruiz', 'carlos@ceish.edu', 'scrypt$ceish-demo-salt$004b4334e2bed3392d1bde96cc8e586ce71017f4d2e41f6881ebd61330157250233389a55c5a3d120e024b589df757924ae011001fe61d34b1f46259a9db27cd', 'student')
  ) AS accounts(id, name, email, password, role_name)
  CROSS JOIN roles
 WHERE roles.name = accounts.role_name
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      email = EXCLUDED.email,
      password = EXCLUDED.password,
      role_id = EXCLUDED.role_id,
      auth_session_version = 0;

-- Evita una limpieza equivocada si la base no contiene el conjunto esperado.
DO $$
DECLARE
  expected_member_emails CONSTANT text[] := ARRAY[
    'annabell@ceish.edu',
    'mabel@ceish.edu',
    'veronica@ceish.edu',
    'yuri@ceish.edu',
    'jose@ceish.edu',
    'holger@ceish.edu',
    'yessica@ceish.edu',
    'sierra@ceish.edu'
  ];
BEGIN
  IF (SELECT count(*) FROM users WHERE email = ANY (expected_member_emails)) <> 8 THEN
    RAISE EXCEPTION
      'Limpieza cancelada: no se encontraron los ocho miembros CEISH esperados por correo';
  END IF;
END $$;

-- Se vacían primero las entidades operativas y sus dependencias. RESTART
-- IDENTITY deja las secuencias listas para una nueva carga de datos.
TRUNCATE TABLE
  annotations,
  criteria_evaluations,
  review_stages,
  reviews,
  assignments,
  research_annexes,
  qualification_cycles,
  qualification_cases,
  stratification_assignments,
  submission_documents,
  submissions,
  researcher_profiles,
  registration_requests
RESTART IDENTITY;

-- Se retiran las cuentas creadas durante las pruebas, pero se conserva el
-- conjunto demo base para que siempre haya acceso de cada rol.
DELETE FROM users
 WHERE email <> ALL (ARRAY[
  'admin@ceish.edu',
  'annabell@ceish.edu',
   'mabel@ceish.edu',
   'veronica@ceish.edu',
   'yuri@ceish.edu',
   'jose@ceish.edu',
   'holger@ceish.edu',
  'yessica@ceish.edu',
  'sierra@ceish.edu',
  'juan@ceish.edu',
  'maria@ceish.edu',
 'carlos@ceish.edu'
 ]::text[]);

INSERT INTO researcher_profiles (user_id, researcher_type, affiliation)
SELECT users.id, 'internal', ''
  FROM users
 WHERE users.email IN ('juan@ceish.edu', 'maria@ceish.edu', 'carlos@ceish.edu');

COMMIT;

-- Comprobación esperada: 12 usuarios (1 admin, 8 miembros y 3 investigadores).
SELECT roles.name AS rol, count(*) AS cuentas
  FROM users
  JOIN roles ON roles.id = users.role_id
 GROUP BY roles.name
 ORDER BY roles.name;
