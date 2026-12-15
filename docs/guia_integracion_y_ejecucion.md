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
| `/api/admin/users`, `/api/admin/users/:id/status` | `users` | Solo administradores. Listado con investigaciones asociadas, desactivación y reactivación |
| `/api/submissions/*`, `/api/upload`, `/api/documents/*` | `submissions` | Por rol, propiedad y asignación |
| `/api/stratifications/*` | `stratification` | Miembro CEISH asignado o admin según ruta |
| `/api/qualifications/*` | `qualification` | Evaluador asignado o investigador dueño |
| `/api/reviews/*` | `reviews` | Evaluador asignado y propietario de revisión |
| `/api/annexes/*`, `/api/assignments/*`, `/api/admin/*` | `annexes`, `admin` | Por rol y pertenencia al flujo |
| `/api/admin/committee-distribution` | `admin` | Solo administración. Devuelve la carga actual por miembro y etapa. |
| `/api/admin/research/:id` | `admin` | Solo administración. Expediente completo: equipo, documentos del investigador, correcciones e historial de anexos emitidos. |

La carga `POST /api/upload` acepta el campo de texto `documentName` en UTF-8 junto con el archivo multipart. Las descargas directas incluyen el nombre UTF-8 en `Content-Disposition`.

NestJS normaliza errores como JSON. El cliente HTTP compartido prioriza el mensaje de validación y conserva el contrato legible por las pantallas. Para cambios de respuesta o rutas, actualiza ambos lados en una misma rama y registra el cambio aquí.

En **Usuarios** del panel de administración se consultan las investigaciones a las que está vinculada cada cuenta (como investigador principal, coinvestigador o responsable CEISH) y se desactiva o reactiva su acceso. Los datos de la cuenta no se editan desde la plataforma. `PATCH /api/admin/users/:id/status` con `{ "active": false }` desactiva temporalmente la cuenta y `{ "active": true }` la reactiva; las investigaciones y documentos se conservan y el cambio invalida las sesiones anteriores. No se puede desactivar la propia cuenta ni la de un miembro CEISH con casos pendientes.

Un administrador puede editar sus datos, pero su rol y su baja deben gestionarse desde otra cuenta administradora. Antes de cambiar el rol o dar de baja a un miembro CEISH con casos pendientes, reasígnalos desde **Investigaciones**. El rol de un investigador con investigaciones abiertas se conserva hasta que se cierren sus casos.

Eliminar una cuenta no borra el registro: `users.status` pasa a `deleted` (y vuelve a `active` al reactivarla). En una base existente aplicar `021-user-status-column.sql` con `node scripts/migrate.mjs`.

## Entregas e investigadores

- Una investigación enviada no admite cambios de título, comentario ni documentos; las correcciones solicitadas se envían por su propio flujo.
- Los investigadores del cuestionario (`q10`) deben tener cuenta de investigador activa. El líder puede agregar más después con `POST /api/submissions/:id/collaborators` (`{ cedula }`) mientras el caso no esté cerrado.

## Infraestructura y entorno

Compose define PostgreSQL (puerto host 5433), MinIO (9000/9001), creación del bucket, NestJS (3000) y un frontend Nginx (5173). Para desarrollo interactivo el frontend Vite puede ejecutarse localmente en el puerto 5173; para probar el stack completo compilado usa `docker compose up -d --build`, que sirve `frontend/dist` y reenvía `/api/*` a NestJS.

La app lee el `.env` de la raíz. Si NestJS corre directamente desde `backend/`, usa su `.env.example` o carga `../.env`; su URL de PostgreSQL debe apuntar a `localhost:5433`. Dentro de Compose, el hostname es `postgres` y el puerto `5432`. MinIO usa `localhost` desde el host y `minio` desde Compose. No compartas ni subas `.env`.

PostgreSQL ejecuta el esquema y seed inicial solo al crear el volumen vacío. En instalaciones existentes, aplica los archivos SQL nuevos mediante `node scripts/migrate.mjs` desde la raíz. Las migraciones ejecutadas son inmutables. La migración `014-repair-research-utf8.sql` repara texto legado de investigaciones y nombres de documentos en bases existentes.

Aplica `018-user-account-status.sql` antes de desplegar la gestión de usuarios. Las cuentas existentes quedan activas al aplicar la migración.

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

El administrador puede vincular una cuenta CEISH con una cuenta de investigador de la misma persona desde **Usuarios**. Un vínculo exige verificación administrativa y no se permite si existe un expediente abierto donde la persona ya participa como investigadora y responsable CEISH. Las cuentas vinculadas se excluyen de la asignación a sus propias investigaciones y de la incorporación como coinvestigadoras en expedientes bajo su responsabilidad.
