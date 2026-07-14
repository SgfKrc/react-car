import { useNavigate } from 'react-router-dom';import { CarRockerComponents } from '../components/CarRockerComponents';
import { MapView } from '../components/MapView';
import { MappingPanel } from '../components/MappingPanel';
import { useCarPose } from '../hooks/useCarPose';
import { useMapping } from '../hooks/useMapping';
import './Mapping.css';

export function Mapping() {
  const navigate = useNavigate();
  const { pose, status: poseStatus } = useCarPose(true);
  const { status } = useMapping(true);
  const slamRunning = !!(
    status?.status === 'mapping'
    || status?.slam?.cartographer_running
    || status?.slam?.lidar_running
    || status?.slam?.tf_running
  );

  return (
    <div className="page mapping-page">
      <header className="mapping-header">
        <button type="button" className="btn btn-back" onClick={() => navigate('/index')}>
          ← 返回
        </button>
        <div className="mapping-header-text">
          <h2>SLAM 建图</h2>
          <p>启动建图 · 遥控遍历 · 保存地图</p>
        </div>
      </header>

      <div className="mapping-body">
        <aside className="mapping-sidebar">
          <MappingPanel />
        </aside>

        <main className="mapping-main">
          <MapView slamRunning={slamRunning} />

          <div className="mapping-main-grid">
          <section className="mapping-pose-card">
            <h3>当前位姿</h3>
            <p className={`mapping-pose-status ${poseStatus.includes('未连接') ? 'err' : ''}`}>
              {poseStatus || '等待位姿'}
            </p>
            {pose?.valid ? (
              <div className="mapping-pose-grid">
                <div><span>X</span><strong>{pose.x.toFixed(3)} m</strong></div>
                <div><span>Y</span><strong>{pose.y.toFixed(3)} m</strong></div>
                <div><span>朝向</span><strong>{pose.theta_deg.toFixed(1)}°</strong></div>
              </div>
            ) : (
              <p className="mapping-pose-empty">位姿数据不可用</p>
            )}
          </section>

          <section className="mapping-rocker-card">
            <h3>遥控驾驶</h3>
            <p className="mapping-rocker-hint">拖动摇杆控制方向，松开自动回中停止</p>
            <div className="mapping-rocker-wrap">
              <CarRockerComponents size={220} />
            </div>
          </section>

          <section className="mapping-guide-card">
            <h3>建图流程</h3>
            <ol>
              <li>确认小车 n1 底盘栈已启动</li>
              <li>点击「启动 SLAM」，等待 LiDAR 和 Cartographer 就绪</li>
              <li>使用右侧遥杆驾驶小车遍历建图区域</li>
              <li>点击「保存地图」，输入地图名称</li>
              <li>可选：导出轨迹 CSV 用于分析</li>
            </ol>
          </section>
          </div>
        </main>
      </div>
    </div>
  );
}
