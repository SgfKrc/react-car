import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SimMapView } from '../components/SimMapView';
import { SimBtnComponents } from '../components/SimBtnComponents';
import { ScriptPresetPanel } from '../components/ScriptPresetPanel';
import { ScriptRecordPanel } from '../components/ScriptRecordPanel';
import { RoutePlannerPanel } from '../components/RoutePlannerPanel';
import { useCarSimulation } from '../hooks/useCarSimulation';
import { useScriptRecord } from '../hooks/useScriptRecord';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotLayout } from '../types/ParkingLot';
import { SimControl } from '../hooks/useCarSimulation';
import { CarDirection } from '../protocol/CarEnum';
import { scriptRecorder } from '../services/ScriptRecorder';
import { CarScript } from '../services/ScriptRecorder';
import { buildGrid, findPath, simplifyPath } from '../utils/pathPlanner';
import { pathToFrames, framesToScript } from '../utils/scriptGenerator';
import type { PathPoint } from '../utils/pathPlanner';
import './ScriptRecord.css';

type CtrlMode = 'preset' | 'direction';

/** Sleep helper for async playback */
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function HelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="script-help-btn"
        onClick={() => setOpen(true)}
        title="查看使用说明"
      >
        ❓ 使用说明
      </button>
      {open && (
        <div className="script-help-overlay" onClick={() => setOpen(false)}>
          <div className="script-help-modal" onClick={e => e.stopPropagation()}>
            <button type="button" className="script-help-close" onClick={() => setOpen(false)}>✕</button>
            <h3>使用说明</h3>
            <p className="script-help-desc">用方向按钮或预设动作在地图上模拟轨迹（不控制真实小车），录好后到「单独控制」页播放。</p>
            <ol>
              <li>选择停车场底图</li>
              <li>📍<strong>设起点</strong> — 点击地图放置小车起点</li>
              <li>📌<strong>加路径点</strong> — 点击地图添加路径点</li>
              <li>🗺<strong>规划路线</strong> — 自动避障（≥10cm 安全距离）</li>
              <li>🎬<strong>生成脚本</strong> — 路线转为车控指令（动作间自动加 0.5s 停止）</li>
              <li>也可用方向按钮 <strong>手动录制</strong>（仅方向按钮模式可用键盘 QWE/ASD）</li>
              <li>录制中点击「<strong>▶ 驶回起点</strong>」自动驶回并记录</li>
              <li>⚡<strong>预设动作</strong> — 前进/后退可自定义时长</li>
              <li>到「单独控制」页播放脚本</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

export function ScriptRecord() {
  const navigate = useNavigate();
  const sim = useCarSimulation();

  const onSimControl = useCallback((control: SimControl) => sim.setControl(control), [sim]);

  const { layouts } = useParkingLotStore();
  const [selLot, setSelLot] = useState<ParkingLotLayout | null>(null);

  // Route planning state (needed for onSimReset below)
  const [startPos, setStartPos] = useState<PathPoint | null>(null);

  // Reset to custom start position when set, otherwise default (0,0)
  const onSimReset = useCallback(() => {
    if (startPos && selLot) {
      const simX = startPos.x - selLot.width / 2;
      const simY = selLot.height / 2 - startPos.y;
      sim.resetTo(simX, simY, Math.PI / 2);
    } else {
      sim.reset();
    }
  }, [startPos, selLot, sim]);

  const script = useScriptRecord(onSimControl, onSimReset);
  const ctrlLocked = script.playing;

  // ── Toggle between preset actions and direction buttons ──
  const [ctrlMode, setCtrlMode] = useState<CtrlMode>('direction');
  const returnAbortRef = useRef(false);

  // ── Route planning state ──
  const [plannerMode, setPlannerMode] = useState<'place_start' | 'place_waypoint' | 'idle'>('idle');
  const [waypoints, setWaypoints] = useState<PathPoint[]>([]);
  const [routePath, setRoutePath] = useState<PathPoint[] | null>(null);
  const gridRef = useRef<ReturnType<typeof buildGrid> | null>(null);

  // Rebuild grid when parking lot changes
  const getGrid = useCallback(() => {
    if (!selLot) return null;
    if (!gridRef.current) {
      gridRef.current = buildGrid(selLot.width, selLot.height, selLot.walls, selLot.spots);
    }
    return gridRef.current;
  }, [selLot]);

  // Invalidate grid cache when lot changes
  const handleLotChange = useCallback((lot: ParkingLotLayout | null) => {
    setSelLot(lot);
    setWaypoints([]);
    setRoutePath(null);
    setPlannerMode('idle');
    gridRef.current = null;
    // Auto-place car at start point
    if (lot?.startPoint) {
      const sp = lot.startPoint;
      setStartPos({ x: sp.x, y: sp.y });
      const simX = sp.x - lot.width / 2;
      const simY = lot.height / 2 - sp.y;
      sim.resetTo(simX, simY, Math.PI / 2);
    } else {
      setStartPos(null);
      sim.reset();
    }
  }, [sim]);

  // ── Map click (only in planning modes) ──
  const handleMapClick = useCallback((lotX: number, lotY: number) => {
    if (plannerMode === 'place_start') {
      setStartPos({ x: lotX, y: lotY });
      setRoutePath(null);
      setPlannerMode('idle');
      if (selLot) {
        const simX = lotX - selLot.width / 2;
        const simY = selLot.height / 2 - lotY;
        sim.resetTo(simX, simY, Math.PI / 2);
      }
    } else if (plannerMode === 'place_waypoint') {
      const tooClose = waypoints.some(w => Math.hypot(w.x - lotX, w.y - lotY) < 0.3);
      if (tooClose) return;
      setWaypoints(prev => [...prev, { x: lotX, y: lotY }]);
      setRoutePath(null);
    }
  }, [plannerMode, waypoints, selLot, sim]);

  // ── Planning actions ──
  const handleSetStartMode = useCallback(() => {
    setPlannerMode(prev => prev === 'place_start' ? 'idle' : 'place_start');
  }, []);

  const handleAddWaypointMode = useCallback(() => {
    setPlannerMode(prev => prev === 'place_waypoint' ? 'idle' : 'place_waypoint');
  }, []);

  const handleUndoLast = useCallback(() => {
    setWaypoints(prev => prev.slice(0, -1));
    setRoutePath(null);
  }, []);

  const handleClearAll = useCallback(() => {
    setWaypoints([]);
    setRoutePath(null);
    setPlannerMode('idle');
  }, []);

  const handlePlanRoute = useCallback(() => {
    if (!selLot) return;
    const start = startPos ?? { x: selLot.width / 2, y: selLot.height / 2 };
    const allPoints = [start, ...waypoints];
    if (allPoints.length < 2) return;

    const g = getGrid();
    if (!g) return;

    let fullPath: PathPoint[] = [];
    for (let i = 0; i < allPoints.length - 1; i++) {
      const segment = findPath(g, allPoints[i].x, allPoints[i].y, allPoints[i + 1].x, allPoints[i + 1].y);
      if (!segment) {
        console.warn(`No path found between point ${i + 1} and ${i + 2}`);
        return;
      }
      if (i > 0) segment.shift();
      fullPath.push(...segment);
    }

    fullPath = simplifyPath(fullPath);
    setRoutePath(fullPath);
    setPlannerMode('idle');
  }, [selLot, startPos, waypoints, getGrid]);

  /** Auto-return the car to start. During recording, drives the car back and records. */
  const handleReturnToStart = useCallback(async () => {
    if (!selLot) return;

    const target = startPos ?? { x: selLot.width / 2, y: selLot.height / 2 };

    // ── Recording: use car's current position, plan path, auto-drive back ──
    if (script.recording) {
      const curLotX = sim.pose.x + selLot.width / 2;
      const curLotY = selLot.height / 2 - sim.pose.y;
      const dist = Math.hypot(curLotX - target.x, curLotY - target.y);

      if (dist < 0.2) {
        if (Math.abs(sim.pose.theta - Math.PI / 2) > 0.05) {
          script.handleButton(sim.pose.theta > Math.PI / 2 ? CarDirection.LeftRotate : CarDirection.RightRotate);
          await sleep(Math.round(Math.abs(sim.pose.theta - Math.PI / 2) / 1.8 * 1000));
          script.handleButton(CarDirection.Stop);
        }
        return;
      }

      const g = getGrid();
      if (!g) return;
      const path = findPath(g, curLotX, curLotY, target.x, target.y);
      if (!path) { console.warn('No return path found'); return; }
      const simplified = simplifyPath(path);
      setRoutePath(simplified);

      returnAbortRef.current = false;
      const frames = pathToFrames(simplified, selLot.width, selLot.height, sim.pose.theta, Math.PI / 2);

      for (const f of frames) {
        const rot = f.rotate;
        if (rot != null && rot !== CarDirection.Stop && rot !== CarDirection.Brake) {
          script.handleButton(rot);
        } else if (f.speedX !== 0 || f.speedY !== 0) {
          script.handleSpeed(f.speedX, f.speedY);
        } else {
          script.handleButton(CarDirection.Stop);
        }
        // Wait for the next frame's timing
        const next = frames[frames.indexOf(f) + 1];
        if (next) {
          const delay = next.t - f.t;
          if (delay > 0) await sleep(delay);
        }
      }
      return;
    }

    // ── Not recording: append return path from last route point to target ──
    const g = getGrid();
    if (!g) return;

    // Start from last route point, or car's sim position if no route exists
    const fromX = routePath && routePath.length > 0 ? routePath[routePath.length - 1].x : (sim.pose.x + selLot.width / 2);
    const fromY = routePath && routePath.length > 0 ? routePath[routePath.length - 1].y : (selLot.height / 2 - sim.pose.y);

    const seg = findPath(g, fromX, fromY, target.x, target.y);
    if (!seg) { console.warn('No return path found'); return; }
    seg.shift();
    const extended = simplifyPath([...(routePath ?? []), ...seg]);
    setRoutePath(extended);
  }, [selLot, startPos, routePath, sim, getGrid, script]);

  const handleGenerateScript = useCallback(() => {
    if (!selLot || !routePath || routePath.length < 2) return;

    const frames = pathToFrames(routePath, selLot.width, selLot.height, Math.PI / 2, Math.PI / 2);
    const scriptFrames = framesToScript(frames);

    const duration = frames.length > 0 ? frames[frames.length - 1].t : 0;
    const name = `${selLot.name} 路线 ${new Date().toLocaleTimeString()}`;
    const carScript: CarScript = {
      id: crypto.randomUUID(),
      name,
      createdAt: new Date().toISOString(),
      frames: scriptFrames,
      duration,
    };

    scriptRecorder.saveScript(carScript);
    script.refresh();
  }, [selLot, routePath, script]);

  // ── Handle preset actions ──
  const handlePreset = useCallback(
    (speedX: number, speedY: number, rotate: CarDirection | null) => {
      onSimControl({ speedX, speedY, rotate });
      if (!scriptRecorder.isRecording()) return;

      // Rotation takes priority — LeftRotate/RightRotate also have speedX=speedY=0
      const isRotation =
        rotate === CarDirection.LeftRotate || rotate === CarDirection.RightRotate;
      if (isRotation) {
        script.handleButton(rotate);
      } else if (speedX === 0 && speedY === 0) {
        // Zero speed = stop — 通过 handleButton 走虚拟时钟
        script.handleButton(CarDirection.Stop);
      } else {
        // Movement
        script.handleSpeed(speedX, speedY);
      }
    },
    [onSimControl, script],
  );

  // 停止动作推进虚拟时钟（不等待物理时钟）
  const handleAdvanceTime = useCallback(
    (ms: number) => {
      if (!scriptRecorder.isRecording()) return;
      script.advanceTime(ms);
    },
    [script],
  );

  return (
    <div className="script-record-page">
      <header className="script-record-header-bar">
        <button type="button" className="btn btn-back" onClick={() => navigate('/index')}>
          ← 返回
        </button>
        <div className="script-record-header-text">
          <h2>脚本录制</h2>
          <p>模拟地图规划轨迹 · 录制后在车牌页播放</p>
        </div>
      </header>

      <div className="script-record-body">
        {/* ── Main: map ── */}
        <main className="script-record-main">
          <SimMapView
            pose={sim.pose}
            trail={sim.trail}
            recording={script.recording}
            previewing={script.playing}
            parkingLot={selLot ?? undefined}
            waypoints={waypoints}
            routePath={routePath}
            startPos={startPos}
            plannerMode={plannerMode}
            onMapClick={handleMapClick}
          />
        </main>

        {/* ── Sidebar ── */}
        <aside className="script-record-sidebar">
          {/* Parking lot selector */}
          {layouts.length > 0 && (
            <section className="script-lot-section">
              <h3>停车场底图</h3>
              <select
                className="script-lot-select"
                value={selLot?.id ?? ''}
                onChange={(e) => {
                  const lot = layouts.find((l) => l.id === e.target.value) ?? null;
                  handleLotChange(lot);
                }}
              >
                <option value="">无</option>
                {layouts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.width}×{l.height}m · {l.spots.length}车位)
                  </option>
                ))}
              </select>
              {selLot && (
                <div className="script-lot-info">
                  已加载: {selLot.name} · {selLot.spots.length} 车位
                  <button
                    type="button"
                    className="script-lot-reset-btn"
                    onClick={() => {
                      handleLotChange(selLot);
                      sim.reset();
                    }}
                    title="重置为地图初始状态"
                  >
                    重置
                  </button>
                </div>
              )}
            </section>
          )}

          <RoutePlannerPanel
            waypoints={waypoints}
            routePath={routePath}
            hasStartPos={startPos !== null}
            hasParkingLot={selLot !== null}
            recording={script.recording}
            playing={script.playing}
            plannerMode={plannerMode}
            onSetStartMode={handleSetStartMode}
            onAddWaypointMode={handleAddWaypointMode}
            onUndoLast={handleUndoLast}
            onClearAll={handleClearAll}
            onPlanRoute={handlePlanRoute}
            onReturnToStart={handleReturnToStart}
            onGenerateScript={handleGenerateScript}
          />

          {/* ── Toggle: preset actions / direction buttons ── */}
          <section className="script-ctrl-toggle-section">
            <div className="script-ctrl-toggle">
              <button
                type="button"
                className={`script-toggle-btn ${ctrlMode === 'preset' ? 'active' : ''}`}
                onClick={() => setCtrlMode('preset')}
              >
                ⚡ 预设动作
              </button>
              <button
                type="button"
                className={`script-toggle-btn ${ctrlMode === 'direction' ? 'active' : ''}`}
                onClick={() => setCtrlMode('direction')}
              >
                ⌨ 方向按钮
              </button>
            </div>
          </section>

          {ctrlMode === 'preset' && (
            <ScriptPresetPanel
              disabled={ctrlLocked}
              onControl={handlePreset}
              onAdvanceTime={handleAdvanceTime}
            />
          )}

          {ctrlMode === 'direction' && (
            <section className="script-ctrl-card">
              <h3>方向按钮</h3>
              <p className="script-ctrl-hint">
                {script.recording
                  ? '正在录制，按住方向键规划轨迹'
                  : script.playing
                    ? '预览播放中…'
                    : '按住方向键模拟小车运动（键盘 QWE/ASD）'}
              </p>
              <div className="script-ctrl-wrap">
                <SimBtnComponents
                  disabled={ctrlLocked}
                  disableKeyboard={ctrlMode !== 'direction'}
                  onSpeedChange={script.handleSpeed}
                  onButton={script.handleButton}
                />
              </div>
            </section>
          )}

          <ScriptRecordPanel
            recording={script.recording}
            playing={script.playing}
            playbackProgress={script.playbackProgress}
            frameCount={script.frameCount}
            elapsedMs={script.elapsedMs}
            formatDuration={script.formatDuration}
            scripts={script.scripts}
            scriptName={script.scriptName}
            setScriptName={script.setScriptName}
            onStartRecording={script.startRecording}
            onStopRecording={script.stopRecording}
            onCancelRecording={script.cancelRecording}
            onPreview={script.previewScript}
            onStopPreview={script.stopPreview}
            onDelete={script.deleteScript}
            onExport={script.exportScript}
          />

          {/* ── Help button + modal ── */}
          <HelpButton />
        </aside>
      </div>
    </div>
  );
}
