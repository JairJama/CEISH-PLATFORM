import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsObject,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

function text(max: number) {
  return (target: object, property: string) => {
    Transform(({ value }) =>
      typeof value === "string" ? value.trim() : value,
    )(target, property);
    IsString()(target, property);
    MaxLength(max)(target, property);
  };
}

class EducationDto {
  @text(60) level = "";
  @text(180) degree = "";
  @text(180) institution = "";
  @text(100) city = "";
  @text(100) country = "";
  @IsIn(["", "studying", "graduated"]) studyStatus = "";
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(9999)
  graduationYear: number | null = null;
  @text(80) senescyt = "";
}

export class CurriculumDto {
  @text(160) revision!: string;
  @IsBoolean() draft!: boolean;
  @IsBoolean() removePhoto = false;
  @text(10) cedula = "";
  @text(24) phone = "";
  @text(250) address = "";
  @text(100) city = "";
  @text(180) affiliation = "";
  @IsArray()
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => EducationDto)
  education!: EducationDto[];
}
