import {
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
import { lockAccounts } from "../../common/auth/account-locks";
import { researchStage } from "../../common/research/stage";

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
type Participation = "principal" | "collaborator" | "stratifier" | "evaluator";

const managedSelect = {
  ...accountSelect,
  submissions: { select: researchSelect },
  collaboratingSubmissions: {
    select: { submission: { select: researchSelect } },
  },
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

      return managedAccount(
        await tx.user.update({
          where: { id },
          data: {
            isActive: active,
            // Reactivar también recupera cuentas dadas de baja con la versión anterior.
            status: active ? "active" : undefined,
            authSessionVersion: { increment: 1 },
          },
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
