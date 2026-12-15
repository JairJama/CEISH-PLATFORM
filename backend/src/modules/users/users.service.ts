import { assignWaitingConsents } from "../../common/committee/representative-selection";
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
  CEISH_INTERNAL_ROLES,
  normalizeRole,
  type SessionUser,
} from "../../common/auth/session.util";
import { hashPassword } from "../../common/auth/session.util";
import { lockRegistrationEmail } from "../../common/auth/account-locks";
import { CreateCommitteeMemberDto } from "./create-committee-member.dto";
import { lockAccounts } from "../../common/auth/account-locks";
import { lockIdentityAssignments } from "../../common/committee/identity-conflict";
import { researchStage } from "../../common/research/stage";

const accountSelect = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  status: true,
  createdAt: true,
  role: { select: { name: true } },
  committeeProfile: {
    select: { membershipType: true, affiliation: true, expectedEndDate: true },
  },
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
    committee_profile: account.committeeProfile,
    researcher_type: account.researcherProfile?.researcherType,
    affiliation: account.researcherProfile?.affiliation,
  };
}

const researchSelect = {
  id: true,
  researchCode: true,
  title: true,
  classificationStatus: true,
  qualificationCase: { select: { status: true } },
} satisfies Prisma.SubmissionSelect;

type ResearchSummary = Prisma.SubmissionGetPayload<{
  select: typeof researchSelect;
}>;

/** Papel de la cuenta dentro de una investigación. */
type Participation =
  | "representative"
  | "principal"
  | "collaborator"
  | "stratifier"
  | "evaluator";

const managedSelect = {
  ...accountSelect,
  cedula: true,
  committeeIdentity: {
    select: {
      researcherUser: { select: { id: true, name: true, email: true } },
    },
  },
  researcherIdentity: {
    select: {
      committeeUser: { select: { id: true, name: true, email: true } },
    },
  },
  submissions: { select: researchSelect },
  collaboratingSubmissions: {
    select: { submission: { select: researchSelect } },
  },
  consentTasks: { select: researchSelect },
  stratificationTasks: { select: { submission: { select: researchSelect } } },
  qualificationTasks: { select: { submission: { select: researchSelect } } },
} satisfies Prisma.UserSelect;

type ManagedAccount = Prisma.UserGetPayload<{ select: typeof managedSelect }>;

function managedAccount(account: ManagedAccount) {
  // Un mismo miembro estratifica y evalúa: la evaluación prevalece sobre la estratificación.
  const linked = new Map<
    string,
    { research: ResearchSummary; role: Participation }
  >();
  const link = (research: ResearchSummary, role: Participation) => {
    if (!linked.has(research.id) || role === "evaluator")
      linked.set(research.id, { research, role });
  };
  account.consentTasks.forEach((research) => link(research, "representative"));
  account.submissions.forEach((research) => link(research, "principal"));
  account.collaboratingSubmissions.forEach(({ submission }) =>
    link(submission, "collaborator"),
  );
  account.stratificationTasks.forEach(({ submission }) =>
    link(submission, "stratifier"),
  );
  account.qualificationTasks.forEach(({ submission }) =>
    link(submission, "evaluator"),
  );

  return {
    ...publicUser(account),
    cedula: account.cedula,
    linked_account:
      account.committeeIdentity?.researcherUser ??
      account.researcherIdentity?.committeeUser ??
      null,
    is_active: account.isActive,
    status: account.status,
    research: [...linked.values()]
      .sort((a, b) =>
        b.research.researchCode.localeCompare(a.research.researchCode),
      )
      .map(({ research, role }) => ({
        id: research.id,
        research_code: research.researchCode,
        title: research.title,
        participation: role,
        stage: researchStage(
          research.classificationStatus,
          research.qualificationCase?.status,
        ),
      })),
  };
}

const closedQualificationStatuses = ["approved", "cancelled", "expired"];

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createCommitteeMember(dto: CreateCommitteeMemberDto) {
    const name = dto.name.trim();
    const affiliation = dto.affiliation.trim();
    const email = dto.email.trim().toLowerCase();
    if (name.length < 2 || !affiliation)
      throw new BadRequestException("Completa el nombre y la institución");
    if (dto.expectedEndDate && dto.membershipType !== "temporary")
      throw new BadRequestException(
        "La fecha solo corresponde a miembros temporales",
      );
    const expectedEndDate = dto.expectedEndDate
      ? new Date(`${dto.expectedEndDate}T00:00:00Z`)
      : null;
    if (
      expectedEndDate &&
      (Number.isNaN(expectedEndDate.getTime()) ||
        expectedEndDate.toISOString().slice(0, 10) !== dto.expectedEndDate)
    )
      throw new BadRequestException("Fecha inválida");
    const password = await hashPassword(dto.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.role === "representative") await lockIdentityAssignments(tx);
        await lockRegistrationEmail(tx, email);
        if (
          (await tx.user.findUnique({ where: { email } })) ||
          (await tx.registrationRequest.findUnique({ where: { email } }))
        ) {
          throw new ConflictException(
            "Ya existe una cuenta o una solicitud con este correo",
          );
        }
        const role = await tx.role.findFirst({
          where: {
            name: {
              in:
                dto.role === "representative"
                  ? ["representative"]
                  : CEISH_INTERNAL_ROLES,
            },
          },
          orderBy: { name: "asc" },
        });
        if (!role)
          throw new ConflictException(
            "No existe un rol de miembro CEISH configurado",
          );
        const account = await tx.user.create({
          data: {
            name,
            email,
            password,
            roleId: role.id,
            committeeProfile: {
              create: {
                affiliation,
                membershipType: dto.membershipType,
                expectedEndDate,
              },
            },
          },
          select: managedSelect,
        });
        if (dto.role === "representative") {
          await assignWaitingConsents(tx);
          return managedAccount(
            await tx.user.findUniqueOrThrow({
              where: { id: account.id },
              select: managedSelect,
            }),
          );
        }
        return managedAccount(account);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("Ya existe una cuenta con este correo");
      throw error;
    }
  }

  async linkAccounts(committeeId: string, researcherId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
      await lockAccounts(tx, [committeeId, researcherId], "update");
      const accounts = await tx.user.findMany({
        where: { id: { in: [committeeId, researcherId] } },
        include: { role: true },
      });
      const committee = accounts.find((account) => account.id === committeeId);
      const researcher = accounts.find(
        (account) => account.id === researcherId,
      );
      if (
        !committee ||
        !researcher ||
        normalizeRole(committee.role.name) !== "evaluator" ||
        normalizeRole(researcher.role.name) !== "student"
      )
        throw new BadRequestException(
          "Selecciona una cuenta CEISH y una cuenta de investigador",
        );
      const conflict = await tx.submission.findFirst({
        where: {
          AND: [
            {
              OR: [
                { studentId: researcherId },
                { collaborators: { some: { userId: researcherId } } },
              ],
            },
            {
              OR: [
                { stratification: { stratifierId: committeeId } },
                { qualificationCase: { qualifierId: committeeId } },
              ],
            },
            { classificationStatus: { not: "cancelled" } },
            {
              OR: [
                { qualificationCase: null },
                {
                  qualificationCase: {
                    status: { notIn: ["approved", "cancelled", "expired"] },
                  },
                },
              ],
            },
          ],
        },
        select: { researchCode: true },
      });
      if (conflict)
        throw new ConflictException(
          `Reasigna el caso ${conflict.researchCode} antes de vincular las cuentas`,
        );
      const existing = await tx.accountIdentityLink.findFirst({
        where: {
          OR: [
            { committeeUserId: committeeId },
            { researcherUserId: researcherId },
          ],
        },
      });
      if (existing)
        throw new ConflictException("Una de las cuentas ya está vinculada");
      await tx.accountIdentityLink.create({
        data: { committeeUserId: committeeId, researcherUserId: researcherId },
      });
      return { message: "Cuentas vinculadas" };
    });
  }

  async unlinkAccounts(committeeId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
      const result = await tx.accountIdentityLink.deleteMany({
        where: { committeeUserId: committeeId },
      });
      if (!result.count) throw new NotFoundException("Vínculo no encontrado");
      return { message: "Vínculo eliminado" };
    });
  }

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
      select: managedSelect,
      orderBy: [{ name: "asc" }, { email: "asc" }],
    });
    return accounts.map(managedAccount);
  }

  /** Desactiva o reactiva el acceso de una cuenta; sus investigaciones y documentos se conservan. */
  async setAccountActive(id: string, active: boolean, admin: SessionUser) {
    return this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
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
        select: { id: true, isActive: true, role: true },
      });
      if (!account) throw new NotFoundException("Usuario no encontrado");
      if (account.isActive === active) {
        throw new ConflictException(
          active ? "La cuenta ya está activa" : "La cuenta ya está desactivada",
        );
      }
      if (!active && account.id === admin.id) {
        throw new ForbiddenException("No puedes desactivar tu propia cuenta");
      }
      if (!active && normalizeRole(account.role.name) === "evaluator") {
        await this.requireNoPendingEvaluatorWork(tx, id);
      }

      const representative = account.role.name === "representative";
      if (
        !active &&
        representative &&
        (await tx.submission.count({
          where: {
            representativeId: id,
            classificationStatus: "awaiting-consent",
          },
        }))
      ) {
        throw new ConflictException(
          "El representante todavía tiene anexos pendientes de revisión o corrección.",
        );
      }
      await tx.user.update({
        where: { id },
        data: {
          isActive: active,
          // Reactivar también recupera cuentas dadas de baja con la versión anterior.
          status: active ? "active" : undefined,
          authSessionVersion: { increment: 1 },
        },
      });
      if (active && representative) await assignWaitingConsents(tx);
      return managedAccount(
        await tx.user.findUniqueOrThrow({
          where: { id },
          select: managedSelect,
        }),
      );
    });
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
