import { Prisma } from "@prisma/client";

/** Serializa los vínculos de identidad y las asignaciones de expedientes. */
export async function lockIdentityAssignments(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(73166)`;
}

export async function hasIdentityConflict(
  tx: Prisma.TransactionClient,
  submissionId: string,
  committeeUserId: string,
) {
  const link = await tx.accountIdentityLink.findUnique({
    where: { committeeUserId },
  });
  if (!link) return false;
  return !!(await tx.submission.findFirst({
    where: {
      id: submissionId,
      OR: [
        { studentId: link.researcherUserId },
        { collaborators: { some: { userId: link.researcherUserId } } },
      ],
    },
    select: { id: true },
  }));
}
