import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { CEISH_INTERNAL_ROLES } from "../auth/session.util";
import { lockAccounts } from "../auth/account-locks";
import {
  isConflictedMember,
  questionnaireConflictMembers,
  type QuestionnaireAnswers,
} from "../questionnaire/conflicts";

export interface PickCeishMemberOptions {
  /** Respuestas del investigador: la pregunta 2 (q4) excluye miembros. */
  questionnaire: QuestionnaireAnswers;
  /** Miembros que ya participan del expediente o que acaban de salir de él. */
  excludeIds?: string[];
  /**
   * Cuando se indica, también se excluye a cualquier miembro que haya firmado
   * un Anexo 23 declarando conflicto sobre esta investigación.
   */
  submissionId?: string;
}

/**
 * Elige al miembro CEISH con menor carga activa de estratificación, al azar
 * entre los empatados. Devuelve `null` cuando no queda ninguno elegible.
 *
 * Reglas aplicadas en servidor (no se pueden saltar desde el cliente):
 * - cuenta activa y rol interno del comité;
 * - no haber sido señalado en la pregunta 2 del cuestionario (conflicto declarado
 *   por el investigador);
 * - no haber declarado conflicto previamente en esta investigación;
 * - no estar ya asignado al expediente (`excludeIds`).
 */
export async function pickCeishMember(
  tx: Prisma.TransactionClient,
  { questionnaire, excludeIds = [], submissionId }: PickCeishMemberOptions,
): Promise<string | null> {
  const excluded = new Set(excludeIds);

  if (submissionId) {
    const identityLinks = await tx.accountIdentityLink.findMany({
      where: {
        researcherUser: {
          OR: [
            { submissions: { some: { id: submissionId } } },
            { collaboratingSubmissions: { some: { submissionId } } },
          ],
        },
      },
      select: { committeeUserId: true },
    });
    identityLinks.forEach((link) => excluded.add(link.committeeUserId));
    const declarations = await tx.researchAnnex.findMany({
      where: { submissionId, annexNumber: 23, status: "completed" },
      select: { completedBy: true, data: true },
    });
    for (const declaration of declarations) {
      const data = (declaration.data as Record<string, unknown>) ?? {};
      if (data.hasConflict === true && declaration.completedBy) {
        excluded.add(declaration.completedBy);
      }
    }
  }

  const declaredConflicts = questionnaireConflictMembers(questionnaire);
  const members = await tx.user.findMany({
    where: { isActive: true, role: { name: { in: CEISH_INTERNAL_ROLES } } },
    select: {
      id: true,
      name: true,
      stratificationTasks: {
        select: { submission: { select: { classificationStatus: true } } },
      },
    },
  });

  const loads = members
    .filter(
      (member) =>
        !excluded.has(member.id) &&
        !isConflictedMember(member.name, declaredConflicts),
    )
    .map((member) => ({
      id: member.id,
      activeCount: member.stratificationTasks.filter(
        (task) =>
          !["classified", "cancelled"].includes(
            task.submission.classificationStatus,
          ),
      ).length,
    }));

  while (loads.length > 0) {
    const minLoad = Math.min(...loads.map((load) => load.activeCount));
    const candidates = loads.filter((load) => load.activeCount === minLoad);
    const selected = candidates[randomInt(candidates.length)];

    // Lock compartido: la cuenta no puede desactivarse entre la verificación y
    // el commit de la asignación.
    await lockAccounts(tx, [selected.id], "share");
    const member = await tx.user.findUnique({
      where: {
        id: selected.id,
        isActive: true,
        role: { name: { in: CEISH_INTERNAL_ROLES } },
      },
      select: { id: true, name: true },
    });
    if (!member || isConflictedMember(member.name, declaredConflicts)) {
      loads.splice(loads.indexOf(selected), 1);
      continue;
    }
    return member.id;
  }

  return null;
}
