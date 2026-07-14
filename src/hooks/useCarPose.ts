import { useEffect, useState } from 'react';
import { netPreferences } from '../utils/preferences';

export interface CarPose {
  valid: boolean;
  source?: string;
  frame_id?: string;
  x: number;
  y: number;
  z: number;
  theta: number;
  theta_deg: number;
  stamp_sec?: number;
  error?: string;
}

const INFERENCE_HTTP = 'http://localhost:8899';
const POLL_MS = 300;

export function useCarPose(enabled: boolean) {
  const [pose, setPose] = useState<CarPose | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const poll = async () => {
      const cfg = netPreferences.get();
      const ip = cfg.ip;
      const posePort = cfg.posePort || '6400';
      const urls = [
        `${INFERENCE_HTTP}/api/car_pose?ip=${encodeURIComponent(ip)}&port=${encodeURIComponent(posePort)}`,
        `http://${ip}:${posePort}/api/pose`,
      ];

      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const data = (await res.json()) as CarPose;
          if (data.error || data.source === 'proxy_error') continue;
          if (cancelled) return;
          setPose(data);
          setStatus(data.valid ? '实时更新中' : '位姿无效');
          return;
        } catch {
          /* try next url */
        }
      }

      if (!cancelled) {
        setPose(null);
        setStatus('位姿服务未连接，请在小车启动 pose-api (端口 6400)');
      }
    };

    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return { pose, status };
}
