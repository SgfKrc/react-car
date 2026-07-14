const STORAGE_KEY = 'net_preferences_utils';

export interface NetConfig {
  ip: string;
  tcpPort: string;
  videoPort: string;
  posePort: string;
  bridgeUrl: string;
}

const DEFAULTS: NetConfig = {
  ip: '192.168.43.169',
  tcpPort: '6000',
  videoPort: '6500',
  posePort: '6400',
  bridgeUrl: 'ws://localhost:8888',
};

export const netPreferences = {
  get(): NetConfig {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULTS };
    }
  },

  save(cfg: Partial<NetConfig>) {
    const next = { ...netPreferences.get(), ...cfg };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  },
};

class VideoConfig {
  ip = DEFAULTS.ip;
  port = Number.parseInt(DEFAULTS.videoPort, 10);

  update(ip: string, port: number) {
    this.ip = ip;
    this.port = port;
  }

  getUrl() {
    return `http://${this.ip}:${this.port}/index2`;
  }
}

export const videoConfig = new VideoConfig();

/** 将 localStorage 中的网络配置应用到 tcpClient 与 videoConfig */
export function applyNetPreferences() {
  const cfg = netPreferences.get();
  videoConfig.update(cfg.ip, Number.parseInt(cfg.videoPort, 10));
  return cfg;
}
