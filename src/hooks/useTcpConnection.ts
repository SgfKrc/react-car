import { useCallback, useEffect, useState } from 'react';
import { tcpClient } from '../tcp/TCPClientManager';
import { applyNetPreferences } from '../utils/preferences';

export function useTcpConnection(autoConnect = true) {
  const [connected, setConnected] = useState(tcpClient.isConnect());
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const reconnect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    const cfg = applyNetPreferences();
    tcpClient.setBridgeUrl(cfg.bridgeUrl);
    tcpClient.initNetAddress({
      address: cfg.ip,
      port: Number.parseInt(cfg.tcpPort, 10),
    });
    const result = await tcpClient.connect();
    setConnecting(false);
    setConnected(result.ok);
    if (!result.ok) setError(result.error ?? '连接失败');
    return result;
  }, []);

  useEffect(() => {
    return tcpClient.onConnectionChange(setConnected);
  }, []);

  useEffect(() => {
    if (autoConnect && !tcpClient.isConnect()) {
      reconnect();
    }
  }, [autoConnect, reconnect]);

  return { connected, error, connecting, reconnect, carAddress: tcpClient.getCarAddress() };
}
