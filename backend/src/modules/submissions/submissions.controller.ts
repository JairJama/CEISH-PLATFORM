import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { consentUploadOptions } from "./consent";
import { SubmissionsService } from "./submissions.service";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";

class CreateSubmissionBodyDto {
  researchType!: "general" | "scientific" | "clinical" | "social";
  title!: string;
  comment?: string;
  questionnaire!: Record<string, string | string[]>;
  documents!: Array<{
    documentName: string;
    documentPath: string;
    mimeType: string;
    sizeBytes: number;
  }>;
}

@Controller("submissions")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin", "student", "evaluator")
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Get()
  async getSubmissions(
    @CurrentUser() user: SessionUser,
    @Query("studentId") studentId?: string,
    @Query("all") all?: string,
  ) {
    if (user.role === "student") {
      return this.submissionsService.listSubmissionsByStudent(
        user.id,
        all === "true",
      );
    }
    if (user.role === "evaluator") {
      return this.submissionsService.listAssignedSubmissionsForEvaluator(
        user.id,
      );
    }
    // Admin
    if (studentId) {
      return this.submissionsService.listSubmissionsByStudent(
        studentId,
        all === "true",
      );
    }
    return this.submissionsService.listSubmissions();
  }

  @Post()
  @Roles("student")
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor("annex3", consentUploadOptions))
  async createSubmission(
    @CurrentUser() user: SessionUser,
    @Body() input: CreateSubmissionBodyDto & { payload?: string },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    let body: CreateSubmissionBodyDto;
    try {
      body =
        typeof input?.payload === "string" ? JSON.parse(input.payload) : input;
    } catch {
      throw new BadRequestException("Solicitud de investigación inválida");
    }
    if (
      !body?.researchType ||
      typeof body.title !== "string" ||
      !body.title.trim() ||
      !body.questionnaire ||
      !body.documents ||
      !body.documents.length
    ) {
      throw new BadRequestException(
        "El tipo, título, cuestionario y documentos de la investigación son requeridos",
      );
    }
    return this.submissionsService.createSubmission(
      {
        studentId: user.id,
        researchType: body.researchType,
        title: body.title,
        comment: body.comment,
        questionnaire: body.questionnaire,
        documents: body.documents,
      },
      file,
    );
  }

  @Get("check-cedulas")
  @Roles("student")
  async checkCedulas(@Query("cedulas") cedulas?: string) {
    const list = (cedulas ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const missing = await this.submissionsService.findMissingCedulas(list);
    return { missing };
  }

  @Get(":id")
  async getSubmission(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
  ) {
    const canAccess = await this.submissionsService.canAccessSubmission(
      user.id,
      user.role,
      id,
    );
    if (!canAccess)
      throw new ForbiddenException(
        "No tienes permiso para consultar esta entrega",
      );

    const sub = await this.submissionsService.getSubmissionById(id);
    if (!sub) throw new NotFoundException("Entrega no encontrada");
    return sub;
  }

  @Post(":id/collaborators")
  @Roles("student")
  @HttpCode(HttpStatus.CREATED)
  async addCollaborator(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: { cedula?: string },
  ) {
    return this.submissionsService.addCollaborator(
      id,
      user.id,
      body?.cedula ?? "",
    );
  }
}
