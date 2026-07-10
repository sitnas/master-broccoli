// backend/src/jobs/retention.job.ts
// Job di RETENTION (RF-S03): unica via di cancellazione dati in v1 (nessun
// export/oblio su richiesta). Idempotente e ri-eseguibile (RNF-07).
// TTL per modulo:
//  - CheckIn: purgeAfter = checkedInAt + 2 anni → cancella record + foto + firma S3
//  - ParkingBooking / DeskBooking: purgeAfter = bookingDate + 7gg
//  - Parcel COLLECTED: purgeAfter = collectedAt + 7gg
//  - Parcel MAI ritirato: creazione + 30gg, SOLO se il toggle di sede
//    Branch.parcelForcedDeletionEnabled è attivo (RF-C05)
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ParcelStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../core/prisma/prisma.service';
import { S3Service } from '../core/s3/s3.service';

const PARCEL_FORCED_DELETION_DAYS = 30;

@Injectable()
export class RetentionJob {
  private readonly logger = new Logger(RetentionJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async run(): Promise<void> {
    const now = new Date();

    // 1. Check-in scaduti (2 anni): prima gli oggetti S3, poi i record.
    const expiredCheckIns = await this.prisma.checkIn.findMany({
      where: { purgeAfter: { lte: now } },
      take: 500, // batch: a regime 10k utenti/20 sedi il volume resta gestibile
    });
    for (const checkIn of expiredCheckIns) {
      if (checkIn.documentPhotoKey) await this.s3.deleteObject(checkIn.documentPhotoKey);
      if (checkIn.signatureKey) await this.s3.deleteObject(checkIn.signatureKey);
      await this.prisma.checkIn.delete({ where: { id: checkIn.id } });
    }
    // Visitatori orfani (tutti i loro check-in sono stati purgati).
    await this.prisma.visitor.deleteMany({ where: { checkIns: { none: {} } } });

    // 2. Prenotazioni parcheggio e scrivania scadute.
    await this.prisma.parkingBooking.deleteMany({ where: { purgeAfter: { lte: now } } });
    await this.prisma.deskBooking.deleteMany({ where: { purgeAfter: { lte: now } } });

    // 3. Pacchi ritirati oltre TTL.
    await this.prisma.parcel.deleteMany({
      where: { status: ParcelStatus.COLLECTED, purgeAfter: { lte: now } },
    });

    // 4. Cancellazione FORZATA pacchi mai ritirati (30gg), per sede col toggle attivo.
    const threshold = DateTime.now().minus({ days: PARCEL_FORCED_DELETION_DAYS }).toJSDate();
    const deleted = await this.prisma.parcel.deleteMany({
      where: {
        status: { not: ParcelStatus.COLLECTED },
        createdAt: { lte: threshold },
        branch: { parcelForcedDeletionEnabled: true },
      },
    });
    if (deleted.count > 0) {
      this.logger.log(`Cancellazione forzata: ${deleted.count} pacchi mai ritirati`);
    }
  }
}
