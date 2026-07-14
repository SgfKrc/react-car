import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotRenderer } from '../components/ParkingLotRenderer';
import { scriptRecorder } from '../services/ScriptRecorder';
import './UserParking.css';

export function UserParking() {
  const navigate = useNavigate();
  const { getActiveLayout } = useParkingLotStore();
  const lot = getActiveLayout();

  const allScripts = useMemo(() => scriptRecorder.loadScripts(), []);
  const [navStatus, setNavStatus] = useState<string | null>(null);

  const totalSpots = lot?.spots.length ?? 0;
  const occupiedSpots = lot?.spots.filter(s => s.occupied).length ?? 0;

  const getScriptName = (id?: string) => {
    if (!id) return '';
    const s = allScripts.find(sc => sc.id === id);
    return s?.name ?? '';
  };

  const handleNavigate = async (spotId: string) => {
    if (!lot) return;
    const spot = lot.spots.find(s => s.id === spotId);
    if (!spot?.scriptId) return;
    const script = allScripts.find(s => s.id === spot.scriptId);
    if (!script) { setNavStatus('脚本不存在'); return; }

    setNavStatus(`导航到 ${spot.number}...`);
    const ok = await scriptRecorder.play(script, (msg) => {
      console.log('[导航]', msg);
    });
    setNavStatus(ok ? `已到达 ${spot.number}` : '导航中断');
    setTimeout(() => setNavStatus(null), 3000);
  };

  return (
    <div className="up-page">
      <header className="up-header">
        <h2>🅿 停车场</h2>
        <div className="up-header-links">
          <button className="btn btn-sm" onClick={() => navigate('/user/find-car')}>🚗 找车</button>
          <button className="btn btn-sm" onClick={() => navigate('/user/find-exit')}>🚪 寻出口</button>
          <button className="btn btn-sm btn-outline" onClick={() => navigate('/login')} style={{ marginLeft: 8 }}>
            🔒 管理员
          </button>
        </div>
      </header>

      <div className="up-body">
        {navStatus && <div className="up-nav-status">{navStatus}</div>}

        {!lot && (
          <div className="up-empty">
            <p>暂无当前地图</p>
            <p className="up-empty-sub">请管理员在「停车场管理」中将布局设为当前地图</p>
            <button className="btn btn-link" onClick={() => navigate('/login')}>管理员登录</button>
          </div>
        )}

        {lot && (
          <>
            <div className="up-map-wrap">
              <ParkingLotRenderer layout={lot} width={700} height={500} hideStartPoint />
            </div>

            <div className="up-stats">
              <span>总车位: <strong>{totalSpots}</strong></span>
              <span className="up-dot up-dot-occupied" /> 占用: <strong>{occupiedSpots}</strong>
              <span className="up-dot up-dot-free" /> 空闲: <strong>{totalSpots - occupiedSpots}</strong>
            </div>

            <div className="up-spot-list">
              {lot.spots.map((s) => (
                <div key={s.id} className={`up-spot-card ${s.occupied ? 'occ' : 'free'}`}>
                  <span className="up-spot-num">{s.number}</span>
                  {s.occupied ? (
                    <div className="up-spot-car">
                      <span className="up-spot-plate">{s.carInfo?.plate || '已占用'}</span>
                      <span>首次: {s.carInfo?.firstSeen || s.carInfo?.entryTime || '—'}</span>
                      <span>末次: {s.carInfo?.lastSeen || s.carInfo?.entryTime || '—'}</span>
                      {s.carInfo?.model && <span>车型: {s.carInfo.model}</span>}
                    </div>
                  ) : (
                    <span className="up-spot-status">🟩 空闲</span>
                  )}
                  {s.scriptId && (
                    <button
                      className="up-nav-btn"
                      onClick={() => handleNavigate(s.id)}
                      title={getScriptName(s.scriptId)}
                    >
                      🧭 导航到此
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
