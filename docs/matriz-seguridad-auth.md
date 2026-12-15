# Matriz reproducible de autenticación y autorización

> Propósito: casos manuales para verificar sesión, roles y pertenencia a los recursos.

Esta matriz cubre las rutas de acceso, el rol actual y la relación del usuario con los recursos. Ejecuta las llamadas contra el NestJS levantado con una base de prueba; usa cuentas y datos seed o registros desechables. No uses datos reales de investigación.

## Preparación

1. Inicia PostgreSQL, MinIO, NestJS y el frontend siguiendo el README.
2. Usa una ventana privada por rol para no mezclar cookies. Las contraseñas demo están documentadas en `database/seed.sql` y el README.
3. Ejecuta las acciones desde las vistas correspondientes o con un cliente HTTP que conserve cookies. La cookie `ceish_session` es HttpOnly; no copies su valor al frontend.
4. Comprueba el código HTTP, el mensaje y que ninguna respuesta incluya datos de otro rol/usuario.

## Casos reproducibles

| Caso | Preparación y acción | Resultado esperado |
| --- | --- | --- |
| Login correcto | Credenciales válidas de investigador, evaluador o admin | `200`, cookie HttpOnly y usuario/rol normalizados |
| Login incorrecto | Correo inexistente o contraseña incorrecta | `401`; no se emite una nueva cookie |
| Solicitud pendiente/rechazada | Registrar correo sin aprobación y probar login antes/después de rechazar | Acceso denegado con mensaje de estado; no se crea sesión |
| Registro inválido | Enviar nombre/correo/contraseña vacíos, email inválido, contraseña corta, tipo desconocido, afiliación externa vacía o campo extra | `400`; ninguna solicitud nueva |
| Registro duplicado | Reenviar el mismo correo | `409`; una sola solicitud permanece |
| Restaurar/caducar sesión | Usar la app con sesión activa y esperar 8 horas o presentar una cookie firmada caducada | `/api/auth/session` devuelve `401`; rutas protegidas también deniegan |
| Cerrar sesión | Conservar una copia de prueba de la cookie, usar “Cerrar sesión” e intentar `/api/auth/session` desde el mismo navegador y con la copia anterior | La cookie queda eliminada; el navegador y cualquier copia anterior reciben `401` |
| Ruta sin sesión | Abrir `/api/users` y `/api/submissions` sin cookie | `401`; sin datos |
| Acceso por rol | Como investigador intentar revisar una solicitud; como evaluador intentar aprobar/rechazarla | `403`; el estado no cambia |
| Listado de perfiles | Consultar usuarios como admin, evaluador e investigador | Admin obtiene el listado autorizado; evaluador solo sus estudiantes asignados; investigador no obtiene el directorio |
| Perfil ajeno | Como investigador solicitar `/api/users/{id-de-otro}` | `403`; su propio perfil responde `200` |
| Asignación | Como admin asignar miembro CEISH e investigador válidos; repetir el par o usar IDs con roles equivocados | Creación válida; repetición idempotente; combinación inválida `400` |
| Entrega ajena | Como investigador intentar consultar/subir/cambiar la entrega de otra persona; como evaluador usar una entrega no asignada | `403`; el contenido no se filtra ni se modifica |
| Archivo ajeno | Solicitar URL de documento, corrección o anexo fuera de la propia asignación | `403` (o `404` para ID inexistente); nunca una URL firmada |
| Aprobación repetida | Revisar una solicitud como admin y volver a enviar la misma decisión | La segunda transición responde `409`; no crea otra cuenta/perfil |
| Gestión de cuentas por rol | Abrir `/api/admin/users` y probar desactivación y reactivación (`PATCH /api/admin/users/:id/status`) como investigador o miembro CEISH | `403`; solo un administrador puede gestionar las cuentas |
| Edición de cuenta | Editar el correo o rol de una cuenta con sesión iniciada e intentar restaurar esa sesión | La cookie anterior devuelve `401`. Un nuevo inicio de sesión usa el correo y el rol actualizados |
| Baja y reactivación | Dar de baja una cuenta con historial y repetir la baja. Luego reactivarla | Se conserva el historial. El acceso se recupera mediante un nuevo inicio de sesión |
| Casos pendientes | Intentar dar de baja a un miembro con casos pendientes o cambiar el rol de un investigador con investigaciones abiertas | `409`; el administrador puede consultar los casos y reasignar el trabajo pendiente del comité |
| Cambios simultáneos | Editar dos cuentas con el mismo correo en solicitudes paralelas y probar la baja de la propia cuenta | Solo una edición puede ocupar el correo. La propia baja devuelve `403` |

## Automatización incluida

`backend/src/common/auth/session.util.spec.ts` verifica firma y atributos de cookie, rechazo de firmas manipuladas/caducadas/roles desconocidos, hashing scrypt y secreto de producción. `backend/src/common/guards/auth.guard.spec.ts` confirma que se usa el rol actual de la BD y que logout revoca una cookie anterior. Ejecuta `cd backend && bun run test --runInBand`. Los casos de recursos y permisos requieren la matriz de arriba porque dependen de filas y asignaciones de base de datos.

## Representante de la comunidad y Anexo 3

- Con tres representantes activos y siete envíos simultáneos sin conflictos, comprobar que las cargas ordenadas sean 2, 2 y 3. Sin representantes, verificar la cola y la asignación al crear la primera cuenta.
- Comprobar que un representante no acceda al protocolo, a expedientes ajenos ni a las rutas de estratificación, evaluación o administración.
- Solicitar correcciones con observaciones, reenviar como investigador principal y comprobar que solo cambie el Anexo 3. Repetir la decisión anterior y rechazarla con HTTP 409.
- Intentar aprobar dos veces en paralelo y verificar una única asignación de estratificación. Tras una cancelación administrativa, comprobar que el caso no admite más acciones.

La prueba de integración se ejecuta desde `backend/` después de compilar, con `node --env-file=.env --test test/consents.integration.cjs`. Definir `TEST_DATABASE_URL` con una base local desechable cuyo nombre empiece por `ceish_consent_test_`, inicializada solo con `database/schema.sql`. La prueba utiliza MinIO local, elimina sus archivos de prueba y deja los registros en esa base desechable.

## Hoja de vida

La migración 025 conserva la información previa e importa como borrador la afiliación y los estudios compatibles del antiguo formulario JSON. La foto opcional se almacena en MinIO y se sirve con autenticación. El formulario acepta hasta 30 estudios y una foto JPG o PNG de hasta 2 MB.

| Caso | Comprobación | Resultado esperado |
| --- | --- | --- |
| Titular | Consultar y guardar en `/api/curriculum` como investigador o miembro CEISH | Solo la hoja propia o compartida. El servidor toma la identidad de la sesión y conserva la cédula registrada. |
| Roles excluidos | Acceder al formulario personal como administrador o representante | Sin entrada de menú y HTTP 403. |
| Solicitud nueva | Enviar con la hoja vacía o en borrador | Se bloquea la creación en pantalla y en la API. Se mantienen el seguimiento, las correcciones y las tareas del miembro CEISH. |
| Estudios | Completar datos básicos y una carrera en curso. Probar después un estudio finalizado | En curso basta indicar nivel, carrera, institución, ciudad y país. Al finalizar se requieren título, año y registro SENESCYT. |
| Vínculo | Vincular desde Usuarios y editar desde ambas cuentas | Se comparte la ficha existente. Si ambas existen, se utiliza la del investigador. Al desvincular se recupera el acceso independiente a cada ficha. |
| Concurrencia | Guardar dos cambios con la misma revisión o guardar tras cambiar el vínculo | La versión desactualizada devuelve HTTP 409 y se conserva el último guardado válido. |
| Administración | Filtrar en Usuarios y abrir una ficha | El listado incluye el estado. Solo el administrador consulta fichas ajenas mediante `GET /api/admin/users/:id/curriculum` y su ruta `/photo`. |

La prueba de integración descrita arriba también cubre la hoja de vida, las cuentas vinculadas, la foto privada y el bloqueo de nuevas solicitudes.
