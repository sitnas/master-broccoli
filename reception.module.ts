// backend/src/modules/parking/parking-window.util.ts
// Calcolo della FINESTRA ROLLING di prenotazione parcheggi (RF-K01).
//
// Regola: la finestra apre ogni GIOVEDÌ alle 00:00 Europe/Rome e copre i 7
// giorni giovedì → mercoledì successivo. Ogni giovedì la nuova finestra
// SOSTITUISCE la precedente. Prenotabili solo giorni singoli dentro la
// finestra attiva, anche last-minute (stesso giorno), senza anticipo minimo.
//
// Timezone: TUTTI i confronti avvengono in Europe/Rome via Luxon, che gestisce
// correttamente i passaggi ora legale/solare (DST). Mai usare l'ora di sistema
// del server come riferimento (il server può girare in UTC o altrove).

import { DateTime, Interval } from 'luxon';

export const PARKING_TIMEZONE = 'Europe/Rome';
const THURSDAY = 4; // Luxon: 1 = lunedì … 7 = domenica

export interface ParkingWindow {
  /** Primo giorno prenotabile (giovedì), inclusivo — ISO date yyyy-MM-dd */
  from: string;
  /** Ultimo giorno prenotabile (mercoledì successivo), inclusivo */
  to: string;
}

/** Ritorna la finestra attiva "adesso" (o a un istante dato, per i test). */
export function getActiveWindow(now: DateTime = DateTime.now()): ParkingWindow {
  const local = now.setZone(PARKING_TIMEZONE);

  // Ultimo giovedì alle 00:00 (incluso oggi, se oggi è giovedì).
  const daysSinceThursday = (local.weekday - THURSDAY + 7) % 7;
  const windowStart = local.minus({ days: daysSinceThursday }).startOf('day');
  const windowEnd = windowStart.plus({ days: 6 }); // mercoledì successivo

  return {
    from: windowStart.toISODate() as string,
    to: windowEnd.toISODate() as string,
  };
}

/**
 * Un giorno è prenotabile se:
 *  - cade dentro la finestra attiva (gio → mer), E
 *  - non è già passato (il giorno corrente in Europe/Rome è ancora prenotabile:
 *    prenotazione last-minute consentita, RF-K01).
 */
export function isDateBookable(
  bookingDateIso: string,
  now: DateTime = DateTime.now(),
): boolean {
  const local = now.setZone(PARKING_TIMEZONE);
  const window = getActiveWindow(local);

  const date = DateTime.fromISO(bookingDateIso, { zone: PARKING_TIMEZONE }).startOf('day');
  if (!date.isValid) return false;

  const inWindow = Interval.fromDateTimes(
    DateTime.fromISO(window.from, { zone: PARKING_TIMEZONE }),
    DateTime.fromISO(window.to, { zone: PARKING_TIMEZONE }).endOf('day'),
  ).contains(date);

  const notPast = date >= local.startOf('day');
  return inWindow && notPast;
}
