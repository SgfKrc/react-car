import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import './UserFindExit.css';

export function UserFindExit() {
  const navigate = useNavigate();
  const { getActiveLayout } = useParkingLotStore();
  const lot = getActiveLayout();

  /** 优先用管理员地图上的出口标记；没有则按场地四边给出默认出口 */
  const exits = lot
    ? (lot.exits?.length
        ? lot.exits.map((ex) => ({
            label: ex.name || '出口',
            x: ex.x + ex.width / 2,
            y: ex.y + ex.height / 2,
          }))
        : [
            { label: '北出口', x: lot.width / 2, y: 0 },
            { label: '南出口', x: lot.width / 2, y: lot.height },
            { label: '西出口', x: 0, y: lot.height / 2 },
            { label: '东出口', x: lot.width, y: lot.height / 2 },
          ])
    : [];

  return (
    <div className="ufe-page">
      <header className="ufe-header">
        <button className="btn btn-back" onClick={() => navigate('/user')}>← 返回</button>
        <h2>🚪 寻出口</h2>
      </header>

      <div className="ufe-body">
        {!lot && (
          <p className="ufe-empty">暂无当前地图，请管理员在「停车场管理」中设为当前地图</p>
        )}

        {lot && (
          <div className="ufe-grid">
            {exits.map((ex) => (
              <div key={`${ex.label}-${ex.x}-${ex.y}`} className="ufe-card">
                <span className="ufe-icon">🚪</span>
                <span className="ufe-label">{ex.label}</span>
                <span className="ufe-pos">
                  坐标 ({ex.x.toFixed(1)}, {ex.y.toFixed(1)})
                </span>
                <span className="ufe-dir">
                  位于地图「{lot.name}」内
                </span>
              </div>
            ))}
          </div>
        )}

        <button className="btn btn-link" onClick={() => navigate('/user')}>
          ← 返回停车场
        </button>
      </div>
    </div>
  );
}
