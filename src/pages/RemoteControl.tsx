import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CarBtnComponents } from '../components/CarBtnComponents';
import { CarRockerComponents } from '../components/CarRockerComponents';
import { VideoComponents } from '../components/VideoComponents';
import { ScriptPlaybackPanel } from '../components/ScriptPlaybackPanel';
import { carApi } from '../tcp/CarApi';
import { CarEncode } from '../protocol/CarEncode';
import { usePlateRecognition } from '../hooks/usePlateRecognition';
import { useCarPose } from '../hooks/useCarPose';
import { useTcpConnection } from '../hooks/useTcpConnection';
import { useScriptPlayback } from '../hooks/useScriptRecord';
import { scriptRecorder } from '../services/ScriptRecorder';
import './RemoteControl.css';

enum CtrlModel {
  Button = 0,
  Rocker = 1,
}

const TABS = [
  { label: '按钮', mode: CtrlModel.Button, icon: '⊞' },
  { label: '遥杆', mode: CtrlModel.Rocker, icon: '◎' },
];

const PATROL_SCRIPT_KEY = 'remote-patrol-script-id';

export function RemoteControl() {
  const navigate = useNavigate();
  const [nowCtrlModel, setNowCtrlModel] = useState<CtrlModel>(CtrlModel.Rocker);
  const { plates, arucos, bindings, plateRecords, spotBindings, status, detectMode } =
    usePlateRecognition(true);
  const { pose, status: poseStatus } = useCarPose(true);
  const { connected, error, connecting, reconnect, carAddress } = useTcpConnection(false);
  const playback = useScriptPlayback();

  const [patrolScriptId, setPatrolScriptId] = useState<string | null>(
    () => localStorage.getItem(PATROL_SCRIPT_KEY),
  );
  const [patrolEnabled, setPatrolEnabled] = useState(false);
  const [patrolActive, setPatrolActive] = useState(false);
  const patrolLoopRef = useRef(false);

  const ctrlLocked = playback.playing || patrolActive;

  useEffect(() => {
    return () => {
      patrolLoopRef.current = false;
      scriptRecorder.stopPlayback();
      carApi.send(CarEncode.CtrlCarEncode(0, 0));
    };
  }, []);

  const handlePatrolScriptChange = (scriptId: string | null) => {
    setPatrolScriptId(scriptId);
    if (scriptId) localStorage.setItem(PATROL_SCRIPT_KEY, scriptId);
    else localStorage.removeItem(PATROL_SCRIPT_KEY);
  };

  const stopPatrolLoop = () => {
    patrolLoopRef.current = false;
    setPatrolEnabled(false);
    setPatrolActive(false);
    scriptRecorder.stopPlayback();
    carApi.send(CarEncode.CtrlCarEncode(0, 0));
    playback.stopPlayback();
  };

  const startPatrolLoop = async () => {
    const script = playback.scripts.find((s) => s.id === patrolScriptId);
    if (!script) {
      setPatrolEnabled(false);
      alert('请先在「轨迹回放」中勾选一个巡逻脚本');
      return;
    }
    if (!connected) {
      setPatrolEnabled(false);
      alert('小车未连接，无法开始自动巡逻');
      return;
    }

    patrolLoopRef.current = true;
    setPatrolActive(true);

    while (patrolLoopRef.current) {
      const ok = await scriptRecorder.play(script, (msg) => carApi.send(msg));
      if (!ok || !patrolLoopRef.current) break;
      // 两轮之间稍作停顿
      await new Promise((r) => setTimeout(r, 400));
      if (!patrolLoopRef.current) break;
    }

    carApi.send(CarEncode.CtrlCarEncode(0, 0));
    setPatrolActive(false);
    setPatrolEnabled(false);
    patrolLoopRef.current = false;
  };

  const handlePatrolToggle = (checked: boolean) => {
    if (checked) {
      setPatrolEnabled(true);
      void startPatrolLoop();
    } else {
      stopPatrolLoop();
    }
  };

  const displayBindings = spotBindings.length > 0 ? spotBindings : bindings;

  const plateTimeByNo = useMemo(() => {
    const map = new Map<string, { first: string; last: string }>();
    for (const record of plateRecords) {
      const plateNo = record.plate_no.replace('#', '').trim();
      if (!plateNo) continue;
      map.set(plateNo, { first: record.first_seen, last: record.last_seen });
    }
    return map;
  }, [plateRecords]);

  return (
    <div className="page remote-control">
      <header className="remote-header">
        <button type="button" className="btn btn-back" onClick={() => navigate('/index')}>
          ← 返回
        </button>
        <div className="remote-header-text">
          <h2>遥控驾驶</h2>
          <p>左侧操控 · 右侧实时画面 · 车位绑定</p>
        </div>
      </header>

      <div className="remote-body">
        <aside className="ctrl-card">
          <div className="ctrl-card-header">
            <span className="ctrl-card-title">操控区</span>
            <div className="tabs">
              {TABS.map((tab) => (
                <button
                  key={tab.mode}
                  type="button"
                  className={`tab ${nowCtrlModel === tab.mode ? 'active' : ''}`}
                  onClick={() => setNowCtrlModel(tab.mode)}
                >
                  <span className="tab-icon">{tab.icon}</span>
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="info-stack">
            <section className="tcp-info-panel">
              <div className="tcp-info-header">
                <span className="tcp-info-title">小车连接</span>
                <span className={`tcp-info-dot ${connected ? 'ok' : 'err'}`} />
              </div>
              <p className={`tcp-info-status ${connected ? '' : 'err'}`}>
                {connecting
                  ? '连接中...'
                  : connected
                    ? `已连接 ${carAddress.address}:${carAddress.port}`
                    : error ?? '未连接'}
              </p>
              {!connected && (
                <button
                  type="button"
                  className="btn btn-primary tcp-reconnect-btn"
                  onClick={reconnect}
                  disabled={connecting}
                >
                  {connecting ? '连接中...' : '重新连接'}
                </button>
              )}
            </section>

            <ScriptPlaybackPanel
              playing={playback.playing}
              playbackProgress={playback.playbackProgress}
              formatDuration={playback.formatDuration}
              scripts={playback.scripts}
              onPlay={playback.playScript}
              onStopPlayback={patrolActive ? stopPatrolLoop : playback.stopPlayback}
              disabled={!connected}
              patrolScriptId={patrolScriptId}
              onPatrolScriptChange={handlePatrolScriptChange}
              patrolActive={patrolActive}
            />

            <section className="spot-info-panel">
              <div className="spot-info-header">
                <span className="spot-info-title">车位绑定</span>
                {arucos.length > 0 && <span className="spot-info-mode">{arucos.length} 个 ArUco</span>}
              </div>
              <p className={`spot-info-status ${status.includes('未启动') ? 'err' : ''}`}>
                {status || '等待识别'}
              </p>
              {displayBindings.length > 0 ? (
                <ul className="spot-info-list">
                  {[...displayBindings]
                    .sort((a, b) => a.aruco_id - b.aruco_id)
                    .map((item) => {
                      const plateKey = item.plate_no.replace('#', '').trim();
                      const scanTimes = plateTimeByNo.get(plateKey);
                      const firstSeen =
                        item.plate_first_seen ??
                        scanTimes?.first ??
                        ('first_seen' in item ? item.first_seen : undefined);
                      const lastSeen =
                        item.plate_last_seen ??
                        scanTimes?.last ??
                        ('last_seen' in item ? item.last_seen : undefined);

                      return (
                      <li key={`${item.aruco_id}-${item.plate_no}`} className="spot-info-item">
                        <div className="spot-info-main">
                          <span className="spot-info-label">{item.spot_label}</span>
                          <span className="spot-info-arrow">↔</span>
                          <span className="spot-info-plate">{item.plate_no}</span>
                          {item.plate_color && (
                            <span className="spot-info-color">{item.plate_color}</span>
                          )}
                        </div>
                        <div className="spot-info-meta">
                          <span>ArUco #{item.aruco_id}</span>
                          <span>距离 {item.distance_m?.toFixed?.(2) ?? item.distance_m} m</span>
                        </div>
                        <div className="spot-info-times">
                          <span>首次: {firstSeen ?? '—'}</span>
                          <span>末次: {lastSeen ?? '—'}</span>
                        </div>
                      </li>
                      );
                    })}
                </ul>
              ) : (
                <div className="spot-info-empty">
                  {arucos.length > 0
                    ? '已检测到 ArUco，等待附近车牌'
                    : '请将 ArUco 标记（4x4）置于各车位旁'}
                </div>
              )}
            </section>

            <section className="pose-info-panel">
              <div className="pose-info-header">
                <span className="pose-info-title">当前位置</span>
                {pose?.source && pose.source !== 'proxy_error' && (
                  <span className="pose-info-source">{pose.source}</span>
                )}
              </div>
              <p className={`pose-info-status ${poseStatus.includes('未连接') ? 'err' : ''}`}>
                {poseStatus || '等待位姿'}
              </p>
              {pose?.valid ? (
                <div className="pose-info-grid">
                  <div className="pose-info-cell">
                    <span className="pose-info-label">X</span>
                    <span className="pose-info-value">{pose.x.toFixed(3)} m</span>
                  </div>
                  <div className="pose-info-cell">
                    <span className="pose-info-label">Y</span>
                    <span className="pose-info-value">{pose.y.toFixed(3)} m</span>
                  </div>
                  <div className="pose-info-cell">
                    <span className="pose-info-label">朝向</span>
                    <span className="pose-info-value">{pose.theta_deg.toFixed(1)}°</span>
                  </div>
                </div>
              ) : (
                <div className="pose-info-empty">{poseStatus || '等待位姿数据'}</div>
              )}
            </section>

            <section className="plate-info-panel">
              <div className="plate-info-header">
                <span className="plate-info-title">车牌信息</span>
                {detectMode && <span className="plate-info-mode">{detectMode}</span>}
              </div>
              {plateRecords.length > 0 ? (
                <ul className="plate-info-list">
                  {[...plateRecords].reverse().map((record) => (
                    <li key={record.plate_no} className="plate-info-item">
                      <div className="plate-info-main">
                        <span className="plate-info-no">{record.plate_no}</span>
                        {record.plate_color && (
                          <span className="plate-info-color">{record.plate_color}</span>
                        )}
                      </div>
                      <div className="plate-info-times">
                        <span>首次: {record.first_seen}</span>
                        <span>末次: {record.last_seen}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="plate-info-empty">
                  {plates.length > 0 ? '识别中，稳定 2 秒后写入' : '暂未检测到车牌'}
                </div>
              )}
            </section>
          </div>

          <div className="ctrl-bottom">
            <div className="ctrl-area">
              {nowCtrlModel === CtrlModel.Button && <CarBtnComponents />}
              {nowCtrlModel === CtrlModel.Rocker && (
                <div className={`rocker-wrap ${ctrlLocked ? 'disabled' : ''}`}>
                  <CarRockerComponents size={170} />
                </div>
              )}
            </div>

            <p className="ctrl-hint">
              {patrolActive
                ? '自动巡逻中，循环执行巡逻脚本'
                : playback.playing
                  ? '脚本播放中，可随时停止'
                  : nowCtrlModel === CtrlModel.Rocker
                    ? '拖动摇杆控制方向，松开自动回中停止'
                    : '按住方向键移动，松开停止'}
            </p>

            <label className="tracking-check">
              <input
                type="checkbox"
                checked={patrolEnabled || patrolActive}
                disabled={!connected || (playback.playing && !patrolActive)}
                onChange={(e) => handlePatrolToggle(e.target.checked)}
              />
              <span className="tracking-label">自动巡逻</span>
            </label>
          </div>
        </aside>

        <main className="video-card">
          <div className="video-card-header">
            <span className="video-card-title">实时画面</span>
            <span className="live-badge">LIVE</span>
          </div>
          <VideoComponents
            large
            plates={plates}
            arucos={arucos}
            bindings={bindings}
            plateStatus={status}
            detectMode={detectMode}
          />
        </main>
      </div>
    </div>
  );
}
