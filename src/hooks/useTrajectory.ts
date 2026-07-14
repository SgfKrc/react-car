import { useCallback, useEffect, useState } from 'react';
import { mappingApi } from '../api/mappingApi';
import { type TrajectoryPoint } from '../utils/mapRenderer';

const POLL_MS = 2000;

export function useTrajectory(enabled: boolean) {
  const [trajectory, setTrajectory] = useState<TrajectoryPoint[]>([]);

  const refresh = useCallback(async () => {
    try {
      const data = await mappingApi.getTrajectory();
      setTrajectory(data.trajectory ?? []);
    } catch {
      /* keep last trajectory */
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  return { trajectory, refresh };
}
