import { useEffect, useRef, useState, type RefObject } from 'react';
import { carApi } from '../tcp/CarApi';
import { CarEncode } from '../protocol/CarEncode';
import { netPreferences } from '../utils/preferences';
import {
  getInferenceStreamUrl,
  usePlateRecognition,
  type ArucoResult,
  type PlateResult,
  type SpotBinding,
} from '../hooks/usePlateRecognition';
import './VideoComponents.css';

interface VideoComponentsProps {
  large?: boolean;
  enablePlateRecognition?: boolean;
  plates?: PlateResult[];
  arucos?: ArucoResult[];
  bindings?: SpotBinding[];
  plateStatus?: string;
  detectMode?: string;
}

function findPlateCenter(plate: PlateResult) {
  return {
    x: plate.rect.x + plate.rect.w / 2,
    y: plate.rect.y + plate.rect.h / 2,
  };
}

function VisionOverlay({
  plates,
  arucos,
  bindings,
  containerRef,
}: {
  plates: PlateResult[];
  arucos: ArucoResult[];
  bindings: SpotBinding[];
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const aruco of arucos) {
      const x = aruco.rect.x * canvas.width;
      const y = aruco.rect.y * canvas.height;
      const w = aruco.rect.w * canvas.width;
      const h = aruco.rect.h * canvas.height;

      ctx.strokeStyle = '#42a5f5';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      const label = `ArUco ${aruco.id}${aruco.distance_m != null ? ` ${aruco.distance_m.toFixed(2)}m` : ''}`;
      ctx.font = 'bold 14px sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(66, 165, 245, 0.9)';
      ctx.fillRect(x, Math.max(0, y - 22), tw + 10, 22);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + 5, Math.max(14, y - 6));
    }

    for (const plate of plates) {
      const x = plate.rect.x * canvas.width;
      const y = plate.rect.y * canvas.height;
      const w = plate.rect.w * canvas.width;
      const h = plate.rect.h * canvas.height;

      ctx.strokeStyle = '#00e676';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      const label = plate.label || plate.plate_no;
      ctx.font = 'bold 16px sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(0, 230, 118, 0.85)';
      ctx.fillRect(x, Math.max(0, y - 24), tw + 12, 24);
      ctx.fillStyle = '#000';
      ctx.fillText(label, x + 6, Math.max(16, y - 6));
    }

    for (const binding of bindings) {
      const aruco = arucos.find((item) => item.id === binding.aruco_id);
      const plate = plates.find((item) => item.plate_no === binding.plate_no);
      if (!aruco || !plate) continue;

      const ac = {
        x: aruco.center.x * canvas.width,
        y: aruco.center.y * canvas.height,
      };
      const pc = findPlateCenter(plate);
      const px = pc.x * canvas.width;
      const py = pc.y * canvas.height;

      ctx.strokeStyle = '#ffb74d';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(ac.x, ac.y);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);

      const midX = (ac.x + px) / 2;
      const midY = (ac.y + py) / 2;
      const bindLabel = binding.spot_label;
      ctx.font = 'bold 13px sans-serif';
      const tw = ctx.measureText(bindLabel).width;
      ctx.fillStyle = 'rgba(255, 183, 77, 0.92)';
      ctx.fillRect(midX - tw / 2 - 6, midY - 18, tw + 12, 20);
      ctx.fillStyle = '#000';
      ctx.fillText(bindLabel, midX - tw / 2, midY - 4);
    }
  }, [plates, arucos, bindings, containerRef]);

  return <canvas ref={canvasRef} className="plate-overlay-canvas" />;
}

export function VideoComponents({
  large = false,
  enablePlateRecognition = true,
  plates: platesProp,
  arucos: arucosProp,
  bindings: bindingsProp,
  plateStatus: plateStatusProp,
  detectMode: detectModeProp,
}: VideoComponentsProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [streamFailed, setStreamFailed] = useState(false);
  const cfg = netPreferences.get();
  const frameRef = useRef<HTMLDivElement>(null);

  const directUrl = `http://${cfg.ip}:${cfg.videoPort}/index2`;
  const proxyUrl = getInferenceStreamUrl(cfg.ip, Number(cfg.videoPort));
  const useProxy = enablePlateRecognition && !streamFailed;
  const videoUrl = useProxy ? proxyUrl : directUrl;

  const internal = usePlateRecognition(
    enablePlateRecognition && large && platesProp === undefined,
  );
  const plates = platesProp ?? internal.plates;
  const arucos = arucosProp ?? internal.arucos;
  const bindings = bindingsProp ?? internal.bindings;
  const status = plateStatusProp ?? internal.status;
  const detectMode = detectModeProp ?? internal.detectMode;

  return (
    <div className={`video-panel ${large ? 'video-panel--large' : ''}`}>
      <div
        ref={frameRef}
        className={`video-frame ${large ? 'video-frame--large' : ''} ${useProxy ? 'video-frame--stream' : ''}`}
      >
        {useProxy ? (
          <img
            src={videoUrl}
            alt="小车视频"
            className="video-stream-img"
            onError={() => setStreamFailed(true)}
          />
        ) : (
          <iframe title="小车视频" src={videoUrl} className="video-iframe" allow="autoplay" />
        )}
        {enablePlateRecognition && large && (
          <VisionOverlay
            plates={plates}
            arucos={arucos}
            bindings={bindings}
            containerRef={frameRef}
          />
        )}
        {isRecording && <span className="rec-dot" />}
      </div>

      {enablePlateRecognition && large && plateStatusProp === undefined && (
        <div className="plate-status-bar">
          <span className={`plate-status ${status.includes('未启动') ? 'err' : ''}`}>{status}</span>
          {streamFailed && <span className="plate-mode">视频直连模式</span>}
          {detectMode && <span className="plate-mode">模式: {detectMode}</span>}
        </div>
      )}

      <div className="video-actions">
        {!isRecording && (
          <button
            type="button"
            className="btn video-btn"
            onClick={() => carApi.send(CarEncode.TakePhotosEncode())}
          >
            拍摄
          </button>
        )}
        <button
          type="button"
          className={`btn video-btn ${isRecording ? 'video-btn--recording' : ''}`}
          onClick={() => {
            if (isRecording) {
              carApi.send(CarEncode.CloseRecordingEncode());
            } else {
              carApi.send(CarEncode.StartRecordingEncode());
            }
            setIsRecording(!isRecording);
          }}
        >
          {isRecording ? '结束录制' : '开始录制'}
        </button>
      </div>
    </div>
  );
}
