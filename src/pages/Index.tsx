import { useNavigate } from 'react-router-dom';
import './Index.css';

const ITEMS = [
  { text: '麦科朗姆', path: '/mecanum', icon: '⛞' },
  { text: '单独控制', path: '/remote', icon: '🎮' },
  { text: '脚本录制', path: '/script-record', icon: '📝' },
  { text: '停车场编辑', path: '/parking-editor', icon: '🗺️' },
  { text: '停车场管理', path: '/parking-lots', icon: '🅿' },
];

export function Index() {
  const navigate = useNavigate();

  return (
    <div className="page index-page">
      <h1 className="page-title">智慧小车</h1>
      <div className="index-cards">
        {ITEMS.map((item) => (
          <button
            key={item.path}
            type="button"
            className="index-card"
            onClick={() => navigate(item.path)}
          >
            <span className="index-icon">{item.icon}</span>
            <span className="index-text">{item.text}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-link" onClick={() => navigate('/')}>
        重新连接
      </button>
    </div>
  );
}
