import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import { USER_ROLES, type UserRole } from "../../common/auth/session.util";

function trim({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim() : value;
}

export class UpdateUserDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(trim)
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(USER_ROLES)
  role?: UserRole;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(["internal", "external"])
  researcherType?: "internal" | "external";

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(180)
  affiliation?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
