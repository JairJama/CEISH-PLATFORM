/** Etapa del trámite que la UI de administración muestra para una investigación. */
export type ResearchStage =
  | "consent"
  | "unassigned"
  | "stratification"
  | "evaluation"
  | "approved"
  | "cancelled"
  | "expired";

export function researchStage(
  classificationStatus: string,
  qualificationStatus: string | null | undefined,
): ResearchStage {
  if (
    classificationStatus === "cancelled" ||
    qualificationStatus === "cancelled"
  )
    return "cancelled";
  if (qualificationStatus === "expired") return "expired";
  if (qualificationStatus === "approved") return "approved";
  if (classificationStatus === "awaiting-consent") return "consent";
  if (classificationStatus === "awaiting-assignment") return "unassigned";
  if (classificationStatus === "awaiting-first") return "stratification";
  return "evaluation";
}
