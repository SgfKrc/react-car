import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import './UserFindExit.css';

export function UserFindExit() {
  const navigate = useNavigate();
  const { layouts } = useParkingLotStore();
  const lot = layouts[0] ?? null;

  /** Simple distance from center of lot to each exit corner */
  const exits = lot
    ? [
        { label: '北出口', x: lot.width / 2, y: 0 },
        { label: '南出口', x: lot.width / 2, y: lot.height },
        { label: '西出口', x: 0, y: lot.height / 2 },
        { label: '东出口', x: lot.width, y: lot.height / 2 },
      ]
    : [];

  return (
    <div className="ufe-page">
      <header className="ufe-header">
        <button className="btn btn-back" onClick={() => navigate('/user')}>← 返回</button>
        <h2>🚪 寻出口</h2>
      </header>

      <div className="ufe-body">
        {!lot && <p className="ufe-empty">暂无停车场数据</p>}

        {lot && (
          <div className="ufe-grid">
            {exits.map(ex => (
              <div key={ex.label} className="ufe-card">
                <span className="ufe-icon">🚪</span>
                <span className="ufe-label">{ex.label}</span>
                <span className="ufe-pos">
                  坐标 ({ex.x.toFixed(1)}, {ex.y.toFixed(1)})
                </span>
                <span className="ufe-dir">
                  位于停车场 {ex.y === 0 ? '正上方' : ex.y === lot.height ? '正下方' : ex.x === 0 ? '左侧' : '右侧'}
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
