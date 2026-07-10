// mobile/src/features/parking/hooks/useParkingAvailability.ts
import { useCallback, useEffect, useState } from 'react';
import { parkingApi, ParkingAvailability } from '../api/parking.api';

export function useParkingAvailability() {
  const [data, setData] = useState<ParkingAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await parkingApi.getAvailability());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  return { data, loading, error, reload };
}
