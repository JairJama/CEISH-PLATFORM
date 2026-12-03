import { Prisma } from "@prisma/client";

// Account administrators take an exclusive lock. Assignment writers take a
// shared lock before checking eligibility and keep it until the write commits.
export async function lockAccounts(
  tx: Prisma.TransactionClient,
  ids: string[],
  mode: "share" | "update",
) {
  const uuids = Prisma.join(
    [...new Set(ids)].map((id) => Prisma.sql`CAST(${id} AS uuid)`),
  );
  const lock =
    mode === "share" ? Prisma.sql`FOR SHARE` : Prisma.sql`FOR NO KEY UPDATE`;
  await tx.$queryRaw`
    SELECT id FROM users WHERE id IN (${uuids}) ORDER BY id ${lock}
  `;
}

export async function lockRegistrationEmail(
  tx: Prisma.TransactionClient,
  email: string,
) {
  await tx.$queryRaw<Array<{ locked: string }>>`
    SELECT pg_advisory_xact_lock(73164, hashtext(${email}))::text AS locked
  `;
}
