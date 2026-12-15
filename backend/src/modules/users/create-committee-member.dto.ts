import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export class CreateCommitteeMemberDto {
  @IsOptional()
  @IsIn(["evaluator", "representative"])
  role?: "evaluator" | "representative";

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(180)
  affiliation!: string;

  @IsIn(["permanent", "temporary"])
  membershipType!: "permanent" | "temporary";

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expectedEndDate?: string;
}
