import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SimMapView } from '../components/SimMapView';
import { SimBtnComponents } from '../components/SimBtnComponents';
import { ScriptRecordPanel } from '../components/ScriptRecordPanel';
import { useCarSimulation } from '../hooks/useCarSimulation';
import { useScriptRecord } from '../hooks/useScriptRecord';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotLayout } from '../types/ParkingLot';
import './ScriptRecord.css';

export function ScriptRecord() {
  const navigate = useNavigate();
  const sim = useCarSimulation();

  const onSimControl = useCallback((control: Parameters<typeof sim.setControl>[0]) => sim.setControl(control), [sim]);
  const onSimReset = useCallback(() => sim.reset(), [sim]);

  const script = useScriptRecord(onSimControl, onSimReset);
  const ctrlLocked = script.playing;

  const { layouts } = useParkingLotStore();
  const [selLot, setSelLot] = useState<ParkingLotLayout | null>(null);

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
        {/* ── Main: map only ── */}
        <main className="script-record-main">
          <SimMapView
            pose={sim.pose}
            trail={sim.trail}
            recording={script.recording}
            previewing={script.playing}
            parkingLot={selLot ?? undefined}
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
                  setSelLot(lot);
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
                  已加载: {selLot.name} | {selLot.spots.filter((s) => s.occupied).length}/{selLot.spots.length} 占用
                </div>
              )}
              <button className="btn btn-link" onClick={() => navigate('/parking-editor')} style={{ fontSize: 12, padding: 0 }}>
                编辑停车场布局 →
              </button>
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

          <section className="script-guide-card">
            <h3>使用说明</h3>
            <ol>
              <li>点击「开始录制」</li>
              <li>按住方向键在地图上模拟走一圈</li>
              <li>点击「停止并保存」</li>
              <li>到「单独控制」页选择脚本播放</li>
              <li>可选: 选择停车场底图辅助规划</li>
            </ol>
          </section>

          {/* ── Direction buttons at bottom of sidebar ── */}
          <section className="script-ctrl-card">
            <h3>方向按钮</h3>
            <p className="script-ctrl-hint">
              {script.recording
                ? '正在录制，按住方向键规划轨迹'
                : script.playing
                  ? '预览播放中…'
                  : '按住方向键模拟小车运动'}
            </p>
            <div className="script-ctrl-wrap">
              <SimBtnComponents
                disabled={ctrlLocked}
                onSpeedChange={script.handleSpeed}
                onButton={script.handleButton}
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
