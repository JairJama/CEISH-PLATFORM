import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import type { Response } from "express";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";
import { MinioService } from "../../common/minio/minio.service";
import { streamMinioDocument } from "../../common/minio/document-stream.util";
import { consentUploadOptions } from "./consent";
import { ConsentsService } from "./consents.service";

class DecisionDto {
  @IsIn(["approved", "corrections-required"])
  decision!: "approved" | "corrections-required";

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  observations?: string;
}

@Controller("consents")
@UseGuards(AuthGuard, RolesGuard)
export class ConsentsController {
  constructor(
    private readonly service: ConsentsService,
    private readonly storage: MinioService,
  ) {}

  @Get()
  @Roles("representative")
  async list(@CurrentUser() user: SessionUser) {
    return this.service.list(user.id);
  }

  @Get(":id/document")
  @Roles("representative", "student", "admin")
  async document(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: SessionUser,
    @Query("download") download: string,
    @Res() res: Response,
  ) {
    const doc = await this.service.document(id, user);
    res.setHeader("Cache-Control", "private, no-store");
    return streamMinioDocument(
      res,
      this.storage,
      doc.documentPath,
      doc.documentName,
      download === "1",
    );
  }

  @Post(":id/decision")
  @Roles("representative")
  async decide(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: DecisionDto,
  ) {
    return this.service.decide(id, user, body.decision, body.observations);
  }

  @Post(":id/corrections")
  @Roles("student")
  @UseInterceptors(FileInterceptor("annex3", consentUploadOptions))
  async correct(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: SessionUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.correct(id, user, file);
  }
}
