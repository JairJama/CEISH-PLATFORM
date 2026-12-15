import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  hasIdentityConflict,
  lockIdentityAssignments,
} from "../../common/committee/identity-conflict";
import { CEISH_INTERNAL_ROLES } from "../../common/auth/session.util";
import { lockAccounts } from "../../common/auth/account-locks";
import { researchStage } from "../../common/research/stage";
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
  assignedAt: Date | null;
  cycleNumber: number | null;
  qualificationStatus: string | null;
  correctionDueAt: Date | null;
}

const ANNEX_TITLES: Record<number, string> = {
  11: "Carta de exención",
  12: "Evaluación ética",
  13: "Dictamen final",
  23: "Declaración de conflicto de interés",
  27: "Estratificación de riesgo",
};

const RISK_LABELS: Record<string, string> = {
  "no-risk": "sin riesgo",
  "minimal-risk": "riesgo mínimo",
  "greater-than-minimal": "riesgo mayor al mínimo",
};

const DECISION_LABELS: Record<string, string> = {
  approved: "Aprobada sin observaciones",
  "corrections-required": "Con observaciones: se solicitaron correcciones",
  cancelled: "Investigación anulada por el evaluador",
  expired: "Investigación anulada por plazo de correcciones vencido",
};

export interface ResearchHistoryEvent {
  kind: "registered" | "assigned" | "annex" | "correction" | "closed";
  title: string;
  description: string;
  occurredAt: Date;
  annexId?: string;
  annexNumber?: number;
  documentName?: string;
  documentReady?: boolean;
  correctionId?: string;
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getCommitteeDistribution() {
    const [representatives, members, submissions] =
      await this.prisma.$transaction(
        [
          this.prisma.user.findMany({
            where: { isActive: true, role: { name: "representative" } },
            select: {
              id: true,
              name: true,
              consentTasks: {
                where: { classificationStatus: "awaiting-consent" },
                select: { id: true, title: true, researchCode: true },
                orderBy: { submittedAt: "asc" },
              },
            },
            orderBy: { name: "asc" },
          }),
          this.prisma.user.findMany({
            where: {
              isActive: true,
              role: { name: { in: CEISH_INTERNAL_ROLES } },
            },
            select: {
              id: true,
              name: true,
              email: true,
              committeeProfile: { select: { membershipType: true } },
              committeeIdentity: { select: { researcherUserId: true } },
            },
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
              stratification: {
                where: { decidedAt: null },
                select: { stratifierId: true, assignedAt: true },
              },
              qualificationCase: {
                select: {
                  qualifierId: true,
                  status: true,
                  currentCycle: true,
                  cycles: {
                    orderBy: { cycleNumber: "desc" },
                    take: 1,
                    select: { correctionDueAt: true },
                  },
                },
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
        assignedAt: submission.stratification?.assignedAt ?? null,
        cycleNumber: submission.qualificationCase?.currentCycle ?? null,
        qualificationStatus: submission.qualificationCase?.status ?? null,
        correctionDueAt:
          submission.qualificationCase?.cycles[0]?.correctionDueAt ?? null,
      };

      if (submission.classificationStatus === "classified") {
        evaluating++;
        if (submission.qualificationCase) {
          membersById
            .get(submission.qualificationCase.qualifierId)
            ?.evaluation.push(research);
        } else if (submission.riskLevel !== "no-risk") {
          // Revisión por etapas: sus permisos siguen la asignación general del investigador.
          for (const { teacherId } of submission.student.studentAssignments) {
            membersById.get(teacherId)?.evaluation.push(research);
          }
        }
      } else if (
        submission.classificationStatus !== "awaiting-assignment" &&
        submission.stratification
      ) {
        membersById
          .get(submission.stratification.stratifierId)
          ?.stratification.push(research);
      }
    }

    const consents = submissions.filter(
      (s) => s.classificationStatus === "awaiting-consent",
    ).length;
    return {
      representatives,
      consents,
      members: rows,
      active: submissions.length,
      evaluating,
    };
  }

  async listAdminResearch() {
    const submissions = await this.prisma.submission.findMany({
      include: {
        student: true,
        _count: { select: { collaborators: true } },
        representative: { select: { name: true } },
        consentVersions: {
          orderBy: { version: "desc" },
          select: {
            id: true,
            version: true,
            documentName: true,
            decision: true,
            observations: true,
            decidedAt: true,
          },
        },
        stratification: { include: { stratifier: true } },
        qualificationCase: {
          include: {
            qualifier: true,
            cycles: { orderBy: { cycleNumber: "asc" } },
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
      const stratification = s.stratification;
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

      const currentCycle = qualCase?.cycles.at(-1) ?? null;
      return {
        submission_id: s.id,
        stage: researchStage(s.classificationStatus, qualCase?.status),
        representative_name: s.representative?.name ?? null,
        consent_versions: s.consentVersions,
        researcher_count: 1 + s._count.collaborators,
        current_cycle: currentCycle
          ? {
              number: currentCycle.cycleNumber,
              status: currentCycle.status,
              correction_due_at: currentCycle.correctionDueAt,
              correction_submitted_at: currentCycle.correctionSubmittedAt,
            }
          : null,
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
        stratifier_id: stratification?.stratifierId ?? null,
        stratifier_name: stratification?.stratifier.name ?? null,
        stratifier_email: stratification?.stratifier.email ?? null,
        stratification_decided_at: stratification?.decidedAt ?? null,
        qualification_status: qualCase?.status ?? null,
        qualifier_id: qualCase?.qualifierId ?? null,
        qualifier_name: qualCase?.qualifier.name ?? null,
        qualifier_email: qualCase?.qualifier.email ?? null,
        annexes,
      };
    });
  }

  async getAdminResearchDetail(submissionId: string) {
    const s = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: {
        student: true,
        collaborators: {
          include: { user: { select: { name: true, email: true } } },
          orderBy: { createdAt: "asc" },
        },
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        representative: { select: { name: true } },
        consentVersions: {
          orderBy: { version: "desc" },
          select: {
            id: true,
            version: true,
            documentName: true,
            decision: true,
            observations: true,
            decidedAt: true,
          },
        },
        stratification: { include: { stratifier: true } },
        qualificationCase: {
          include: {
            qualifier: true,
            cycles: { orderBy: { cycleNumber: "asc" } },
          },
        },
        annexes: {
          where: {
            status: { in: ["completed", "voided"] },
            annexNumber: { in: [11, 12, 13, 23, 27] },
          },
          include: { qualificationCycle: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!s) throw new NotFoundException("Investigación no encontrada");

    const authorIds = [
      ...new Set(s.annexes.map((a) => a.completedBy ?? a.createdBy)),
    ];
    const authors = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: authorIds } },
          select: { id: true, name: true },
        })
      ).map((user) => [user.id, user.name]),
    );

    const qualCase = s.qualificationCase;
    const cycles = qualCase?.cycles ?? [];
    const history: ResearchHistoryEvent[] = [
      {
        kind: "registered",
        title: "Investigación registrada",
        description: `${s.student.name} envió el cuestionario y ${s.documents.length} ${
          s.documents.length === 1 ? "documento" : "documentos"
        }.`,
        occurredAt: s.submittedAt,
      },
    ];
    if (s.stratification) {
      history.push({
        kind: "assigned",
        title: "Responsable CEISH asignado",
        description: `${s.stratification.stratifier.name} quedó a cargo de la estratificación.`,
        occurredAt: s.stratification.assignedAt,
      });
    }
    for (const annex of s.annexes) {
      const data = (annex.data as Record<string, unknown>) ?? {};
      const revision =
        (data.revisionNumber as number | undefined) ??
        annex.qualificationCycle?.cycleNumber;
      const author = authors.get(annex.completedBy ?? annex.createdBy);
      const parts: string[] = [];
      if (annex.annexNumber === 23)
        parts.push(
          data.hasConflict === true
            ? "Declaró conflicto de interés con la investigación."
            : "Declaró no tener conflicto de interés.",
        );
      if (annex.annexNumber === 27 && s.riskLevel)
        parts.push(`Categoría: ${RISK_LABELS[s.riskLevel] ?? s.riskLevel}.`);
      const decision = data.decision as string | undefined;
      if (decision && DECISION_LABELS[decision])
        parts.push(`${DECISION_LABELS[decision]}.`);
      if (annex.status === "voided") parts.push("Documento anulado.");
      if (author) parts.push(`Emitido por ${author}.`);
      history.push({
        kind: "annex",
        title: `Anexo ${annex.annexNumber} · ${ANNEX_TITLES[annex.annexNumber]}${
          annex.annexNumber === 12 && revision ? ` · Revisión ${revision}` : ""
        }`,
        description: parts.join(" "),
        occurredAt: annex.completedAt ?? annex.createdAt,
        annexId: annex.id,
        annexNumber: annex.annexNumber,
        documentName: annex.documentName ?? `Anexo-${annex.annexNumber}.docx`,
        documentReady: !!annex.documentPath,
      });
    }
    for (const cycle of cycles) {
      if (!cycle.correctionSubmittedAt) continue;
      history.push({
        kind: "correction",
        title: `Correcciones enviadas · Revisión ${cycle.cycleNumber}`,
        description: `${s.student.name} subió el documento de correcciones.`,
        occurredAt: cycle.correctionSubmittedAt,
        correctionId: cycle.correctionDocumentPath ? cycle.id : undefined,
        documentName: cycle.correctionDocumentName ?? undefined,
      });
    }
    if (qualCase?.cancelledAt && s.classificationStatus === "cancelled") {
      history.push({
        kind: "closed",
        title: "Investigación cancelada",
        description: "El trámite quedó cerrado.",
        occurredAt: qualCase.cancelledAt,
      });
    }
    history.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

    const currentCycle = cycles.at(-1) ?? null;
    const stratification = s.stratification;
    return {
      submission_id: s.id,
      research_code: s.researchCode,
      title: s.title,
      submitted_at: s.submittedAt,
      questionnaire: s.questionnaire,
      classification_status: s.classificationStatus,
      risk_level: s.riskLevel,
      stage: researchStage(s.classificationStatus, qualCase?.status),
      representative_name: s.representative?.name ?? null,
      consent_versions: s.consentVersions,
      researcher: {
        id: s.student.id,
        name: s.student.name,
        email: s.student.email,
        cedula: s.student.cedula,
      },
      collaborators: s.collaborators.map((c) => ({
        user_id: c.userId,
        cedula: c.cedula,
        name: c.user?.name ?? null,
        email: c.user?.email ?? null,
      })),
      stratifier: stratification
        ? {
            id: stratification.stratifierId,
            name: stratification.stratifier.name,
            email: stratification.stratifier.email,
            assigned_at: stratification.assignedAt,
            decided_at: stratification.decidedAt,
          }
        : null,
      qualifier: qualCase
        ? {
            id: qualCase.qualifierId,
            name: qualCase.qualifier.name,
            email: qualCase.qualifier.email,
            status: qualCase.status,
          }
        : null,
      current_cycle: currentCycle
        ? {
            number: currentCycle.cycleNumber,
            status: currentCycle.status,
            correction_due_at: currentCycle.correctionDueAt,
            correction_submitted_at: currentCycle.correctionSubmittedAt,
          }
        : null,
      documents: s.documents.map((d) => ({
        id: d.id,
        name: d.documentName,
        mime_type: d.mimeType,
        size_bytes: Number(d.sizeBytes),
        uploaded_at: d.uploadedAt,
      })),
      corrections: cycles
        .filter((c) => c.correctionDocumentPath)
        .map((c) => ({
          id: c.id,
          cycle_number: c.cycleNumber,
          name:
            c.correctionDocumentName ??
            `Correcciones-ciclo-${c.cycleNumber}.pdf`,
          submitted_at: c.correctionSubmittedAt,
        })),
      history,
    };
  }

  async reassignStratifier(submissionId: string, nextStratifierId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
      await lockAccounts(tx, [nextStratifierId], "share");
      const assignment = await tx.stratificationAssignment.findUnique({
        where: { submissionId },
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

      if (await hasIdentityConflict(tx, submissionId, nextStratifierId))
        throw new BadRequestException(
          "El miembro participa como investigador en esta investigación",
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
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockIdentityAssignments(tx);
        // Serializa las asignaciones y la clasificación de una misma investigación.
        await tx.$queryRaw`SELECT id FROM submissions WHERE id = ${submissionId}::uuid FOR UPDATE`;
        await lockAccounts(tx, [nextQualifierId], "share");
        const submission = await tx.submission.findUnique({
          where: { id: submissionId },
          include: { stratification: true, qualificationCase: true },
        });
        if (!submission)
          throw new NotFoundException("Investigación no encontrada");
        if (
          submission.classificationStatus !== "classified" ||
          !submission.stratification?.decidedAt
        ) {
          throw new ConflictException(
            "La investigación debe estar estratificada antes de asignar un consultor",
          );
        }
        const qualCase = submission.qualificationCase;
        if (
          qualCase &&
          ["approved", "cancelled", "expired"].includes(qualCase.status)
        ) {
          throw new ConflictException(
            "No se puede cambiar el evaluador de una investigación cerrada",
          );
        }
        if (submission.stratification.stratifierId === nextQualifierId) {
          throw new BadRequestException(
            "El consultor debe ser distinto del estratificador",
          );
        }
        if (qualCase?.qualifierId === nextQualifierId) {
          throw new ConflictException(
            "El consultor ya está asignado a esta investigación",
          );
        }
        const member = await tx.user.findFirst({
          where: {
            id: nextQualifierId,
            isActive: true,
            role: { name: { in: CEISH_INTERNAL_ROLES } },
            committeeProfile: { isNot: null },
          },
        });
        if (!member)
          throw new BadRequestException(
            "El consultor debe ser un miembro CEISH externo activo",
          );
        const questionnaire =
          (submission.questionnaire as QuestionnaireAnswers) ?? {};
        if (
          isConflictedMember(
            member.name,
            questionnaireConflictMembers(questionnaire),
          )
        ) {
          throw new BadRequestException(
            "El consultor fue declarado con conflicto de interés por el investigador",
          );
        }
        if (await hasIdentityConflict(tx, submissionId, nextQualifierId))
          throw new BadRequestException(
            "El consultor participa como investigador en esta investigación",
          );
        if (qualCase) {
          await tx.qualificationCase.update({
            where: { id: qualCase.id },
            data: { qualifierId: nextQualifierId, updatedAt: new Date() },
          });
          return { message: "Consultor reasignado" };
        }
        const created = await tx.qualificationCase.create({
          data: { submissionId, qualifierId: nextQualifierId },
        });
        await tx.qualificationCycle.create({
          data: { qualificationId: created.id, cycleNumber: 1 },
        });
        return { message: "Consultor asignado" };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException(
          "La investigación ya tiene un consultor asignado",
        );
      throw error;
    }
  }

  async cancelResearch(submissionId: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
      await tx.$queryRaw`SELECT id FROM submissions WHERE id = ${submissionId}::uuid FOR UPDATE`;
      const sub = await tx.submission.findUnique({
        where: { id: submissionId },
        include: { qualificationCase: true },
      });
      if (!sub) throw new NotFoundException("Investigación no encontrada");
      if (
        sub.classificationStatus === "cancelled" ||
        sub.qualificationCase?.status === "approved"
      ) {
        throw new ConflictException("La investigación ya está cerrada");
      }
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
