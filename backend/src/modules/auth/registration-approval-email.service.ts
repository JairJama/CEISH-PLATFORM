import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { isEmail } from "class-validator";
import { createTransport, type Transporter } from "nodemailer";
import { PrismaService } from "../../common/prisma/prisma.service";

type PendingEmail = {
  registrationRequestId: string;
  email: string;
};

@Injectable()
export class RegistrationApprovalEmailService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RegistrationApprovalEmailService.name);
  private timer?: NodeJS.Timeout;
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const host = this.config.get<string>("SMTP_HOST")?.trim();
    const from = this.config.get<string>("SMTP_FROM")?.trim();
    const port = Number(this.config.get("SMTP_PORT") || 587);
    const user = this.config.get<string>("SMTP_USER");
    const pass = this.config.get<string>("SMTP_PASSWORD");

    if (
      !host ||
      !from ||
      !isEmail(from) ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      Boolean(user) !== Boolean(pass)
    ) {
      this.logger.warn(
        "SMTP sin configurar correctamente. Los correos de aprobación quedan pendientes.",
      );
      return;
    }

    const secure = port === 465;
    const mailer = createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && this.config.get("SMTP_REQUIRE_TLS") !== "false",
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });

    this.timer = setInterval(() => void this.sendNext(mailer, from), 5_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async sendNext(mailer: Transporter, from: string): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      // La reserva vence aunque el proceso se detenga durante el envío.
      const [pending] = await this.prisma.$queryRaw<PendingEmail[]>`
        WITH next_email AS (
          SELECT registration_request_id
          FROM registration_approval_emails
          WHERE sent_at IS NULL AND next_attempt_at <= NOW()
          ORDER BY next_attempt_at, registration_request_id
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        UPDATE registration_approval_emails AS queued
        SET next_attempt_at = NOW() + INTERVAL '1 minute'
        FROM next_email
        JOIN registration_requests AS request ON request.id = next_email.registration_request_id
        WHERE queued.registration_request_id = next_email.registration_request_id
        RETURNING queued.registration_request_id AS "registrationRequestId", request.email
      `;
      if (!pending) return;

      const message = {
        from: { name: "CEISH", address: from },
        to: { name: "", address: pending.email },
        subject: "Tu solicitud de registro en CEISH fue aprobada",
        text:
          "El administrador aprobó tu solicitud de registro en la Plataforma CEISH. " +
          "Ya puedes iniciar sesión con el correo y la contraseña que registraste.",
        signal: AbortSignal.timeout(20_000),
      };
      try {
        await mailer.sendMail(message);
      } catch {
        this.logger.warn(
          `El correo de aprobación de la solicitud ${pending.registrationRequestId} sigue pendiente de envío.`,
        );
        return;
      }

      await this.prisma.registrationApprovalEmail.update({
        where: { registrationRequestId: pending.registrationRequestId },
        data: { sentAt: new Date() },
      });
    } catch {
      this.logger.error(
        "No se pudo procesar la cola de correos de aprobación.",
      );
    } finally {
      this.processing = false;
    }
  }
}
