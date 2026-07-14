import type { PathPoint } from '../utils/pathPlanner';
import './RoutePlannerPanel.css';

interface RoutePlannerPanelProps {
  waypoints: PathPoint[];
  routePath: PathPoint[] | null;
  hasStartPos: boolean;
  hasParkingLot: boolean;
  recording: boolean;
  playing: boolean;
  plannerMode: 'place_start' | 'place_waypoint' | 'idle';
  onSetStartMode: () => void;
  onAddWaypointMode: () => void;
  onUndoLast: () => void;
  onClearAll: () => void;
  onPlanRoute: () => void;
  onReturnToStart: () => void;
  onGenerateScript: () => void;
}

export function RoutePlannerPanel({
  waypoints, routePath, hasStartPos, hasParkingLot,
  recording, playing, plannerMode,
  onSetStartMode, onAddWaypointMode, onUndoLast, onClearAll,
  onPlanRoute, onReturnToStart, onGenerateScript,
}: RoutePlannerPanelProps) {
  const disabled = playing || !hasParkingLot;        // disabled during playback or no lot
  const disabledStrict = recording || disabled;       // stricter: also disabled during recording
  const hasWaypoints = waypoints.length > 0;
  const hasRoute = routePath !== null && routePath.length >= 2;

  // 驶回起点: enabled when a parking lot is loaded and not playing (works during recording!)
  const canReturnToStart = hasParkingLot && !playing;

  return (
    <section className="route-planner-panel">
      <div className="route-planner-header">
        <span className="route-planner-title">路线规划</span>
        {hasRoute && <span className="route-planner-badge ok">已规划</span>}
        {hasWaypoints && !hasRoute && <span className="route-planner-badge">{waypoints.length} 点</span>}
      </div>

      {!hasParkingLot && (
        <p className="route-planner-hint">请先选择停车场底图</p>
      )}

      {hasParkingLot && (
        <>
          {/* Mode toggles */}
          <div className="route-planner-row">
            <button
              type="button"
              className={`route-planner-btn ${plannerMode === 'place_start' ? 'active' : ''}`}
              disabled={disabledStrict}
              onClick={onSetStartMode}
              title="在地图上点击放置小车起点"
            >
              {hasStartPos ? '🔄 改起点' : '📍 设起点'}
            </button>
            <button
              type="button"
              className={`route-planner-btn ${plannerMode === 'place_waypoint' ? 'active' : ''}`}
              disabled={disabledStrict}
              onClick={onAddWaypointMode}
              title="在地图上点击添加路径点"
            >
              📌 加路径点
            </button>
          </div>

          {/* Actions */}
          <div className="route-planner-row">
            <button
              type="button"
              className="route-planner-btn"
              disabled={!hasWaypoints || disabledStrict}
              onClick={onPlanRoute}
              title="自动规划通过所有路径点的路线"
            >
              🗺 规划路线
            </button>
            <button
              type="button"
              className={`route-planner-btn ${recording ? 'primary pulse' : ''}`}
              disabled={!canReturnToStart}
              onClick={onReturnToStart}
              title={recording ? '录制中：自动规划路径驶回起点并记录' : '规划从终点返回起点的路线'}
            >
              {recording ? '▶ 驶回起点' : '↩ 回起点'}
            </button>
          </div>

          {/* Generate & clear */}
          <div className="route-planner-row">
            <button
              type="button"
              className="route-planner-btn primary"
              disabled={!hasRoute || disabledStrict}
              onClick={onGenerateScript}
              title="将规划的路线生成可播放的脚本"
            >
              🎬 生成脚本
            </button>
            <button
              type="button"
              className="route-planner-btn danger"
              disabled={(!hasWaypoints && !hasRoute) || disabledStrict}
              onClick={onClearAll}
            >
              ✕ 清除
            </button>
          </div>

          {/* Undo */}
          {hasWaypoints && (
            <div className="route-planner-undo">
              <button
                type="button"
                className="route-planner-link"
                disabled={disabledStrict}
                onClick={onUndoLast}
              >
                ↩ 撤销最后一个路径点
              </button>
            </div>
          )}

          {/* Status */}
          {hasWaypoints && (
            <p className="route-planner-status">
              路径点: {waypoints.map((p, i) => `${i + 1}(${p.x.toFixed(1)},${p.y.toFixed(1)})`).join(' → ')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
