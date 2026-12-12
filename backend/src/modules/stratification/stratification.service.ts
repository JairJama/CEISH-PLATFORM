import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  AnnexDocumentService,
  RISK_CATEGORY_LABELS,
  RISK_CATEGORY_TEMPLATE_INDICATORS,
} from "../../common/annexes/annex-document.service";
import { MinioService } from "../../common/minio/minio.service";
import { pickCeishMember } from "../../common/committee/member-selection";
import {
  deriveResearchType,
  questionnaireText,
} from "../../common/questionnaire/research-facts";
import type { QuestionnaireAnswers } from "../../common/questionnaire/conflicts";

export interface Annex27Input {
  riskCategory: string;
  criteria: Array<{
    indicator: string;
    answer: "yes" | "no";
    observations: string;
  }>;
}

/**
 * Etapa de la asignación tal como la ve su miembro CEISH. El cliente solo
 * dibuja la pantalla correspondiente; el servidor decide.
 */
export type StratificationStage =
  | "cancelled"
  | "conflict"
  | "conflicted"
  | "stratify"
  | "done";

type AnnexRow = {
  id: string;
  assignmentId: string | null;
  annexNumber: number;
  status: string;
  data: Prisma.JsonValue;
  createdBy: string;
  completedBy: string | null;
  createdAt: Date;
  completedAt: Date | null;
};

type AssignmentRow = {
  id: string;
  stratifierId: string;
  riskLevel: string | null;
};

function annexData(annex: { data: Prisma.JsonValue }): Record<string, unknown> {
  return (annex.data as Record<string, unknown>) ?? {};
}

/**
 * Anexo 23 que firmó el miembro vigente de la asignación. Cuando un miembro
 * declara conflicto la asignación pasa a su reemplazo, así que el Anexo 23 del
 * miembro anterior queda en el historial pero deja de ser el vigente.
 */
function currentDeclaration(
  annexes: AnnexRow[],
  assignment: AssignmentRow,
): AnnexRow | null {
  return (
    annexes.find(
      (annex) =>
        annex.annexNumber === 23 &&
        annex.status === "completed" &&
        annex.completedBy === assignment.stratifierId,
    ) ?? null
  );
}

function hasConflictOf(annex: AnnexRow | null): boolean | null {
  if (!annex) return null;
  return annexData(annex).hasConflict === true;
}

/** Anexo 27 vigente de la asignación indicada. */
function activeAnnex27(
  annexes: AnnexRow[],
  assignmentId: string | undefined,
): AnnexRow | null {
  if (!assignmentId) return null;
  return (
    annexes.find(
      (annex) =>
        annex.annexNumber === 27 && annex.assignmentId === assignmentId,
    ) ?? null
  );
}

@Injectable()
export class StratificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly annexDocumentService: AnnexDocumentService,
    private readonly minioService: MinioService,
  ) {}

  // ── Etapas ──────────────────────────────────────────────

  private resolveStage(
    classificationStatus: string,
    assignment: AssignmentRow,
    annexes: AnnexRow[],
  ): StratificationStage {
    if (classificationStatus === "cancelled") return "cancelled";
    if (classificationStatus === "classified") return "done";

    const declaration = currentDeclaration(annexes, assignment);
    if (!declaration) return "conflict";
    if (hasConflictOf(declaration)) return "conflicted";
    return "stratify";
  }

  // ── Consulta ────────────────────────────────────────────

  async listStratificationTasks(stratifierId: string) {
    const assignments = await this.prisma.stratificationAssignment.findMany({
      where: { stratifierId },
      include: {
        submission: {
          include: {
            student: true,
            documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
            annexes: {
              where: { annexNumber: { in: [11, 23, 27] } },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            },
          },
        },
      },
      orderBy: [
        { submission: { classificationStatus: "asc" } },
        { assignedAt: "desc" },
      ],
    });

    return assignments.map((sa) => {
      const submission = sa.submission;
      const annexes = submission.annexes as AnnexRow[];
      const questionnaire =
        (submission.questionnaire as Record<string, unknown>) ?? {};

      const activeAnnex11 = annexes.find(
        (annex) => annex.annexNumber === 11 && annex.status !== "voided",
      );
      const annex27 = activeAnnex27(annexes, sa.id);
      const declaration = currentDeclaration(annexes, sa as AssignmentRow);

      const stage = this.resolveStage(
        submission.classificationStatus,
        sa as AssignmentRow,
        annexes,
      );

      return {
        id: sa.id,
        submission_id: sa.submissionId,
        stratifier_id: sa.stratifierId,
        risk_level: sa.riskLevel,
        assigned_at: sa.assignedAt,
        decided_at: sa.decidedAt,
        stage,
        research_code: submission.researchCode,
        research_type: deriveResearchType(
          questionnaire,
          submission.researchType,
        ),
        title: submission.title,
        document_name: submission.documentName,
        researcher_name: submission.student.name,
        researcher_email: submission.student.email,
        researcher_cedula: submission.student.cedula,
        questionnaire: submission.questionnaire,
        classification_status: submission.classificationStatus,
        final_risk_level: submission.riskLevel,
        proposed_risk_level:
          (annexData(annex27 ?? { data: {} }).riskCategory as string) ??
          sa.riskLevel ??
          null,
        documents: submission.documents.map((d) => ({
          id: d.id,
          submission_id: d.submissionId,
          document_name: d.documentName,
          document_path: d.documentPath,
          mime_type: d.mimeType,
          size_bytes: Number(d.sizeBytes),
          uploaded_at: d.uploadedAt,
        })),
        annex_11_id: activeAnnex11?.id ?? null,
        annex_11_status: activeAnnex11?.status ?? null,
        annex_11_data: activeAnnex11 ? annexData(activeAnnex11) : null,
        annex_23_id: declaration?.id ?? null,
        has_conflict: hasConflictOf(declaration),
        conflict_data: declaration ? annexData(declaration) : null,
        annex_23_history: annexes
          .filter(
            (annex) => annex.annexNumber === 23 && annex.status === "completed",
          )
          .map((annex) => {
            const data = annexData(annex);
            return {
              id: annex.id,
              member_name: (data.memberName as string) ?? "Miembro CEISH",
              has_conflict: data.hasConflict === true,
              created_at: annex.createdAt,
            };
          })
          .reverse(),
        annex_27_id: annex27?.id ?? null,
        annex_27_status: annex27?.status ?? null,
        annex_27_data: annex27 ? annexData(annex27) : null,
        annex_27_history: annexes
          .filter(
            (annex) => annex.annexNumber === 27 && annex.status === "completed",
          )
          .map((annex) => {
            const data = annexData(annex);
            return {
              id: annex.id,
              status: annex.status,
              risk_category: (data.riskCategory as string) ?? null,
              created_at: annex.createdAt,
              completed_at: annex.completedAt,
            };
          })
          .reverse(),
      };
    });
  }

  // ── Anexo 11 (borrador) ─────────────────────────────────

  async updateAnnex11(
    assignmentId: string,
    stratifierId: string,
    data: Record<string, unknown>,
  ) {
    const assignment = await this.prisma.stratificationAssignment.findFirst({
      where: { id: assignmentId, stratifierId },
    });
    if (!assignment) throw new NotFoundException("Asignación no encontrada");

    const draft = await this.prisma.researchAnnex.findFirst({
      where: {
        submissionId: assignment.submissionId,
        annexNumber: 11,
        status: "draft",
      },
    });
    if (!draft) throw new NotFoundException("Anexo 11 no encontrado");

    const mergedData = { ...(draft.data as Record<string, unknown>), ...data };
    await this.prisma.researchAnnex.update({
      where: { id: draft.id },
      data: {
        data: mergedData as Prisma.InputJsonValue,
        updatedAt: new Date(),
      },
    });

    return { message: "Borrador del Anexo 11 guardado" };
  }

  // ── Anexo 23 · declaración de conflicto ─────────────────

  async declareConflict(
    assignmentId: string,
    stratifierId: string,
    input: { hasConflict: boolean },
  ) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.stratificationAssignment.findFirst({
        where: { id: assignmentId, stratifierId },
        include: { submission: true, stratifier: true },
      });
      if (!assignment) {
        throw new NotFoundException(
          "Esta asignación ya no te corresponde. Vuelve a cargar la bandeja para ver su estado actual.",
        );
      }

      // Administración puede reasignar el expediente: serializamos por
      // investigación para no firmar sobre un estado que ya cambió.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assignment.submissionId}))`;

      const submission = await tx.submission.findUniqueOrThrow({
        where: { id: assignment.submissionId },
      });
      if (
        ["classified", "cancelled"].includes(submission.classificationStatus)
      ) {
        throw new ConflictException("Esta investigación ya fue clasificada");
      }

      const annexes = (await tx.researchAnnex.findMany({
        where: {
          submissionId: assignment.submissionId,
          annexNumber: { in: [23, 27] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })) as AnnexRow[];

      if (currentDeclaration(annexes, assignment as AssignmentRow)) {
        throw new ConflictException(
          "Ya registraste tu declaración de conflicto en esta investigación",
        );
      }

      // Siempre es Manta, en la fecha de la firma: no depende del usuario.
      const placeDate = `Manta, ${new Date().toLocaleDateString("es-EC")}`;
      const annex23 = await tx.researchAnnex.create({
        data: {
          submissionId: assignment.submissionId,
          assignmentId: assignment.id,
          annexNumber: 23,
          status: "completed",
          data: {
            placeDate,
            hasConflict: input.hasConflict,
            memberName: assignment.stratifier.name,
            researchCode: submission.researchCode,
            researchTitle: submission.title,
          },
          createdBy: stratifierId,
          completedBy: stratifierId,
          completedAt: new Date(),
        },
      });

      if (!input.hasConflict) {
        await this.ensureAnnex27Draft(
          tx,
          submission.id,
          assignment.id,
          stratifierId,
        );
        return {
          annexIds: [annex23.id],
          result: "cleared",
          message: "Anexo 23 registrado. Ya puedes completar el Anexo 27.",
        };
      }

      return {
        annexIds: [annex23.id],
        ...(await this.applyDeclaredConflict(
          tx,
          submission.id,
          (submission.questionnaire as QuestionnaireAnswers) ?? {},
          assignment as AssignmentRow,
        )),
      };
    });

    await Promise.allSettled(
      outcome.annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );
    return { result: outcome.result, message: outcome.message };
  }

  /** El miembro declaró conflicto: la investigación pasa a otro miembro CEISH. */
  private async applyDeclaredConflict(
    tx: Prisma.TransactionClient,
    submissionId: string,
    questionnaire: QuestionnaireAnswers,
    current: AssignmentRow,
  ): Promise<{ result: string; message: string }> {
    const replacement = await pickCeishMember(tx, {
      questionnaire,
      submissionId,
      excludeIds: [current.stratifierId],
    });

    if (!replacement) {
      await tx.submission.update({
        where: { id: submissionId },
        data: { classificationStatus: "awaiting-assignment" },
      });
      return {
        result: "unavailable",
        message:
          "Conflicto registrado, pero no hay otro miembro CEISH disponible. Administración debe reasignar el caso.",
      };
    }

    await tx.stratificationAssignment.update({
      where: { id: current.id },
      data: {
        stratifierId: replacement,
        assignedAt: new Date(),
        riskLevel: null,
        decidedAt: null,
      },
    });
    await tx.submission.update({
      where: { id: submissionId },
      data: { classificationStatus: "awaiting-first", riskLevel: null },
    });

    return {
      result: "reassigned",
      message:
        "Conflicto registrado. La investigación fue reasignada a otro miembro CEISH.",
    };
  }

  // ── Anexo 27 · estratificación de riesgos ───────────────

  async saveStratificationDecision(
    assignmentId: string,
    stratifierId: string,
    annex: Annex27Input,
  ) {
    const expectedIndicators =
      RISK_CATEGORY_TEMPLATE_INDICATORS[annex.riskCategory];
    if (!expectedIndicators) {
      throw new BadRequestException(
        "Selecciona una categoría de riesgo válida",
      );
    }
    if (annex.criteria.length !== expectedIndicators.length) {
      throw new BadRequestException(
        `Completa los ${expectedIndicators.length} indicadores de "${RISK_CATEGORY_LABELS[annex.riskCategory]}"`,
      );
    }
    if (!annex.criteria.some((c) => c.answer === "yes")) {
      throw new BadRequestException(
        "Marca «Sí» en al menos un indicador que sustente la categoría de riesgo elegida",
      );
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.stratificationAssignment.findFirst({
        where: { id: assignmentId, stratifierId },
        include: { submission: { include: { student: true } } },
      });
      if (!assignment) {
        throw new NotFoundException(
          "Esta asignación ya no te corresponde. Vuelve a cargar la bandeja para ver su estado actual.",
        );
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assignment.submissionId}))`;

      const submission = assignment.submission;
      if (submission.classificationStatus === "cancelled") {
        throw new ConflictException("Esta investigación fue cancelada");
      }
      // Una investigación ya clasificada puede corregir los indicadores de su
      // Anexo 27, pero no cambiar de categoría: eso reabriría una evaluación
      // en curso.
      if (
        submission.classificationStatus === "classified" &&
        submission.riskLevel !== annex.riskCategory
      ) {
        throw new ConflictException(
          "La investigación ya fue clasificada; no se puede cambiar su categoría de riesgo",
        );
      }

      const annexes = (await tx.researchAnnex.findMany({
        where: {
          submissionId: assignment.submissionId,
          annexNumber: { in: [23, 27] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })) as AnnexRow[];

      const declaration = currentDeclaration(annexes, assignment);
      if (!declaration || hasConflictOf(declaration)) {
        throw new ConflictException(
          "Primero debes completar el Anexo 23 sin conflicto de interés",
        );
      }

      const questionnaire =
        (submission.questionnaire as Record<string, unknown>) ?? {};
      // Los datos generales ya los dio el investigador en el cuestionario.
      const annexData27 = {
        criteria: annex.criteria,
        riskCategory: annex.riskCategory,
        researchType: deriveResearchType(
          questionnaire,
          submission.researchType,
        ),
        location: questionnaireText(questionnaire, "q18"),
        responsibleInstitutions: questionnaireText(questionnaire, "q19"),
        principalInvestigatorId: submission.student.cedula ?? "No registrada",
        finalRiskLevel: annex.riskCategory,
      };

      const existing = activeAnnex27(annexes, assignment.id);
      const now = new Date();
      let annex27Id: string;
      if (existing) {
        const updated = await tx.researchAnnex.update({
          where: { id: existing.id },
          data: {
            status: "completed",
            data: annexData27,
            completedBy: stratifierId,
            completedAt: now,
            updatedAt: now,
          },
        });
        annex27Id = updated.id;
      } else {
        const created = await tx.researchAnnex.create({
          data: {
            submissionId: assignment.submissionId,
            assignmentId: assignment.id,
            annexNumber: 27,
            status: "completed",
            data: annexData27,
            createdBy: stratifierId,
            completedBy: stratifierId,
            completedAt: now,
          },
        });
        annex27Id = created.id;
      }

      // Cualquiera sea la categoría, el estratificador continúa como evaluador
      // único del caso y la investigación queda clasificada.
      await tx.stratificationAssignment.update({
        where: { id: assignment.id },
        data: { riskLevel: annex.riskCategory, decidedAt: now },
      });
      await tx.submission.update({
        where: { id: assignment.submissionId },
        data: {
          classificationStatus: "classified",
          riskLevel: annex.riskCategory,
          classifiedAt: submission.classifiedAt ?? now,
        },
      });
      await this.openQualificationCase(
        tx,
        assignment.submissionId,
        stratifierId,
      );

      return {
        annexIds: [annex27Id],
        result: "classified",
        message: `Anexo 27 completado: investigación clasificada como "${RISK_CATEGORY_LABELS[annex.riskCategory]}"`,
      };
    });

    await Promise.allSettled(
      outcome.annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );
    return { result: outcome.result, message: outcome.message };
  }

  // ── Utilidades internas ─────────────────────────────────

  private async ensureAnnex27Draft(
    tx: Prisma.TransactionClient,
    submissionId: string,
    assignmentId: string,
    createdBy: string,
  ) {
    const existing = await tx.researchAnnex.findFirst({
      where: { assignmentId, annexNumber: 27 },
    });
    if (existing) return existing.id;

    const created = await tx.researchAnnex.create({
      data: {
        submissionId,
        assignmentId,
        annexNumber: 27,
        status: "draft",
        data: {},
        createdBy,
      },
    });
    return created.id;
  }

  private async openQualificationCase(
    tx: Prisma.TransactionClient,
    submissionId: string,
    qualifierId: string,
  ) {
    const existing = await tx.qualificationCase.findUnique({
      where: { submissionId },
    });
    if (existing) return existing.id;

    const created = await tx.qualificationCase.create({
      data: { submissionId, qualifierId },
    });
    await tx.qualificationCycle.create({
      data: { qualificationId: created.id, cycleNumber: 1 },
    });
    return created.id;
  }

  async regenerateAnnexDocx(annexId: string) {
    const annex = await this.prisma.researchAnnex.findUnique({
      where: { id: annexId },
      include: {
        submission: {
          include: {
            student: true,
            documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
          },
        },
        assignment: { include: { stratifier: true } },
      },
    });
    if (!annex) return null;

    let memberName = "Miembro CEISH-Uleam";
    if (annex.completedBy) {
      const member = await this.prisma.user.findUnique({
        where: { id: annex.completedBy },
      });
      if (member) memberName = member.name;
    } else if (annex.assignment?.stratifier) {
      memberName = annex.assignment.stratifier.name;
    }

    const generated = await this.annexDocumentService.generateAnnexDocx({
      annexNumber: annex.annexNumber as 11 | 12 | 13 | 23 | 27,
      researchCode: annex.submission.researchCode,
      title: annex.submission.title,
      researcherName: annex.submission.student.name,
      memberName,
      data: annex.data as Record<string, unknown>,
      documents: annex.submission.documents.map((d) => ({
        name: d.documentName,
        uploadedAt: d.uploadedAt.toISOString(),
      })),
    });

    const docName = `Anexo-${annex.annexNumber}-${annex.submission.researchCode}.docx`;
    const docPath = `documents/annexes/${annex.id}/${docName}`;
    await this.minioService.uploadAnnexDocx(generated, docPath);

    return this.prisma.researchAnnex.update({
      where: { id: annex.id },
      data: {
        documentName: docName,
        documentPath: docPath,
        documentUpdatedAt: new Date(),
      },
    });
  }
}
