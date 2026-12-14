import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Patch,
  Post,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { UsersService } from "./users.service";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";
import { CreateCommitteeMemberDto } from "./create-committee-member.dto";
import { AccountStatusDto } from "./account-status.dto";

@Controller("admin/users")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async listAccounts() {
    return this.usersService.listAccounts();
  }

  @Post("committee-members")
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  async createCommitteeMember(@Body() body: CreateCommitteeMemberDto) {
    return this.usersService.createCommitteeMember(body);
  }

  @Patch(":id/status")
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  async setAccountStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: AccountStatusDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usersService.setAccountActive(id, body.active, admin);
  }
}

@Controller("users")
@UseGuards(AuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async getUsers(
    @CurrentUser() user: SessionUser,
    @Query("role") role?: string,
  ) {
    if (user.role === "admin") {
      return this.usersService.listUsers(role);
    }
    if (user.role === "evaluator") {
      return this.usersService.listAssignedStudents(user.id);
    }
    throw new ForbiddenException("No tienes permiso para consultar usuarios");
  }

  @Get(":id")
  async getUser(@Param("id") id: string, @CurrentUser() user: SessionUser) {
    if (user.role !== "admin" && user.id !== id) {
      throw new ForbiddenException(
        "No tienes permiso para consultar este usuario",
      );
    }
    return this.usersService.getUserById(id);
  }
}
