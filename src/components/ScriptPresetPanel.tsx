import { useCallback, useRef, useState } from 'react';
import { CarDirection } from '../protocol/CarEnum';
import './ScriptPresetPanel.css';

const MAX_OMEGA = 1.8; // rad/s — must match useCarSimulation
const PRESET_SPEED = 50; // 0–100, 预设动作的行进速度（50 = 半速）

interface ScriptPresetPanelProps {
  disabled?: boolean;
  onControl: (speedX: number, speedY: number, rotate: CarDirection | null) => void;
}

export function ScriptPresetPanel({ disabled, onControl }: ScriptPresetPanelProps) {
  const [moveSec, setMoveSec] = useState('1');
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

  const presetForward = useCallback(() => {
    if (disabled) return;
    clearTimers();
    onControl(0, PRESET_SPEED, null);
    schedule(() => {
      // 0.5s brake as emergency stop (no visible backward movement on map)
      onControl(0, 0, CarDirection.Brake);
      schedule(() => onControl(0, 0, null), 500);
    }, moveMs());
  }, [disabled, onControl, clearTimers, schedule, moveMs]);

  const presetBackward = useCallback(() => {
    if (disabled) return;
    clearTimers();
    onControl(0, -PRESET_SPEED, null);
    schedule(() => {
      // 0.5s brake as emergency stop
      onControl(0, 0, CarDirection.Brake);
      schedule(() => onControl(0, 0, null), 500);
    }, moveMs());
  }, [disabled, onControl, clearTimers, schedule, moveMs]);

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

  /** Wait: stop the car and sleep for stopSec seconds.
   *  The timer gap in the recorded script creates a buffer between actions. */
  const presetStop = useCallback(() => {
    if (disabled) return;
    clearTimers();
    const sec = Math.max(0.5, Math.min(60, Number(stopSec) || 2));
    onControl(0, 0, CarDirection.Stop);
    // The timer itself creates the gap — no need for active braking
    schedule(() => onControl(0, 0, CarDirection.Stop), Math.round(sec * 1000));
  }, [disabled, stopSec, onControl, clearTimers, schedule]);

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
