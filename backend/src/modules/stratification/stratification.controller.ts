import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Annex27Input, StratificationService } from "./stratification.service";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";

class ConflictBodyDto {
  hasConflict!: boolean;
}

class AgreementBodyDto {
  agrees!: boolean;
}

class Annex27BodyDto {
  annex27!: Annex27Input;
}

@Controller("stratifications")
@UseGuards(AuthGuard, RolesGuard)
export class StratificationController {
  constructor(private readonly stratificationService: StratificationService) {}

  @Get()
  @Roles("evaluator", "admin")
  async listTasks(@CurrentUser() user: SessionUser) {
    return this.stratificationService.listStratificationTasks(user.id);
  }

  @Patch(":id/annex-11")
  @Roles("evaluator")
  async updateAnnex11(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body("data") data: Record<string, unknown>,
  ) {
    if (!data || typeof data !== "object") {
      throw new BadRequestException("Los datos del Anexo 11 no son válidos");
    }
    return this.stratificationService.updateAnnex11(id, user.id, data);
  }

  @Post(":id/conflict")
  @Roles("evaluator")
  async declareConflict(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: ConflictBodyDto,
  ) {
    if (typeof body.hasConflict !== "boolean") {
      throw new BadRequestException("Completa la declaración de conflicto");
    }
    return this.stratificationService.declareConflict(id, user.id, {
      hasConflict: body.hasConflict,
    });
  }

  @Post(":id/agreement")
  @Roles("evaluator")
  async declareAgreement(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: AgreementBodyDto,
  ) {
    if (typeof body.agrees !== "boolean") {
      throw new BadRequestException(
        "Indica si estás de acuerdo con la estratificación",
      );
    }
    return this.stratificationService.declareAgreement(id, user.id, {
      agrees: body.agrees,
    });
  }

  @Patch(":id")
  @Roles("evaluator")
  async saveDecision(
    @Param("id") id: string,
    @CurrentUser() user: SessionUser,
    @Body() body: Annex27BodyDto,
  ) {
    const annex = body.annex27;
    if (!annex?.riskCategory || !Array.isArray(annex.criteria)) {
      throw new BadRequestException(
        "Selecciona una categoría de riesgo y completa sus indicadores",
      );
    }
    // saveStratificationDecision valida la cantidad exacta de indicadores
    // según la categoría de riesgo elegida y que al menos uno sea "Sí".
    return this.stratificationService.saveStratificationDecision(
      id,
      user.id,
      annex,
    );
  }
}
