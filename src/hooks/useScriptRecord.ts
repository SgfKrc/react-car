import { useCallback, useEffect, useState } from 'react';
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

  const handleSpeed = useCallback(
    (speedX: number, speedY: number) => {
      onSimControl({ speedX, speedY, rotate: null });
      if (scriptRecorder.isRecording()) {
        const message = CarEncode.CtrlCarEncode(speedX, speedY);
        scriptRecorder.record(message, speedX, speedY);
      }
    },
    [onSimControl],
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
        scriptRecorder.record(message, undefined, undefined, rotate);
      }
    },
    [onSimControl],
  );

  const startRecording = useCallback(() => {
    onSimReset();
    scriptRecorder.startRecording();
    state.refresh();
  }, [onSimReset, state]);

  const stopRecording = useCallback(() => {
    onSimControl(STOP_CONTROL);
    const script = scriptRecorder.stopRecording(scriptName);
    setScriptName('');
    state.refresh();
    return script;
  }, [scriptName, onSimControl, state]);

  const cancelRecording = useCallback(() => {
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
  };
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
