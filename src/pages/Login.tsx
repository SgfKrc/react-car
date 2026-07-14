import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Login.css';

const ADMIN_PASSWORD = 'admin123';

export function Login() {
  const navigate = useNavigate();
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');

  const handleLogin = () => {
    if (pwd === ADMIN_PASSWORD) {
      localStorage.setItem('admin_logged_in', 'true');
      navigate('/network');
    } else {
      setErr('密码错误');
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1 className="login-title">智慧小车</h1>
        <p className="login-subtitle">管理员登录</p>
        <input
          className="login-input"
          type="password"
          placeholder="输入管理员密码"
          value={pwd}
          onChange={(e) => {
            setPwd(e.target.value);
            setErr('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
          autoFocus
        />
        {err && <p className="login-err">{err}</p>}
        <button type="button" className="btn btn-primary login-btn" onClick={handleLogin}>
          登录
        </button>
        <button type="button" className="btn btn-link" onClick={() => navigate('/user')}>
          进入用户端 →
        </button>
      </div>
    </div>
  );
}

export function LogoutBtn() {
  const navigate = useNavigate();
  const handleLogout = () => {
    localStorage.removeItem('admin_logged_in');
    navigate('/login');
  };
  return (
    <button className="btn btn-sm btn-outline" onClick={handleLogout} style={{ marginLeft: 'auto' }}>
      退出登录
    </button>
  );
}
