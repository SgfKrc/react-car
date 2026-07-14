import { useCallback, useRef, useState } from 'react';
import { CarDirection } from '../protocol/CarEnum';
import './ScriptPresetPanel.css';

const MAX_OMEGA = 1.4; // rad/s — 实测真实小车转速 ≈80°/s = 1.4 rad/s（与 useCarSimulation 同步）
const PRESET_SPEED = 100; // 0–100, 预设动作的行进速度（100 → 真实小车 ~60cm/s）

interface ScriptPresetPanelProps {
  disabled?: boolean;
  onControl: (speedX: number, speedY: number, rotate: CarDirection | null) => void;
  /** 停止动作推进虚拟时钟（不等待真实的wall-clock timer） */
  onAdvanceTime?: (ms: number) => void;
}

export function ScriptPresetPanel({ disabled, onControl, onAdvanceTime }: ScriptPresetPanelProps) {
  const [moveSec, setMoveSec] = useState('1.1');
  const [angleDeg, setAngleDeg] = useState('90');
  const [stopSec, setStopSec] = useState('2');
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const moveMs = useCallback(() => {
    const sec = Math.max(0.2, Math.min(10, Number(moveSec) || 1));
    return Math.round(sec * 1000);
  }, [moveSec]);

  const doBrake = useCallback((brakeSpeed: number) => {
    // 1) 记录刹车到脚本（走 handlePreset → 虚拟时钟）
    onControl(0, brakeSpeed, null);
    // 2) 立即覆盖模拟器为停止（不产生可见移动）
    onControl(0, 0, CarDirection.Brake);
    // 3) 0.8s 后完全停止
    schedule(() => onControl(0, 0, null), 800);
  }, [onControl, schedule]);

  const presetForward = useCallback(() => {
    if (disabled) return;
    clearTimers();
    onControl(0, PRESET_SPEED, null);
    schedule(() => doBrake(-(PRESET_SPEED * 4)), moveMs());
  }, [disabled, onControl, clearTimers, schedule, moveMs, doBrake]);

  const presetBackward = useCallback(() => {
    if (disabled) return;
    clearTimers();
    onControl(0, -PRESET_SPEED, null);
    schedule(() => doBrake(PRESET_SPEED * 4), moveMs());
  }, [disabled, onControl, clearTimers, schedule, moveMs, doBrake]);

  const presetRotate = useCallback(
    (dir: 'left' | 'right') => {
      if (disabled) return;
      clearTimers();
      const deg = Math.max(1, Math.min(360, Number(angleDeg) || 90));
      const durationMs = Math.round((deg * Math.PI / 180) / MAX_OMEGA * 1000);
      const rotate = dir === 'left' ? CarDirection.LeftRotate : CarDirection.RightRotate;
      onControl(0, 0, rotate);
      schedule(() => onControl(0, 0, CarDirection.Stop), durationMs);
    },
    [disabled, angleDeg, onControl, clearTimers, schedule],
  );

  /** Wait: stop the car and advance virtual time by stopSec seconds. */
  const presetStop = useCallback(() => {
    if (disabled) return;
    clearTimers();
    const sec = Math.max(0.5, Math.min(60, Number(stopSec) || 2));
    onControl(0, 0, CarDirection.Stop);
    onAdvanceTime?.(Math.round(sec * 1000));
  }, [disabled, stopSec, onControl, clearTimers, onAdvanceTime]);

  return (
    <section className="script-preset-panel">
      <div className="script-preset-header">
        <span className="script-preset-title">预设动作</span>
      </div>

      <div className="script-preset-row">
        <label className="script-preset-label">移动</label>
        <div className="script-preset-input-group">
          <input
            className="script-preset-input"
            type="number"
            min={0.2}
            max={10}
            step={0.1}
            value={moveSec}
            onChange={(e) => setMoveSec(e.target.value)}
          />
          <span className="script-preset-unit">s</span>
        </div>
        <button
          type="button"
          className="script-preset-btn forward"
          disabled={disabled}
          onClick={presetForward}
          title={`前进 ${moveSec} 秒`}
        >
          ↑ 前进
        </button>
        <button
          type="button"
          className="script-preset-btn backward"
          disabled={disabled}
          onClick={presetBackward}
          title={`后退 ${moveSec} 秒`}
        >
          ↓ 后退
        </button>
      </div>

      <div className="script-preset-row">
        <label className="script-preset-label">旋转</label>
        <div className="script-preset-input-group">
          <input
            className="script-preset-input"
            type="number"
            min={1}
            max={360}
            value={angleDeg}
            onChange={(e) => setAngleDeg(e.target.value)}
          />
          <span className="script-preset-unit">°</span>
        </div>
        <button
          type="button"
          className="script-preset-btn rotate-left"
          disabled={disabled}
          onClick={() => presetRotate('left')}
          title={`左转 ${angleDeg}°`}
        >
          ↰ 左转
        </button>
        <button
          type="button"
          className="script-preset-btn rotate-right"
          disabled={disabled}
          onClick={() => presetRotate('right')}
          title={`右转 ${angleDeg}°`}
        >
          ↱ 右转
        </button>
      </div>

      <div className="script-preset-row">
        <label className="script-preset-label">停止</label>
        <div className="script-preset-input-group">
          <input
            className="script-preset-input"
            type="number"
            min={0.5}
            max={60}
            step={0.5}
            value={stopSec}
            onChange={(e) => setStopSec(e.target.value)}
          />
          <span className="script-preset-unit">s</span>
        </div>
        <button
          type="button"
          className="script-preset-btn stop"
          disabled={disabled}
          onClick={presetStop}
          title={`停止 ${stopSec} 秒`}
        >
          ■ 停止
        </button>
      </div>
    </section>
  );
}
