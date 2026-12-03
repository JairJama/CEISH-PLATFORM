import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";

type RegistrationRequestRecord = {
  id: string;
  name: string;
  email: string;
  cedula: string | null;
  researcherType: string;
  affiliation: string;
  status: string;
  createdAt: Date;
  reviewedAt: Date | null;
};

const STATUS_SORT_PRIORITY: Record<string, number> = {
  pending: 0,
  rejected: 1,
  approved: 2,
};

function mapRegistrationRequest(request: RegistrationRequestRecord) {
  return {
    id: request.id,
    name: request.name,
    email: request.email,
    cedula: request.cedula,
    researcher_type: request.researcherType,
    affiliation: request.affiliation,
    status: request.status,
    created_at: request.createdAt,
    reviewed_at: request.reviewedAt,
  };
}

@Injectable()
export class RegistrationRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async listRequests() {
    const requests = await this.prisma.registrationRequest.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        cedula: true,
        researcherType: true,
        affiliation: true,
        status: true,
        createdAt: true,
        reviewedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    const sorted = requests.sort(
      (a, b) =>
        (STATUS_SORT_PRIORITY[a.status] ?? 99) -
        (STATUS_SORT_PRIORITY[b.status] ?? 99),
    );
    return sorted.map(mapRegistrationRequest);
  }

  async reviewRequest(
    id: string,
    decision: "approved" | "rejected",
    adminId: string,
  ) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const request = await tx.registrationRequest.findUnique({
            where: { id },
          });

          if (!request || request.status !== "pending") {
            throw new ConflictException(
              "La solicitud ya fue procesada o no existe",
            );
          }

          if (decision === "approved") {
            // Obtenemos el rol 'student'
            let studentRole = await tx.role.findUnique({
              where: { name: "student" },
            });
            if (!studentRole) {
              studentRole = await tx.role.create({ data: { name: "student" } });
            }

            // A request can never grant access to an already-existing account.
            const existingUser = await tx.user.findUnique({
              where: { email: request.email },
            });
            if (existingUser) {
              throw new ConflictException(
                "Ya existe una cuenta con el correo de esta solicitud",
              );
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

            // Si otro investigador ya lo había listado por cédula en la pregunta 8
            // del cuestionario, vincula ahora esas investigaciones pendientes.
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

          const reviewed = await tx.registrationRequest.update({
            where: { id },
            data: {
              status: decision,
              reviewedAt: new Date(),
              reviewedBy: adminId,
            },
            select: {
              id: true,
              name: true,
              email: true,
              cedula: true,
              researcherType: true,
              affiliation: true,
              status: true,
              createdAt: true,
              reviewedAt: true,
            },
          });
          return mapRegistrationRequest(reviewed);
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error.code === "P2002" || error.code === "P2034")
      ) {
        throw new ConflictException(
          "La solicitud fue procesada por otra operación o ya existe una cuenta",
        );
      }
      throw error;
    }
  }
}
