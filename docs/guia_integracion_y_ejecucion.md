# Guía de integración y ejecución

> Propósito: contrato `/api`, entorno local y comprobaciones antes de entregar.

La estructura y los límites entre `frontend/`, `backend/`, `database/` y Compose se explican en [arquitectura del monorepo](arquitectura.md). Para instalar y levantar la aplicación, sigue la sección **Ejecutar localmente** del [README](../README.md); esta guía resume cómo verificar la conexión.

## Contrato del frontend

Las funciones de `frontend/src/services/` consumen rutas `/api/*` del backend NestJS. En local, `frontend/vite.config.ts` reenvía esas solicitudes al valor de `BACKEND_URL`. La cookie de sesión se conserva en solicitudes del mismo origen.

Las principales rutas de dominio son:

| Ruta | Módulo NestJS | Acceso |
| --- | --- | --- |
| `/api/auth/*`, `/api/registration-requests` | `auth` | Login/registro públicos; revisión por admin |
| `/api/users/*` | `users` | Por sesión, rol y relación con el usuario |
| `/api/submissions/*`, `/api/upload`, `/api/documents/*` | `submissions` | Por rol, propiedad y asignación |
| `/api/stratifications/*` | `stratification` | Miembro CEISH asignado o admin según ruta |
| `/api/qualifications/*` | `qualification` | Evaluador asignado o investigador dueño |
| `/api/reviews/*` | `reviews` | Evaluador asignado y propietario de revisión |
| `/api/annexes/*`, `/api/assignments/*`, `/api/admin/*` | `annexes`, `admin` | Por rol y pertenencia al flujo |
| `/api/admin/committee-distribution` | `admin` | Solo administración. Devuelve la carga actual por miembro y etapa. |

La carga `POST /api/upload` acepta el campo de texto `documentName` en UTF-8 junto con el archivo multipart. Las descargas directas incluyen el nombre UTF-8 en `Content-Disposition`.

NestJS normaliza errores como JSON. El cliente HTTP compartido prioriza el mensaje de validación y conserva el contrato legible por las pantallas. Para cambios de respuesta o rutas, actualiza ambos lados en una misma rama y registra el cambio aquí.

## Infraestructura y entorno

Compose define PostgreSQL (puerto host 5433), MinIO (9000/9001), creación del bucket, NestJS (3000) y un frontend Nginx (5173). Para desarrollo interactivo el frontend Vite puede ejecutarse localmente en el puerto 5173; para probar el stack completo compilado usa `docker compose up -d --build`, que sirve `frontend/dist` y reenvía `/api/*` a NestJS.

La app lee el `.env` de la raíz. Si NestJS corre directamente desde `backend/`, usa su `.env.example` o carga `../.env`; su URL de PostgreSQL debe apuntar a `localhost:5433`. Dentro de Compose, el hostname es `postgres` y el puerto `5432`. MinIO usa `localhost` desde el host y `minio` desde Compose. No compartas ni subas `.env`.

PostgreSQL ejecuta el esquema y seed inicial solo al crear el volumen vacío. En instalaciones existentes, aplica los archivos SQL nuevos mediante `node scripts/migrate.mjs` desde la raíz. Las migraciones ejecutadas son inmutables. La migración `014-repair-research-utf8.sql` repara texto legado de investigaciones y nombres de documentos en bases existentes.

## Correo de aprobación de registro

La aprobación crea la cuenta y encola el correo en la misma transacción. NestJS lo envía a la dirección indicada en el registro después de confirmar la aprobación. Si el servidor SMTP falla, la aprobación sigue vigente y el envío se reintenta. La migración `017-registration-approval-emails.sql` agrega la cola para las aprobaciones futuras.

En producción, configura `SMTP_HOST`, `SMTP_PORT` y `SMTP_FROM` con un remitente autorizado por el proveedor. Define `SMTP_USER` y `SMTP_PASSWORD` si el proveedor exige autenticación. El puerto 465 usa TLS desde la conexión y el 587 requiere STARTTLS por defecto.

Para probar el flujo completo en Docker, configura estos valores en el `.env` de la raíz y ejecuta `docker compose --profile mail up -d --build`.

```dotenv
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_REQUIRE_TLS=false
SMTP_FROM=ceish@example.test
```

Usa una dirección ficticia en el formulario de registro, aprueba la solicitud como administrador y abre la bandeja local de [Mailpit](http://localhost:8025). Mailpit captura el mensaje en este equipo.

## Revisión de cambios

Antes de entregar, ejecuta lint y build en ambos paquetes. Para autenticación y permisos ejecuta además las pruebas de sesión y recorre la [matriz de seguridad](matriz-seguridad-auth.md) con cuentas de prueba. No ejecutes esos flujos contra datos reales.
