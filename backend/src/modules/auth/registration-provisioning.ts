import type { Prisma } from "@prisma/client";

type RegistrationToProvision = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  cedula: string | null;
  researcherType: string;
  affiliation: string;
};

/**
 * Crea la cuenta de investigador (rol student) a partir de una solicitud de registro:
 * usuario, perfil, vínculo con investigaciones donde ya figuraba por cédula y correo de
 * aprobación pendiente. Debe ejecutarse dentro de la transacción que cambia el estado
 * de la solicitud a `approved`.
 */
export async function provisionStudentAccount(
  tx: Prisma.TransactionClient,
  request: RegistrationToProvision,
) {
  let studentRole = await tx.role.findUnique({ where: { name: "student" } });
  if (!studentRole) {
    studentRole = await tx.role.create({ data: { name: "student" } });
  }

  // Una solicitud nunca puede conceder acceso a una cuenta ya existente.
  const existingUser = await tx.user.findUnique({
    where: { email: request.email },
  });
  if (existingUser) {
    throw new Error("EMAIL_ALREADY_REGISTERED");
  }

  const user = await tx.user.create({
    data: {
      name: request.name,
      email: request.email,
      password: request.passwordHash,
      cedula: request.cedula,
      roleId: studentRole.id,
    },
  });

  await tx.researcherProfile.create({
    data: {
      userId: user.id,
      researcherType: request.researcherType,
      affiliation: request.affiliation,
    },
  });

  // Si otro investigador ya lo había listado por cédula en la pregunta 8 del
  // cuestionario, vincula ahora esas investigaciones pendientes.
  if (request.cedula) {
    await tx.submissionCollaborator.updateMany({
      where: { cedula: request.cedula, userId: null },
      data: { userId: user.id, linkedAt: new Date() },
    });
  }

  await tx.registrationApprovalEmail.create({
    data: { registrationRequestId: request.id },
  });
}
