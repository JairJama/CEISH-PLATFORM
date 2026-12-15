import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { MinioService } from "../../common/minio/minio.service";
import { resolveDocumentMimeType } from "../../common/minio/document-stream.util";
import { lockIdentityAssignments } from "../../common/committee/identity-conflict";
import type { SessionUser } from "../../common/auth/session.util";
import type { QuestionnaireAnswers } from "../../common/questionnaire/conflicts";
import { saveConsent, latestConsent } from "./consent";
import { startStratification } from "./start-stratification";

@Injectable()
export class ConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MinioService,
  ) {}

  async list(representativeId: string) {
    return this.prisma.submission.findMany({
      where: { representativeId, classificationStatus: "awaiting-consent" },
      select: {
        researchCode: true,
        title: true,
        consentVersions: { ...latestConsent, take: 2 },
      },
      orderBy: { submittedAt: "asc" },
    });
  }

  async document(id: string, user: SessionUser) {
    const version = await this.prisma.consentVersion.findUnique({
      where: { id },
      include: {
        submission: {
          select: {
            representativeId: true,
            studentId: true,
            classificationStatus: true,
          },
        },
      },
    });
    if (!version) throw new NotFoundException("Anexo 3 no encontrado");
    const sub = version.submission;
    if (
      user.role === "admin" ||
      (user.role === "student" && sub.studentId === user.id) ||
      (user.role === "representative" &&
        sub.representativeId === user.id &&
        sub.classificationStatus === "awaiting-consent")
    )
      return version;
    throw new ForbiddenException("No tienes acceso a este Anexo 3");
  }

  // Cada acción identifica la versión que se vio. Un reintento tardío nunca
  // puede decidir ni reemplazar el documento de la ronda siguiente.
  private async current(
    tx: Prisma.TransactionClient,
    id: string,
    actor: SessionUser,
  ) {
    await lockIdentityAssignments(tx);
    const version = await tx.consentVersion.findUnique({
      where: { id },
      include: {
        submission: {
          select: {
            classificationStatus: true,
            representativeId: true,
            studentId: true,
            questionnaire: true,
            consentVersions: latestConsent,
          },
        },
      },
    });
    if (!version) throw new NotFoundException("Anexo 3 no encontrado");
    const sub = version.submission;
    const allowed =
      actor.role === "student"
        ? actor.id === sub.studentId
        : actor.role === "representative" && actor.id === sub.representativeId;
    if (!allowed)
      throw new ForbiddenException("No puedes intervenir en este Anexo 3");
    if (
      sub.classificationStatus !== "awaiting-consent" ||
      sub.consentVersions[0]?.id !== id
    )
      throw new ConflictException(
        "El caso está cerrado o el Anexo 3 ya cambió de versión",
      );
    return version;
  }

  async decide(
    id: string,
    actor: SessionUser,
    decision: "approved" | "corrections-required",
    observations?: string,
  ) {
    const notes = observations?.trim();
    if (decision === "corrections-required" && !notes)
      throw new BadRequestException("Indica qué debe corregir el investigador");
    return this.prisma.$transaction(async (tx) => {
      const version = await this.current(tx, id, actor);
      if (version.decision)
        throw new ConflictException("Esta versión ya se revisó");
      await tx.consentVersion.update({
        where: { id },
        data: {
          decision,
          observations: decision === "approved" ? null : notes,
          decidedAt: new Date(),
        },
      });
      if (decision === "approved") {
        const { submissionId, documentName, documentPath, sizeBytes } = version;
        await tx.submissionDocument.create({
          data: {
            submissionId,
            documentName: "Anexo 3 - " + documentName.slice(-245),
            documentPath,
            sizeBytes,
            mimeType: resolveDocumentMimeType(documentName),
          },
        });
        await tx.submission.update({
          where: { id: submissionId },
          data: { classificationStatus: "awaiting-assignment" },
        });
        await startStratification(
          tx,
          submissionId,
          version.submission.questionnaire as QuestionnaireAnswers,
        );
      }
      return { decision };
    });
  }

  async correct(id: string, actor: SessionUser, file: Express.Multer.File) {
    const upload = await saveConsent(this.storage, file);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await this.current(tx, id, actor);
        if (current.decision !== "corrections-required")
          throw new ConflictException(
            "No hay correcciones pendientes para este Anexo 3",
          );
        return tx.consentVersion.create({
          data: {
            submissionId: current.submissionId,
            version: current.version + 1,
            ...upload,
          },
          select: latestConsent.select,
        });
      });
    } catch (error) {
      await this.storage.removeObject(upload.documentPath);
      throw error;
    }
  }
}
