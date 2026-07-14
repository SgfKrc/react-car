import { netPreferences } from '../utils/preferences';

const INFERENCE_HTTP = 'http://localhost:8899';

export interface SlamStatus {
  cartographer_running: boolean;
  lidar_running: boolean;
  tf_running: boolean;
}

export interface MappingStatus {
  status: 'mapping' | 'idle' | string;
  map_available: boolean;
  slam: SlamStatus;
  trajectory_count: number;
}

export interface MapInfo {
  available: boolean;
  frame_id?: string;
  resolution?: number;
  width?: number;
  height?: number;
  origin_x?: number;
  origin_y?: number;
  stamp_sec?: number;
}

export interface SlamActionResult {
  ok: boolean;
  message: string;
  cartographer_running?: boolean;
  lidar_running?: boolean;
  tf_running?: boolean;
}

export interface MapSaveResult {
  ok: boolean;
  path?: string;
  message: string;
}

export interface TrajectoryClearResult {
  ok: boolean;
  cleared: number;
  message: string;
}

function getCarConfig() {
  const cfg = netPreferences.get();
  return {
    ip: cfg.ip,
    posePort: cfg.posePort || '6400',
  };
}

function buildQuery(ip: string, posePort: string) {
  return `ip=${encodeURIComponent(ip)}&port=${encodeURIComponent(posePort)}`;
}

async function request<T>(
  proxyPath: string,
  directPath: string,
  options: RequestInit = {},
): Promise<T> {
  const { ip, posePort } = getCarConfig();
  const query = buildQuery(ip, posePort);
  const urls = [
    `${INFERENCE_HTTP}${proxyPath}?${query}`,
    `http://${ip}:${posePort}${directPath}`,
  ];

  let lastError = '建图 API 请求失败';
  for (const url of urls) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) {
        const text = await res.text();
        lastError = text || `HTTP ${res.status}`;
        continue;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

export interface TrajectoryResponse {
  trajectory: Array<{
    timestamp: number;
    x: number;
    y: number;
    theta: number;
  }>;
}

export const mappingApi = {
  getStatus() {
    return request<MappingStatus>('/api/mapping/status', '/api/mapping/status');
  },

  getSlamStatus() {
    return request<SlamStatus>('/api/slam/status', '/api/slam/status');
  },

  startSlam() {
    return request<SlamActionResult>('/api/slam/start', '/api/slam/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  },

  stopSlam() {
    return request<SlamActionResult>('/api/slam/stop', '/api/slam/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  },

  getMapInfo() {
    return request<MapInfo>('/api/map/info', '/api/map/info');
  },

  getTrajectory() {
    return request<TrajectoryResponse>('/api/trajectory', '/api/trajectory');
  },

  saveMap(name: string) {
    return request<MapSaveResult>('/api/map/save', '/api/map/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  },

  clearTrajectory() {
    return request<TrajectoryClearResult>(
      '/api/trajectory/clear',
      '/api/trajectory/clear',
      { method: 'POST' },
    );
  },

  getTrajectoryExportUrl(format: 'csv' | 'json' = 'csv') {
    const { ip, posePort } = getCarConfig();
    const query = `${buildQuery(ip, posePort)}&format=${format}`;
    return `${INFERENCE_HTTP}/api/trajectory/export?${query}`;
  },
};
