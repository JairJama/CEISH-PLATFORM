import { Module } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { RegistrationApprovalEmailService } from "./registration-approval-email.service";
import { RegistrationRequestsService } from "./registration-requests.service";
import { RegistrationRequestsController } from "./registration-requests.controller";

@Module({
  providers: [
    AuthService,
    RegistrationRequestsService,
    RegistrationApprovalEmailService,
  ],
  controllers: [AuthController, RegistrationRequestsController],
  exports: [AuthService, RegistrationRequestsService],
})
export class AuthModule {}
