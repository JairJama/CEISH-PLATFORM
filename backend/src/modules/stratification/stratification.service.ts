import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomInt } from "node:crypto";
import { PrismaService } from "../../common/prisma/prisma.service";
import { CEISH_INTERNAL_ROLES } from "../../common/auth/session.util";
import { lockAccounts } from "../../common/auth/account-locks";
import {
  AnnexDocumentService,
  RISK_CATEGORY_LABELS,
  RISK_CATEGORY_TEMPLATE_INDICATORS,
} from "../../common/annexes/annex-document.service";
import { MinioService } from "../../common/minio/minio.service";

export interface Annex27Input {
  riskCategory: string;
  criteria: Array<{
    indicator: string;
    answer: "yes" | "no";
    observations: string;
  }>;
}

const RESEARCH_TYPE_LABELS: Record<string, string> = {
  general: "General",
  scientific: "Científica",
  clinical: "Clínica",
  social: "Social",
};

function questionnaireText(
  questionnaire: Record<string, unknown>,
  id: string,
): string {
  const value = questionnaire[id];
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value.filter((item) => typeof item === "string").join(", ");
  }
  return "";
}

// Pregunta 24: PRIMARIA/SECUNDARIA. Según cuál se eligió, el cuestionario
// despliega la 26 (tipo de investigación primaria) o la 25 (secundaria).
// Esa es la clasificación real; el research_type de la submission ("general")
// solo queda como respaldo si el cuestionario no tiene esta información.
function deriveResearchType(
  questionnaire: Record<string, unknown>,
  submissionResearchType: string,
): string {
  const q24 = questionnaireText(questionnaire, "q24").toUpperCase();
  if (q24.startsWith("PRIMARIA")) {
    const q26 = questionnaireText(questionnaire, "q26");
    if (q26) return q26;
  } else if (q24.startsWith("SECUNDARIA")) {
    const q25 = questionnaireText(questionnaire, "q25");
    if (q25) return q25;
  }
  return RESEARCH_TYPE_LABELS[submissionResearchType] ?? submissionResearchType;
}

@Injectable()
export class StratificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly annexDocumentService: AnnexDocumentService,
    private readonly minioService: MinioService,
  ) {}

  async listStratificationTasks(stratifierId: string) {
    const assignments = await this.prisma.stratificationAssignment.findMany({
      where: { stratifierId },
      include: {
        submission: {
          include: {
            student: true,
            documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
            annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
          },
        },
        annexes: {
          where: { annexNumber: { in: [23, 27] } },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: [
        { submission: { classificationStatus: "asc" } },
        { assignedAt: "desc" },
      ],
    });

    return assignments.map((sa) => {
      const activeAnnex11 = sa.submission.annexes?.[0];
      // Importante: una reasignación (por conflicto de interés) conserva el
      // mismo StratificationAssignment, solo cambia stratifierId. Si no
      // filtráramos por completedBy/createdBy, el nuevo evaluador heredaría
      // el Anexo 23 con conflicto (o un borrador de Anexo 27) que dejó el
      // evaluador anterior en esa misma asignación.
      const annex23 = sa.annexes.find(
        (a) =>
          a.annexNumber === 23 &&
          a.status === "completed" &&
          a.completedBy === sa.stratifierId,
      );
      const annex27 = sa.annexes.find(
        (a) =>
          a.annexNumber === 27 &&
          a.status !== "voided" &&
          a.createdBy === sa.stratifierId,
      );

      const conflictData = (annex23?.data as Record<string, unknown>) ?? null;
      const hasConflict = conflictData
        ? (conflictData.hasConflict as boolean)
        : null;

      return {
        id: sa.id,
        submission_id: sa.submissionId,
        stratifier_id: sa.stratifierId,
        round_number: sa.roundNumber,
        risk_level: sa.riskLevel,
        assigned_at: sa.assignedAt,
        decided_at: sa.decidedAt,
        research_code: sa.submission.researchCode,
        research_type: deriveResearchType(
          (sa.submission.questionnaire as Record<string, unknown>) ?? {},
          sa.submission.researchType,
        ),
        title: sa.submission.title,
        document_name: sa.submission.documentName,
        researcher_name: sa.submission.student.name,
        researcher_email: sa.submission.student.email,
        researcher_cedula: sa.submission.student.cedula,
        questionnaire: sa.submission.questionnaire,
        classification_status: sa.submission.classificationStatus,
        final_risk_level: sa.submission.riskLevel,
        documents: sa.submission.documents.map((d) => ({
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
        annex_11_data: (activeAnnex11?.data as Record<string, unknown>) ?? null,
        annex_23_id: annex23?.id ?? null,
        has_conflict: hasConflict,
        conflict_data: conflictData,
        annex_27_id: annex27?.id ?? null,
        annex_27_status: annex27?.status ?? null,
        annex_27_data: (annex27?.data as Record<string, unknown>) ?? null,
      };
    });
  }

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
      data: { data: mergedData as any, updatedAt: new Date() },
    });

    return { message: "Borrador del Anexo 11 guardado" };
  }

  async declareConflict(
    assignmentId: string,
    stratifierId: string,
    input: { hasConflict: boolean },
  ) {
    const assignment = await this.prisma.stratificationAssignment.findFirst({
      where: { id: assignmentId, stratifierId },
      include: { submission: true, stratifier: true },
    });
    if (!assignment) throw new NotFoundException("Asignación no encontrada");
    if (
      ["classified", "cancelled"].includes(
        assignment.submission.classificationStatus,
      )
    ) {
      throw new ConflictException("Esta investigación ya fue clasificada");
    }

    // Siempre es Manta, en la fecha de la firma: no depende del usuario.
    const placeDate = `Manta, ${new Date().toLocaleDateString("es-EC")}`;

    const annex23 = await this.prisma.researchAnnex.create({
      data: {
        submissionId: assignment.submissionId,
        assignmentId: assignment.id,
        annexNumber: 23,
        status: "completed",
        data: {
          placeDate,
          hasConflict: input.hasConflict,
          memberName: assignment.stratifier.name,
          researchCode: assignment.submission.researchCode,
          researchTitle: assignment.submission.title,
        },
        createdBy: stratifierId,
        completedBy: stratifierId,
        completedAt: new Date(),
      },
    });

    // Generar documento Word del Anexo 23 y subirlo a MinIO
    await this.regenerateAnnexDocx(annex23.id);

    if (!input.hasConflict) {
      // Crear borrador del Anexo 27 si no existe
      const existing27 = await this.prisma.researchAnnex.findFirst({
        where: {
          assignmentId: assignment.id,
          annexNumber: 27,
          status: { not: "voided" },
        },
      });
      if (!existing27) {
        await this.prisma.researchAnnex.create({
          data: {
            submissionId: assignment.submissionId,
            assignmentId: assignment.id,
            annexNumber: 27,
            status: "draft",
            data: {},
            createdBy: stratifierId,
          },
        });
      }

      return {
        result: "cleared",
        message: "Anexo 23 registrado. Ya puedes completar el Anexo 27.",
      };
    }

    // Hay conflicto: Reasignar a otro evaluador
    const candidates = await this.prisma.user.findMany({
      where: {
        id: { not: stratifierId },
        isActive: true,
        role: { name: { in: CEISH_INTERNAL_ROLES } },
      },
      include: {
        stratificationTasks: {
          include: { submission: true },
        },
      },
    });

    // Excluir miembros que ya hayan tenido conflicto en esta investigación
    const conflictedUsers = await this.prisma.researchAnnex.findMany({
      where: {
        submissionId: assignment.submissionId,
        annexNumber: 23,
        status: "completed",
      },
      select: { completedBy: true, data: true },
    });
    const excludedIds = new Set(
      conflictedUsers
        .filter(
          (c) =>
            (c.data as Record<string, unknown>)?.hasConflict === true &&
            c.completedBy,
        )
        .map((c) => c.completedBy as string),
    );
    excludedIds.add(stratifierId);

    const eligible = candidates.filter((c) => !excludedIds.has(c.id));

    const loads = eligible.map((m) => {
      const activeCount = m.stratificationTasks.filter(
        (st) =>
          !["classified", "cancelled"].includes(
            st.submission.classificationStatus,
          ),
      ).length;
      return { id: m.id, activeCount };
    });
    return this.prisma.$transaction(async (tx) => {
      while (loads.length > 0) {
        const minLoad = Math.min(...loads.map((load) => load.activeCount));
        const bestCandidates = loads.filter(
          (load) => load.activeCount === minLoad,
        );
        const selected = bestCandidates[randomInt(bestCandidates.length)];
        await lockAccounts(tx, [selected.id], "share");
        const member = await tx.user.findUnique({
          where: {
            id: selected.id,
            isActive: true,
            role: { name: { in: CEISH_INTERNAL_ROLES } },
          },
          select: { id: true },
        });
        if (!member) {
          loads.splice(loads.indexOf(selected), 1);
          continue;
        }

        await tx.stratificationAssignment.update({
          where: { id: assignment.id },
          data: {
            stratifierId: selected.id,
            assignedAt: new Date(),
            riskLevel: null,
            decidedAt: null,
          },
        });
        await tx.submission.update({
          where: { id: assignment.submissionId },
          data: { classificationStatus: "awaiting-first" },
        });
        return {
          result: "reassigned",
          message:
            "Conflicto registrado. La investigación fue reasignada a otro miembro CEISH.",
        };
      }

      await tx.submission.update({
        where: { id: assignment.submissionId },
        data: { classificationStatus: "awaiting-assignment" },
      });
      return {
        result: "unavailable",
        message:
          "Conflicto registrado, pero no hay otro miembro CEISH disponible.",
      };
    });
  }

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

    const assignment = await this.prisma.stratificationAssignment.findFirst({
      where: { id: assignmentId, stratifierId },
      include: {
        submission: { include: { student: true } },
        annexes: { where: { annexNumber: { in: [23, 27] } } },
      },
    });
    if (!assignment) throw new NotFoundException("Asignación no encontrada");
    if (assignment.submission.classificationStatus === "cancelled") {
      throw new ConflictException(
        "Esta investigación ya fue clasificada o cancelada",
      );
    }

    const clearedConflict = assignment.annexes.find(
      (a) =>
        a.annexNumber === 23 &&
        a.status === "completed" &&
        (a.data as Record<string, unknown>)?.hasConflict === false,
    );
    if (!clearedConflict) {
      throw new ConflictException(
        "Primero debes completar el Anexo 23 sin conflicto de interés",
      );
    }

    let annex27Id: string | null = null;

    await this.prisma.$transaction(async (tx) => {
      // Los casos históricos pueden tener el Anexo 23 completado antes de que
      // el flujo empezara a crear el borrador 27 automáticamente. Serializamos
      // por asignación para recuperar ese estado sin crear emisiones duplicadas.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${assignment.id}))
      `;

      const existingAnnex27 = await tx.researchAnnex.findFirst({
        where: {
          assignmentId: assignment.id,
          annexNumber: 27,
          status: { not: "voided" },
        },
        orderBy: { createdAt: "desc" },
      });
      // Los datos generales del Anexo 27 ya se recogieron al subir la
      // investigación (cuestionario) o al registrar al investigador; no se
      // vuelven a pedir manualmente al evaluador.
      const questionnaire =
        (assignment.submission.questionnaire as Record<string, unknown>) ?? {};
      const annexData = {
        criteria: annex.criteria,
        riskCategory: annex.riskCategory,
        researchType: deriveResearchType(
          questionnaire,
          assignment.submission.researchType,
        ),
        location: questionnaireText(questionnaire, "q18"),
        responsibleInstitutions: questionnaireText(questionnaire, "q19"),
        principalInvestigatorId:
          assignment.submission.student.cedula ?? "No registrada",
        finalRiskLevel: annex.riskCategory,
      };

      if (existingAnnex27) {
        const updatedAnnex27 = await tx.researchAnnex.update({
          where: { id: existingAnnex27.id },
          data: {
            status: "completed",
            data: annexData,
            completedBy: stratifierId,
            completedAt: new Date(),
            updatedAt: new Date(),
          },
        });
        annex27Id = updatedAnnex27.id;
      } else {
        const recoveredAnnex27 = await tx.researchAnnex.create({
          data: {
            submissionId: assignment.submissionId,
            assignmentId: assignment.id,
            annexNumber: 27,
            status: "completed",
            data: annexData,
            createdBy: stratifierId,
            completedBy: stratifierId,
            completedAt: new Date(),
          },
        });
        annex27Id = recoveredAnnex27.id;
      }

      await tx.stratificationAssignment.update({
        where: { id: assignment.id },
        data: { riskLevel: annex.riskCategory, decidedAt: new Date() },
      });

      await tx.submission.update({
        where: { id: assignment.submissionId },
        data: {
          classificationStatus: "classified",
          riskLevel: annex.riskCategory,
          classifiedAt: new Date(),
        },
      });

      // Crear caso de calificación
      let qualCase = await tx.qualificationCase.findUnique({
        where: { submissionId: assignment.submissionId },
      });
      if (!qualCase) {
        qualCase = await tx.qualificationCase.create({
          data: {
            submissionId: assignment.submissionId,
            qualifierId: stratifierId,
          },
        });
        await tx.qualificationCycle.create({
          data: {
            qualificationId: qualCase.id,
            cycleNumber: 1,
          },
        });
      }
    });

    // Generar DOCX del Anexo 27
    await this.regenerateAnnexDocx(annex27Id!);

    return {
      result: "classified",
      message: `Anexo 27 completado: investigación clasificada como "${RISK_CATEGORY_LABELS[annex.riskCategory]}"`,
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
    } else if (annex.assignment?.stratifier) {
      memberName = annex.assignment.stratifier.name;
    }

    const generated = await this.annexDocumentService.generateAnnexDocx({
      annexNumber: annex.annexNumber as any,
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
