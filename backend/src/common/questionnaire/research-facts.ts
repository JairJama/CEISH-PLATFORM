// Datos del expediente que ya respondió el investigador en el cuestionario y
// que los anexos 12 y 27 reutilizan: nunca se vuelven a pedir al miembro CEISH.

const RESEARCH_TYPE_LABELS: Record<string, string> = {
  general: "General",
  scientific: "Científica",
  clinical: "Clínica",
  social: "Social",
};

const OTHER_ANSWER_SUFFIX = "_other";
const OTHER_OPTION = "Otras";

export const NOT_APPLICABLE = "No aplica";

function answerItems(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return [];
}

/**
 * Texto plano de una respuesta. Las preguntas con "Otras" guardan el detalle en
 * `<id>_other`; aquí se sustituye la opción por ese detalle, igual que hace el
 * cuestionario en el cliente.
 */
export function questionnaireText(
  questionnaire: Record<string, unknown>,
  id: string,
  fallback = "",
): string {
  const items = answerItems(questionnaire[id])
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) return fallback;

  const detail = questionnaire[`${id}${OTHER_ANSWER_SUFFIX}`];
  const otherDetail = typeof detail === "string" ? detail.trim() : "";
  const resolved = items.map((item) =>
    item === OTHER_OPTION && otherDetail ? otherDetail : item,
  );
  return resolved.join(", ") || fallback;
}

function joinTexts(values: string[], fallback: string): string {
  const unique = Array.from(new Set(values.filter(Boolean)));
  return unique.length > 0 ? unique.join("; ") : fallback;
}

// Pregunta 24 (q24): PRIMARIA/SECUNDARIA. Según cuál se eligió, el cuestionario
// despliega la 26 (tipo de investigación primaria) o la 25 (secundaria).
// Esa es la clasificación real; el research_type de la submission ("general")
// solo queda como respaldo si el cuestionario no tiene esta información.
export function deriveResearchType(
  questionnaire: Record<string, unknown>,
  submissionResearchType: string,
): string {
  const q24 = questionnaireText(questionnaire, "q24").toUpperCase();
  if (q24.startsWith("PRIMARIA")) {
    const q26 = questionnaireText(questionnaire, "q26");
    if (q26) return q26;
  } else if (q24.startsWith("SECUNDARIA")) {
    const q25 = questionnaireText(questionnaire, "q25");
    if (q25) return q25;
  }
  return RESEARCH_TYPE_LABELS[submissionResearchType] ?? submissionResearchType;
}

export interface ResearchFacts {
  /** Tipo de investigación derivado de las preguntas 22/23/24. */
  researchType: string;
  /** Carrera o instituto al que pertenece el investigador principal (q11). */
  careerOrInstitute: string;
  /** Lugar a efectuarse (q18). */
  location: string;
  /** Entidad patrocinadora (q33 cuando la q32 declara promotor). */
  sponsor: string;
  /** Instituciones y centros involucrados (q19 + instituciones anexas q15). */
  involvedInstitutions: string;
  /** Institución responsable: institución participante principal (q13). */
  responsibleInstitutions: string;
  /** Financiamiento: por ahora siempre "No aplica" en los anexos emitidos. */
  funding: string;
  /** Fecha de comienzo (q8). */
  startDate: string;
  /** Fecha propuesta de culminación (q9). */
  endDate: string;
  /** Objetivo general (q23), usado como resumen del proyecto. */
  generalObjective: string;
}

export function researchFacts(
  questionnaire: Record<string, unknown>,
  submissionResearchType: string,
  affiliationFallback = "",
): ResearchFacts {
  const hasSponsor =
    questionnaireText(questionnaire, "q32").toUpperCase() === "SÍ";

  return {
    researchType: deriveResearchType(questionnaire, submissionResearchType),
    careerOrInstitute: questionnaireText(
      questionnaire,
      "q11",
      affiliationFallback || "No registrada",
    ),
    location: questionnaireText(questionnaire, "q18", "No registrado"),
    sponsor: hasSponsor
      ? questionnaireText(questionnaire, "q33", NOT_APPLICABLE)
      : NOT_APPLICABLE,
    involvedInstitutions: joinTexts(
      [
        questionnaireText(questionnaire, "q19"),
        questionnaireText(questionnaire, "q15"),
      ],
      affiliationFallback || "No registradas",
    ),
    responsibleInstitutions: questionnaireText(
      questionnaire,
      "q13",
      affiliationFallback || "No registradas",
    ),
    funding: NOT_APPLICABLE,
    startDate: questionnaireText(questionnaire, "q8", "No registrada"),
    endDate: questionnaireText(questionnaire, "q9", "No registrada"),
    generalObjective: questionnaireText(questionnaire, "q23"),
  };
}
