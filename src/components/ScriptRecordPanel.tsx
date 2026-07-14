import { CarScript } from '../services/ScriptRecorder';
import './ScriptRecordPanel.css';

interface ScriptRecordPanelProps {
  recording: boolean;
  playing: boolean;
  playbackProgress: number;
  frameCount: number;
  elapsedMs: number;
  formatDuration: (ms: number) => string;
  scripts: CarScript[];
  scriptName: string;
  setScriptName: (name: string) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  onPreview: (script: CarScript) => void;
  onStopPreview: () => void;
  onDelete: (id: string) => void;
  onExport: (script: CarScript) => void;
}

export function ScriptRecordPanel({
  recording,
  playing,
  playbackProgress,
  frameCount,
  elapsedMs,
  formatDuration,
  scripts,
  scriptName,
  setScriptName,
  onStartRecording,
  onStopRecording,
  onCancelRecording,
  onPreview,
  onStopPreview,
  onDelete,
  onExport,
}: ScriptRecordPanelProps) {
  return (
    <section className="script-record-panel">
      <div className="script-record-header">
        <span className="script-record-title">脚本录制</span>
        {recording && <span className="script-rec-dot">REC</span>}
        {playing && <span className="script-play-dot">PREVIEW</span>}
      </div>

      <p className="script-record-hint">
        用方向按钮在地图上模拟轨迹（不控制真实小车），录好后到「单独控制」页播放
      </p>

      {recording ? (
        <div className="script-record-active">
          <p className="script-record-status">
            录制中 {formatDuration(elapsedMs)} · {frameCount} 条指令
          </p>
          <input
            className="script-name-input"
            value={scriptName}
            onChange={(e) => setScriptName(e.target.value)}
            placeholder="脚本名称（可选）"
          />
          <div className="script-record-actions">
            <button type="button" className="btn btn-primary" onClick={onStopRecording}>
              停止并保存
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancelRecording}>
              取消
            </button>
          </div>
        </div>
      ) : playing ? (
        <div className="script-playback-active">
          <div className="script-progress-bar">
            <div className="script-progress-fill" style={{ width: `${playbackProgress * 100}%` }} />
          </div>
          <button type="button" className="btn btn-secondary script-stop-btn" onClick={onStopPreview}>
            停止预览
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary script-start-btn" onClick={onStartRecording}>
          开始录制
        </button>
      )}

      {scripts.length > 0 && (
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
                  className="btn btn-sm"
                  onClick={() => onPreview(script)}
                  disabled={recording || playing}
                >
                  预览
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onExport(script)}>
                  导出
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => onDelete(script.id)}
                  disabled={recording || playing}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
