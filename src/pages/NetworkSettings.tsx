import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { tcpClient } from '../tcp/TCPClientManager';
import { applyNetPreferences, netPreferences } from '../utils/preferences';
import './NetworkSettings.css';

export function NetworkSettings() {
  const navigate = useNavigate();
  const [ip, setIp] = useState('192.168.43.169');
  const [tcpPort, setTcpPort] = useState('6000');
  const [videoPort, setVideoPort] = useState('6500');
  const [posePort, setPosePort] = useState('6400');
  const [bridgeUrl, setBridgeUrl] = useState('ws://localhost:8888');
  const [status, setStatus] = useState('');
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const cfg = netPreferences.get();
    setIp(cfg.ip);
    setTcpPort(cfg.tcpPort);
    setVideoPort(cfg.videoPort);
    setPosePort(cfg.posePort);
    setBridgeUrl(cfg.bridgeUrl);
  }, []);

  const saveAndGo = (target: string) => {
    netPreferences.save({ ip, tcpPort, videoPort, posePort, bridgeUrl });
    applyNetPreferences();
    tcpClient.setBridgeUrl(bridgeUrl);
    tcpClient.initNetAddress({
      address: ip,
      port: Number.parseInt(tcpPort, 10),
    });
    navigate(target);
  };

  const handleConnect = async () => {
    setConnecting(true);
    setStatus('');

    netPreferences.save({ ip, tcpPort, videoPort, posePort, bridgeUrl });
    applyNetPreferences();
    tcpClient.setBridgeUrl(bridgeUrl);
    tcpClient.initNetAddress({
      address: ip,
      port: Number.parseInt(tcpPort, 10),
    });

    const result = await tcpClient.connect();
    setConnecting(false);

    if (result.ok) {
      setStatus('连接成功');
      navigate('/index');
    } else {
      setStatus(result.error ?? '连接失败');
    }
  };

  return (
    <div className="page network-settings">
      <h1 className="page-title">网络配置</h1>

      <div className="form-card">
        <label className="form-row">
          <span className="form-label">IP:</span>
          <input value={ip} onChange={(e) => setIp(e.target.value)} />
        </label>

        <label className="form-row">
          <span className="form-label">Port:</span>
          <input value={tcpPort} onChange={(e) => setTcpPort(e.target.value)} />
        </label>

        <label className="form-row">
          <span className="form-label">Video:</span>
          <input value={videoPort} onChange={(e) => setVideoPort(e.target.value)} />
        </label>

        <label className="form-row">
          <span className="form-label">Pose:</span>
          <input value={posePort} onChange={(e) => setPosePort(e.target.value)} />
        </label>

        <label className="form-row">
          <span className="form-label">Bridge:</span>
          <input
            value={bridgeUrl}
            onChange={(e) => setBridgeUrl(e.target.value)}
            placeholder="ws://localhost:8888"
          />
        </label>

        <button
          type="button"
          className="btn btn-primary connect-btn"
          onClick={handleConnect}
          disabled={connecting}
        >
          {connecting ? '连接中...' : '连接'}
        </button>

        {status && (
          <p className={`status ${status.includes('成功') ? 'ok' : 'err'}`}>{status}</p>
        )}

        <button
          type="button"
          className="btn btn-link skip-btn"
          onClick={() => saveAndGo('/index')}
        >
          跳过，直接进入主界面（部分功能受限）
        </button>

        <p className="hint">
          浏览器无法直接 TCP，请先运行 <code>npm run bridge</code> 启动 WebSocket 桥接。
          <br />
          若提示 TCP 超时，请在小车启动 <code>python3 ~/Rosmaster-App/rosmaster/app.py</code>（端口 6000）。
        </p>
      </div>
    </div>
  );
}
