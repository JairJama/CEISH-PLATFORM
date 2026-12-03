import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  AnnexDocumentService,
  RISK_CATEGORY_LABELS,
} from "../../common/annexes/annex-document.service";
import { MinioService } from "../../common/minio/minio.service";
import {
  ANNEX_12_CRITERIA,
  Annex12ChecklistItem,
  Annex12CriterionResult,
} from "../../common/annexes/annex12.constants";
import { researchFacts } from "../../common/questionnaire/research-facts";

export type QualificationReviewDecision =
  | "approved"
  | "corrections-required"
  | "cancelled";

export interface QualificationReviewInput {
  decision: QualificationReviewDecision;
  observations: string;
  checklist: Array<{
    id: string;
    result: Annex12CriterionResult;
    observations: string;
  }>;
}

const CORRECTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** El Anexo 11 es la carta de exención: solo aplica a investigación sin riesgo. */
function approvalAnnexNumber(riskLevel: string | null): 11 | 13 {
  return riskLevel && riskLevel !== "no-risk" ? 13 : 11;
}

@Injectable()
export class QualificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly annexDocumentService: AnnexDocumentService,
    private readonly minioService: MinioService,
  ) {}

  private normalizeChecklist(
    input: QualificationReviewInput["checklist"],
  ): Annex12ChecklistItem[] | null {
    const allowedResults = new Set<Annex12CriterionResult>([
      "complies",
      "does-not-comply",
    ]);
    const byId = new Map(input.map((item) => [item.id, item]));
    if (
      byId.size !== ANNEX_12_CRITERIA.length ||
      input.length !== ANNEX_12_CRITERIA.length
    )
      return null;

    const normalized: Annex12ChecklistItem[] = [];
    for (const definition of ANNEX_12_CRITERIA) {
      const item = byId.get(definition.id);
      if (!item || !allowedResults.has(item.result)) return null;
      normalized.push({
        ...definition,
        result: item.result,
        observations: String(item.observations ?? "").trim(),
      });
    }
    return normalized;
  }

  // ── Vencimiento del plazo de correcciones ───────────────

  /**
   * Cierra los casos cuyo plazo de 30 días venció y emite el Anexo 13 de
   * investigación anulada. Para una nueva revisión el investigador debe
   * presentar la investigación desde el inicio.
   */
  async expireOverdueQualifications() {
    const now = new Date();
    const overdueCycles = await this.prisma.qualificationCycle.findMany({
      where: {
        correctionDueAt: { lt: now },
        qualification: { status: "corrections-required" },
      },
      include: { qualification: true },
    });

    const annexIds: string[] = [];
    for (const cycle of overdueCycles) {
      if (cycle.cycleNumber !== cycle.qualification.currentCycle) continue;
      const annexId = await this.prisma
        .$transaction((tx) =>
          this.expireCase(tx, cycle.qualificationId, cycle.id, now),
        )
        .catch(() => null);
      if (annexId) annexIds.push(annexId);
    }

    await Promise.allSettled(
      annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );
  }

  /** Marca el caso como vencido y emite el Anexo 13 de anulación. */
  private async expireCase(
    tx: Prisma.TransactionClient,
    qualificationId: string,
    cycleId: string,
    now: Date,
  ): Promise<string | null> {
    const qc = await tx.qualificationCase.findUnique({
      where: { id: qualificationId },
      include: {
        submission: {
          include: { student: { include: { researcherProfile: true } } },
        },
      },
    });
    if (!qc || qc.status === "expired") return null;

    await tx.qualificationCase.update({
      where: { id: qc.id },
      data: { status: "expired", updatedAt: now, completedAt: now },
    });

    const existing13 = await tx.researchAnnex.findFirst({
      where: {
        submissionId: qc.submissionId,
        annexNumber: 13,
        status: { not: "voided" },
      },
    });
    if (existing13) return null;

    const priorCount = await tx.researchAnnex.count({
      where: {
        submissionId: qc.submissionId,
        annexNumber: 12,
        status: { not: "voided" },
      },
    });

    const annex13 = await tx.researchAnnex.create({
      data: {
        submissionId: qc.submissionId,
        qualificationCycleId: cycleId,
        annexNumber: 13,
        status: "completed",
        data: {
          revisionNumber: priorCount,
          decision: "expired",
          affiliation: this.affiliationOf(qc),
          reviewedAt: now.toISOString(),
          generalObservations:
            "El plazo de 30 días para entregar las correcciones venció sin respuesta del investigador.",
        },
        // La anulación la declara el sistema al vencer el plazo.
        createdBy: qc.qualifierId,
        completedBy: qc.qualifierId,
        completedAt: now,
      },
    });
    return annex13.id;
  }

  private affiliationOf(qc: {
    submission: {
      questionnaire: Prisma.JsonValue;
      researchType: string;
      student: { researcherProfile: { affiliation: string } | null };
    };
  }): string {
    const facts = researchFacts(
      (qc.submission.questionnaire as Record<string, unknown>) ?? {},
      qc.submission.researchType,
      qc.submission.student.researcherProfile?.affiliation ?? "",
    );
    return facts.careerOrInstitute;
  }

  async ensureQualificationCasesForNoRiskResearch() {
    const noRiskSubmissions = await this.prisma.submission.findMany({
      where: {
        classificationStatus: "classified",
        riskLevel: "no-risk",
        qualificationCase: null,
      },
      include: {
        stratifications: { where: { roundNumber: 1 } },
      },
    });

    for (const sub of noRiskSubmissions) {
      const stratifierId = sub.stratifications[0]?.stratifierId;
      if (stratifierId) {
        const qc = await this.prisma.qualificationCase.create({
          data: {
            submissionId: sub.id,
            qualifierId: stratifierId,
          },
        });
        await this.prisma.qualificationCycle.create({
          data: {
            qualificationId: qc.id,
            cycleNumber: 1,
          },
        });
      }
    }
  }

  // ── Consulta ────────────────────────────────────────────

  async listTasks(qualifierId: string) {
    await this.ensureQualificationCasesForNoRiskResearch();
    await this.expireOverdueQualifications();

    const cases = await this.prisma.qualificationCase.findMany({
      where: {
        OR: [{ qualifierId }, { secondQualifierId: qualifierId }],
      },
      include: {
        qualifier: true,
        secondQualifier: true,
        submission: {
          include: {
            student: true,
            documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
            annexes: {
              where: {
                annexNumber: { in: [11, 12, 13] },
                status: "completed",
              },
              include: { qualificationCycle: true },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            },
          },
        },
        cycles: { orderBy: { cycleNumber: "asc" } },
      },
      orderBy: [{ updatedAt: "desc" }],
    });

    return cases.map((qc) => {
      const currentCycle = qc.cycles.find(
        (c) => c.cycleNumber === qc.currentCycle,
      );
      const annexes = qc.submission.annexes
        .filter((a) => a.annexNumber !== 11 || a.qualificationCycleId !== null)
        .map((a) => {
          const data = (a.data as Record<string, unknown>) ?? {};
          return {
            id: a.id,
            annexNumber: a.annexNumber as 11 | 12 | 13,
            cycleNumber: a.qualificationCycle?.cycleNumber ?? null,
            revisionNumber: (data.revisionNumber as number) ?? null,
            decision: (data.decision as string) ?? null,
            issuedBy: (data.issuedBy as string) ?? null,
            createdAt: a.createdAt,
            documentName: a.documentName ?? `Anexo-${a.annexNumber}.docx`,
            documentReady: !!a.documentPath,
          };
        });

      return {
        id: qc.id,
        submission_id: qc.submissionId,
        qualifier_id: qc.qualifierId,
        qualifier_name: qc.qualifier.name,
        second_qualifier_id: qc.secondQualifierId,
        second_qualifier_name: qc.secondQualifier?.name ?? null,
        is_second_evaluator: qc.secondQualifierId === qualifierId,
        peer_name:
          qc.secondQualifierId === qualifierId
            ? qc.qualifier.name
            : (qc.secondQualifier?.name ?? null),
        status: qc.status,
        current_cycle: qc.currentCycle,
        updated_at: qc.updatedAt,
        research_code: qc.submission.researchCode,
        title: qc.submission.title,
        document_name: qc.submission.documentName,
        risk_level: qc.submission.riskLevel,
        questionnaire: qc.submission.questionnaire,
        researcher_name: qc.submission.student.name,
        researcher_email: qc.submission.student.email,
        documents: qc.submission.documents.map((d) => ({
          id: d.id,
          submission_id: d.submissionId,
          document_name: d.documentName,
          document_path: d.documentPath,
          mime_type: d.mimeType,
          size_bytes: Number(d.sizeBytes),
          uploaded_at: d.uploadedAt,
        })),
        cycle_id: currentCycle?.id ?? "",
        cycle_status: currentCycle?.status ?? "",
        observations: currentCycle?.observations ?? "",
        correction_due_at: currentCycle?.correctionDueAt ?? null,
        correction_document_name: currentCycle?.correctionDocumentName ?? null,
        correction_submitted_at: currentCycle?.correctionSubmittedAt ?? null,
        cycles: qc.cycles.map((cycle) => ({
          id: cycle.id,
          cycle_number: cycle.cycleNumber,
          status: cycle.status,
          observations: cycle.observations,
          correction_due_at: cycle.correctionDueAt,
          correction_document_name: cycle.correctionDocumentName,
          correction_submitted_at: cycle.correctionSubmittedAt,
          reviewed_at: cycle.reviewedAt,
          created_at: cycle.createdAt,
        })),
        annexes,
      };
    });
  }

  // ── Emisión del Anexo 12 y resoluciones ─────────────────

  async reviewQualification(
    qualificationId: string,
    qualifierId: string,
    input: QualificationReviewInput,
  ) {
    const checklist = this.normalizeChecklist(input.checklist);
    if (!checklist) {
      throw new BadRequestException(
        "Completa todos los criterios del checklist",
      );
    }
    // Un criterio en "No cumple" exige su observación: es lo que el
    // investigador debe corregir.
    if (
      checklist.some(
        (item) => item.result === "does-not-comply" && !item.observations,
      )
    ) {
      throw new BadRequestException(
        "Cada criterio marcado como «No cumple» necesita su observación",
      );
    }

    const observations = input.observations.trim();
    const hasObservations = input.decision !== "approved";

    if (
      hasObservations &&
      (!observations || !checklist.some((i) => i.result === "does-not-comply"))
    ) {
      throw new BadRequestException(
        "Completa todos los criterios y mantén la decisión consistente con el checklist",
      );
    }
    if (
      !hasObservations &&
      checklist.some((i) => i.result === "does-not-comply")
    ) {
      throw new BadRequestException(
        "Completa todos los criterios y mantén la decisión consistente con el checklist",
      );
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      const qc = await tx.qualificationCase.findUnique({
        where: { id: qualificationId },
        include: {
          submission: {
            include: {
              student: { include: { researcherProfile: true } },
              collaborators: { include: { user: true } },
            },
          },
          cycles: true,
        },
      });

      if (!qc) throw new NotFoundException("Calificación no encontrada");
      if (
        qc.qualifierId !== qualifierId &&
        qc.secondQualifierId !== qualifierId
      ) {
        throw new ForbiddenException(
          "Esta evaluación fue reasignada a otro miembro CEISH",
        );
      }
      if (!["pending-review", "resubmitted"].includes(qc.status)) {
        throw new ConflictException(
          "Esta investigación no está disponible para revisión",
        );
      }
      if (input.decision === "cancelled" && qc.status !== "resubmitted") {
        throw new ConflictException(
          "El evaluador solo puede anular el caso después de recibir correcciones",
        );
      }

      const currentCycle = qc.cycles.find(
        (c) => c.cycleNumber === qc.currentCycle,
      );
      if (!currentCycle)
        throw new NotFoundException("Ciclo de calificación no encontrado");

      let annexCycleId = currentCycle.id;
      let annexCycleNumber = qc.currentCycle;
      const now = new Date();

      if (input.decision === "approved") {
        await tx.qualificationCycle.update({
          where: { id: currentCycle.id },
          data: { status: "approved", observations: "", reviewedAt: now },
        });
        await tx.qualificationCase.update({
          where: { id: qc.id },
          data: { status: "approved", updatedAt: now, completedAt: now },
        });
      } else if (input.decision === "cancelled") {
        await tx.qualificationCycle.update({
          where: { id: currentCycle.id },
          data: { status: "reviewed", observations, reviewedAt: now },
        });
        await tx.qualificationCase.update({
          where: { id: qc.id },
          data: {
            status: "cancelled",
            updatedAt: now,
            cancelledAt: now,
            completedAt: now,
          },
        });
      } else {
        // corrections-required
        if (qc.status === "resubmitted") {
          await tx.qualificationCycle.update({
            where: { id: currentCycle.id },
            data: { status: "reviewed", reviewedAt: now },
          });

          const nextCycleNumber = qc.currentCycle + 1;
          const due = new Date(Date.now() + CORRECTION_WINDOW_MS);
          const newCycle = await tx.qualificationCycle.create({
            data: {
              qualificationId: qc.id,
              cycleNumber: nextCycleNumber,
              status: "corrections-required",
              observations,
              correctionDueAt: due,
              reviewedAt: now,
            },
          });
          annexCycleId = newCycle.id;
          annexCycleNumber = nextCycleNumber;

          await tx.qualificationCase.update({
            where: { id: qc.id },
            data: {
              status: "corrections-required",
              currentCycle: nextCycleNumber,
              updatedAt: now,
            },
          });
        } else {
          const due = new Date(Date.now() + CORRECTION_WINDOW_MS);
          await tx.qualificationCycle.update({
            where: { id: currentCycle.id },
            data: {
              status: "corrections-required",
              observations,
              correctionDueAt: due,
              reviewedAt: now,
            },
          });
          await tx.qualificationCase.update({
            where: { id: qc.id },
            data: { status: "corrections-required", updatedAt: now },
          });
        }
      }

      // Conteo de revisiones previas del Anexo 12
      const priorCount = await tx.researchAnnex.count({
        where: {
          submissionId: qc.submissionId,
          annexNumber: 12,
          status: { not: "voided" },
        },
      });
      const revisionNumber = priorCount + 1;
      const evaluator = await tx.user.findUnique({
        where: { id: qualifierId },
        select: { name: true },
      });
      const facts = researchFacts(
        (qc.submission.questionnaire as Record<string, unknown>) ?? {},
        qc.submission.researchType,
        qc.submission.student.researcherProfile?.affiliation ?? "",
      );
      const riskLabel = qc.submission.riskLevel
        ? RISK_CATEGORY_LABELS[qc.submission.riskLevel]
        : null;

      const annex12Data = {
        revisionNumber,
        cycleNumber: annexCycleNumber,
        decision: input.decision,
        hasObservations,
        generalObservations: observations,
        checklist,
        issuedBy: evaluator?.name ?? null,
        issuedById: qualifierId,
        // Información general: toda sale del cuestionario del investigador.
        researchType: facts.researchType,
        riskLevel: qc.submission.riskLevel,
        riskLevelLabel: riskLabel,
        careerOrInstitute: facts.careerOrInstitute,
        affiliation: facts.careerOrInstitute,
        location: facts.location,
        sponsor: facts.sponsor,
        involvedInstitutions: facts.involvedInstitutions,
        responsibleInstitutions: facts.responsibleInstitutions,
        funding: facts.funding,
        startDate: facts.startDate,
        endDate: facts.endDate,
        projectSummary: facts.generalObjective,
        researcherId: qc.submission.student.cedula ?? "No registrada",
        researcherDegree: "No aplica",
        coResearchers: qc.submission.collaborators.map((collaborator) => ({
          name: collaborator.user?.name ?? "Investigador no registrado",
          cedula: collaborator.cedula,
          degree: "No aplica",
        })),
        receivedAt: qc.submission.submittedAt.toISOString(),
        reviewedAt: now.toISOString(),
      };

      const annex12 = await tx.researchAnnex.create({
        data: {
          submissionId: qc.submissionId,
          qualificationCycleId: annexCycleId,
          annexNumber: 12,
          status: "completed",
          data: annex12Data as unknown as Prisma.InputJsonValue,
          createdBy: qualifierId,
          completedBy: qualifierId,
          completedAt: now,
        },
      });

      const annexIds = [annex12.id];
      const resolutionData = {
        revisionNumber,
        affiliation: facts.careerOrInstitute,
        riskLevelLabel: riskLabel,
        reviewedAt: now.toISOString(),
        issuedBy: evaluator?.name ?? null,
      };

      if (input.decision === "approved") {
        // Sin riesgo: carta de exención (Anexo 11). Riesgo mínimo o mayor al
        // mínimo: carta de aprobación definitiva (Anexo 13).
        const annexNumber = approvalAnnexNumber(qc.submission.riskLevel);
        const draft = await tx.researchAnnex.findFirst({
          where: {
            submissionId: qc.submissionId,
            annexNumber,
            status: "draft",
          },
        });

        if (draft) {
          const updated = await tx.researchAnnex.update({
            where: { id: draft.id },
            data: {
              status: "completed",
              qualificationCycleId: annexCycleId,
              completedBy: qualifierId,
              completedAt: now,
              updatedAt: now,
              data: {
                ...(draft.data as Record<string, unknown>),
                ...resolutionData,
                decision: "approved",
              } as unknown as Prisma.InputJsonValue,
            },
          });
          annexIds.push(updated.id);
        } else {
          const created = await tx.researchAnnex.create({
            data: {
              submissionId: qc.submissionId,
              qualificationCycleId: annexCycleId,
              annexNumber,
              status: "completed",
              data: {
                ...resolutionData,
                decision: "approved",
              } as unknown as Prisma.InputJsonValue,
              createdBy: qualifierId,
              completedBy: qualifierId,
              completedAt: now,
            },
          });
          annexIds.push(created.id);
        }
      }

      if (input.decision === "cancelled") {
        const annex13 = await tx.researchAnnex.create({
          data: {
            submissionId: qc.submissionId,
            qualificationCycleId: annexCycleId,
            annexNumber: 13,
            status: "completed",
            data: {
              ...resolutionData,
              decision: "cancelled",
              generalObservations: observations,
            } as unknown as Prisma.InputJsonValue,
            createdBy: qualifierId,
            completedBy: qualifierId,
            completedAt: now,
          },
        });
        annexIds.push(annex13.id);
      }

      return {
        result: input.decision,
        annexIds,
        approvalAnnex: approvalAnnexNumber(qc.submission.riskLevel),
      };
    });

    // Regenerar documentos Word de los anexos emitidos
    await Promise.allSettled(
      outcome.annexIds.map((id) => this.regenerateAnnexDocx(id)),
    );

    let message =
      "Anexo 12 emitido; el investigador tiene 30 días para responder";
    if (outcome.result === "approved") {
      message = `Anexos 12 y ${outcome.approvalAnnex} emitidos: investigación aprobada`;
    } else if (outcome.result === "cancelled") {
      message = "Anexos 12 y 13 emitidos: investigación anulada";
    }

    return { result: outcome.result, message };
  }

  // ── Correcciones del investigador ───────────────────────

  async submitCorrection(
    qualificationId: string,
    researcherId: string,
    documentName: string,
    documentPath: string,
  ) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const qc = await tx.qualificationCase.findUnique({
        where: { id: qualificationId },
        include: { submission: true, cycles: true },
      });
      if (!qc || qc.submission.studentId !== researcherId) {
        throw new NotFoundException("Calificación no encontrada");
      }
      if (qc.status !== "corrections-required") {
        throw new ConflictException(
          "La investigación no está esperando correcciones",
        );
      }

      const currentCycle = qc.cycles.find(
        (c) => c.cycleNumber === qc.currentCycle,
      );
      if (!currentCycle) throw new NotFoundException("Ciclo no encontrado");

      if (
        !currentCycle.correctionDueAt ||
        currentCycle.correctionDueAt.getTime() < Date.now()
      ) {
        const annexId = await this.expireCase(
          tx,
          qc.id,
          currentCycle.id,
          new Date(),
        );
        return { expiredAnnexId: annexId };
      }

      await tx.qualificationCycle.update({
        where: { id: currentCycle.id },
        data: {
          status: "resubmitted",
          correctionDocumentName: documentName,
          correctionDocumentPath: documentPath,
          correctionSubmittedAt: new Date(),
        },
      });

      await tx.qualificationCase.update({
        where: { id: qc.id },
        data: { status: "resubmitted", updatedAt: new Date() },
      });

      return { message: "Informe enviado para una nueva revisión" };
    });

    if ("expiredAnnexId" in outcome) {
      if (outcome.expiredAnnexId) {
        await this.regenerateAnnexDocx(outcome.expiredAnnexId).catch(
          () => undefined,
        );
      }
      throw new GoneException(
        "El plazo de 30 días venció y la investigación fue anulada mediante el Anexo 13",
      );
    }

    return { message: outcome.message };
  }

  async getCorrectionDocument(cycleId: string) {
    const cycle = await this.prisma.qualificationCycle.findUnique({
      where: { id: cycleId },
      include: {
        qualification: {
          include: { submission: true },
        },
      },
    });
    if (!cycle || !cycle.correctionDocumentPath) return null;

    return {
      documentPath: cycle.correctionDocumentPath,
      documentName:
        cycle.correctionDocumentName ??
        `Correcciones-ciclo-${cycle.cycleNumber}.pdf`,
      submissionId: cycle.qualification.submissionId,
      researcherId: cycle.qualification.submission.studentId,
      qualifierId: cycle.qualification.qualifierId,
      secondQualifierId: cycle.qualification.secondQualifierId,
    };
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

    const revision =
      annex.annexNumber === 12 &&
      typeof (annex.data as Record<string, unknown>)?.revisionNumber ===
        "number"
        ? `-Revision-${String((annex.data as Record<string, unknown>).revisionNumber).padStart(2, "0")}`
        : "";
    const docName = `Anexo-${annex.annexNumber}-${annex.submission.researchCode}${revision}.docx`;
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
