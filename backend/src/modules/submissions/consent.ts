import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { QuestionnaireAnswers } from "../../common/questionnaire/conflicts";
import type { MinioService } from "../../common/minio/minio.service";
import { resolveDocumentMimeType } from "../../common/minio/document-stream.util";

export const latestConsent = {
  orderBy: { version: "desc" },
  take: 1,
  select: {
    id: true,
    version: true,
    documentName: true,
    uploadedAt: true,
    decision: true,
    observations: true,
    decidedAt: true,
  },
} satisfies Prisma.ConsentVersionFindManyArgs;

export const consentUploadOptions = {
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
};

export function requiresConsent(answers: QuestionnaireAnswers) {
  const choices = answers.q66;
  if (
    Array.isArray(choices) &&
    choices.length === 1 &&
    choices[0] === "NO APLICA"
  )
    return false;
  if (
    !Array.isArray(choices) ||
    !choices.length ||
    choices.some(
      (c) =>
        typeof c !== "string" ||
        !c.trim() ||
        (c !== "Otras" &&
          !/^(consentimiento|asentimiento) informado\b/i.test(c.trim())),
    )
  ) {
    throw new BadRequestException(
      "Indica qué instrumentos emplearás para garantizar la autonomía del participante",
    );
  }
  if (
    choices.includes("Otras") &&
    (typeof answers.q66_other !== "string" || !answers.q66_other.trim())
  ) {
    throw new BadRequestException("Detalla el otro instrumento seleccionado");
  }
  return (
    choices.some((c) => c !== "Otras") ||
    /\b(?:consentimiento|asentimiento)\b/i.test(String(answers.q66_other ?? ""))
  );
}

export async function saveConsent(
  storage: MinioService,
  file: Express.Multer.File,
) {
  if (!file?.size || file.size > consentUploadOptions.limits.fileSize)
    throw new BadRequestException("Adjunta un Anexo 3 de hasta 15 MB");
  let documentName = file.originalname;
  const decoded = Buffer.from(documentName, "latin1").toString("utf8");
  if (!decoded.includes("\uFFFD") && !/[^\u0000-\u00ff]/u.test(documentName))
    documentName = decoded;
  const ext = documentName.toLowerCase().match(/\.(docx?|pdf)$/)?.[1];
  const headers: Record<string, Buffer> = {
    pdf: Buffer.from("%PDF-"),
    docx: Buffer.from("504b0304", "hex"),
    doc: Buffer.from("d0cf11e0a1b11ae1", "hex"),
  };
  if (
    !ext ||
    /[\\/\p{Cc}]/u.test(documentName) ||
    documentName.length > 255 ||
    !file.buffer.subarray(0, headers[ext].length).equals(headers[ext])
  ) {
    throw new BadRequestException(
      "El Anexo 3 debe ser un archivo PDF o Word válido",
    );
  }
  const documentPath = await storage.uploadDocument(
    file.buffer,
    documentName,
    resolveDocumentMimeType(documentName),
  );
  return { documentName, documentPath, sizeBytes: file.size };
}
