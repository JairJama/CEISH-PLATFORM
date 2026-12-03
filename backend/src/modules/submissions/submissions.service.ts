import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { MinioService } from "../../common/minio/minio.service";
import { CEISH_INTERNAL_ROLES } from "../../common/auth/session.util";
import { lockAccounts } from "../../common/auth/account-locks";
import {
  isConflictedMember,
  questionnaireConflictMembers,
  type QuestionnaireAnswers,
} from "../../common/questionnaire/conflicts";
import {
  isValidCedula,
  parseCollaboratorCedulas,
} from "../../common/questionnaire/collaborators";

const RESEARCH_TYPES = ["general", "scientific", "clinical", "social"] as const;
type ResearchType = (typeof RESEARCH_TYPES)[number];

const QUESTIONNAIRE_IDS = Array.from(
  { length: 68 },
  (_, index) => `q${index + 3}`,
).filter((id) => id !== "q36");

const CONDITIONAL_QUESTIONNAIRE_IDS: Record<
  string,
  (answers: Record<string, unknown>) => boolean
> = {
  q6: (answers) => normalizeAnswer(answers.q5) === "SÍ",
  q7: (answers) => normalizeAnswer(answers.q5) === "SÍ",
  q15: (answers) => normalizeAnswer(answers.q14) === "SÍ",
  q25: (answers) => normalizeAnswer(answers.q24).startsWith("SECUNDARIA"),
  q26: (answers) => normalizeAnswer(answers.q24).startsWith("PRIMARIA"),
  q27: (answers) => normalizeAnswer(answers.q26).startsWith("OBSERVACIONAL"),
  q28: (answers) =>
    ["CUANTITATIVO", "MIXTO"].includes(normalizeAnswer(answers.q27)),
  q29: (answers) =>
    ["CUALITATIVO", "MIXTO"].includes(normalizeAnswer(answers.q27)),
  q30: (answers) => normalizeAnswer(answers.q26).startsWith("DE INTERVENCIÓN"),
  q31: (answers) => normalizeAnswer(answers.q26).startsWith("ENSAYO CLÍNICO"),
  q33: (answers) => normalizeAnswer(answers.q32) === "SÍ",
  q42: (answers) => normalizeAnswer(answers.q41) === "SÍ",
  q43: (answers) =>
    normalizeAnswer(answers.q42).startsWith(
      "ES UNA MUESTRA BIOLÓGICA PREVIAMENTE RECOLECTADA",
    ),
  q44: (answers) =>
    normalizeAnswer(answers.q42).startsWith(
      "ES RECOLECTADA POR EL EQUIPO DE INVESTIGACIÓN",
    ),
  q45: (answers) =>
    normalizeAnswer(answers.q42).startsWith(
      "ES RECOLECTADA POR EL EQUIPO DE INVESTIGACIÓN",
    ),
  q46: (answers) =>
    normalizeAnswer(answers.q42).startsWith(
      "ES RECOLECTADA POR EL EQUIPO DE INVESTIGACIÓN",
    ),
  q47: (answers) => normalizeAnswer(answers.q41) === "SÍ",
  q48: (answers) => normalizeAnswer(answers.q47) === "SÍ",
  q49: (answers) =>
    normalizeAnswer(answers.q42).startsWith(
      "ES RECOLECTADA POR EL EQUIPO DE INVESTIGACIÓN",
    ),
  q50: (answers) => normalizeAnswer(answers.q49) === "TEMPORAL",
  q51: (answers) => normalizeAnswer(answers.q49) === "TEMPORAL",
  q52: (answers) => normalizeAnswer(answers.q49) === "INDEFINIDA",
  q54: (answers) => normalizeAnswer(answers.q53).startsWith("PRIMARIA"),
  q55: (answers) => normalizeAnswer(answers.q53).startsWith("PRIMARIA"),
  q56: (answers) => normalizeAnswer(answers.q53).startsWith("SECUNDARIA"),
  q58: (answers) => normalizeAnswer(answers.q57) === "SÍ",
  q62: (answers) => normalizeAnswer(answers.q61) === "IDENTIFICATIVO",
  q63: (answers) => normalizeAnswer(answers.q61) === "IDENTIFICATIVO",
  q65: (answers) =>
    normalizeAnswer(answers.q64).startsWith("ALMACENADOS DE FORMA INDEFINIDA"),
  q68: (answers) => normalizeAnswer(answers.q67) === "SÍ",
  q69: (answers) => normalizeAnswer(answers.q67) === "SÍ",
  q10: (answers) => normalizeAnswer(answers.q10_none) !== "SI",
};

function answerItems(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  if (value && typeof value === "object") {
    return Object.values(value).filter(
      (item): item is string => typeof item === "string",
    );
  }
  return [];
}

function normalizeAnswer(value: unknown): string {
  const [first] = answerItems(value)
    .map((item) => item.trim())
    .filter(Boolean);
  return first?.toUpperCase() ?? "";
}

function isRequiredQuestionnaireId(
  id: string,
  answers: Record<string, unknown>,
): boolean {
  if (id === "q1" || id === "q36") return false;
  return CONDITIONAL_QUESTIONNAIRE_IDS[id]?.(answers) ?? true;
}

function isFilledAnswer(value: unknown): boolean {
  return answerItems(value).some((item) => item.trim().length > 0);
}

function validateQuestionnaire(
  value: unknown,
): asserts value is QuestionnaireAnswers {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestException(
      "El cuestionario de la investigación es requerido",
    );
  }
  const answers = value as Record<string, unknown>;
  const missing = QUESTIONNAIRE_IDS.filter(
    (id) =>
      isRequiredQuestionnaireId(id, answers) && !isFilledAnswer(answers[id]),
  );
  if (missing.length > 0) {
    throw new BadRequestException(
      `El cuestionario está incompleto: faltan ${missing.length} respuesta(s) obligatoria(s) (${missing.join(", ")})`,
    );
  }
  for (const [id, answer] of Object.entries(answers)) {
    if (answerItems(answer).length === 0 && answer != null && answer !== "") {
      throw new BadRequestException(`Respuesta inválida en la pregunta ${id}`);
    }
  }
  const invalidCedulas = parseCollaboratorCedulas(answers.q10).filter(
    (cedula) => !isValidCedula(cedula),
  );
  if (invalidCedulas.length > 0) {
    throw new BadRequestException(
      "La pregunta 8 debe contener números de cédula de 10 dígitos (una cédula por tarjeta)",
    );
  }
}

export interface CreateSubmissionDto {
  studentId: string;
  researchType: ResearchType;
  title: string;
  comment?: string;
  questionnaire: QuestionnaireAnswers;
  documents: Array<{
    documentName: string;
    documentPath: string;
    mimeType: string;
    sizeBytes: number;
  }>;
}

export interface UpdateSubmissionDto {
  title?: string;
  comment?: string;
}

export interface SubmissionDocumentDto {
  documentName: string;
  documentPath: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly minioService: MinioService,
  ) {}

  async findMissingCedulas(cedulas: string[]): Promise<string[]> {
    const unique = Array.from(
      new Set(cedulas.map((c) => c.trim()).filter((c) => isValidCedula(c))),
    );
    if (unique.length === 0) return [];
    const found = await this.prisma.user.findMany({
      where: { cedula: { in: unique } },
      select: { cedula: true },
    });
    const foundSet = new Set(found.map((u) => u.cedula));
    return unique.filter((cedula) => !foundSet.has(cedula));
  }

  private mapSubmission(sub: any) {
    if (!sub) return null;
    const currentCycle = sub.qualificationCase?.cycles?.find(
      (c: any) => c.cycleNumber === sub.qualificationCase?.currentCycle,
    );
    const activeAnnex11 = sub.annexes?.find(
      (a: any) => a.annexNumber === 11 && a.status !== "voided",
    );

    return {
      id: sub.id,
      student_id: sub.studentId,
      student_name: sub.student?.name ?? "",
      research_code: sub.researchCode,
      research_type: sub.researchType,
      title: sub.title,
      document_name: sub.documentName,
      document_path: sub.documentPath,
      comment: sub.comment,
      status: sub.status,
      submitted_at: sub.submittedAt,
      reviewed_at: sub.reviewedAt,
      grade: sub.grade ? Number(sub.grade) : null,
      final_comment: sub.finalComment,
      classification_status: sub.classificationStatus,
      risk_level: sub.riskLevel,
      classified_at: sub.classifiedAt,
      qualification_id: sub.qualificationCase?.id ?? null,
      qualification_status: sub.qualificationCase?.status ?? null,
      qualification_cycle: sub.qualificationCase?.currentCycle ?? null,
      qualification_observations: currentCycle?.observations ?? null,
      correction_due_at: currentCycle?.correctionDueAt ?? null,
      documents: (sub.documents ?? []).map((d: any) => ({
        id: d.id,
        submission_id: d.submissionId,
        document_name: d.documentName,
        document_path: d.documentPath,
        mime_type: d.mimeType,
        size_bytes: Number(d.sizeBytes),
        uploaded_at: d.uploadedAt,
      })),
      annex_11_status: activeAnnex11?.status ?? null,
    };
  }

  async listSubmissions() {
    const list = await this.prisma.submission.findMany({
      include: {
        student: true,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
      },
      orderBy: { submittedAt: "desc" },
    });
    return list.map((s) => this.mapSubmission(s));
  }

  async listSubmissionsByStudent(studentId: string, all = false) {
    const ownedOrCollaborating = {
      OR: [{ studentId }, { collaborators: { some: { userId: studentId } } }],
    };
    if (all) {
      const list = await this.prisma.submission.findMany({
        where: ownedOrCollaborating,
        include: {
          student: true,
          documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
          qualificationCase: { include: { cycles: true } },
          annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
        },
        orderBy: { submittedAt: "desc" },
      });
      return list.map((s) => this.mapSubmission(s));
    }

    const single = await this.prisma.submission.findFirst({
      where: ownedOrCollaborating,
      include: {
        student: true,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
      },
      orderBy: { submittedAt: "desc" },
    });
    return this.mapSubmission(single);
  }

  async listAssignedSubmissionsForEvaluator(evaluatorId: string) {
    const assignments = await this.prisma.assignment.findMany({
      where: { teacherId: evaluatorId, student: { role: { name: "student" } } },
      select: { studentId: true },
    });
    const studentIds = assignments.map((a) => a.studentId);

    const list = await this.prisma.submission.findMany({
      where: { studentId: { in: studentIds } },
      include: {
        student: true,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
      },
      orderBy: { submittedAt: "desc" },
    });
    return list.map((s) => this.mapSubmission(s));
  }

  async getSubmissionById(id: string) {
    const sub = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        student: true,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: { where: { annexNumber: 11, status: { not: "voided" } } },
      },
    });
    return this.mapSubmission(sub);
  }

  async createSubmission(input: CreateSubmissionDto) {
    if (!RESEARCH_TYPES.includes(input.researchType)) {
      throw new BadRequestException("El tipo de investigación no es válido");
    }
    if (input.documents.length === 0) {
      throw new BadRequestException(
        "Debes adjuntar al menos un documento para crear la investigación",
      );
    }
    validateQuestionnaire(input.questionnaire);
    const primaryDocument = input.documents[0];
    if (!primaryDocument) {
      throw new BadRequestException("Se requiere al menos un documento");
    }

    return this.prisma
      .$transaction(async (tx) => {
        await lockAccounts(tx, [input.studentId], "share");
        const user = await tx.user.findUnique({
          where: {
            id: input.studentId,
            isActive: true,
            role: { name: "student" },
          },
        });
        if (!user) {
          throw new ForbiddenException(
            "Tu cuenta ya no tiene acceso de investigador",
          );
        }
        let createdSubmission: any = null;
        for (let attempt = 0; attempt < 50; attempt++) {
          const researchCode = `CEISH-${randomInt(10_000).toString().padStart(4, "0")}`;
          const exists = await tx.submission.findUnique({
            where: { researchCode },
          });
          if (!exists) {
            createdSubmission = await tx.submission.create({
              data: {
                studentId: input.studentId,
                researchCode,
                researchType: input.researchType,
                questionnaire: input.questionnaire as Prisma.InputJsonValue,
                title: input.title.trim(),
                documentName: primaryDocument.documentName,
                documentPath: primaryDocument.documentPath,
                comment: input.comment ?? "",
                status: "submitted",
                classificationStatus: "awaiting-assignment",
              },
            });
            break;
          }
        }

        if (!createdSubmission) {
          throw new ConflictException(
            "No se pudo generar un código CEISH único",
          );
        }

        // Guardar todos los documentos
        for (const doc of input.documents) {
          await tx.submissionDocument.create({
            data: {
              submissionId: createdSubmission.id,
              documentName: doc.documentName,
              documentPath: doc.documentPath,
              mimeType: doc.mimeType,
              sizeBytes: BigInt(doc.sizeBytes),
            },
          });
        }

        // Vincular colaboradores agregados por cédula en la pregunta 8
        const collaboratorCedulas = parseCollaboratorCedulas(
          input.questionnaire.q10,
          user.cedula,
        );
        if (collaboratorCedulas.length > 0) {
          const matchedUsers = await tx.user.findMany({
            where: { cedula: { in: collaboratorCedulas } },
            select: { id: true, cedula: true },
          });
          const userIdByCedula = new Map(
            matchedUsers.map((m) => [m.cedula as string, m.id]),
          );
          await tx.submissionCollaborator.createMany({
            data: collaboratorCedulas.map((cedula) => ({
              submissionId: createdSubmission.id,
              cedula,
              userId: userIdByCedula.get(cedula) ?? null,
              linkedAt: userIdByCedula.has(cedula) ? new Date() : null,
            })),
          });
        }

        // Preparar borrador del Anexo 11
        await tx.researchAnnex.create({
          data: {
            submissionId: createdSubmission.id,
            annexNumber: 11,
            status: "draft",
            data: {
              researchCode: createdSubmission.researchCode,
              title: createdSubmission.title,
              researcherName: user.name,
              researcherEmail: user.email,
              documents: input.documents.map((d) => ({
                name: d.documentName,
                sizeBytes: d.sizeBytes,
              })),
            },
            createdBy: input.studentId,
          },
        });

        // Asignar primer miembro CEISH con menor carga activa
        const members = await tx.user.findMany({
          where: {
            isActive: true,
            role: { name: { in: CEISH_INTERNAL_ROLES } },
          },
          include: {
            stratificationTasks: {
              include: { submission: true },
            },
          },
        });

        if (members.length > 0) {
          const loads = members.map((m) => {
            const activeCount = m.stratificationTasks.filter(
              (st) => st.submission.classificationStatus !== "classified",
            ).length;
            return { id: m.id, activeCount };
          });

          const conflictMembers = questionnaireConflictMembers(
            input.questionnaire,
          );
          const eligibleLoads = loads.filter((load) => {
            const member = members.find((item) => item.id === load.id);
            return member && !isConflictedMember(member.name, conflictMembers);
          });

          while (eligibleLoads.length > 0) {
            const minLoad = Math.min(
              ...eligibleLoads.map((l) => l.activeCount),
            );
            const candidates = eligibleLoads.filter(
              (l) => l.activeCount === minLoad,
            );
            const selected = candidates[randomInt(candidates.length)];
            await lockAccounts(tx, [selected.id], "share");
            const member = await tx.user.findUnique({
              where: {
                id: selected.id,
                isActive: true,
                role: { name: { in: CEISH_INTERNAL_ROLES } },
              },
              select: { name: true },
            });
            if (!member || isConflictedMember(member.name, conflictMembers)) {
              eligibleLoads.splice(eligibleLoads.indexOf(selected), 1);
              continue;
            }

            await tx.stratificationAssignment.create({
              data: {
                submissionId: createdSubmission.id,
                stratifierId: selected.id,
                roundNumber: 1,
              },
            });

            await tx.submission.update({
              where: { id: createdSubmission.id },
              data: { classificationStatus: "awaiting-first" },
            });
            break;
          }
        }

        return createdSubmission.id;
      })
      .then((id) => this.getSubmissionById(id));
  }

  private async getEditableSubmissionOrThrow(
    id: string,
    userId: string,
    forbiddenMessage: string,
  ) {
    const current = await this.prisma.submission.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Entrega no encontrada");
    if (current.studentId !== userId)
      throw new ForbiddenException(forbiddenMessage);
    if (
      !["awaiting-assignment", "awaiting-first"].includes(
        current.classificationStatus,
      )
    ) {
      throw new ConflictException(
        "No se puede modificar una entrega cuya estratificación ya comenzó",
      );
    }
    return current;
  }

  async updateSubmission(id: string, dto: UpdateSubmissionDto, userId: string) {
    await this.getEditableSubmissionOrThrow(
      id,
      userId,
      "No puedes modificar esta entrega",
    );

    await this.prisma.submission.update({
      where: { id },
      data: {
        title: dto.title?.trim() ?? undefined,
        comment: dto.comment !== undefined ? dto.comment : undefined,
      },
    });

    return this.getSubmissionById(id);
  }

  async addDocument(id: string, userId: string, doc: SubmissionDocumentDto) {
    const current = await this.getEditableSubmissionOrThrow(
      id,
      userId,
      "No puedes modificar esta entrega",
    );

    await this.prisma.submissionDocument.create({
      data: {
        submissionId: id,
        documentName: doc.documentName,
        documentPath: doc.documentPath,
        mimeType: doc.mimeType,
        sizeBytes: BigInt(doc.sizeBytes),
      },
    });

    if (!current.documentPath) {
      await this.prisma.submission.update({
        where: { id },
        data: {
          documentName: doc.documentName,
          documentPath: doc.documentPath,
        },
      });
    }

    return this.getSubmissionById(id);
  }

  async removeDocument(id: string, documentId: string, userId: string) {
    const current = await this.getEditableSubmissionOrThrow(
      id,
      userId,
      "No puedes modificar esta entrega",
    );

    const documents = await this.prisma.submissionDocument.findMany({
      where: { submissionId: id },
    });
    const target = documents.find((d) => d.id === documentId);
    if (!target) throw new NotFoundException("Documento no encontrado");
    if (documents.length <= 1) {
      throw new BadRequestException("Debes mantener al menos un documento");
    }

    await this.prisma.submissionDocument.delete({ where: { id: documentId } });
    await this.minioService.removeObject(target.documentPath);

    if (current.documentPath === target.documentPath) {
      const next = documents.find((d) => d.id !== documentId);
      if (next) {
        await this.prisma.submission.update({
          where: { id },
          data: {
            documentName: next.documentName,
            documentPath: next.documentPath,
          },
        });
      }
    }

    return this.getSubmissionById(id);
  }

  async deleteSubmission(id: string, userId: string) {
    await this.getEditableSubmissionOrThrow(
      id,
      userId,
      "No puedes eliminar esta entrega",
    );
    await this.prisma.submission.delete({ where: { id } });
    return { ok: true };
  }

  async getSubmissionDocument(id: string) {
    return this.prisma.submissionDocument.findUnique({ where: { id } });
  }

  async canAccessSubmission(
    userId: string,
    role: string,
    submissionId: string,
  ): Promise<boolean> {
    if (role === "admin") return true;
    const sub = await this.prisma.submission.findUnique({
      where: { id: submissionId },
    });
    if (!sub) return false;
    if (role === "student") {
      if (sub.studentId === userId) return true;
      const collaboration = await this.prisma.submissionCollaborator.findFirst({
        where: { submissionId, userId },
      });
      return !!collaboration;
    }

    // Evaluator
    const hasReviewAssignment = await this.prisma.assignment.findFirst({
      where: {
        teacherId: userId,
        studentId: sub.studentId,
        student: { role: { name: "student" } },
      },
    });
    if (hasReviewAssignment) return true;

    const hasStratAssignment =
      await this.prisma.stratificationAssignment.findFirst({
        where: { stratifierId: userId, submissionId },
      });
    if (hasStratAssignment) return true;

    const hasQualAssignment = await this.prisma.qualificationCase.findFirst({
      where: { qualifierId: userId, submissionId },
    });
    return !!hasQualAssignment;
  }
}
