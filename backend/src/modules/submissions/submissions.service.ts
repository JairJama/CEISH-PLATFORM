import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { getCurriculum } from "../users/curriculum";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { MinioService } from "../../common/minio/minio.service";
import { lockAccounts } from "../../common/auth/account-locks";
import { lockIdentityAssignments } from "../../common/committee/identity-conflict";
import { assignWaitingConsents } from "../../common/committee/representative-selection";
import { startStratification } from "./start-stratification";
import { requiresConsent, saveConsent, latestConsent } from "./consent";
import type { QuestionnaireAnswers } from "../../common/questionnaire/conflicts";
import {
  isValidCedula,
  parseCollaboratorCedulas,
} from "../../common/questionnaire/collaborators";

const RESEARCH_TYPES = ["general", "scientific", "clinical", "social"] as const;
type ResearchType = (typeof RESEARCH_TYPES)[number];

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

function validateQuestionnaire(
  value: unknown,
): asserts value is QuestionnaireAnswers {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length === 0
  ) {
    throw new BadRequestException(
      "El cuestionario de la investigación es requerido",
    );
  }
  // Validación general. La regla específica de q66 se comprueba al crear la solicitud.
  const answers = value as Record<string, unknown>;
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
      where: {
        cedula: { in: unique },
        isActive: true,
        role: { name: "student" },
      },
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
    // Sin riesgo la aprobación es la carta de exención (Anexo 11); con riesgo
    // mínimo o mayor al mínimo es la resolución definitiva (Anexo 13).
    const approvalAnnexNumber =
      sub.riskLevel && sub.riskLevel !== "no-risk" ? 13 : 11;
    const approvalAnnex = sub.annexes?.find(
      (a: any) =>
        a.annexNumber === approvalAnnexNumber &&
        a.status === "completed" &&
        (a.data?.decision ?? "approved") === "approved",
    );
    // El Anexo 13 también comunica la anulación del caso.
    const closureAnnex = sub.annexes?.find(
      (a: any) =>
        a.annexNumber === 13 &&
        a.status === "completed" &&
        ["cancelled", "expired"].includes(a.data?.decision),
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
      consent: sub.consentVersions?.[0] ?? null,
      risk_level: sub.riskLevel,
      classified_at: sub.classifiedAt,
      qualification_id: sub.qualificationCase?.id ?? null,
      qualification_status: sub.qualificationCase?.status ?? null,
      qualification_cycle: sub.qualificationCase?.currentCycle ?? null,
      qualification_observations: currentCycle?.observations ?? null,
      correction_due_at: currentCycle?.correctionDueAt ?? null,
      collaborators: (sub.collaborators ?? []).map((c: any) => ({
        cedula: c.cedula,
        name: c.user?.name ?? null,
      })),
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
      approval_annex_number: approvalAnnexNumber,
      approval_annex_id: approvalAnnex?.id ?? null,
      approval_annex_status: approvalAnnex ? "completed" : null,
      closure_annex_id: closureAnnex?.id ?? null,
      closure_annex_decision: closureAnnex?.data?.decision ?? null,
    };
  }

  async listSubmissions() {
    const list = await this.prisma.submission.findMany({
      include: {
        student: true,
        collaborators: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "asc" as const },
        },
        consentVersions: latestConsent,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: {
          where: { annexNumber: { in: [11, 13] }, status: { not: "voided" } },
        },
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
          collaborators: {
            include: { user: { select: { name: true } } },
            orderBy: { createdAt: "asc" as const },
          },
          consentVersions: latestConsent,
          documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
          qualificationCase: { include: { cycles: true } },
          annexes: {
            where: { annexNumber: { in: [11, 13] }, status: { not: "voided" } },
          },
        },
        orderBy: { submittedAt: "desc" },
      });
      return list.map((s) => this.mapSubmission(s));
    }

    const single = await this.prisma.submission.findFirst({
      where: ownedOrCollaborating,
      include: {
        student: true,
        collaborators: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "asc" as const },
        },
        consentVersions: latestConsent,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: {
          where: { annexNumber: { in: [11, 13] }, status: { not: "voided" } },
        },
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
      where: {
        studentId: { in: studentIds },
        classificationStatus: { not: "awaiting-consent" },
      },
      include: {
        student: true,
        collaborators: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "asc" as const },
        },
        consentVersions: latestConsent,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: {
          where: { annexNumber: { in: [11, 13] }, status: { not: "voided" } },
        },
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
        collaborators: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "asc" as const },
        },
        consentVersions: latestConsent,
        documents: { orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] },
        qualificationCase: { include: { cycles: true } },
        annexes: {
          where: { annexNumber: { in: [11, 13] }, status: { not: "voided" } },
        },
      },
    });
    return this.mapSubmission(sub);
  }

  async createSubmission(
    input: CreateSubmissionDto,
    file?: Express.Multer.File,
  ) {
    if (!RESEARCH_TYPES.includes(input.researchType)) {
      throw new BadRequestException("El tipo de investigación no es válido");
    }
    if (!Array.isArray(input.documents) || input.documents.length === 0) {
      throw new BadRequestException(
        "Debes adjuntar al menos un documento para crear la investigación",
      );
    }
    validateQuestionnaire(input.questionnaire);
    const primaryDocument = input.documents[0];
    if (
      input.documents.some(
        (d) =>
          !d ||
          typeof d.documentPath !== "string" ||
          !/^documents\/[a-f0-9-]{36}\.(docx?|pdf)$/i.test(d.documentPath) ||
          !Number.isInteger(d.sizeBytes) ||
          d.sizeBytes <= 0 ||
          d.sizeBytes > 15728640 ||
          typeof d.documentName !== "string" ||
          !d.documentName.trim() ||
          typeof d.mimeType !== "string",
      )
    ) {
      throw new BadRequestException(
        "Revisa los archivos adjuntos del protocolo y vuelve a subirlos",
      );
    }

    if (requiresConsent(input.questionnaire) !== !!file) {
      throw new BadRequestException(
        file
          ? "La respuesta no corresponde a un Anexo 3"
          : "Adjunta el Anexo 3 de consentimiento informado",
      );
    }
    const consent = file ? await saveConsent(this.minioService, file) : null;
    const id = await this.prisma
      .$transaction(async (tx) => {
        await lockIdentityAssignments(tx);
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
        const curriculum = await getCurriculum(tx, input.studentId);
        if (curriculum.status !== "complete") {
          throw new ForbiddenException(
            "Completa tu hoja de vida antes de crear una investigación.",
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
                classificationStatus: consent
                  ? "awaiting-consent"
                  : "awaiting-assignment",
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

        // Vincular colaboradores agregados por cédula. Todos deben tener una
        // cuenta de investigador activa; si no, el líder los agrega después.
        const collaboratorCedulas = parseCollaboratorCedulas(
          input.questionnaire.q10,
          user.cedula,
        );
        if (collaboratorCedulas.length > 0) {
          const matchedUsers = await tx.user.findMany({
            where: {
              cedula: { in: collaboratorCedulas },
              isActive: true,
              role: { name: "student" },
            },
            select: { id: true, cedula: true },
          });
          const userIdByCedula = new Map(
            matchedUsers.map((m) => [m.cedula as string, m.id]),
          );
          const unregistered = collaboratorCedulas.filter(
            (cedula) => !userIdByCedula.has(cedula),
          );
          if (unregistered.length > 0) {
            throw new BadRequestException(
              `Estos investigadores no tienen cuenta registrada: ${unregistered.join(", ")}. Quítalos del cuestionario; podrás agregarlos a la investigación cuando se registren.`,
            );
          }
          await tx.submissionCollaborator.createMany({
            data: collaboratorCedulas.map((cedula) => ({
              submissionId: createdSubmission.id,
              cedula,
              userId: userIdByCedula.get(cedula) as string,
              linkedAt: new Date(),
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

        if (consent) {
          await tx.consentVersion.create({
            data: {
              submissionId: createdSubmission.id,
              version: 1,
              ...consent,
            },
          });
          await assignWaitingConsents(tx);
        } else {
          await startStratification(
            tx,
            createdSubmission.id,
            input.questionnaire,
          );
        }

        return createdSubmission.id;
      })
      .catch(async (error) => {
        if (consent) await this.minioService.removeObject(consent.documentPath);
        throw error;
      });
    return this.getSubmissionById(id);
  }

  /** El líder agrega a un investigador con cuenta registrada tras el envío. */
  async addCollaborator(id: string, userId: string, cedula: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      await lockIdentityAssignments(tx);
      const normalized = (cedula ?? "").trim();
      if (!isValidCedula(normalized)) {
        throw new BadRequestException("La cédula debe tener 10 dígitos");
      }
      const submission = await tx.submission.findUnique({
        where: { id },
        include: { qualificationCase: true },
      });
      if (!submission) throw new NotFoundException("Entrega no encontrada");
      if (submission.studentId !== userId) {
        throw new ForbiddenException(
          "Solo el investigador líder puede agregar investigadores",
        );
      }
      if (
        submission.classificationStatus === "cancelled" ||
        (submission.qualificationCase &&
          ["approved", "cancelled", "expired"].includes(
            submission.qualificationCase.status,
          ))
      ) {
        throw new ConflictException(
          "La investigación está cerrada y no admite más investigadores",
        );
      }
      const target = await tx.user.findFirst({
        where: {
          cedula: normalized,
          isActive: true,
          role: { name: "student" },
        },
        select: { id: true },
      });
      if (!target) {
        throw new NotFoundException(
          "No existe una cuenta de investigador con esa cédula. La persona debe registrarse primero.",
        );
      }
      if (target.id === submission.studentId) {
        throw new BadRequestException(
          "Esa cédula corresponde al investigador líder",
        );
      }
      const identity = await tx.accountIdentityLink.findUnique({
        where: { researcherUserId: target.id },
      });
      if (identity) {
        const assignment = await tx.submission.findFirst({
          where: {
            id,
            OR: [
              { stratification: { stratifierId: identity.committeeUserId } },
              { qualificationCase: { qualifierId: identity.committeeUserId } },
            ],
          },
          select: { id: true },
        });
        if (assignment)
          throw new ConflictException(
            "Este investigador está asignado al expediente como miembro CEISH. Solicita su reasignación antes de agregarlo.",
          );
      }
      try {
        await tx.submissionCollaborator.create({
          data: {
            submissionId: id,
            cedula: normalized,
            userId: target.id,
            linkedAt: new Date(),
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ConflictException(
            "Ese investigador ya forma parte de la investigación",
          );
        }
        throw error;
      }
      return true;
    });
    if (result) return this.getSubmissionById(id);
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

    if (role !== "evaluator" || sub.classificationStatus === "awaiting-consent")
      return false;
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
      where: { submissionId, qualifierId: userId },
    });
    return !!hasQualAssignment;
  }
}
