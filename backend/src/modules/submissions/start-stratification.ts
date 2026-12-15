import type { Prisma } from "@prisma/client";
import type { QuestionnaireAnswers } from "../../common/questionnaire/conflicts";
import { pickCeishMember } from "../../common/committee/member-selection";

export async function startStratification(
  tx: Prisma.TransactionClient,
  submissionId: string,
  questionnaire: QuestionnaireAnswers,
) {
  // Asignar el miembro CEISH con menor carga activa, descartando a los
  // señalados en la pregunta 2 del cuestionario.
  const stratifierId = await pickCeishMember(tx, {
    questionnaire,
    submissionId,
  });
  if (stratifierId) {
    await tx.stratificationAssignment.create({
      data: { submissionId, stratifierId },
    });
    await tx.submission.update({
      where: { id: submissionId },
      data: { classificationStatus: "awaiting-first" },
    });
  }
}
