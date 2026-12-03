import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  UseGuards,
  Delete,
  ParseUUIDPipe,
  Patch,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { UsersService } from "./users.service";
import { AuthGuard, RolesGuard } from "../../common/guards";
import { CurrentUser, Roles } from "../../common/decorators";
import type { SessionUser } from "../../common/auth/session.util";
import { UpdateUserDto } from "./update-user.dto";

@Controller("admin/users")
@UseGuards(AuthGuard, RolesGuard)
@Roles("admin")
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async listAccounts() {
    return this.usersService.listAccounts();
  }

  @Patch(":id")
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  async updateAccount(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateUserDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usersService.updateAccount(id, body, admin);
  }

  @Delete(":id")
  async deactivateAccount(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usersService.updateAccount(id, { isActive: false }, admin);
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
