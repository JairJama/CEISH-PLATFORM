import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";
import { MinioService } from "../../common/minio/minio.service";
import { SubmissionsService } from "./submissions.service";

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB

const utf8FilenameDecoder = new TextDecoder("utf-8", {
  fatal: true,
  ignoreBOM: true,
});

function decodeMultipartFilename(filename: string): string {
  // Compatibilidad con clientes que solo envían filename, que Multer lee como Latin-1.
  if (/[^\u0000-\u00ff]/u.test(filename)) return filename;
  try {
    return utf8FilenameDecoder.decode(Buffer.from(filename, "latin1"));
  } catch {
    return filename;
  }
}

function documentDisposition(filename: string, inline: boolean): string {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/gu, "_");
  const utf8 = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${utf8}`;
}

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class StorageController {
  constructor(
    private readonly minioService: MinioService,
    private readonly submissionsService: SubmissionsService,
  ) {}

  @Post("upload")
  @Roles("student")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_BYTES } }))
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Body("documentName") documentName?: unknown,
  ) {
    if (!file) {
      throw new BadRequestException("No se recibió ningún archivo");
    }
    if (file.size > MAX_BYTES) {
      throw new PayloadTooLargeException(
        "El archivo supera el límite de 15 MB",
      );
    }
    const originalName =
      typeof documentName === "string"
        ? documentName
        : decodeMultipartFilename(file.originalname);

    if (/[\\/\p{Cc}]/u.test(originalName) || [...originalName].length > 255) {
      throw new BadRequestException("El nombre del archivo no es válido");
    }
    const ext = file.originalname.toLowerCase().match(/\.(docx?|pdf)$/)?.[0];
    if (!ext || !originalName.toLowerCase().endsWith(ext)) {
      throw new BadRequestException(
        "Solo se permiten documentos Word (.doc, .docx) o PDF",
      );
    }

    const mimeType =
      ext === ".docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : ext === ".doc"
          ? "application/msword"
          : "application/pdf";

    const documentPath = await this.minioService.uploadDocument(
      file.buffer,
      originalName,
      mimeType,
    );

    return {
      documentPath,
      documentName: originalName,
      mimeType,
      size: file.size,
    };
  }

  @Get("submission-documents/:id")
  async getSubmissionDocument(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
  ) {
    const doc = await this.submissionsService.getSubmissionDocument(id);
    if (!doc) throw new NotFoundException("Documento no encontrado");

    const canAccess = await this.submissionsService.canAccessSubmission(
      user.id,
      user.role,
      doc.submissionId,
    );
    if (!canAccess)
      throw new ForbiddenException(
        "No tienes permiso para consultar este documento",
      );

    const url = await this.minioService.getPresignedUrl(doc.documentPath);
    return { url };
  }

  @Get("documents/:id")
  async getDocumentUrl(
    @Param("id") submissionId: string,
    @CurrentUser() user: SessionUser,
  ) {
    const canAccess = await this.submissionsService.canAccessSubmission(
      user.id,
      user.role,
      submissionId,
    );
    if (!canAccess)
      throw new ForbiddenException(
        "No tienes permiso para consultar este documento",
      );

    const sub = await this.submissionsService.getSubmissionById(submissionId);
    if (!sub || !sub.document_path)
      throw new NotFoundException("La entrega no tiene documento asociado");

    const url = await this.minioService.getPresignedUrl(sub.document_path);
    return { url };
  }

  @Get("documents/:id/raw")
  async getDocumentRaw(
    @Param("id") submissionId: string,
    @CurrentUser() user: SessionUser,
    @Res() res: Response,
  ) {
    const canAccess = await this.submissionsService.canAccessSubmission(
      user.id,
      user.role,
      submissionId,
    );
    if (!canAccess)
      throw new ForbiddenException(
        "No tienes permiso para consultar este documento",
      );

    const sub = await this.submissionsService.getSubmissionById(submissionId);
    if (!sub || !sub.document_path)
      throw new NotFoundException("La entrega no tiene documento asociado");

    try {
      const stream = await this.minioService.getObjectStream(sub.document_path);
      const filename = sub.document_name || "documento";
      const isDocx = filename.toLowerCase().endsWith(".docx");
      const isDoc = filename.toLowerCase().endsWith(".doc");

      const mimeType = isDocx
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : isDoc
          ? "application/msword"
          : "application/pdf";

      res.setHeader("Content-Type", mimeType);
      res.setHeader(
        "Content-Disposition",
        documentDisposition(filename, !isDocx && !isDoc),
      );
      stream.pipe(res);
    } catch {
      throw new NotFoundException(
        "El documento no existe en el almacenamiento",
      );
    }
  }
}
