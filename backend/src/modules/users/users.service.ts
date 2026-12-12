import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  normalizeRole,
  type SessionUser,
} from "../../common/auth/session.util";
import {
  lockAccounts,
  lockRegistrationEmail,
} from "../../common/auth/account-locks";
import type { UpdateUserDto } from "./update-user.dto";

const accountSelect = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  status: true,
  createdAt: true,
  role: { select: { name: true } },
  researcherProfile: { select: { researcherType: true, affiliation: true } },
} satisfies Prisma.UserSelect;

type Account = Prisma.UserGetPayload<{ select: typeof accountSelect }>;

function publicUser(account: Account) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: normalizeRole(account.role.name) ?? account.role.name,
    created_at: account.createdAt,
    researcher_type: account.researcherProfile?.researcherType,
    affiliation: account.researcherProfile?.affiliation,
  };
}

function managedAccount(account: Account) {
  return {
    ...publicUser(account),
    is_active: account.isActive,
    status: account.status,
  };
}

const closedQualificationStatuses = ["approved", "cancelled", "expired"];

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers(roleName?: string) {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: roleName ? { name: roleName } : undefined,
      },
      select: accountSelect,
      orderBy: { name: "asc" },
    });

    return users.map(publicUser);
  }

  async listAssignedStudents(evaluatorId: string) {
    const assignments = await this.prisma.assignment.findMany({
      where: { teacherId: evaluatorId, student: { role: { name: "student" } } },
      select: { student: { select: accountSelect } },
    });

    return assignments.map((assignment) => publicUser(assignment.student));
  }

  async getUserById(id: string) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      select: accountSelect,
    });
    if (!u) throw new NotFoundException("Usuario no encontrado");
    return publicUser(u);
  }

  async listAccounts() {
    const accounts = await this.prisma.user.findMany({
      select: accountSelect,
      orderBy: [{ name: "asc" }, { email: "asc" }],
    });
    return accounts.map(managedAccount);
  }

  async updateAccount(id: string, changes: UpdateUserDto, admin: SessionUser) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockAccounts(tx, [admin.id, id], "update");
        const actor = await tx.user.findUnique({
          where: { id: admin.id },
          select: { isActive: true, authSessionVersion: true, role: true },
        });
        if (
          !actor?.isActive ||
          actor.authSessionVersion !== admin.sessionVersion ||
          normalizeRole(actor.role.name) !== "admin"
        ) {
          throw new UnauthorizedException("La sesión ya no es válida");
        }

        const account = await tx.user.findUnique({
          where: { id },
          select: accountSelect,
        });
        if (!account) throw new NotFoundException("Usuario no encontrado");

        const currentRole = normalizeRole(account.role.name);
        const role = changes.role ?? currentRole;
        const roleChanged = role !== currentRole;
        const isActive = changes.isActive ?? account.isActive;
        const deactivating = account.isActive && !isActive;
        if (account.id === admin.id && (roleChanged || deactivating)) {
          throw new ForbiddenException(
            "No puedes cambiar tu propio rol ni darte de baja",
          );
        }
        if (currentRole === "evaluator" && (roleChanged || deactivating)) {
          await this.requireNoPendingEvaluatorWork(tx, id);
        }
        if (currentRole === "student" && roleChanged) {
          const activeResearch = await tx.submission.findFirst({
            where: {
              studentId: id,
              classificationStatus: { not: "cancelled" },
              OR: [
                { qualificationCase: null, status: { not: "reviewed" } },
                {
                  qualificationCase: {
                    status: { notIn: closedQualificationStatuses },
                  },
                },
              ],
            },
            select: { id: true },
          });
          if (activeResearch) {
            throw new ConflictException(
              "El investigador tiene investigaciones abiertas. Cierra los casos antes de cambiar su rol.",
            );
          }
        }

        const email = changes.email?.toLowerCase() ?? account.email;
        if (email !== account.email) {
          await lockRegistrationEmail(tx, email);
          const pendingRequest = await tx.registrationRequest.findUnique({
            where: { email },
            select: { status: true },
          });
          if (pendingRequest?.status === "pending") {
            throw new ConflictException(
              "El correo ya tiene una solicitud de registro pendiente",
            );
          }
        }

        const data: Prisma.UserUpdateInput = {
          name: changes.name,
          email: changes.email === undefined ? undefined : email,
          isActive: changes.isActive,
          status:
            changes.isActive === undefined
              ? undefined
              : changes.isActive
                ? "active"
                : "deleted",
          authSessionVersion:
            roleChanged ||
            isActive !== account.isActive ||
            email !== account.email
              ? { increment: 1 }
              : undefined,
        };
        if (roleChanged && role) {
          const nextRole = await tx.role.upsert({
            where: { name: role },
            create: { name: role },
            update: { name: role },
            select: { id: true },
          });
          data.role = { connect: { id: nextRole.id } };
        }
        if (
          changes.researcherType !== undefined ||
          changes.affiliation !== undefined ||
          (roleChanged && role === "student")
        ) {
          if (role !== "student") {
            throw new BadRequestException(
              "El tipo y la afiliación solo se aplican a investigadores",
            );
          }
          const researcherType =
            changes.researcherType ??
            account.researcherProfile?.researcherType ??
            "internal";
          const affiliation =
            researcherType === "external"
              ? (changes.affiliation ??
                account.researcherProfile?.affiliation ??
                "")
              : "";
          if (researcherType === "external" && !affiliation.trim()) {
            throw new BadRequestException(
              "Ingresa la afiliación del investigador externo",
            );
          }
          const profile = { researcherType, affiliation };
          data.researcherProfile = {
            upsert: { create: profile, update: profile },
          };
        }

        return managedAccount(
          await tx.user.update({ where: { id }, data, select: accountSelect }),
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException("El correo ya pertenece a otra cuenta");
      }
      throw error;
    }
  }

  private async requireNoPendingEvaluatorWork(
    tx: Prisma.TransactionClient,
    id: string,
  ) {
    const stratification = await tx.stratificationAssignment.findFirst({
      where: {
        stratifierId: id,
        OR: [
          {
            decidedAt: null,
            submission: { classificationStatus: "awaiting-first" },
          },
          {
            submission: {
              classificationStatus: "classified",
              qualificationCase: null,
            },
          },
        ],
      },
      select: { id: true },
    });
    const qualification = await tx.qualificationCase.findFirst({
      where: {
        qualifierId: id,
        status: { notIn: closedQualificationStatuses },
      },
      select: { id: true },
    });
    if (stratification || qualification) {
      throw new ConflictException(
        "El miembro CEISH tiene casos pendientes. Reasígnalos desde Investigaciones antes de continuar.",
      );
    }
  }
}
