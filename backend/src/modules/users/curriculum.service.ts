import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { PrismaService } from "../../common/prisma/prisma.service";
import { MinioService } from "../../common/minio/minio.service";
import { lockIdentityAssignments } from "../../common/committee/identity-conflict";
import { getCurriculum, missingCurriculumFields } from "./curriculum";
import type { CurriculumDto } from "./curriculum.dto";

@Injectable()
export class CurriculumService {
  constructor(
    private readonly db: PrismaService,
    private readonly storage: MinioService,
  ) {}

  async read(id: string) {
    return (await getCurriculum(this.db, id)).profile;
  }

  async photo(id: string) {
    const { photoPath } = await getCurriculum(this.db, id);
    if (!photoPath)
      throw new NotFoundException("No hay una fotografía registrada");
    const stream = await this.storage.getObjectStream(photoPath);
    return new StreamableFile(stream as Readable, {
      type: photoPath.endsWith(".png") ? "image/png" : "image/jpeg",
    });
  }

  private async upload(file: Express.Multer.File) {
    const png = file.buffer
      .subarray(0, 8)
      .equals(Buffer.from("89504e470d0a1a0a", "hex"));
    const jpg = file.buffer.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    if (
      !(png && file.mimetype === "image/png") &&
      !(jpg && file.mimetype === "image/jpeg")
    )
      throw new BadRequestException("La fotografía debe ser JPG o PNG");
    return this.storage.uploadProfilePhoto(file.buffer, png ? "png" : "jpeg");
  }

  async save(id: string, input: CurriculumDto, photo?: Express.Multer.File) {
    const uploaded = photo ? await this.upload(photo) : undefined;
    let previous: string | null | undefined;
    const result = await this.db
      .$transaction(async (tx) => {
        await lockIdentityAssignments(tx);
        const current = await getCurriculum(tx, id);
        if (input.revision !== current.profile.revision) {
          throw new ConflictException(
            "La hoja o el vínculo cambió en otra sesión. Vuelve a cargar la hoja antes de guardarla.",
          );
        }
        const { phone, address, city, affiliation, draft } = input;
        const cedula = current.profile.cedulaLocked
          ? current.profile.cedula
          : input.cedula;
        const education = input.education.map((entry, position) => ({
          ...entry,
          position,
          graduationYear:
            entry.studyStatus === "graduated" ? entry.graduationYear : null,
          senescyt: entry.studyStatus === "graduated" ? entry.senescyt : "",
        }));
        const missing = missingCurriculumFields({
          phone,
          address,
          city,
          affiliation,
          cedula,
          education,
        });
        if (!draft && missing.length)
          throw new BadRequestException(
            "Revisa estos campos: " + missing.join(", "),
          );
        previous = current.photoPath;
        const data = {
          phone,
          address,
          city,
          affiliation,
          draft,
          cedula,
          revision: randomUUID(),
          photoPath: uploaded ?? (input.removePhoto ? null : previous),
        };
        await tx.curriculumVitae.upsert({
          where: { userId: current.ownerId },
          create: {
            ...data,
            userId: current.ownerId,
            education: { create: education },
          },
          update: { ...data, education: { deleteMany: {}, create: education } },
        });
        return (await getCurriculum(tx, id)).profile;
      })
      .catch(async (error) => {
        if (uploaded) await this.storage.removeObject(uploaded);
        throw error;
      });
    if (previous && (uploaded || input.removePhoto))
      await this.storage.removeObject(previous);
    return result;
  }
}
