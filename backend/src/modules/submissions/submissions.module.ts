import { ConsentsController } from "./consents.controller";
import { ConsentsService } from "./consents.service";
import { Module } from "@nestjs/common";
import { SubmissionsService } from "./submissions.service";
import { SubmissionsController } from "./submissions.controller";
import { StorageController } from "./storage.controller";

@Module({
  providers: [SubmissionsService, ConsentsService],
  controllers: [SubmissionsController, StorageController, ConsentsController],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
