# Guía de trabajo para agentes

## Ramas

- No desarrollar sobre `develop` ni `master`; una rama por cambio (`feature/`, `fix/`, `docs/`, `chore/`).
- No fusionar, publicar ni crear PRs sin solicitud explícita.
- Antes de editar: `git status --short --branch` y conservar cambios preexistentes.

## Arquitectura (verificada)

- Monorepo sin scripts en raíz: cada `bun` se ejecuta dentro de `frontend/` o `backend/`. Bun solo gestiona paquetes y scripts (Node es el runtime); usar `bun run test`, nunca `bun test` (ejecuta otro runner, no Jest).
- `frontend/` = React 19 + TS + Vite + React Router + Zustand. `backend/` = NestJS (única API) + Prisma + MinIO SDK.
- Contrato: navegador → `/api/*` (cookies) → NestJS → PostgreSQL (metadatos) + MinIO (bucket `documents`). El navegador nunca toca PostgreSQL/MinIO; los componentes solo usan `frontend/src/services/`.
- `frontend/vite.config.ts`: proxy fijo de `/api` a `BACKEND_URL` (por defecto `http://localhost:3000`). No existe API dentro de Vite; no agregar código de servidor al frontend.
- La fuente vigente es `README.md`, este archivo y `docs/`.
- Backend: Swagger en `http://localhost:3000/api/docs`. Sesión en cookie firmada `HttpOnly`/`SameSite=Lax` (`Secure` en prod); cada request protegida revalida usuario y rol.
- Módulos NestJS en `backend/src/modules/`: `auth users submissions stratification qualification reviews annexes admin`. Esquema Prisma en `backend/prisma/schema.prisma`.

## Documentación

Toda la documentación de contexto está en `docs/`; no crear otras carpetas de documentación.

| Archivo | Propósito |
| --- | --- |
| `docs/arquitectura.md` | Límites del monorepo, módulos y contrato `/api` |
| `docs/guia_integracion_y_ejecucion.md` | Contrato `/api`, entorno local y comprobaciones previas |
| `docs/matriz-seguridad-auth.md` | Casos manuales de sesión, roles y pertenencia |
| `docs/sistema-visual.md` | Tokens, componentes y accesibilidad de la UI |
| `docs/flujo-anexos-evaluacion.md` | Reglas de anexos, correcciones y emisiones |
| `docs/db-diagram/ceish_database.svg` | Diagrama vigente de la base de datos |

## Comandos

```bash
# Infra (desde raíz): solo crea schema+seed con volumen vacío
docker compose up -d postgres minio
docker compose down        # conserva volúmenes; -v los borra y re-ejecuta seed
# Backend (desde backend/): escucha en :3000
bun install --frozen-lockfile && bunx prisma generate
bun run start:dev
bun run test                   # solo specs de auth (jest.auth.config.js); e2e: bun run test:e2e
# Frontend (desde frontend/): abre :5173 (Vite proxea /api a NestJS)
bun install --frozen-lockfile
bun run dev
```

Verificación antes de entregar: `bun run lint` + `bun run build` en cada paquete tocado (`frontend` = `tsc -b && vite build`; `backend` = `nest build`). En cambios de API sumar `bunx prisma generate` (si tocó el schema) + `bun run test` desde `backend/`. Ojo: `backend` `bun run lint` lleva `--fix` (reescribe archivos).

## Entorno y base de datos

- Env: copiar `.env.example` a `.env` (raíz, lo lee Vite con `envDir: '..'`); `backend/.env.example` para NestJS fuera de Docker. Cambiar `SESSION_SECRET` (32+ chars aleatorios), `DATABASE_PASSWORD`, claves MinIO y `CORS_ORIGIN` en prod.
- Puertos host: Postgres `5433` → contenedor `5432`; MinIO API `9000`, consola `9001`. En Compose el backend usa hosts `postgres`/`minio`.
- Migraciones aplicadas son inmutables: nuevo cambio = archivo numerado en `database/migrations/` + reflejarlo en `database/schema.sql` (incluido su nombre en el `INSERT INTO schema_migrations` del final). En BD existente aplicar con `node scripts/migrate.mjs` desde la raíz (usa `DATABASE_*` del entorno); el script lleva registro en `schema_migrations` y corre cada archivo una sola vez.

## Anexos CEISH

- Fuente de verdad: modelos institucionales en `/home/marcodev/Documents/ceish/ANEXOS PARA MIEMBROS/ANEXOS PARA MIEMBROS/Anexos para miembros`; no reutilizar un número de anexo para otra finalidad.
- Leer `docs/flujo-anexos-evaluacion.md` antes de tocar estratificación, calificación, correcciones o generación documental.
- Cada emisión es un registro independiente: un Anexo 12 nuevo por decisión (nunca sobrescribir). Aprobación sin riesgo = Anexo 12 sin observaciones + Anexo 11 (carta de exención); aprobación con riesgo mínimo o mayor al mínimo = Anexo 12 + Anexo 13 (aprobación definitiva); anulación por el evaluador = Anexo 12 + Anexo 13 y estado `cancelled`; plazo de correcciones vencido = Anexo 13 y estado `expired`. Anexo 26 solo para suspender/revocar aprobadas (aún no implementado).
- Cada investigación tiene un solo estratificador y las tres categorías de riesgo siguen el mismo flujo: quien emite el Anexo 27 queda como evaluador único del caso.
- Autorización por rol y pertenencia a la investigación, aplicada en servidor.

## Calidad y seguridad

- Autorización y reglas de negocio en NestJS (guards + DTOs con `class-validator`); el frontend solo oculta UI.
- Validar entradas en cliente y servidor; mantener respuestas de error legibles por `frontend/src/services/`.
- No editar migraciones aplicadas ni reutilizar credenciales demo en prod.
- En transiciones de flujo probar: éxito, no autorizado, estado cerrado y repetición/concurrencia.
