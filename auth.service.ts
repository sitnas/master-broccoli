// backend/src/modules/reception/reception.service.ts
// Modulo 1 — Digital Reception (RF-R01..R10).
// Flusso: il client ottiene presigned URL, carica foto/firma DIRETTAMENTE su S3,
// poi finalizza il check-in passando le chiavi S3. La HostCompany è obbligatoria
// e deve avere il documento GDPR caricato (garanzia già a livello di schema:
// gdprDocumentKey è NOT NULL, quindi una HostCompany senza GDPR non esiste a DB).
import { Injectable, NotFoundException } from '@nestjs/common';
import { DistanceRange } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../core/prisma/prisma.service';
import { S3Service } from '../../core/s3/s3.service';
import { MailService } from '../mail/mail.service';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';

const RETENTION_YEARS = 2; // RF-R10

export interface CreateCheckInInput {
  visitor: { firstName: string; lastName: string; email?: string };
  hostCompanyId: string;
  distanceRange: DistanceRange;
  documentPhotoKey?: string;
  signatureKey?: string;
  /** Valorizzato dal client per i check-in avvenuti offline e sincronizzati dopo. */
  checkedInAt?: string;
}

@Injectable()
export class ReceptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
    private readonly mail: MailService,
  ) {}

  /** Presigned URL per l'upload diretto da app (foto documento o firma SVG). */
  createUploadUrl(kind: 'document-photo' | 'signature') {
    return kind === 'document-photo'
      ? this.s3.createUploadUrl('document-photos', 'image/jpeg')
      : this.s3.createUploadUrl('signatures', 'image/svg+xml');
  }

  async createCheckIn(user: AuthenticatedUser, input: CreateCheckInInput) {
    const hostCompany = await this.prisma.hostCompany.findUnique({
      where: { id: input.hostCompanyId },
    });
    if (!hostCompany) throw new NotFoundException('HostCompany inesistente');

    // Riuso visitatore (RF-R05): match primario per email, secondario per
    // nome+cognome (quest'ultimo proposto/confermato dalla UI a monte).
    // find-or-create in transazione: una eventuale race tra due chioschi che
    // registrano lo stesso visitatore nello stesso istante produrrebbe al più
    // un duplicato innocuo (nessun vincolo di dominio violato), quindi non
    // serve un lock più aggressivo.
    const visitor = await this.prisma.$transaction(async (tx) => {
      const existing = input.visitor.email
        ? await tx.visitor.findFirst({ where: { email: input.visitor.email } })
        : await tx.visitor.findFirst({
            where: {
              firstName: { equals: input.visitor.firstName, mode: 'insensitive' },
              lastName: { equals: input.visitor.lastName, mode: 'insensitive' },
              email: null,
            },
          });
      return existing ?? tx.visitor.create({ data: input.visitor });
    });

    const checkedInAt = input.checkedInAt ? new Date(input.checkedInAt) : new Date();
    const purgeAfter = DateTime.fromJSDate(checkedInAt).plus({ years: RETENTION_YEARS }).toJSDate();

    const checkIn = await this.prisma.checkIn.create({
      data: {
        branchId: user.branchId,
        visitorId: visitor.id,
        hostCompanyId: hostCompany.id,
        distanceRange: input.distanceRange,
        documentPhotoKey: input.documentPhotoKey,
        signatureKey: input.signatureKey,
        checkedInAt,
        createdByUserId: user.id,
        purgeAfter,
      },
    });

    // RF-R08: alla firma, invio email al visitatore con il documento GDPR
    // della HostCompany. Accodato sull'outbox (retry/backoff nel MailService).
    if (visitor.email && input.signatureKey) {
      await this.mail.enqueue({
        toEmail: visitor.email,
        template: 'visitor-gdpr',
        payload: {
          visitorName: `${visitor.firstName} ${visitor.lastName}`,
          hostCompanyName: hostCompany.name,
          gdprDocumentKey: hostCompany.gdprDocumentKey,
        },
      });
      await this.prisma.checkIn.update({
        where: { id: checkIn.id },
        data: { gdprEmailSentAt: new Date() },
      });
    }

    return checkIn;
  }

  /** Check-out manuale: disponibile ma NON obbligatorio (RF-R09). */
  async checkOut(checkInId: string) {
    return this.prisma.checkIn.update({
      where: { id: checkInId },
      data: { checkedOutAt: new Date() },
    });
  }
}
