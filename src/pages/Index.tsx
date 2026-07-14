import { useNavigate } from 'react-router-dom';
import { LogoutBtn } from './Login';
import './Index.css';

const ITEMS = [
  { text: '小车调试', path: '/mecanum', icon: '⛞' },
  { text: '单独控制', path: '/remote', icon: '🎮' },
  { text: '脚本录制', path: '/script-record', icon: '📝' },
  { text: '停车场编辑', path: '/parking-editor', icon: '🗺️' },
  { text: '停车场管理', path: '/parking-lots', icon: '🅿' },
];

export function Index() {
  const navigate = useNavigate();

  return (
    <div className="page index-page">
      <div className="index-top-bar">
        <h1 className="page-title" style={{ margin: 0 }}>智慧小车</h1>
        <LogoutBtn />
      </div>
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
      <button type="button" className="btn btn-link" onClick={() => navigate('/network')}>
        网络配置
      </button>
    </div>
  );
}
