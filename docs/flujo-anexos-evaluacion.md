# Flujo de anexos durante la estratificación y la evaluación

> Propósito: reglas institucionales de anexos, correcciones y emisiones; leer antes de cambiar estratificación, calificación o generación documental.

## Fuente institucional verificada

Los documentos originales se revisaron desde el directorio institucional indicado en `AGENTS.md`. Su numeración y finalidad son:

| Anexo | Nombre del modelo institucional | Finalidad |
|---|---|---|
| 11 | Formato de Carta de Exención | Comunicar que la investigación queda exenta de evaluación. Solo aplica a investigación **sin riesgo**. |
| 12 | Check List de Evaluación de los proyectos de investigación | Registrar información general, resumen, investigadores y evaluación ética, metodológica y jurídica. |
| 13 | Formato para emisión de resoluciones | Resolución definitiva del caso: aprobación, no aprobación o anulación. |
| 23 | Declaración de conflicto de intereses de los miembros | Declarar si el miembro tiene o no conflicto con la investigación. |
| 26 | Suspensión o revocatoria de aprobación | Suspender o revocar una investigación que ya tenía aprobación previa (aún no implementado). |
| 27 | Formato para Estratificación de Riesgos | Fijar la categoría de riesgo con sus indicadores. |

Regla funcional vigente para el documento que cierra un caso aprobado:

- **Sin riesgo** → Anexo 11 (carta de exención).
- **Riesgo mínimo** o **riesgo mayor al mínimo** → Anexo 13 (carta de aprobación definitiva).
- Cualquier anulación (por decisión del evaluador o por vencimiento del plazo) → Anexo 13 con la variante correspondiente.

## Etapa 1 · Estratificación

Al registrar la investigación se asigna un primer miembro CEISH (menor carga activa, al azar entre empatados) y se crea el borrador del Anexo 11. Nunca se asigna a un miembro señalado en la pregunta 2 del cuestionario (`q4`), ni a uno que ya declaró conflicto en ese expediente.

1. El estratificador firma su Anexo 23. Con conflicto, el expediente pasa a otro miembro elegible; sin conflicto, se habilita el Anexo 27.
2. El Anexo 27 fija la categoría de riesgo.

### Sin riesgo

Queda un solo estratificador, que continúa como evaluador único del caso. El expediente pasa directamente a la etapa de evaluación.

### Riesgo mínimo y riesgo mayor al mínimo

Las dos categorías siguen exactamente el mismo flujo:

1. Al emitirse el Anexo 27 con una de esas categorías se agrega **un segundo estratificador** elegido al azar con las mismas exclusiones.
2. Se abre una **ronda de declaración** (`stratification_assignments.conflict_round`): los dos miembros firman un Anexo 23 nuevo, uno por cada uno. Quien firma primero ve que el otro todavía está declarando.
3. Si alguno declara conflicto, su Anexo 23 se emite igual, entra otro miembro elegible y la ronda se incrementa: los dos vuelven a firmar. El ciclo se repite hasta que los dos declaren que no tienen conflicto.
   - Si el reemplazado es el estratificador **original**, su Anexo 27 se anula (`status = 'voided'`, con `supersededReason`), el miembro agregado se retira (`status = 'withdrawn'`) y el reemplazo estratifica desde cero.
4. Con los dos sin conflicto, el miembro agregado revisa la categoría del Anexo 27 original y declara acuerdo o desacuerdo:
   - **De acuerdo**: se conserva el Anexo 27 original, la investigación queda clasificada y pasa a evaluación con los dos miembros como evaluadores.
   - **En desacuerdo**: el Anexo 27 se anula conservando su documento y el estratificador original emite uno nuevo. El ciclo se repite, tanto si la nueva categoría es sin riesgo como si vuelve a ser con riesgo.
5. Si la re-estratificación resulta **sin riesgo**, la asignación del segundo miembro se retira y queda un solo evaluador.

La categoría solo se escribe en `submissions.risk_level` cuando hay consenso; antes vive en `stratification_assignments.risk_level` y en el Anexo 27. Una investigación ya clasificada puede corregir los indicadores de su Anexo 27, pero no cambiar de categoría.

## Etapa 2 · Evaluación

Los evaluadores son los mismos estratificadores: uno sin riesgo, dos con riesgo (`qualification_cases.qualifier_id` y `second_qualifier_id`). Los dos ven el cuestionario, los archivos anexos y el historial completo, y **los dos pueden registrar la decisión**; por ciclo se emite **un solo Anexo 12**, firmado por quien la registró.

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
- Las emisiones anuladas (`status = 'voided'`), como un Anexo 27 reemplazado, conservan su documento y siguen siendo descargables desde el historial.
- El Anexo 26 se reserva para suspender o revocar una investigación ya aprobada. Ese flujo todavía no está implementado.

## Acceso a los documentos

- Miembros CEISH: todos los anexos de los expedientes donde tienen (o tuvieron) asignación de estratificación o evaluación.
- Investigador principal: las resoluciones dirigidas a él (Anexos 11 y 13).
- Administración: todo.
