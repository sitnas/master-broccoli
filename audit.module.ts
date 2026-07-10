// backend/src/jobs/parcel-reminder.job.ts
// Reminder pacchi (RF-C04): email di sollecito al destinatario dopo 7 giorni
// se il pacco non risulta ritirato. Idempotente: reminderSentAt evita doppi invii.
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ParcelStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../core/prisma/prisma.service';
import { MailService } from '../modules/mail/mail.service';

const REMINDER_AFTER_DAYS = 7;

@Injectable()
export class ParcelReminderJob {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async run(): Promise<void> {
    const threshold = DateTime.now().minus({ days: REMINDER_AFTER_DAYS }).toJSDate();
    const pending = await this.prisma.parcel.findMany({
      where: {
        status: { not: ParcelStatus.COLLECTED },
        reminderSentAt: null,
        createdAt: { lte: threshold },
      },
      include: { recipient: true },
      take: 200,
    });

    for (const parcel of pending) {
      await this.mail.enqueue({
        toEmail: parcel.recipient.email,
        template: 'parcel-reminder',
        payload: { recipientName: parcel.recipient.name, parcelId: parcel.id },
      });
      await this.prisma.parcel.update({
        where: { id: parcel.id },
        data: { reminderSentAt: new Date() },
      });
    }
  }
}
