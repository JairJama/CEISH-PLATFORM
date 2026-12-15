import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { provisionStudentAccount } from "./registration-provisioning";
import { lockRegistrationEmail } from "../../common/auth/account-locks";
import {
  hashPassword,
  normalizeRole,
  verifyPassword,
} from "../../common/auth/session.util";

export interface RegisterDto {
  name: string;
  email: string;
  password: string;
  cedula: string;
  researcherType: "internal" | "external";
  affiliation?: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async validateUser(email: string, pass: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { role: true },
    });

    if (!user) {
      const request = await this.prisma.registrationRequest.findUnique({
        where: { email: normalizedEmail },
      });
      if (request?.status === "pending") {
        throw new ForbiddenException(
          "Tu solicitud aún está pendiente de aprobación",
        );
      }
      if (request?.status === "rejected") {
        throw new ForbiddenException("Tu solicitud de registro fue rechazada");
      }
      throw new UnauthorizedException("Credenciales incorrectas");
    }

    const isValid = await verifyPassword(pass, user.password);
    if (!isValid) {
      throw new UnauthorizedException("Credenciales incorrectas");
    }
    if (!user.isActive) {
      throw new ForbiddenException("La cuenta está dada de baja");
    }

    // Si la contraseña estaba en texto plano o scrypt anterior, actualizamos a scrypt seguro
    if (!user.password.startsWith("scrypt$")) {
      const secureHash = await hashPassword(pass);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { password: secureHash },
      });
    }

    const roleName = normalizeRole(user.role.name);
    if (!roleName) {
      throw new ForbiddenException("La cuenta tiene un rol no permitido");
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: roleName,
      sessionVersion: user.authSessionVersion,
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const cedula = dto.cedula.trim();
    const passwordHash = await hashPassword(dto.password);
    let autoApproved = false;
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await lockRegistrationEmail(tx, email);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(73165, hashtext(${cedula}))`;
        const existingUser = await tx.user.findUnique({ where: { email } });
        const existingRequest = await tx.registrationRequest.findUnique({
          where: { email },
        });
        if (existingUser || existingRequest) {
          throw new ConflictException(
            "Ya existe una cuenta o una solicitud con este correo",
          );
        }
        const existingUserByCedula = await tx.user.findFirst({
          where: { cedula, role: { name: "student" } },
        });
        const existingRequestByCedula = await tx.registrationRequest.findUnique(
          {
            where: { cedula },
          },
        );
        if (existingUserByCedula || existingRequestByCedula) {
          throw new ConflictException(
            "Ya existe una cuenta o una solicitud con este número de cédula",
          );
        }
        // Los investigadores internos (vinculados a Uleam) se aceptan al instante; la
        // solicitud queda guardada como aprobada. Los externos esperan al administrador.
        const autoApprove = dto.researcherType === "internal";
        const request = await tx.registrationRequest.create({
          data: {
            name: dto.name.trim(),
            email,
            passwordHash,
            cedula,
            researcherType: dto.researcherType,
            affiliation: autoApprove ? "" : (dto.affiliation?.trim() ?? ""),
            status: autoApprove ? "approved" : "pending",
            reviewedAt: autoApprove ? new Date() : null,
          },
        });
        if (autoApprove) await provisionStudentAccount(tx, request);
        return autoApprove;
      });
      autoApproved = result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const target = error.meta?.target;
        throw new ConflictException(
          Array.isArray(target) && target.includes("cedula")
            ? "Ya existe una cuenta o una solicitud con este número de cédula"
            : "Ya existe una cuenta o una solicitud con este correo",
        );
      }
      throw error;
    }

    return autoApproved
      ? { message: "Cuenta creada. Ya puedes iniciar sesión.", autoApproved }
      : {
          message:
            "Solicitud enviada. Podrás iniciar sesión cuando el administrador la apruebe.",
          autoApproved,
        };
  }

  async getSessionUser(userId: string, sessionVersion: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user?.isActive || user.authSessionVersion !== sessionVersion)
      return null;
    const role = normalizeRole(user.role.name);
    if (!role) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role,
    };
  }

  async invalidateSessions(
    userId: string,
    sessionVersion: number,
  ): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId, authSessionVersion: sessionVersion },
      data: { authSessionVersion: { increment: 1 } },
    });
  }
}
