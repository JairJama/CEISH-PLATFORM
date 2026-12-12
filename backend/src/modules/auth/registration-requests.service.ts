import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import { provisionStudentAccount } from "./registration-provisioning";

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
            try {
              await provisionStudentAccount(tx, request);
            } catch (error) {
              if (
                error instanceof Error &&
                error.message === "EMAIL_ALREADY_REGISTERED"
              ) {
                throw new ConflictException(
                  "Ya existe una cuenta con el correo de esta solicitud",
                );
              }
              throw error;
            }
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
