import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { SessionUser } from "../../common/auth/session.util";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import { CurriculumDto } from "./curriculum.dto";
import { CurriculumService } from "./curriculum.service";

const validate = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

@Controller()
@UseGuards(AuthGuard, RolesGuard)
@Roles("student", "evaluator")
export class CurriculumController {
  constructor(private readonly service: CurriculumService) {}

  @Get("curriculum")
  @Header("Cache-Control", "private, no-store")
  read(@CurrentUser() user: SessionUser) {
    return this.service.read(user.id);
  }

  @Put("curriculum")
  @UseInterceptors(
    FileInterceptor("photo", {
      limits: { fileSize: 2 * 1024 * 1024, files: 1 },
    }),
  )
  async save(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
    @UploadedFile() photo?: Express.Multer.File,
  ) {
    let input = body;
    if (
      body &&
      typeof body === "object" &&
      "profile" in body &&
      typeof body.profile === "string"
    ) {
      try {
        input = JSON.parse(body.profile);
      } catch {
        throw new BadRequestException(
          "Los datos de la hoja de vida no son válidos",
        );
      }
    }
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new BadRequestException("Hoja de vida inválida");
    const dto: CurriculumDto = await validate.transform(input, {
      type: "body",
      metatype: CurriculumDto,
    });
    return this.service.save(user.id, dto, photo);
  }

  @Get("curriculum/photo")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  photo(@CurrentUser() user: SessionUser) {
    return this.service.photo(user.id);
  }

  @Get("admin/users/:id/curriculum")
  @Roles("admin")
  @Header("Cache-Control", "private, no-store")
  readAccount(@Param("id", ParseUUIDPipe) id: string) {
    return this.service.read(id);
  }

  @Get("admin/users/:id/curriculum/photo")
  @Roles("admin")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  accountPhoto(@Param("id", ParseUUIDPipe) id: string) {
    return this.service.photo(id);
  }
}
