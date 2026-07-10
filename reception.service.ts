// backend/src/modules/parking/parking.service.ts
// Logica di prenotazione parcheggio (Modulo 2) — RF-K01..K05.
//
// ⚠️ Considerazione architetturale — concorrenza (REQUISITO CRITICO RF-K04):
// la difesa contro la doppia prenotazione NON è la verifica applicativa
// (due richieste concorrenti la supererebbero entrambe), ma il vincolo
// UNIQUE(spotId, bookingDate) a DB, dentro una transazione. La verifica
// applicativa serve solo a dare errori leggibili nel caso comune; l'ultima
// parola spetta al DB: se due transazioni inseriscono lo stesso slot, una
// fallisce con Prisma P2002 → tradotto in HTTP 409 con messaggio azionabile.
// Stesso meccanismo per UNIQUE(userId, bookingDate) → limite 1/giorno.

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import {
  getActiveWindow,
  isDateBookable,
  PARKING_TIMEZONE,
  ParkingWindow,
} from './parking-window.util';

const PURGE_DAYS_AFTER_BOOKING_DATE = 7; // RF-K05: TTL dalla DATA PRENOTATA

export interface DayAvailability {
  date: string;
  totalSpots: number;
  bookedSpots: number;
  freeSpots: number;
  myBookingId: string | null;
}

@Injectable()
export class ParkingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Finestra attiva + disponibilità per giorno, per la sede dell'utente. */
  async getAvailability(user: AuthenticatedUser): Promise<{
    window: ParkingWindow;
    days: DayAvailability[];
  }> {
    const window = getActiveWindow();

    // I posti fissi Manager sono INVISIBILI e non prenotabili da altri (RF-K02):
    // vengono esclusi dal conteggio dei posti disponibili al pubblico.
    const publicSpots = await this.prisma.parkingSpot.count({
      where: { branchId: user.branchId, reservedForUserId: null },
    });

    const from = DateTime.fromISO(window.from, { zone: PARKING_TIMEZONE });
    const days: DayAvailability[] = [];

    for (let i = 0; i < 7; i++) {
      const date = from.plus({ days: i });
      const dateIso = date.toISODate() as string;
      const jsDate = date.toJSDate();

      const [bookedSpots, myBooking] = await this.prisma.$transaction([
        this.prisma.parkingBooking.count({
          where: {
            branchId: user.branchId,
            bookingDate: jsDate,
            spot: { reservedForUserId: null },
          },
        }),
        this.prisma.parkingBooking.findFirst({
          where: { userId: user.id, bookingDate: jsDate },
          select: { id: true },
        }),
      ]);

      days.push({
        date: dateIso,
        totalSpots: publicSpots,
        bookedSpots,
        freeSpots: publicSpots - bookedSpots,
        myBookingId: myBooking?.id ?? null,
      });
    }

    return { window, days };
  }

  /**
   * Prenota un giorno singolo nella finestra attiva.
   * Validazioni in ordine: finestra rolling → regola Manager → assegnazione
   * posto in transazione, con UNIQUE come garanzia finale di concorrenza.
   */
  async book(user: AuthenticatedUser, bookingDateIso: string): Promise<{ id: string; spotCode: string }> {
    // 1. Finestra rolling giovedì→mercoledì, Europe/Rome, last-minute ok (RF-K01)
    if (!isDateBookable(bookingDateIso)) {
      const window = getActiveWindow();
      throw new UnprocessableEntityException(
        `Il giorno ${bookingDateIso} è fuori dalla finestra prenotabile (${window.from} → ${window.to}) o già trascorso`,
      );
    }

    const bookingDate = DateTime.fromISO(bookingDateIso, { zone: PARKING_TIMEZONE }).toJSDate();
    const purgeAfter = DateTime.fromISO(bookingDateIso, { zone: PARKING_TIMEZONE })
      .plus({ days: PURGE_DAYS_AFTER_BOOKING_DATE })
      .toJSDate();

    // 2. Regola Manager (RF-K02): chi ha un posto fisso non prenota dal pool
    // pubblico — il suo posto è già garantito, sempre, anche se assente.
    const fixedSpot = await this.prisma.parkingSpot.findFirst({
      where: { reservedForUserId: user.id },
    });
    if (fixedSpot) {
      throw new ForbiddenException(
        `Hai già il posto fisso ${fixedSpot.code}: non è necessario prenotare`,
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // 3. Trova un posto pubblico libero per quel giorno.
        // NOT IN sulle prenotazioni del giorno: a ~20 sedi con decine di posti
        // ciascuna la query resta banale; l'indice (branchId, bookingDate)
        // copre il caso 10k utenti.
        const freeSpot = await tx.parkingSpot.findFirst({
          where: {
            branchId: user.branchId,
            reservedForUserId: null,
            bookings: { none: { bookingDate } },
          },
          orderBy: { code: 'asc' },
        });
        if (!freeSpot) {
          throw new ConflictException(`Nessun posto disponibile per il ${bookingDateIso}`);
        }

        // 4. Insert: qui i vincoli UNIQUE fanno da arbitro finale.
        const booking = await tx.parkingBooking.create({
          data: {
            spotId: freeSpot.id,
            userId: user.id,
            branchId: user.branchId,
            bookingDate,
            purgeAfter,
          },
        });

        return { id: booking.id, spotCode: freeSpot.code };
      });
    } catch (error) {
      // P2002 = violazione UNIQUE. Distinguiamo i due vincoli per dare
      // all'utente un errore azionabile (RF-K04).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = (error.meta?.target as string[] | undefined) ?? [];
        if (target.includes('userId')) {
          throw new ConflictException(
            `Hai già una prenotazione per il ${bookingDateIso} (max 1 al giorno)`,
          );
        }
        // (spotId, bookingDate): qualcun altro ha vinto la corsa sullo stesso posto.
        throw new ConflictException(
          `Il posto è appena stato prenotato da un altro utente: riprova`,
        );
      }
      throw error;
    }
  }

  /** Cancella una propria prenotazione futura (o odierna). */
  async cancel(user: AuthenticatedUser, bookingId: string): Promise<void> {
    const booking = await this.prisma.parkingBooking.findFirst({
      where: { id: bookingId, userId: user.id },
    });
    if (!booking) {
      throw new UnprocessableEntityException('Prenotazione inesistente o non tua');
    }
    const today = DateTime.now().setZone(PARKING_TIMEZONE).startOf('day');
    const date = DateTime.fromJSDate(booking.bookingDate, { zone: PARKING_TIMEZONE });
    if (date < today) {
      throw new UnprocessableEntityException('Non è possibile cancellare una prenotazione passata');
    }
    await this.prisma.parkingBooking.delete({ where: { id: bookingId } });
  }
}
