import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import { CEISH_INTERNAL_ROLES } from "../../common/auth/session.util";
import { lockAccounts } from "../../common/auth/account-locks";
import {
  isConflictedMember,
  questionnaireConflictMembers,
  type QuestionnaireAnswers,
} from "../../common/questionnaire/conflicts";

export interface CommitteeResearch {
  id: string;
  researchCode: string;
  title: string;
  researcherId: string;
  researcherName: string;
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getCommitteeDistribution() {
    const [members, submissions] = await this.prisma.$transaction(
      [
        this.prisma.user.findMany({
          where: {
            isActive: true,
            role: { name: { in: CEISH_INTERNAL_ROLES } },
          },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
        }),
        this.prisma.submission.findMany({
          where: {
            classificationStatus: { not: "cancelled" },
            OR: [
              { qualificationCase: null, status: { not: "reviewed" } },
              {
                qualificationCase: {
                  status: { notIn: ["approved", "cancelled", "expired"] },
                },
              },
            ],
          },
          select: {
            id: true,
            researchCode: true,
            title: true,
            classificationStatus: true,
            riskLevel: true,
            student: {
              select: {
                id: true,
                name: true,
                studentAssignments: { select: { teacherId: true } },
              },
            },
            stratifications: {
              where: { decidedAt: null, status: "active" },
              select: { stratifierId: true },
            },
            qualificationCase: {
              select: { qualifierId: true, secondQualifierId: true },
            },
          },
          orderBy: { submittedAt: "desc" },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );

    const rows = members.map((member) => ({
      ...member,
      stratification: [] as CommitteeResearch[],
      evaluation: [] as CommitteeResearch[],
    }));
    const membersById = new Map(rows.map((member) => [member.id, member]));
    let evaluating = 0;

    for (const submission of submissions) {
      const research = {
        id: submission.id,
        researchCode: submission.researchCode,
        title: submission.title,
        researcherId: submission.student.id,
        researcherName: submission.student.name,
      };

      if (submission.classificationStatus === "classified") {
        evaluating++;
        if (submission.qualificationCase) {
          membersById
            .get(submission.qualificationCase.qualifierId)
            ?.evaluation.push(research);
          const second = submission.qualificationCase.secondQualifierId;
          if (second) membersById.get(second)?.evaluation.push(research);
        } else if (submission.riskLevel !== "no-risk") {
          // Revisión por etapas: sus permisos siguen la asignación general del investigador.
          for (const { teacherId } of submission.student.studentAssignments) {
            membersById.get(teacherId)?.evaluation.push(research);
          }
        }
      } else if (submission.classificationStatus !== "awaiting-assignment") {
        for (const { stratifierId } of submission.stratifications) {
          membersById.get(stratifierId)?.stratification.push(research);
        }
      }
    }

    return { members: rows, active: submissions.length, evaluating };
  }

  async listAdminResearch() {
    const submissions = await this.prisma.submission.findMany({
      include: {
        student: true,
        stratifications: {
          include: { stratifier: true },
          orderBy: { roundNumber: "asc" },
        },
        qualificationCase: {
          include: {
            qualifier: true,
            secondQualifier: true,
            cycles: true,
          },
        },
        annexes: {
          where: {
            status: { in: ["completed", "voided"] },
            annexNumber: { in: [11, 12, 13, 23, 27] },
          },
          include: { qualificationCycle: true },
          orderBy: [{ annexNumber: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: { submittedAt: "desc" },
    });

    return submissions.map((s) => {
      const firstStrat = s.stratifications.find(
        (item) => item.roundNumber === 1,
      );
      const secondStrat = s.stratifications.find(
        (item) => item.roundNumber === 2 && item.status === "active",
      );
      const qualCase = s.qualificationCase;

      const annexes = s.annexes.map((a) => {
        const data = (a.data as Record<string, unknown>) ?? {};
        return {
          id: a.id,
          annexNumber: a.annexNumber as 11 | 12 | 13 | 23 | 27,
          status: a.status,
          cycleNumber: a.qualificationCycle?.cycleNumber ?? null,
          revisionNumber: (data.revisionNumber as number) ?? null,
          decision: (data.decision as string) ?? null,
          issuedBy:
            (data.issuedBy as string) ?? (data.memberName as string) ?? null,
          createdAt: a.createdAt,
          documentName: a.documentName ?? `Anexo-${a.annexNumber}.docx`,
          documentReady: !!a.documentPath,
        };
      });

      return {
        submission_id: s.id,
        research_code: s.researchCode,
        title: s.title,
        document_name: s.documentName,
        submitted_at: s.submittedAt,
        researcher_name: s.student.name,
        researcher_email: s.student.email,
        researcher_cedula: s.student.cedula,
        questionnaire: s.questionnaire,
        classification_status: s.classificationStatus,
        risk_level: s.riskLevel,
        stratifier_id: firstStrat?.stratifierId ?? null,
        stratifier_name: firstStrat?.stratifier.name ?? null,
        stratifier_email: firstStrat?.stratifier.email ?? null,
        stratification_decided_at: firstStrat?.decidedAt ?? null,
        second_stratifier_id: secondStrat?.stratifierId ?? null,
        second_stratifier_name: secondStrat?.stratifier.name ?? null,
        second_stratifier_email: secondStrat?.stratifier.email ?? null,
        second_stratifier_agreement: secondStrat?.agreement ?? null,
        qualification_status: qualCase?.status ?? null,
        qualifier_id: qualCase?.qualifierId ?? null,
        qualifier_name: qualCase?.qualifier.name ?? null,
        qualifier_email: qualCase?.qualifier.email ?? null,
        second_qualifier_id: qualCase?.secondQualifierId ?? null,
        second_qualifier_name: qualCase?.secondQualifier?.name ?? null,
        second_qualifier_email: qualCase?.secondQualifier?.email ?? null,
        annexes,
      };
    });
  }

  async reassignStratifier(submissionId: string, nextStratifierId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockAccounts(tx, [nextStratifierId], "share");
      const assignment = await tx.stratificationAssignment.findFirst({
        where: { submissionId, roundNumber: 1, status: "active" },
        include: { submission: true },
      });
      if (!assignment)
        throw new NotFoundException("Investigación no encontrada");
      if (
        assignment.submission.classificationStatus !== "awaiting-first" ||
        assignment.riskLevel !== null
      ) {
        throw new ConflictException(
          "No se puede reasignar una investigación que ya tiene dictamen",
        );
      }

      const member = await tx.user.findFirst({
        where: {
          id: nextStratifierId,
          isActive: true,
          role: { name: { in: CEISH_INTERNAL_ROLES } },
        },
      });
      if (!member)
        throw new BadRequestException(
          "El usuario seleccionado no es un miembro CEISH activo",
        );
      const questionnaire =
        (assignment.submission.questionnaire as QuestionnaireAnswers) ?? {};
      if (
        isConflictedMember(
          member.name,
          questionnaireConflictMembers(questionnaire),
        )
      )
        throw new BadRequestException(
          "El miembro seleccionado fue declarado con conflicto de interés por el investigador",
        );

      await tx.stratificationAssignment.update({
        where: { id: assignment.id },
        data: {
          stratifierId: nextStratifierId,
          assignedAt: new Date(),
        },
      });

      return { message: "Estratificador reasignado" };
    });
  }

  async reassignQualifier(submissionId: string, nextQualifierId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockAccounts(tx, [nextQualifierId], "share");
      const qualCase = await tx.qualificationCase.findUnique({
        where: { submissionId },
        include: { submission: true },
      });
      if (!qualCase)
        throw new NotFoundException("Caso de evaluación no encontrado");
      if (["approved", "cancelled", "expired"].includes(qualCase.status)) {
        throw new ConflictException(
          "No se puede cambiar el evaluador de una investigación cerrada",
        );
      }
      if (qualCase.secondQualifierId === nextQualifierId) {
        throw new BadRequestException(
          "El miembro seleccionado ya es el segundo evaluador de esta investigación",
        );
      }

      const member = await tx.user.findFirst({
        where: {
          id: nextQualifierId,
          isActive: true,
          role: { name: { in: CEISH_INTERNAL_ROLES } },
        },
      });
      if (!member)
        throw new BadRequestException(
          "El usuario seleccionado no es un miembro CEISH activo",
        );
      const questionnaire =
        (qualCase.submission.questionnaire as QuestionnaireAnswers) ?? {};
      if (
        isConflictedMember(
          member.name,
          questionnaireConflictMembers(questionnaire),
        )
      )
        throw new BadRequestException(
          "El miembro seleccionado fue declarado con conflicto de interés por el investigador",
        );

      await tx.qualificationCase.update({
        where: { id: qualCase.id },
        data: {
          qualifierId: nextQualifierId,
          updatedAt: new Date(),
        },
      });

      return { message: "Evaluador reasignado" };
    });
  }

  async cancelResearch(submissionId: string) {
    const sub = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { qualificationCase: true },
    });
    if (!sub) throw new NotFoundException("Investigación no encontrada");
    if (
      ["cancelled"].includes(sub.classificationStatus) ||
      sub.qualificationCase?.status === "approved"
    ) {
      throw new ConflictException("La investigación ya está cerrada");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.submission.update({
        where: { id: submissionId },
        data: { classificationStatus: "cancelled" },
      });
      if (sub.qualificationCase) {
        await tx.qualificationCase.update({
          where: { id: sub.qualificationCase.id },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            completedAt: new Date(),
            updatedAt: new Date(),
          },
        });
      }
    });

    return { message: "Investigación cancelada" };
  }

  // ── Assignments ─────────────────────────────────────────
  async listAssignments(teacherId?: string) {
    const list = await this.prisma.assignment.findMany({
      where: {
        teacherId,
        teacher: {
          isActive: true,
          role: { name: { in: CEISH_INTERNAL_ROLES } },
        },
        student: { role: { name: "student" } },
      },
      include: { teacher: true, student: true },
      orderBy: { createdAt: "asc" },
    });

    return list.map((a) => ({
      id: a.id,
      teacher_id: a.teacherId,
      teacher_name: a.teacher.name,
      student_id: a.studentId,
      student_name: a.student.name,
      created_at: a.createdAt,
    }));
  }

  async createAssignment(teacherId: string, studentId: string) {
    if (teacherId === studentId) {
      throw new BadRequestException(
        "El profesor y el estudiante no pueden ser la misma persona",
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await lockAccounts(tx, [teacherId, studentId], "share");
      const [teacher, student] = await Promise.all([
        tx.user.findFirst({
          where: {
            id: teacherId,
            isActive: true,
            role: { name: { in: CEISH_INTERNAL_ROLES } },
          },
          select: { id: true },
        }),
        tx.user.findFirst({
          where: { id: studentId, isActive: true, role: { name: "student" } },
          select: { id: true },
        }),
      ]);
      if (!teacher || !student) {
        throw new BadRequestException(
          "La asignación requiere un miembro CEISH y un investigador válidos",
        );
      }

      const assignment = await tx.assignment.upsert({
        where: { teacherId_studentId: { teacherId, studentId } },
        create: { teacherId, studentId },
        update: { teacherId },
        include: { teacher: true, student: true },
      });

      return {
        id: assignment.id,
        teacher_id: assignment.teacherId,
        teacher_name: assignment.teacher.name,
        student_id: assignment.studentId,
        student_name: assignment.student.name,
        created_at: assignment.createdAt,
      };
    });
  }

  async deleteAssignment(id: string) {
    await this.prisma.assignment.delete({ where: { id } });
    return { ok: true };
  }
}
