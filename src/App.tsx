import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { NetworkSettings } from './pages/NetworkSettings';
import { Index } from './pages/Index';
import { RemoteControl } from './pages/RemoteControl';
import { MecanumWheel } from './pages/MecanumWheel';
import { ScriptRecord } from './pages/ScriptRecord';
import { ParkingEditor } from './pages/ParkingEditor';
import { ParkingLots } from './pages/ParkingLots';
import { tcpClient } from './tcp/TCPClientManager';
import { applyNetPreferences } from './utils/preferences';

export function App() {
  useEffect(() => {
    const cfg = applyNetPreferences();
    tcpClient.setBridgeUrl(cfg.bridgeUrl);
    tcpClient.initNetAddress({
      address: cfg.ip,
      port: Number.parseInt(cfg.tcpPort, 10),
    });
    tcpClient.connect().then((result) => {
      if (!result.ok) console.warn('[TCPClient] 自动连接失败:', result.error);
    });
  }, []);

  return (
    <Routes>
      <Route path="/" element={<NetworkSettings />} />
      <Route path="/index" element={<Index />} />
      <Route path="/remote" element={<RemoteControl />} />
      <Route path="/mecanum" element={<MecanumWheel />} />
      <Route path="/script-record" element={<ScriptRecord />} />
      <Route path="/parking-editor" element={<ParkingEditor />} />
      <Route path="/parking-lots" element={<ParkingLots />} />
      <Route path="/mapping" element={<Navigate to="/script-record" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
