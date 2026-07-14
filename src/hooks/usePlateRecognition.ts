import { useCallback, useEffect, useRef, useState } from 'react';
import { netPreferences } from '../utils/preferences';
import { applySpotBindingsToActiveLot } from '../utils/syncSpotBindings';

export interface PlateRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlateResult {
  rect: PlateRect;
  plate_no: string;
  plate_color: string;
  label: string;
  detect_conf: number;
}

export interface ArucoResult {
  id: number;
  rect: PlateRect;
  center: { x: number; y: number };
  distance_m?: number | null;
}

export interface SpotBinding {
  aruco_id: number;
  spot_id: number;
  spot_label: string;
  plate_no: string;
  plate_color: string;
  distance_norm: number;
  distance_m: number;
  aruco_distance_m?: number | null;
  plate_first_seen?: string;
  plate_last_seen?: string;
}

export interface StableSpotRecord extends SpotBinding {
  first_seen: string;
  last_seen: string;
  first_seen_ts?: number;
  last_seen_ts?: number;
}

export interface StablePlateRecord {
  plate_no: string;
  plate_color: string;
  first_seen: string;
  last_seen: string;
  first_seen_ts?: number;
  last_seen_ts?: number;
}

export interface PlatePayload {
  plates: PlateResult[];
  arucos?: ArucoResult[];
  bindings?: SpotBinding[];
  plate_records?: StablePlateRecord[];
  spot_bindings?: StableSpotRecord[];
  detect_mode?: string;
  warning?: string;
  error?: boolean;
}

const INFERENCE_WS = 'ws://localhost:8899/ws/plate';
const INFERENCE_HTTP = 'http://localhost:8899';

export function getInferenceStreamUrl(ip: string, videoPort: number) {
  return `${INFERENCE_HTTP}/video/stream?ip=${encodeURIComponent(ip)}&port=${videoPort}`;
}

export function usePlateRecognition(enabled: boolean) {
  const [plates, setPlates] = useState<PlateResult[]>([]);
  const [arucos, setArucos] = useState<ArucoResult[]>([]);
  const [bindings, setBindings] = useState<SpotBinding[]>([]);
  const [plateRecords, setPlateRecords] = useState<StablePlateRecord[]>([]);
  const [spotBindings, setSpotBindings] = useState<StableSpotRecord[]>([]);
  const [status, setStatus] = useState('');
  const [detectMode, setDetectMode] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const lastSyncedRef = useRef('');

  const syncConfig = useCallback(() => {
    const cfg = netPreferences.get();
    fetch(`${INFERENCE_HTTP}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ip: cfg.ip,
        video_port: Number(cfg.videoPort),
        pose_port: Number(cfg.posePort),
      }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!enabled) return;

    syncConfig();

    const ws = new WebSocket(INFERENCE_WS);
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus('识别中');
      const cfg = netPreferences.get();
      ws.send(JSON.stringify({
        type: 'config',
        ip: cfg.ip,
        video_port: Number(cfg.videoPort),
        pose_port: Number(cfg.posePort),
      }));
    };

    ws.onmessage = (event) => {
      try {
        const data: PlatePayload = JSON.parse(event.data as string);
        setPlates(data.plates ?? []);
        setArucos(data.arucos ?? []);
        setBindings(data.bindings ?? []);
        setPlateRecords(data.plate_records ?? []);
        setSpotBindings(data.spot_bindings ?? []);
        setDetectMode(data.detect_mode ?? '');

        const stable = data.spot_bindings ?? [];
        if (stable.length > 0) {
          const fingerprint = stable
            .map((b) =>
              [
                b.aruco_id,
                b.plate_no,
                b.plate_first_seen ?? b.first_seen ?? '',
                b.plate_last_seen ?? b.last_seen ?? '',
              ].join(':'),
            )
            .sort()
            .join('|');
          if (fingerprint !== lastSyncedRef.current) {
            lastSyncedRef.current = fingerprint;
            applySpotBindingsToActiveLot(stable);
          }
        }

        if (data.error && data.warning) {
          setStatus(data.warning);
        } else if (data.warning) {
          setStatus(data.warning);
        } else if (data.spot_bindings?.length) {
          setStatus(`已绑定 ${data.spot_bindings.length} 个车位`);
        } else if (data.bindings?.length) {
          setStatus(`检测到 ${data.bindings.length} 组绑定`);
        } else if (data.plate_records?.length) {
          setStatus(`已记录 ${data.plate_records.length} 个车牌`);
        } else {
          setStatus(data.plates?.length ? `检测到 ${data.plates.length} 个车牌` : '识别中');
        }
      } catch {
        /* ignore */
      }
    };

    ws.onerror = () => setStatus('推理服务未启动 (python server/inference_server.py)');
    ws.onclose = () => setStatus('识别连接已断开');

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [enabled, syncConfig]);

  return { plates, arucos, bindings, plateRecords, spotBindings, status, detectMode };
}
