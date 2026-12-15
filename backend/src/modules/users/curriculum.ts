import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { normalizeRole } from "../../common/auth/session.util";
import type { CurriculumDto } from "./curriculum.dto";

const personalSelect = {
  id: true,
  name: true,
  email: true,
  cedula: true,
  researcherProfile: { select: { affiliation: true } },
  committeeProfile: { select: { affiliation: true } },
  curriculum: { include: { education: { orderBy: { position: "asc" } } } },
} satisfies Prisma.UserSelect;

export const curriculumSelect = {
  ...personalSelect,
  role: { select: { name: true } },
  committeeIdentity: { select: { researcherUser: { select: personalSelect } } },
  researcherIdentity: { select: { committeeUser: { select: personalSelect } } },
} satisfies Prisma.UserSelect;
type Account = Prisma.UserGetPayload<{ select: typeof curriculumSelect }>;

type Fields = Pick<
  CurriculumDto,
  "cedula" | "phone" | "address" | "city" | "affiliation" | "education"
>;

export function missingCurriculumFields(cv: Fields) {
  const missing: string[] = [];
  if (!/^\d{10}$/.test(cv.cedula)) missing.push("cédula de 10 dígitos");
  if (
    !/^\+?[\d ()-]+$/.test(cv.phone) ||
    !/^\d{7,15}$/.test(cv.phone.replace(/\D/g, ""))
  )
    missing.push("teléfono de 7 a 15 dígitos");
  if (!cv.address.trim()) missing.push("dirección");
  if (!cv.city.trim()) missing.push("ciudad");
  if (!cv.affiliation.trim()) missing.push("institución");
  if (!cv.education.length) missing.push("al menos una formación académica");
  cv.education.forEach((entry, index) => {
    if (
      ![
        entry.level,
        entry.degree,
        entry.institution,
        entry.city,
        entry.country,
      ].every((value) => value.trim()) ||
      !["studying", "graduated"].includes(entry.studyStatus)
    )
      missing.push("datos de la formación " + (index + 1));
    if (
      entry.studyStatus === "graduated" &&
      (!entry.graduationYear ||
        entry.graduationYear < 1900 ||
        entry.graduationYear > new Date().getFullYear() ||
        !entry.senescyt.trim())
    )
      missing.push(
        "año de graduación y registro SENESCYT de la formación " + (index + 1),
      );
  });
  return missing;
}

// La vinculación es reversible. Se conserva la ficha original de cada cuenta.
// Ambas usan la del investigador, salvo si solo el miembro tenía una ficha.
export function curriculumContext(account: Account) {
  const role = normalizeRole(account.role.name);
  if (role !== "student" && role !== "evaluator") return null;
  const researcher =
    role === "student" ? account : account.committeeIdentity?.researcherUser;
  const committee =
    role === "evaluator" ? account : account.researcherIdentity?.committeeUser;
  const owner = researcher?.curriculum
    ? researcher
    : committee?.curriculum
      ? committee
      : (researcher ?? account);
  const cv = owner.curriculum;
  const registeredId = researcher?.cedula || committee?.cedula || "";
  const fields = {
    cedula: registeredId || cv?.cedula || "",
    phone: cv?.phone ?? "",
    address: cv?.address ?? "",
    city: cv?.city ?? "",
    affiliation:
      cv?.affiliation ??
      (researcher?.researcherProfile?.affiliation ||
        committee?.committeeProfile?.affiliation ||
        ""),
    education:
      cv?.education.map(
        ({
          level,
          degree,
          institution,
          city,
          country,
          studyStatus,
          graduationYear,
          senescyt,
        }) => ({
          level,
          degree,
          institution,
          city,
          country,
          studyStatus,
          graduationYear,
          senescyt,
        }),
      ) ?? [],
  };
  const status = !cv
    ? "empty"
    : cv.draft || missingCurriculumFields(fields).length
      ? "draft"
      : "complete";
  return {
    ownerId: owner.id,
    photoPath: cv?.photoPath,
    status,
    profile: {
      ...fields,
      status,
      name: owner.name,
      email: owner.email,
      cedulaLocked: !!registeredId,
      shared: !!(researcher && committee),
      hasPhoto: !!cv?.photoPath,
      updatedAt: cv?.updatedAt ?? null,
      revision: [researcher?.id, committee?.id, cv?.revision].join(":"),
    },
  };
}

export async function getCurriculum(tx: Prisma.TransactionClient, id: string) {
  const account = await tx.user.findUnique({
    where: { id },
    select: curriculumSelect,
  });
  if (!account) throw new NotFoundException("Cuenta no encontrada");
  const result = curriculumContext(account);
  if (!result)
    throw new ForbiddenException("Esta cuenta no tiene hoja de vida");
  return result;
}
