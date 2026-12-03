import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  SubmissionsService,
  UpdateSubmissionDto,
  SubmissionDocumentDto,
} from "./submissions.service";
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
  async createSubmission(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateSubmissionBodyDto,
  ) {
    if (
      !body.researchType ||
      !body.title ||
      !body.questionnaire ||
      !body.documents ||
      !body.documents.length
    ) {
      throw new BadRequestException(
        "El tipo, título, cuestionario y documentos de la investigación son requeridos",
      );
    }
    return this.submissionsService.createSubmission({
      studentId: user.id,
      researchType: body.researchType,
      title: body.title,
      comment: body.comment,
      questionnaire: body.questionnaire,
      documents: body.documents,
    });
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

  @Patch(":id")
  @Roles("student")
  async updateSubmission(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: UpdateSubmissionDto,
  ) {
    return this.submissionsService.updateSubmission(id, body, user.id);
  }

  @Post(":id/documents")
  @Roles("student")
  @HttpCode(HttpStatus.CREATED)
  async addDocument(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: SubmissionDocumentDto,
  ) {
    if (
      !body.documentName ||
      !body.documentPath ||
      !body.mimeType ||
      !body.sizeBytes
    ) {
      throw new BadRequestException("Los datos del documento son requeridos");
    }
    return this.submissionsService.addDocument(id, user.id, body);
  }

  @Delete(":id/documents/:documentId")
  @Roles("student")
  async removeDocument(
    @Param("id") id: string,
    @Param("documentId") documentId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.submissionsService.removeDocument(id, documentId, user.id);
  }

  @Delete(":id")
  @Roles("student")
  async deleteSubmission(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.submissionsService.deleteSubmission(id, user.id);
  }
}
