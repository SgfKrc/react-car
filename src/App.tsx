import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { NetworkSettings } from './pages/NetworkSettings';
import { Index } from './pages/Index';
import { RemoteControl } from './pages/RemoteControl';
import { MecanumWheel } from './pages/MecanumWheel';
import { ScriptRecord } from './pages/ScriptRecord';
import { ParkingEditor } from './pages/ParkingEditor';
import { ParkingLots } from './pages/ParkingLots';
import { Login } from './pages/Login';
import { UserParking } from './pages/UserParking';
import { UserFindCar } from './pages/UserFindCar';
import { UserFindExit } from './pages/UserFindExit';
import { tcpClient } from './tcp/TCPClientManager';
import { applyNetPreferences } from './utils/preferences';
import './App.css';

/** Route guard: redirects to /login if not authenticated */
function AdminRoute({ children }: { children: JSX.Element }) {
  const isAdmin = localStorage.getItem('admin_logged_in') === 'true';
  if (!isAdmin) return <Navigate to="/login" replace />;
  return children;
}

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
      {/* ── Public / User routes ── */}
      <Route path="/user" element={<UserParking />} />
      <Route path="/user/find-car" element={<UserFindCar />} />
      <Route path="/user/find-exit" element={<UserFindExit />} />

      {/* ── Admin auth ── */}
      <Route path="/login" element={<Login />} />

      {/* ── Admin (protected) routes ── */}
      <Route path="/network" element={<AdminRoute><NetworkSettings /></AdminRoute>} />
      <Route path="/index" element={<AdminRoute><Index /></AdminRoute>} />
      <Route path="/remote" element={<AdminRoute><RemoteControl /></AdminRoute>} />
      <Route path="/mecanum" element={<AdminRoute><MecanumWheel /></AdminRoute>} />
      <Route path="/script-record" element={<AdminRoute><ScriptRecord /></AdminRoute>} />
      <Route path="/parking-editor" element={<AdminRoute><ParkingEditor /></AdminRoute>} />
      <Route path="/parking-lots" element={<AdminRoute><ParkingLots /></AdminRoute>} />

      {/* ── Fallbacks ── */}
      <Route path="/mapping" element={<Navigate to="/script-record" replace />} />
      <Route path="/" element={<Navigate to="/user" replace />} />
      <Route path="*" element={<Navigate to="/user" replace />} />
    </Routes>
  );
}
