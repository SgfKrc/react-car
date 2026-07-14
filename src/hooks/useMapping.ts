import { useCallback, useEffect, useState } from 'react';
import {
  mappingApi,
  type MapInfo,
  type MappingStatus,
} from '../api/mappingApi';

const POLL_MS = 2000;

export function useMapping(enabled: boolean) {
  const [status, setStatus] = useState<MappingStatus | null>(null);
  const [mapInfo, setMapInfo] = useState<MapInfo | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [mappingStatus, info] = await Promise.all([
        mappingApi.getStatus(),
        mappingApi.getMapInfo(),
      ]);
      setStatus(mappingStatus);
      setMapInfo(info);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '建图状态获取失败');
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  const runAction = useCallback(async (
    action: () => Promise<{ message?: string; ok?: boolean }>,
    onSuccess?: () => void,
  ) => {
    setLoading(true);
    setMessage('');
    try {
      const result = await action();
      if (result.ok === false) {
        setMessage(result.message || '操作失败');
      } else {
        setMessage(result.message || '操作成功');
        onSuccess?.();
      }
      await refresh();
      window.setTimeout(refresh, 2000);
      window.setTimeout(refresh, 5000);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '操作失败');
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const startSlam = useCallback(
    () => runAction(() => mappingApi.startSlam()),
    [runAction],
  );

  const stopSlam = useCallback(
    () => runAction(() => mappingApi.stopSlam()),
    [runAction],
  );

  const saveMap = useCallback(
    (name: string) => runAction(() => mappingApi.saveMap(name)),
    [runAction],
  );

  const clearTrajectory = useCallback(
    () => runAction(() => mappingApi.clearTrajectory()),
    [runAction],
  );

  const exportTrajectory = useCallback(() => {
    const url = mappingApi.getTrajectoryExportUrl('csv');
    window.open(url, '_blank');
    setMessage('正在导出轨迹 CSV...');
  }, []);

  return {
    status,
    mapInfo,
    message,
    loading,
    error,
    startSlam,
    stopSlam,
    saveMap,
    clearTrajectory,
    exportTrajectory,
    refresh,
  };
}
