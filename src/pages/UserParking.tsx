import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotRenderer } from '../components/ParkingLotRenderer';
import './UserParking.css';

export function UserParking() {
  const navigate = useNavigate();
  const { layouts } = useParkingLotStore();
  const lot = layouts[0] ?? null;

  const totalSpots = lot?.spots.length ?? 0;
  const occupiedSpots = lot?.spots.filter(s => s.occupied).length ?? 0;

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
        {!lot && (
          <div className="up-empty">
            <p>暂无停车场数据</p>
            <p className="up-empty-sub">请联系管理员创建停车场布局</p>
            <button className="btn btn-link" onClick={() => navigate('/login')}>管理员登录</button>
          </div>
        )}

        {lot && (
          <>
            <div className="up-map-wrap">
              <ParkingLotRenderer layout={lot} width={700} height={500} />
            </div>

            <div className="up-stats">
              <span>总车位: <strong>{totalSpots}</strong></span>
              <span className="up-dot up-dot-occupied" /> 占用: <strong>{occupiedSpots}</strong>
              <span className="up-dot up-dot-free" /> 空闲: <strong>{totalSpots - occupiedSpots}</strong>
            </div>

            <div className="up-spot-list">
              {lot.spots.map(s => (
                <div key={s.id} className={`up-spot-card ${s.occupied ? 'occ' : 'free'}`}>
                  <span className="up-spot-num">{s.number}</span>
                  <span className="up-spot-status">{s.occupied ? '🟥 有车' : '🟩 空闲'}</span>
                  {s.occupied && s.carInfo && (
                    <div className="up-spot-car">
                      <span>🚗 {s.carInfo.plate || '—'}</span>
                      <span>车型: {s.carInfo.model || '—'}</span>
                    </div>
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
