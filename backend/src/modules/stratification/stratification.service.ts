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

/** Categorías que exigen un segundo estratificador y evaluación entre dos. */
const DUAL_RISK_CATEGORIES = new Set(["minimal-risk", "greater-than-minimal"]);

/**
 * Etapa de la asignación tal como la ve su miembro CEISH. El cliente solo
 * dibuja la pantalla correspondiente; el servidor decide.
 */
export type StratificationStage =
  | "cancelled"
  | "withdrawn"
  | "conflict"
  | "conflicted"
  | "waiting-peer-conflict"
  | "stratify"
  | "waiting-stratification"
  | "agreement"
  | "waiting-agreement"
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
  roundNumber: number;
  status: string;
  conflictRound: number;
  riskLevel: string | null;
  agreement: string | null;
};

function annexData(annex: { data: Prisma.JsonValue }): Record<string, unknown> {
  return (annex.data as Record<string, unknown>) ?? {};
}

/** Las emisiones anteriores al flujo de dos estratificadores son de la ronda 1. */
function declarationRound(annex: { data: Prisma.JsonValue }): number {
  const raw = annexData(annex).declarationRound;
  return typeof raw === "number" ? raw : 1;
}

/** Anexo 23 que el miembro vigente de la asignación firmó en la ronda vigente. */
function currentDeclaration(
  annexes: AnnexRow[],
  assignment: AssignmentRow,
): AnnexRow | null {
  return (
    annexes.find(
      (annex) =>
        annex.annexNumber === 23 &&
        annex.status === "completed" &&
        annex.completedBy === assignment.stratifierId &&
        declarationRound(annex) === assignment.conflictRound,
    ) ?? null
  );
}

function hasConflictOf(annex: AnnexRow | null): boolean | null {
  if (!annex) return null;
  return annexData(annex).hasConflict === true;
}

/** Anexo 27 vigente (no anulado) de la asignación indicada. */
function activeAnnex27(
  annexes: AnnexRow[],
  assignmentId: string | undefined,
): AnnexRow | null {
  if (!assignmentId) return null;
  return (
    annexes.find(
      (annex) =>
        annex.annexNumber === 27 &&
        annex.assignmentId === assignmentId &&
        annex.status !== "voided",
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
    siblings: AssignmentRow[],
    annexes: AnnexRow[],
  ): StratificationStage {
    if (classificationStatus === "cancelled") return "cancelled";
    if (assignment.status === "withdrawn") return "withdrawn";
    if (classificationStatus === "classified") return "done";

    const declaration = currentDeclaration(annexes, assignment);
    if (!declaration) return "conflict";
    if (hasConflictOf(declaration)) return "conflicted";

    const peer = siblings.find(
      (item) => item.id !== assignment.id && item.status === "active",
    );
    if (peer && !currentDeclaration(annexes, peer)) {
      return "waiting-peer-conflict";
    }

    const firstRound = siblings.find(
      (item) => item.roundNumber === 1 && item.status === "active",
    );
    const annex27 = activeAnnex27(annexes, firstRound?.id);
    const stratified = annex27?.status === "completed";

    if (assignment.roundNumber === 1) {
      if (!stratified) return "stratify";
      return peer ? "waiting-agreement" : "stratify";
    }

    if (!stratified) return "waiting-stratification";
    return assignment.agreement ? "waiting-stratification" : "agreement";
  }

  // ── Autocuración de asignaciones ────────────────────────

  /**
   * Completa el segundo estratificador de las investigaciones que quedaron en
   * `awaiting-second` sin reemplazo disponible en su momento (por ejemplo,
   * porque todos los miembros elegibles estaban inactivos).
   */
  async ensureSecondStratifiers() {
    const pending = await this.prisma.submission.findMany({
      where: {
        classificationStatus: { in: ["awaiting-second", "awaiting-consensus"] },
      },
      select: {
        id: true,
        questionnaire: true,
        stratifications: {
          select: {
            id: true,
            stratifierId: true,
            status: true,
            roundNumber: true,
            conflictRound: true,
          },
        },
      },
    });

    for (const submission of pending) {
      const hasSecond = submission.stratifications.some(
        (item) => item.roundNumber === 2 && item.status === "active",
      );
      if (hasSecond) continue;

      await this.prisma
        .$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${submission.id}))`;
          const assigned = await this.assignSecondStratifier(
            tx,
            submission.id,
            (submission.questionnaire as QuestionnaireAnswers) ?? {},
            submission.stratifications,
          );
          if (!assigned) return;
          // Entró un miembro nuevo: la ronda de Anexo 23 vuelve a abrirse.
          await tx.submission.update({
            where: { id: submission.id },
            data: { classificationStatus: "awaiting-second" },
          });
        })
        .catch(() => undefined);
    }
  }

  /**
   * Activa (o reactiva) la asignación de ronda 2 con un miembro elegible.
   * Devuelve `null` cuando no hay ningún miembro CEISH disponible.
   */
  private async assignSecondStratifier(
    tx: Prisma.TransactionClient,
    submissionId: string,
    questionnaire: QuestionnaireAnswers,
    siblings: Array<{
      id: string;
      stratifierId: string;
      roundNumber: number;
      status: string;
      conflictRound: number;
    }>,
  ): Promise<{ stratifierId: string; conflictRound: number } | null> {
    const memberId = await pickCeishMember(tx, {
      questionnaire,
      submissionId,
      excludeIds: siblings.map((item) => item.stratifierId),
    });
    if (!memberId) return null;

    const firstRound = siblings.find((item) => item.roundNumber === 1);
    const conflictRound =
      Math.max(1, ...siblings.map((item) => item.conflictRound)) + 1;
    const secondRound = siblings.find((item) => item.roundNumber === 2);

    if (secondRound) {
      await tx.stratificationAssignment.update({
        where: { id: secondRound.id },
        data: {
          stratifierId: memberId,
          status: "active",
          conflictRound,
          agreement: null,
          agreementAt: null,
          riskLevel: null,
          decidedAt: null,
          assignedAt: new Date(),
        },
      });
    } else {
      await tx.stratificationAssignment.create({
        data: {
          submissionId,
          stratifierId: memberId,
          roundNumber: 2,
          conflictRound,
        },
      });
    }

    // Los dos miembros firman un Anexo 23 nuevo en la ronda que se abre.
    if (firstRound) {
      await tx.stratificationAssignment.update({
        where: { id: firstRound.id },
        data: { conflictRound, agreement: null, agreementAt: null },
      });
    }

    return { stratifierId: memberId, conflictRound };
  }

  // ── Consulta ────────────────────────────────────────────

  async listStratificationTasks(stratifierId: string) {
    await this.ensureSecondStratifiers();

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
            stratifications: { include: { stratifier: true } },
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
      const siblings = submission.stratifications as unknown as AssignmentRow[];
      const questionnaire =
        (submission.questionnaire as Record<string, unknown>) ?? {};

      const activeAnnex11 = annexes.find(
        (annex) => annex.annexNumber === 11 && annex.status !== "voided",
      );
      const firstRound = siblings.find(
        (item) => item.roundNumber === 1 && item.status === "active",
      );
      const annex27 = activeAnnex27(annexes, firstRound?.id);
      const declaration = currentDeclaration(annexes, sa as AssignmentRow);
      const peerAssignment = submission.stratifications.find(
        (item) => item.id !== sa.id && item.status === "active",
      );
      const peerDeclaration = peerAssignment
        ? currentDeclaration(annexes, peerAssignment as AssignmentRow)
        : null;

      const stage = this.resolveStage(
        submission.classificationStatus,
        sa as AssignmentRow,
        siblings,
        annexes,
      );

      return {
        id: sa.id,
        submission_id: sa.submissionId,
        stratifier_id: sa.stratifierId,
        round_number: sa.roundNumber,
        assignment_status: sa.status,
        conflict_round: sa.conflictRound,
        risk_level: sa.riskLevel,
        agreement: sa.agreement,
        agreement_at: sa.agreementAt,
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
          firstRound?.riskLevel ??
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
              declaration_round: declarationRound(annex),
              round_number: (data.roundNumber as number) ?? null,
              created_at: annex.createdAt,
            };
          })
          .reverse(),
        annex_27_id: annex27?.id ?? null,
        annex_27_status: annex27?.status ?? null,
        annex_27_data: annex27 ? annexData(annex27) : null,
        annex_27_history: annexes
          .filter((annex) => annex.annexNumber === 27)
          .map((annex) => {
            const data = annexData(annex);
            return {
              id: annex.id,
              status: annex.status,
              risk_category: (data.riskCategory as string) ?? null,
              superseded_reason: (data.supersededReason as string) ?? null,
              created_at: annex.createdAt,
              completed_at: annex.completedAt,
            };
          })
          .filter((item) => item.status !== "draft")
          .reverse(),
        peer: peerAssignment
          ? {
              id: peerAssignment.id,
              name: peerAssignment.stratifier.name,
              email: peerAssignment.stratifier.email,
              round_number: peerAssignment.roundNumber,
              has_conflict: hasConflictOf(peerDeclaration),
              agreement: peerAssignment.agreement,
            }
          : null,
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
      where: { id: assignmentId, stratifierId, status: "active" },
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
        where: { id: assignmentId, stratifierId, status: "active" },
        include: { submission: true, stratifier: true },
      });
      if (!assignment) {
        throw new NotFoundException(
          "Esta asignación ya no te corresponde. Vuelve a cargar la bandeja para ver su estado actual.",
        );
      }

      // Los dos estratificadores pueden declarar a la vez: serializamos por
      // investigación para que cada uno vea el estado del otro.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assignment.submissionId}))`;

      const submission = await tx.submission.findUniqueOrThrow({
        where: { id: assignment.submissionId },
      });
      if (
        ["classified", "cancelled"].includes(submission.classificationStatus)
      ) {
        throw new ConflictException("Esta investigación ya fue clasificada");
      }

      const siblings = await tx.stratificationAssignment.findMany({
        where: { submissionId: assignment.submissionId },
      });
      const current = siblings.find((item) => item.id === assignment.id)!;
      const annexes = (await tx.researchAnnex.findMany({
        where: {
          submissionId: assignment.submissionId,
          annexNumber: { in: [23, 27] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })) as AnnexRow[];

      if (currentDeclaration(annexes, current)) {
        throw new ConflictException(
          "Ya registraste tu declaración de conflicto en esta ronda",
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
            declarationRound: current.conflictRound,
            roundNumber: current.roundNumber,
          },
          createdBy: stratifierId,
          completedBy: stratifierId,
          completedAt: new Date(),
        },
      });

      if (!input.hasConflict) {
        return {
          annexIds: [annex23.id],
          ...(await this.applyClearedConflict(
            tx,
            submission.id,
            current,
            siblings,
            annexes,
            stratifierId,
          )),
        };
      }

      return {
        annexIds: [annex23.id],
        ...(await this.applyDeclaredConflict(
          tx,
          submission.id,
          (submission.questionnaire as QuestionnaireAnswers) ?? {},
          current,
          siblings,
          annexes,
          stratifierId,
        )),
      };
    });

    await Promise.allSettled(
      outcome.annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );
    return { result: outcome.result, message: outcome.message };
  }

  /** El miembro declaró que no tiene conflicto. */
  private async applyClearedConflict(
    tx: Prisma.TransactionClient,
    submissionId: string,
    current: AssignmentRow,
    siblings: AssignmentRow[],
    annexes: AnnexRow[],
    stratifierId: string,
  ): Promise<{ result: string; message: string }> {
    const peer = siblings.find(
      (item) => item.id !== current.id && item.status === "active",
    );

    if (!peer) {
      await this.ensureAnnex27Draft(tx, submissionId, current, stratifierId);
      return {
        result: "cleared",
        message: "Anexo 23 registrado. Ya puedes completar el Anexo 27.",
      };
    }

    if (!currentDeclaration(annexes, peer)) {
      return {
        result: "waiting-peer",
        message:
          "Anexo 23 registrado. El otro miembro estratificador todavía está declarando su conflicto de interés.",
      };
    }

    // Los dos quedaron sin conflicto: se abre la revisión del Anexo 27.
    await tx.submission.update({
      where: { id: submissionId },
      data: { classificationStatus: "awaiting-consensus" },
    });
    return {
      result: "cleared-both",
      message:
        current.roundNumber === 1
          ? "Anexo 23 registrado. Los dos miembros quedaron sin conflicto; el miembro agregado debe revisar tu Anexo 27."
          : "Anexo 23 registrado. Los dos miembros quedaron sin conflicto; ya puedes revisar la estratificación del Anexo 27.",
    };
  }

  /** El miembro declaró conflicto: entra un reemplazo y se reinicia la ronda. */
  private async applyDeclaredConflict(
    tx: Prisma.TransactionClient,
    submissionId: string,
    questionnaire: QuestionnaireAnswers,
    current: AssignmentRow,
    siblings: AssignmentRow[],
    annexes: AnnexRow[],
    stratifierId: string,
  ): Promise<{ result: string; message: string }> {
    const replacement = await pickCeishMember(tx, {
      questionnaire,
      submissionId,
      excludeIds: siblings.map((item) => item.stratifierId),
    });

    if (!replacement) {
      if (current.roundNumber === 1) {
        await tx.submission.update({
          where: { id: submissionId },
          data: { classificationStatus: "awaiting-assignment" },
        });
      }
      return {
        result: "unavailable",
        message:
          "Conflicto registrado, pero no hay otro miembro CEISH disponible. Administración debe reasignar el caso.",
      };
    }

    const nextRound =
      Math.max(...siblings.map((item) => item.conflictRound)) + 1;
    const now = new Date();

    if (current.roundNumber === 2) {
      // Reemplazo del miembro agregado: los dos firman un Anexo 23 nuevo.
      await tx.stratificationAssignment.update({
        where: { id: current.id },
        data: {
          stratifierId: replacement,
          assignedAt: now,
          conflictRound: nextRound,
          agreement: null,
          agreementAt: null,
          riskLevel: null,
          decidedAt: null,
        },
      });
      await tx.stratificationAssignment.updateMany({
        where: { submissionId, status: "active", roundNumber: 1 },
        data: { conflictRound: nextRound, agreement: null, agreementAt: null },
      });
      await tx.submission.update({
        where: { id: submissionId },
        data: { classificationStatus: "awaiting-second" },
      });
      return {
        result: "reassigned",
        message:
          "Conflicto registrado. Entró otro miembro CEISH y los dos estratificadores deben firmar un Anexo 23 nuevo.",
      };
    }

    // El estratificador original queda fuera: su dictamen de riesgo se anula,
    // el miembro agregado se retira y el reemplazo estratifica desde cero.
    const voided = await this.voidActiveAnnex27(
      tx,
      current.id,
      annexes,
      stratifierId,
      "stratifier-replaced",
    );
    await tx.stratificationAssignment.update({
      where: { id: current.id },
      data: {
        stratifierId: replacement,
        assignedAt: now,
        conflictRound: nextRound,
        riskLevel: null,
        decidedAt: null,
        agreement: null,
        agreementAt: null,
      },
    });
    await tx.stratificationAssignment.updateMany({
      where: { submissionId, roundNumber: 2, status: "active" },
      data: { status: "withdrawn", agreement: null, agreementAt: null },
    });
    await tx.submission.update({
      where: { id: submissionId },
      data: { classificationStatus: "awaiting-first", riskLevel: null },
    });

    return {
      result: "reassigned",
      message: voided
        ? "Conflicto registrado. La estratificación se anuló y la investigación pasó a otro miembro CEISH."
        : "Conflicto registrado. La investigación fue reasignada a otro miembro CEISH.",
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
        where: { id: assignmentId, stratifierId, status: "active" },
        include: { submission: { include: { student: true } } },
      });
      if (!assignment) {
        throw new NotFoundException(
          "Esta asignación ya no te corresponde. Vuelve a cargar la bandeja para ver su estado actual.",
        );
      }
      if (assignment.roundNumber !== 1) {
        throw new ConflictException(
          "El Anexo 27 lo emite el estratificador original; tú debes revisarlo y aceptarlo o rechazarlo",
        );
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assignment.submissionId}))`;

      const submission = assignment.submission;
      if (submission.classificationStatus === "cancelled") {
        throw new ConflictException("Esta investigación fue cancelada");
      }
      // Una investigación ya clasificada puede corregir los indicadores del
      // Anexo 27, pero no cambiar de categoría: eso reabriría una evaluación
      // en curso con otros evaluadores.
      if (
        submission.classificationStatus === "classified" &&
        submission.riskLevel !== annex.riskCategory
      ) {
        throw new ConflictException(
          "La investigación ya fue clasificada; no se puede cambiar su categoría de riesgo",
        );
      }

      const siblings = await tx.stratificationAssignment.findMany({
        where: { submissionId: assignment.submissionId },
      });
      const current = siblings.find((item) => item.id === assignment.id)!;
      const annexes = (await tx.researchAnnex.findMany({
        where: {
          submissionId: assignment.submissionId,
          annexNumber: { in: [23, 27] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })) as AnnexRow[];

      const declaration = currentDeclaration(annexes, current);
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
        stratificationRound: current.conflictRound,
      };

      const existing = activeAnnex27(annexes, current.id);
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
            assignmentId: current.id,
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

      await tx.stratificationAssignment.update({
        where: { id: current.id },
        data: { riskLevel: annex.riskCategory, decidedAt: now },
      });

      if (!DUAL_RISK_CATEGORIES.has(annex.riskCategory)) {
        // Sin riesgo: un solo estratificador y un solo evaluador.
        await tx.stratificationAssignment.updateMany({
          where: {
            submissionId: assignment.submissionId,
            roundNumber: 2,
            status: "active",
          },
          data: { status: "withdrawn", agreement: null, agreementAt: null },
        });
        await tx.submission.update({
          where: { id: assignment.submissionId },
          data: {
            classificationStatus: "classified",
            riskLevel: annex.riskCategory,
            classifiedAt: now,
          },
        });
        await this.openQualificationCase(tx, assignment.submissionId, {
          qualifierId: stratifierId,
          secondQualifierId: null,
        });

        return {
          annexIds: [annex27Id],
          result: "classified",
          message: `Anexo 27 completado: investigación clasificada como "${RISK_CATEGORY_LABELS[annex.riskCategory]}"`,
        };
      }

      // Riesgo mínimo o mayor al mínimo: se necesita un segundo estratificador.
      const activeSecond = siblings.find(
        (item) => item.roundNumber === 2 && item.status === "active",
      );
      if (activeSecond) {
        // Re-estratificación tras un desacuerdo: el mismo miembro vuelve a
        // decidir sobre la nueva emisión del Anexo 27.
        await tx.stratificationAssignment.update({
          where: { id: activeSecond.id },
          data: { agreement: null, agreementAt: null },
        });
        await tx.submission.update({
          where: { id: assignment.submissionId },
          data: { classificationStatus: "awaiting-consensus", riskLevel: null },
        });
        return {
          annexIds: [annex27Id],
          result: "awaiting-consensus",
          message: `Anexo 27 reemitido como "${RISK_CATEGORY_LABELS[annex.riskCategory]}". El miembro agregado debe revisar la nueva estratificación.`,
        };
      }

      const assigned = await this.assignSecondStratifier(
        tx,
        assignment.submissionId,
        (submission.questionnaire as QuestionnaireAnswers) ?? {},
        siblings,
      );
      await tx.submission.update({
        where: { id: assignment.submissionId },
        data: { classificationStatus: "awaiting-second", riskLevel: null },
      });

      return {
        annexIds: [annex27Id],
        result: "awaiting-second",
        message: assigned
          ? `Anexo 27 completado como "${RISK_CATEGORY_LABELS[annex.riskCategory]}". Se agregó un segundo estratificador: los dos deben firmar un Anexo 23 nuevo.`
          : `Anexo 27 completado como "${RISK_CATEGORY_LABELS[annex.riskCategory]}", pero no hay otro miembro CEISH disponible para el segundo dictamen.`,
      };
    });

    await Promise.allSettled(
      outcome.annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );
    return { result: outcome.result, message: outcome.message };
  }

  // ── Consenso sobre la estratificación ───────────────────

  async declareAgreement(
    assignmentId: string,
    stratifierId: string,
    input: { agrees: boolean },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Se distingue cada motivo: la pantalla del miembro puede traer datos
      // viejos y el mensaje tiene que decirle qué cambió, no "no tienes
      // asignación".
      const own = await tx.stratificationAssignment.findFirst({
        where: { id: assignmentId, stratifierId },
        include: { submission: true },
      });
      if (!own) {
        throw new NotFoundException(
          "Esta asignación ya no te corresponde. Vuelve a cargar la bandeja para ver su estado actual.",
        );
      }
      if (own.roundNumber !== 2) {
        throw new ConflictException(
          "Eres el estratificador original de esta investigación: el consenso lo declara el miembro agregado.",
        );
      }
      if (own.status !== "active") {
        throw new ConflictException(
          "Tu segundo dictamen se retiró porque la estratificación cambió a «sin riesgo». Vuelve a cargar la bandeja.",
        );
      }
      if (own.agreement) {
        throw new ConflictException(
          own.agreement === "agree"
            ? "Ya registraste tu acuerdo con esta estratificación."
            : "Ya registraste tu desacuerdo; espera el nuevo Anexo 27 del estratificador original.",
        );
      }
      const assignment = own;

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assignment.submissionId}))`;

      const submission = await tx.submission.findUniqueOrThrow({
        where: { id: assignment.submissionId },
      });
      if (submission.classificationStatus !== "awaiting-consensus") {
        throw new ConflictException(
          submission.classificationStatus === "classified"
            ? "Esta investigación ya quedó clasificada y pasó a evaluación."
            : "La estratificación todavía no está lista para tu revisión. Vuelve a cargar la bandeja para ver el paso pendiente.",
        );
      }

      const siblings = await tx.stratificationAssignment.findMany({
        where: { submissionId: assignment.submissionId },
      });
      const current = siblings.find((item) => item.id === assignment.id)!;
      const firstRound = siblings.find(
        (item) => item.roundNumber === 1 && item.status === "active",
      );
      if (!firstRound) {
        throw new ConflictException(
          "La investigación no tiene un estratificador original activo",
        );
      }

      const annexes = (await tx.researchAnnex.findMany({
        where: {
          submissionId: assignment.submissionId,
          annexNumber: { in: [23, 27] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })) as AnnexRow[];

      const declaration = currentDeclaration(annexes, current);
      if (!declaration || hasConflictOf(declaration)) {
        throw new ConflictException(
          "Primero debes firmar tu Anexo 23 sin conflicto de interés",
        );
      }

      const annex27 = activeAnnex27(annexes, firstRound.id);
      if (!annex27 || annex27.status !== "completed") {
        throw new ConflictException(
          "Todavía no hay un Anexo 27 emitido para revisar",
        );
      }

      const now = new Date();
      const riskLevel =
        (annexData(annex27).riskCategory as string) ?? firstRound.riskLevel;

      if (!input.agrees) {
        await tx.stratificationAssignment.update({
          where: { id: current.id },
          data: {
            agreement: "disagree",
            agreementAt: now,
            riskLevel: null,
            decidedAt: null,
          },
        });
        await this.voidActiveAnnex27(
          tx,
          firstRound.id,
          annexes,
          stratifierId,
          "second-stratifier-disagreement",
        );
        await tx.stratificationAssignment.update({
          where: { id: firstRound.id },
          data: { riskLevel: null, decidedAt: null },
        });
        await this.ensureAnnex27Draft(
          tx,
          assignment.submissionId,
          firstRound,
          firstRound.stratifierId,
        );
        await tx.submission.update({
          where: { id: assignment.submissionId },
          data: { classificationStatus: "awaiting-first", riskLevel: null },
        });

        return {
          result: "restratify",
          message:
            "Desacuerdo registrado. El estratificador original debe emitir un Anexo 27 nuevo.",
        };
      }

      await tx.stratificationAssignment.update({
        where: { id: current.id },
        data: {
          agreement: "agree",
          agreementAt: now,
          riskLevel,
          decidedAt: now,
        },
      });
      await tx.submission.update({
        where: { id: assignment.submissionId },
        data: {
          classificationStatus: "classified",
          riskLevel,
          classifiedAt: now,
        },
      });
      await this.openQualificationCase(tx, assignment.submissionId, {
        qualifierId: firstRound.stratifierId,
        secondQualifierId: current.stratifierId,
      });

      return {
        result: "classified",
        message: `Acuerdo registrado: la investigación queda clasificada como "${RISK_CATEGORY_LABELS[riskLevel ?? "no-risk"]}" y pasa a evaluación con los dos miembros.`,
      };
    });
  }

  // ── Utilidades internas ─────────────────────────────────

  private async ensureAnnex27Draft(
    tx: Prisma.TransactionClient,
    submissionId: string,
    assignment: { id: string },
    createdBy: string,
  ) {
    const existing = await tx.researchAnnex.findFirst({
      where: {
        assignmentId: assignment.id,
        annexNumber: 27,
        status: { not: "voided" },
      },
    });
    if (existing) return existing.id;

    const created = await tx.researchAnnex.create({
      data: {
        submissionId,
        assignmentId: assignment.id,
        annexNumber: 27,
        status: "draft",
        data: {},
        createdBy,
      },
    });
    return created.id;
  }

  /**
   * Anula el Anexo 27 vigente conservando el documento emitido: el historial
   * guarda cada estratificación que dejó de tener efecto y por qué.
   */
  private async voidActiveAnnex27(
    tx: Prisma.TransactionClient,
    assignmentId: string,
    annexes: AnnexRow[],
    actorId: string,
    reason: string,
  ): Promise<boolean> {
    const annex27 = activeAnnex27(annexes, assignmentId);
    if (!annex27 || annex27.status !== "completed") return false;

    await tx.researchAnnex.update({
      where: { id: annex27.id },
      data: {
        status: "voided",
        updatedAt: new Date(),
        data: {
          ...annexData(annex27),
          supersededAt: new Date().toISOString(),
          supersededBy: actorId,
          supersededReason: reason,
        } as Prisma.InputJsonValue,
      },
    });
    return true;
  }

  private async openQualificationCase(
    tx: Prisma.TransactionClient,
    submissionId: string,
    evaluators: { qualifierId: string; secondQualifierId: string | null },
  ) {
    const existing = await tx.qualificationCase.findUnique({
      where: { submissionId },
    });
    if (existing) {
      await tx.qualificationCase.update({
        where: { id: existing.id },
        data: {
          secondQualifierId:
            evaluators.secondQualifierId === existing.qualifierId
              ? null
              : evaluators.secondQualifierId,
          updatedAt: new Date(),
        },
      });
      return existing.id;
    }

    const created = await tx.qualificationCase.create({
      data: {
        submissionId,
        qualifierId: evaluators.qualifierId,
        secondQualifierId:
          evaluators.secondQualifierId === evaluators.qualifierId
            ? null
            : evaluators.secondQualifierId,
      },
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
