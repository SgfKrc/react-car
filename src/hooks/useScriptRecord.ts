import { useCallback, useEffect, useRef, useState } from 'react';
import { CarDirection } from '../protocol/CarEnum';
import { CarEncode } from '../protocol/CarEncode';
import { carApi } from '../tcp/CarApi';
import { SimControl } from '../hooks/useCarSimulation';
import { CarScript, scriptRecorder } from '../services/ScriptRecorder';

export function formatDuration(ms: number) {
  const sec = Math.floor(ms / 1000);
  const min = Math.floor(sec / 60);
  const s = sec % 60;
  return min > 0 ? `${min}:${s.toString().padStart(2, '0')}` : `${s}s`;
}

const STOP_CONTROL: SimControl = { speedX: 0, speedY: 0, rotate: null };

function useScriptState() {
  const [, tick] = useState(0);
  const [scripts, setScripts] = useState<CarScript[]>(() => scriptRecorder.loadScripts());

  const refresh = useCallback(() => {
    tick((n) => n + 1);
    setScripts(scriptRecorder.loadScripts());
  }, []);

  useEffect(() => {
    const unsub = scriptRecorder.onChange(refresh);
    return () => {
      unsub();
    };
  }, [refresh]);

  const recording = scriptRecorder.isRecording();
  const playing = scriptRecorder.isPlaying();

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(refresh, 200);
    return () => clearInterval(timer);
  }, [recording, refresh]);

  return {
    refresh,
    scripts,
    recording,
    playing,
    playbackProgress: scriptRecorder.getPlaybackProgress(),
    frameCount: scriptRecorder.getFrameCount(),
    elapsedMs: scriptRecorder.getElapsedMs(),
  };
}

/** 脚本录制页：模拟按钮录制 + 地图预览 */
export function useScriptRecord(onSimControl: (control: SimControl) => void, onSimReset: () => void) {
  const state = useScriptState();
  const [scriptName, setScriptName] = useState('');

  // ── Virtual time: only advances during active actions, skips idle gaps ──
  const virtualTimeRef = useRef(0);
  const actionStartRealRef = useRef(0);
  const inActionRef = useRef(false);
  const lastActionTypeRef = useRef<'move' | 'rotate' | 'stop' | null>(null);

  const recordFrame = useCallback((
    message: string,
    speedX?: number,
    speedY?: number,
    rotate?: CarDirection | null,
  ) => {
    if (!scriptRecorder.isRecording()) return;

    const now = performance.now();
    const isStop = (speedX === 0 && speedY === 0 && !rotate) ||
                   directionIsStop(rotate);

    // ── Auto-insert 0.5s stop between different non-stop action types ──
    if (!isStop) {
      const newType = rotate ? 'rotate' : 'move';
      const lastType = lastActionTypeRef.current;
      if (lastType && lastType !== 'stop' && lastType !== newType) {
        virtualTimeRef.current += 500;
        scriptRecorder.record(
          CarEncode.ButtonCarEncode(CarDirection.Stop),
          undefined, undefined, null,
          Math.round(virtualTimeRef.current),
        );
      }
      lastActionTypeRef.current = newType;
    } else {
      lastActionTypeRef.current = 'stop';
    }

    if (isStop && inActionRef.current) {
      // Stopping an action → accumulate the action duration
      virtualTimeRef.current += now - actionStartRealRef.current;
      inActionRef.current = false;
    } else if (!isStop && !inActionRef.current) {
      // Starting a new action → use current virtual time (no idle gap)
      actionStartRealRef.current = now;
      inActionRef.current = true;
    } else if (!isStop && inActionRef.current) {
      // Changing within action → accumulate elapsed time
      virtualTimeRef.current += now - actionStartRealRef.current;
      actionStartRealRef.current = now;
    }

    scriptRecorder.record(message, speedX, speedY, rotate, Math.round(virtualTimeRef.current));
  }, []);

  const handleSpeed = useCallback(
    (speedX: number, speedY: number) => {
      onSimControl({ speedX, speedY, rotate: null });
      if (scriptRecorder.isRecording()) {
        const message = CarEncode.CtrlCarEncode(speedX, speedY);
        recordFrame(message, speedX, speedY);
      }
    },
    [onSimControl, recordFrame],
  );

  const handleButton = useCallback(
    (direction: CarDirection) => {
      const isRotate =
        direction === CarDirection.LeftRotate || direction === CarDirection.RightRotate;
      const rotate =
        direction === CarDirection.Stop || direction === CarDirection.Brake
          ? null
          : isRotate
            ? direction
            : null;

      if (isRotate) {
        onSimControl({ speedX: 0, speedY: 0, rotate: direction });
      } else if (direction === CarDirection.Stop || direction === CarDirection.Brake) {
        onSimControl(STOP_CONTROL);
      }

      if (scriptRecorder.isRecording()) {
        const message = CarEncode.ButtonCarEncode(direction);
        recordFrame(message, undefined, undefined, rotate);
      }
    },
    [onSimControl, recordFrame],
  );

  const startRecording = useCallback(() => {
    onSimReset();
    scriptRecorder.startRecording();
    virtualTimeRef.current = 0;
    inActionRef.current = false;
    state.refresh();
  }, [onSimReset, state]);

  const stopRecording = useCallback(() => {
    // Finalize any pending action
    if (inActionRef.current) {
      virtualTimeRef.current += performance.now() - actionStartRealRef.current;
      inActionRef.current = false;
    }
    onSimControl(STOP_CONTROL);
    const script = scriptRecorder.stopRecording(scriptName);
    setScriptName('');
    state.refresh();
    return script;
  }, [scriptName, onSimControl, state]);

  const cancelRecording = useCallback(() => {
    inActionRef.current = false;
    onSimControl(STOP_CONTROL);
    scriptRecorder.cancelRecording();
    state.refresh();
  }, [onSimControl, state]);

  const previewScript = useCallback(
    async (script: CarScript) => {
      onSimReset();
      await scriptRecorder.playSimulation(script, onSimControl);
      state.refresh();
    },
    [onSimReset, onSimControl, state],
  );

  const stopPreview = useCallback(() => {
    scriptRecorder.stopPlayback();
    onSimControl(STOP_CONTROL);
    state.refresh();
  }, [onSimControl, state]);

  const deleteScript = useCallback(
    (id: string) => {
      scriptRecorder.deleteScript(id);
      state.refresh();
    },
    [state],
  );

  const exportScript = useCallback((script: CarScript) => {
    scriptRecorder.exportScript(script);
  }, []);

  const advanceTime = useCallback((ms: number) => {
    if (!scriptRecorder.isRecording()) return;
    virtualTimeRef.current += ms;
    // 在推进后的时间点记录一个 Stop 帧（产生时间间隔）
    scriptRecorder.record(
      CarEncode.ButtonCarEncode(CarDirection.Stop),
      0, 0, null,
      Math.round(virtualTimeRef.current),
    );
  }, []);

  return {
    ...state,
    scriptName,
    setScriptName,
    handleSpeed,
    handleButton,
    startRecording,
    stopRecording,
    cancelRecording,
    previewScript,
    stopPreview,
    deleteScript,
    exportScript,
    formatDuration,
    advanceTime,
  };
}

function directionIsStop(rotate?: CarDirection | null): boolean {
  return rotate === CarDirection.Stop || rotate === CarDirection.Brake || rotate === null;
}

/** 车牌遥控页：真实小车播放 */
export function useScriptPlayback() {
  const state = useScriptState();

  const playScript = useCallback(
    async (script: CarScript) => {
      await scriptRecorder.play(script, (msg) => carApi.send(msg));
      state.refresh();
    },
    [state],
  );

  const stopPlayback = useCallback(() => {
    scriptRecorder.stopPlayback();
    carApi.send(CarEncode.CtrlCarEncode(0, 0));
    state.refresh();
  }, [state]);

  return {
    ...state,
    playScript,
    stopPlayback,
    formatDuration,
  };
}
