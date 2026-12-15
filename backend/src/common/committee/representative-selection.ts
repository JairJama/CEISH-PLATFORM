import { randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import {
  isConflictedMember,
  questionnaireConflictMembers,
  type QuestionnaireAnswers,
} from "../questionnaire/conflicts";

// El llamador mantiene lockIdentityAssignments durante la selección y la escritura.
// También atiende la cola cuando se crea o reactiva una cuenta.
export async function assignWaitingConsents(tx: Prisma.TransactionClient) {
  const waiting = await tx.submission.findMany({
    where: { classificationStatus: "awaiting-consent", representativeId: null },
    orderBy: { submittedAt: "asc" },
    select: { id: true, questionnaire: true },
  });
  if (!waiting.length) return;
  const members = await tx.user.findMany({
    where: { role: { name: "representative" }, isActive: true },
    select: {
      id: true,
      name: true,
      _count: {
        select: {
          consentTasks: { where: { classificationStatus: "awaiting-consent" } },
        },
      },
    },
  });
  const loads = members.map((m) => ({
    id: m.id,
    name: m.name,
    count: m._count.consentTasks,
  }));
  for (const item of waiting) {
    const conflicts = questionnaireConflictMembers(
      item.questionnaire as QuestionnaireAnswers,
    );
    const eligible = loads.filter(
      (m) => !isConflictedMember(m.name, conflicts),
    );
    if (!eligible.length) continue;
    const min = Math.min(...eligible.map((m) => m.count));
    const tied = eligible.filter((m) => m.count === min);
    const chosen = tied[randomInt(tied.length)];
    await tx.submission.update({
      where: { id: item.id },
      data: { representativeId: chosen.id },
    });
    chosen.count++;
  }
}
