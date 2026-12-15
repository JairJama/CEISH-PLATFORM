import { CurriculumController } from "./curriculum.controller";
import { CurriculumService } from "./curriculum.service";
import { Module } from "@nestjs/common";
import { UsersService } from "./users.service";
import { AdminUsersController, UsersController } from "./users.controller";

@Module({
  providers: [UsersService, CurriculumService],
  controllers: [UsersController, AdminUsersController, CurriculumController],
  exports: [UsersService],
})
export class UsersModule {}
