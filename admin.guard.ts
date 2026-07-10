// backend/src/modules/parcels/parcels.service.ts
// Modulo 3 — Parcel Service (RF-C01..C06).
// ParcelRecipients è un registro INDIPENDENTE: nessuna relazione con Users
// né con HostCompanies (Modulo 1) — vedi nota architetturale nello schema.
import { Injectable, NotFoundException } from '@nestjs/common';
import { ParcelStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';

const PURGE_DAYS_AFTER_COLLECTION = 7; // RF-C06

@Injectable()
export class ParcelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /** Crea (o riusa) un destinatario: solo nome + email, nessun campo "tipo". */
  async findOrCreateRecipient(name: string, email: string) {
    const existing = await this.prisma.parcelRecipient.findFirst({ where: { email, name } });
    return existing ?? this.prisma.parcelRecipient.create({ data: { name, email } });
  }

  async registerParcel(
    user: AuthenticatedUser,
    input: { recipientId: string; senderName: string },
  ) {
    const recipient = await this.prisma.parcelRecipient.findUnique({
      where: { id: input.recipientId },
    });
    if (!recipient) throw new NotFoundException('Destinatario inesistente');

    const parcel = await this.prisma.parcel.create({
      data: {
        branchId: user.branchId,
        recipientId: recipient.id,
        senderName: input.senderName, // testo libero, non entità (RF-C02)
      },
    });

    // Notifica automatica al destinatario, con retry/backoff via outbox (RF-C03).
    await this.mail.enqueue({
      toEmail: recipient.email,
      template: 'parcel-notification',
      payload: { recipientName: recipient.name, parcelId: parcel.id, senderName: input.senderName },
    });
    // La transizione a NOTIFIED è confermata dal worker mail al primo invio
    // riuscito; in v1 scaffold la anticipiamo ottimisticamente:
    return this.prisma.parcel.update({
      where: { id: parcel.id },
      data: { status: ParcelStatus.NOTIFIED, notifiedAt: new Date() },
    });
  }

  /** Registra il ritiro: stato COLLECTED + TTL a 7 giorni dal ritiro. */
  async markCollected(parcelId: string) {
    const now = new Date();
    return this.prisma.parcel.update({
      where: { id: parcelId },
      data: {
        status: ParcelStatus.COLLECTED,
        collectedAt: now,
        purgeAfter: DateTime.fromJSDate(now).plus({ days: PURGE_DAYS_AFTER_COLLECTION }).toJSDate(),
      },
    });
  }
}
