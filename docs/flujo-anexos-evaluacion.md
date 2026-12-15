# Flujo de anexos durante la estratificación y la evaluación

> Propósito: reglas institucionales de anexos, correcciones y emisiones; leer antes de cambiar estratificación, calificación o generación documental.

## Fuente institucional verificada

Los documentos originales se revisaron desde el directorio institucional indicado en `AGENTS.md`. Su numeración y finalidad son:

| Anexo | Nombre del modelo institucional | Finalidad |
|---|---|---|
| 11 | Formato de Carta de Exención | Comunicar que la investigación queda exenta de evaluación. Solo aplica a investigación **sin riesgo**. |
| 12 | Check List de Evaluación de los proyectos de investigación | Registrar información general, resumen, investigadores y evaluación ética, metodológica y jurídica. |
| 13 | Formato para emisión de resoluciones | Resolución definitiva del caso: aprobación, no aprobación o anulación. |
| 23 | Declaración de conflicto de intereses de los miembros | Declarar si el estratificador tiene o no conflicto con la investigación. |
| 26 | Suspensión o revocatoria de aprobación | Suspender o revocar una investigación que ya tenía aprobación previa (aún no implementado). |
| 27 | Formato para Estratificación de Riesgos | Fijar la categoría de riesgo con sus indicadores. |

Regla funcional vigente para el documento que cierra un caso aprobado:

- **Sin riesgo** → Anexo 11 (carta de exención).
- **Riesgo mínimo** o **riesgo mayor al mínimo** → Anexo 13 (carta de aprobación definitiva).
- Cualquier anulación (por decisión del evaluador o por vencimiento del plazo) → Anexo 13 con la variante correspondiente.

## Revisión previa del Anexo 3

En la pregunta sobre autonomía del participante (`q66`) se adjunta un solo Anexo 3 en PDF o Word de hasta 15 MB cuando se selecciona consentimiento o asentimiento informado. Si hay varios instrumentos se combinan en el mismo archivo. «No aplica» es excluyente. El documento lo aporta el investigador y cada versión se conserva en `consent_versions`. Las investigaciones anteriores no se reclasifican.

- Administración crea cuentas de **representante de la comunidad** desde Usuarios → Crear miembro CEISH. En el panel de control se muestra su carga por separado.
- Al recibir el anexo, la investigación pasa a `awaiting-consent`. El servidor elige al representante activo con menos expedientes en esa etapa, excluye a los señalados en `q4` y sortea los empates. Sin candidatos, la solicitud espera hasta que se cree o reactive una cuenta elegible.
- El representante solo consulta los consentimientos que tiene a cargo. Para solicitar correcciones debe indicar observaciones. Solo el investigador principal puede reemplazar ese anexo. El caso conserva el mismo representante y cuenta para su carga mientras espera la corrección.
- La aprobación incorpora la versión aprobada al expediente y habilita la asignación de estratificación. Aprobar, corregir o cancelar una versión ya superada no puede reabrir el caso. Los casos cerrados dejan de contar para la carga.
- Sin Anexo 3, la investigación va directamente a la etapa 1.

## Etapa 1 · Estratificación

Cada investigación tiene **exactamente un estratificador**. El borrador del Anexo 11 se crea al registrar la investigación. Al iniciar la estratificación se asigna el miembro CEISH con menor carga activa (al azar entre empatados). Nunca se asigna a un miembro señalado en la pregunta 2 del cuestionario (`q4`), ni a uno que ya declaró conflicto en ese expediente.

1. El estratificador firma su Anexo 23. Con conflicto, el expediente pasa a otro miembro elegible —la misma fila de `stratification_assignments` cambia de `stratifier_id`— y el reemplazo firma su propio Anexo 23. Sin conflicto, se habilita el Anexo 27.
2. El Anexo 27 fija la categoría de riesgo. **Las tres categorías siguen el mismo flujo**: al emitirlo la investigación queda clasificada (`submissions.risk_level`) y pasa a la etapa de evaluación.

No hay segundo estratificador, ni rondas de Anexo 23, ni consenso sobre el Anexo 27. La evaluación se asigna por separado a un consultor externo. Una investigación ya clasificada puede corregir los indicadores de su Anexo 27, pero no cambiar de categoría.

## Etapa 2 · Evaluación

Una vez clasificada la investigación, administración asigna como evaluador a un miembro CEISH externo activo distinto del estratificador (`qualification_cases.qualifier_id`), sea cual sea la categoría de riesgo. Hasta entonces la investigación queda pendiente de asignación. Los casos existentes conservan su asignación. Ve el cuestionario, los archivos anexos y el historial completo; por ciclo se emite **un solo Anexo 12**, firmado por él.

### Reglas confirmadas para el Anexo 12

- La evaluación es un checklist basado en las secciones y criterios del modelo oficial.
- Un criterio marcado como «No cumple» exige su observación: se valida en cliente y en servidor.
- La información general sale del cuestionario del investigador y no se le vuelve a pedir al miembro: tipo de investigación (`q24`/`q25`/`q26`), carrera o instituto (`q11`), lugar a efectuarse (`q18`), entidad patrocinadora (`q33` cuando `q32` declara promotor), instituciones involucradas (`q19` + `q15`), institución responsable (`q13`), fechas de comienzo y culminación (`q8`/`q9`) y el resumen desde el objetivo general (`q23`). Financiamiento y título de 4to nivel quedan en «No aplica».
- «Otros investigadores y asesores» se llena con los nombres y cédulas de la pregunta 8 (`q10`).
- Cada decisión genera una instancia nueva del Anexo 12; nunca se sobrescribe la anterior.
- El historial conserva ciclo, revisión, decisión, evaluador que firmó, fecha y hora, datos del checklist y documento generado, y es visible para los evaluadores asignados y para administración.

### Ciclo de correcciones

1. El evaluador completa el checklist y emite un Anexo 12.
2. Con observaciones se abre un plazo de 30 días para que el investigador entregue correcciones.
3. Si llegan dentro del plazo, el caso vuelve a los evaluadores y una decisión nueva genera otro Anexo 12.
4. Al recalificar, el evaluador puede aprobar, pedir correcciones otra vez, o —excepción— emitir el Anexo 12 con observaciones y a la vez anular la investigación con el Anexo 13.
5. Si el plazo vence sin correcciones, el caso pasa a `expired` y se emite el Anexo 13 de investigación anulada. Para una nueva revisión el investigador debe presentar la investigación desde el inicio.

## Documentos emitidos

- **Aprobación sin riesgo**: Anexo 12 sin observaciones + Anexo 11 (se completa el borrador creado al registrar la investigación).
- **Aprobación con riesgo**: Anexo 12 sin observaciones + Anexo 13 de aprobación definitiva, con la categoría de riesgo evaluada. El borrador del Anexo 11 queda sin emitir porque la exención no aplica.
- **Anulación por el evaluador**: Anexo 12 con observaciones + Anexo 13 de anulación; el caso pasa a `cancelled`.
- **Vencimiento del plazo**: Anexo 13 de anulación por plazo vencido; el caso pasa a `expired`.
- Las emisiones anuladas (`status = 'voided'`) conservan su documento y siguen siendo descargables desde el historial.
- El Anexo 26 se reserva para suspender o revocar una investigación ya aprobada. Ese flujo todavía no está implementado.

## Acceso a los documentos

- Miembros CEISH: todos los anexos de los expedientes donde tienen (o tuvieron) asignación de estratificación o evaluación.
- Investigador principal: las resoluciones dirigidas a él (Anexos 11 y 13).
- Administración: todo.
