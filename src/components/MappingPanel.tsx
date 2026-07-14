import { useState } from 'react';
import { useLidarScan } from '../hooks/useLidarScan';
import { useMapping } from '../hooks/useMapping';
import './MappingPanel.css';

function StatusDot({ active, label }: { active: boolean; label: string }) {
  return (
    <span className={`mapping-status-dot ${active ? 'on' : 'off'}`}>
      <span className="mapping-status-indicator" />
      {label}
    </span>
  );
}

export function MappingPanel() {
  const {
    status,
    mapInfo,
    message,
    loading,
    error,
    startSlam,
    stopSlam,
    saveMap,
    clearTrajectory,
    exportTrajectory,
    refresh,
  } = useMapping(true);
  const { active: scanActive, connected: rosConnected, error: rosError } = useLidarScan(true);

  const [mapName, setMapName] = useState('my_map');
  const lidarActive = scanActive;
  const lidarProcessUp = !!status?.slam?.lidar_running;
  const slamRunning = !!(
    status?.status === 'mapping'
    || status?.slam?.cartographer_running
    || status?.slam?.lidar_running
    || status?.slam?.tf_running
  );
  const isMapping = slamRunning;

  return (
    <section className="mapping-panel">
      <div className="mapping-panel-header">
        <span className="mapping-panel-title">建图控制</span>
        <span className={`mapping-mode-badge ${isMapping ? 'active' : ''}`}>
          {isMapping ? '建图中' : '空闲'}
        </span>
      </div>

      {rosError && <p className="mapping-message err">{rosError}</p>}
      {error && <p className="mapping-message err">{error}</p>}
      {message && <p className="mapping-message">{message}</p>}

      <div className="mapping-status-grid">
        <StatusDot active={!!status?.slam?.cartographer_running} label="Cartographer" />
        <StatusDot active={lidarActive} label="LiDAR" />
        <StatusDot active={!!status?.slam?.tf_running} label="TF" />
        <StatusDot active={!!status?.map_available} label="地图数据" />
        <StatusDot active={rosConnected} label="rosbridge" />
      </div>

      {!rosConnected && (
        <p className="mapping-message err">
          rosbridge 未连接（:9090）。雷达在 Docker 内运行，Web 需通过 rosbridge 才能检测。请在小车执行：
          <code> bash ~/Projects/icar-dashboard/scripts/start-rosbridge.sh </code>
        </p>
      )}
      {lidarProcessUp && !scanActive && (
        <p className="mapping-message err">
          雷达进程已启动，但 /scan 无实际数据，Cartographer 无法建图。请重启 n2：
          <code> bash ~/Projects/icar-dashboard/scripts/start-lidar.sh </code>
          并确认 <code>timeout 5 ros2 topic hz /scan</code> 有 ~10Hz 输出。
        </p>
      )}
      {isMapping && !status?.map_available && scanActive && (
        <p className="mapping-message">
          雷达数据正常，地图生成中。请遥控小车缓慢移动，Cartographer 需要运动才能建图。
        </p>
      )}
      {isMapping && (status?.trajectory_count ?? 0) === 0 && (
        <p className="mapping-message err">
          轨迹点数为 0：请确认 n1 底盘栈已启动（<code>bash scripts/start-n1.sh</code>），
          并遥控小车移动。位姿应来自 /odom_raw，而非 cmd_vel_integrated。
        </p>
      )}

      <div className="mapping-info-cards">
        <div className="mapping-info-card">
          <span className="mapping-info-label">轨迹点数</span>
          <span className="mapping-info-value">{status?.trajectory_count ?? 0}</span>
        </div>
        <div className="mapping-info-card">
          <span className="mapping-info-label">地图尺寸</span>
          <span className="mapping-info-value">
            {mapInfo?.available
              ? `${mapInfo.width}×${mapInfo.height}`
              : '暂无'}
          </span>
        </div>
        <div className="mapping-info-card">
          <span className="mapping-info-label">分辨率</span>
          <span className="mapping-info-value">
            {mapInfo?.available ? `${mapInfo.resolution} m/px` : '—'}
          </span>
        </div>
      </div>

      <div className="mapping-actions">
        <button
          type="button"
          className="mapping-btn primary"
          disabled={loading || isMapping}
          onClick={startSlam}
        >
          启动 SLAM
        </button>
        <button
          type="button"
          className="mapping-btn danger"
          disabled={loading || !slamRunning}
          onClick={stopSlam}
        >
          {loading ? '停止中...' : '停止 SLAM'}
        </button>
      </div>

      <div className="mapping-save-row">
        <input
          className="mapping-input"
          value={mapName}
          onChange={(e) => setMapName(e.target.value)}
          placeholder="地图名称"
        />
        <button
          type="button"
          className="mapping-btn"
          disabled={loading || !mapName.trim()}
          onClick={() => saveMap(mapName.trim())}
        >
          保存地图
        </button>
      </div>

      <div className="mapping-actions">
        <button
          type="button"
          className="mapping-btn"
          disabled={loading}
          onClick={exportTrajectory}
        >
          导出轨迹 CSV
        </button>
        <button
          type="button"
          className="mapping-btn subtle"
          disabled={loading}
          onClick={clearTrajectory}
        >
          清空轨迹
        </button>
        <button
          type="button"
          className="mapping-btn subtle"
          disabled={loading}
          onClick={refresh}
        >
          刷新状态
        </button>
      </div>

      <p className="mapping-hint">
        先确保小车 n1 底盘栈已启动，再点「启动 SLAM」。遥控小车遍历区域后保存地图。
        <br />
        停止后轨迹点数可能仍会增加（里程计记录在继续），以 Cartographer/LiDAR 指示灯熄灭为准。
      </p>
    </section>
  );
}
