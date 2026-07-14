import { CarScript } from '../services/ScriptRecorder';
import './ScriptRecordPanel.css';

interface ScriptPlaybackPanelProps {
  playing: boolean;
  playbackProgress: number;
  formatDuration: (ms: number) => string;
  scripts: CarScript[];
  onPlay: (script: CarScript) => void;
  onStopPlayback: () => void;
  disabled?: boolean;
  /** 当前选为自动巡逻的脚本 ID */
  patrolScriptId?: string | null;
  /** 勾选/取消「设为巡逻脚本」 */
  onPatrolScriptChange?: (scriptId: string | null) => void;
  /** 自动巡逻进行中（循环播放） */
  patrolActive?: boolean;
}

export function ScriptPlaybackPanel({
  playing,
  playbackProgress,
  formatDuration,
  scripts,
  onPlay,
  onStopPlayback,
  disabled,
  patrolScriptId = null,
  onPatrolScriptChange,
  patrolActive = false,
}: ScriptPlaybackPanelProps) {
  if (scripts.length === 0) {
    return (
      <section className="script-record-panel script-playback-panel">
        <div className="script-record-header">
          <span className="script-record-title">轨迹回放</span>
        </div>
        <p className="script-record-hint">暂无脚本。请先在「脚本录制」页用模拟地图录制轨迹。</p>
      </section>
    );
  }

  const patrolScript = scripts.find((s) => s.id === patrolScriptId) ?? null;

  return (
    <section className="script-record-panel script-playback-panel">
      <div className="script-record-header">
        <span className="script-record-title">轨迹回放</span>
        {patrolActive && <span className="script-play-dot">巡逻中</span>}
        {!patrolActive && playing && <span className="script-play-dot">PLAY</span>}
      </div>

      <p className="script-record-hint">
        勾选「巡逻脚本」后，开启底部「自动巡逻」将循环执行该轨迹
      </p>

      {patrolScript && (
        <p className="script-patrol-current">
          当前巡逻脚本：<strong>{patrolScript.name}</strong>
        </p>
      )}

      {(playing || patrolActive) && (
        <div className="script-playback-active">
          <div className="script-progress-bar">
            <div className="script-progress-fill" style={{ width: `${playbackProgress * 100}%` }} />
          </div>
          <button type="button" className="btn btn-secondary script-stop-btn" onClick={onStopPlayback}>
            {patrolActive ? '停止巡逻播放' : '停止播放'}
          </button>
        </div>
      )}

      <ul className="script-list">
        {scripts.map((script) => {
          const isPatrol = patrolScriptId === script.id;
          return (
            <li key={script.id} className={`script-item ${isPatrol ? 'script-item--patrol' : ''}`}>
              <div className="script-item-info">
                <span className="script-item-name">{script.name}</span>
                <span className="script-item-meta">
                  {formatDuration(script.duration)} · {script.frames.length} 条
                </span>
                {onPatrolScriptChange && (
                  <label className="script-patrol-check">
                    <input
                      type="checkbox"
                      checked={isPatrol}
                      disabled={patrolActive}
                      onChange={(e) => {
                        onPatrolScriptChange(e.target.checked ? script.id : null);
                      }}
                    />
                    <span>设为巡逻脚本</span>
                  </label>
                )}
              </div>
              <div className="script-item-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onPlay(script)}
                  disabled={playing || disabled || patrolActive}
                >
                  播放
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
