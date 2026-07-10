// mobile/src/features/parking/api/parking.api.ts
import { api } from '../../../core/api/client';

export interface DayAvailability {
  date: string; totalSpots: number; bookedSpots: number; freeSpots: number; myBookingId: string | null;
}
export interface ParkingAvailability {
  window: { from: string; to: string };
  days: DayAvailability[];
}

export const parkingApi = {
  getAvailability: () => api<ParkingAvailability>('/parking/availability'),
  book: (bookingDate: string) =>
    api<{ id: string; spotCode: string }>('/parking/bookings', {
      method: 'POST',
      body: JSON.stringify({ bookingDate }),
    }),
  cancel: (id: string) => api<void>(`/parking/bookings/${id}`, { method: 'DELETE' }),
};
