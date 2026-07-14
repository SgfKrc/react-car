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
}

export function ScriptPlaybackPanel({
  playing,
  playbackProgress,
  formatDuration,
  scripts,
  onPlay,
  onStopPlayback,
  disabled,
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

  return (
    <section className="script-record-panel script-playback-panel">
      <div className="script-record-header">
        <span className="script-record-title">轨迹回放</span>
        {playing && <span className="script-play-dot">PLAY</span>}
      </div>

      <p className="script-record-hint">
        选择已录脚本，控制真实小车按轨迹自动行驶
      </p>

      {playing && (
        <div className="script-playback-active">
          <div className="script-progress-bar">
            <div className="script-progress-fill" style={{ width: `${playbackProgress * 100}%` }} />
          </div>
          <button type="button" className="btn btn-secondary script-stop-btn" onClick={onStopPlayback}>
            停止播放
          </button>
        </div>
      )}

      <ul className="script-list">
        {scripts.map((script) => (
          <li key={script.id} className="script-item">
            <div className="script-item-info">
              <span className="script-item-name">{script.name}</span>
              <span className="script-item-meta">
                {formatDuration(script.duration)} · {script.frames.length} 条
              </span>
            </div>
            <div className="script-item-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onPlay(script)}
                disabled={playing || disabled}
              >
                播放
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
