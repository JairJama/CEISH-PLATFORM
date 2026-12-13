import { IsBoolean } from "class-validator";

export class AccountStatusDto {
  @IsBoolean()
  active!: boolean;
}
