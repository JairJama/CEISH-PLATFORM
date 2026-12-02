import { NotFoundException } from "@nestjs/common";
import type { Response } from "express";
import type { MinioService } from "./minio.service";

export function buildDocumentDisposition(
  filename: string,
  inline: boolean,
): string {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/gu, "_");
  const utf8 = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${utf8}`;
}

export function resolveDocumentMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.endsWith(".doc")) {
    return "application/msword";
  }
  if (lower.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lower.endsWith(".xls")) {
    return "application/vnd.ms-excel";
  }
  return "application/pdf";
}

/** Transmite un objeto de MinIO al cliente con tipo MIME y Content-Disposition UTF-8. */
export async function streamMinioDocument(
  res: Response,
  minioService: MinioService,
  objectKey: string,
  filename: string,
  download = false,
): Promise<void> {
  try {
    const stream = await minioService.getObjectStream(objectKey);
    const lower = filename.toLowerCase();
    const isWord = lower.endsWith(".docx") || lower.endsWith(".doc");

    res.setHeader("Content-Type", resolveDocumentMimeType(filename));
    res.setHeader(
      "Content-Disposition",
      buildDocumentDisposition(filename, !download && !isWord),
    );
    stream.pipe(res);
  } catch {
    throw new NotFoundException("El documento no existe en el almacenamiento");
  }
}
