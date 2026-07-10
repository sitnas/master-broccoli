// backend/src/modules/mail/mail.service.ts
// Outbox transazionale: enqueue su EmailJob → worker al minuto con BACKOFF
// ESPONENZIALE (1m, 5m, 25m … cap 6h, max 8 tentativi). Nessuna email inviata
// inline nella richiesta HTTP: l'invio non blocca mai check-in o pacchi.
// Il template visitor-gdpr allega il documento GDPR: il worker lo scarica da S3
// via presigned GET e lo passa come attachment (estensione del MailTransport).
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MailTransport } from './mail.transport';

const BASE_DELAY_MS = 60_000;
const MAX_DELAY_MS = 6 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly transport: MailTransport,
  ) {}

  async enqueue(job: {
    toEmail: string;
    template: string;
    payload: Prisma.InputJsonValue;
    locale?: string;
  }): Promise<void> {
    await this.prisma.emailJob.create({ data: { ...job, locale: job.locale ?? 'it' } });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async processQueue(): Promise<void> {
    const jobs = await this.prisma.emailJob.findMany({
      where: { sentAt: null, nextAttemptAt: { lte: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
      take: 50,
      orderBy: { nextAttemptAt: 'asc' },
    });

    for (const job of jobs) {
      try {
        await this.transport.send(job.toEmail, job.template, job.locale, job.payload);
        await this.prisma.emailJob.update({ where: { id: job.id }, data: { sentAt: new Date() } });
      } catch (error) {
        const attempts = job.attempts + 1;
        const delay = Math.min(BASE_DELAY_MS * 5 ** (attempts - 1), MAX_DELAY_MS);
        await this.prisma.emailJob.update({
          where: { id: job.id },
          data: {
            attempts,
            nextAttemptAt: new Date(Date.now() + delay),
            lastError: error instanceof Error ? error.message : String(error),
          },
        });
        this.logger.warn(`Email job ${job.id} fallito (tentativo ${attempts}/${MAX_ATTEMPTS})`);
      }
    }
  }
}
