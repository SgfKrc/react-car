import { useEffect, useRef } from 'react';
import { SimPose } from '../hooks/useCarSimulation';
import './SimMapView.css';

interface SimMapViewProps {
  pose: SimPose;
  trail: Array<{ x: number; y: number }>;
  recording?: boolean;
  previewing?: boolean;
}

const MAP_RANGE = 4;
const PADDING = 28;

export function SimMapView({ pose, trail, recording, previewing }: SimMapViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scale = (Math.min(w, h) - PADDING * 2) / (MAP_RANGE * 2);

    const toScreen = (x: number, y: number) => ({
      sx: w / 2 + x * scale,
      sy: h / 2 - y * scale,
    });

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#f7f5f2';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    for (let i = -MAP_RANGE; i <= MAP_RANGE; i++) {
      const { sx: vx } = toScreen(i, 0);
      const { sy: hy } = toScreen(0, i);
      ctx.beginPath();
      ctx.moveTo(vx, PADDING / 2);
      ctx.lineTo(vx, h - PADDING / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(PADDING / 2, hy);
      ctx.lineTo(w - PADDING / 2, hy);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(103, 58, 183, 0.15)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const start = toScreen(0, 0);
    ctx.arc(start.sx, start.sy, 0.25 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (trail.length > 1) {
      ctx.strokeStyle = previewing ? '#9575cd' : recording ? '#ea4335' : '#673ab7';
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      const first = toScreen(trail[0].x, trail[0].y);
      ctx.moveTo(first.sx, first.sy);
      for (let i = 1; i < trail.length; i++) {
        const p = toScreen(trail[i].x, trail[i].y);
        ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    const { sx, sy } = toScreen(pose.x, pose.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-pose.theta + Math.PI / 2);

    ctx.fillStyle = '#673ab7';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 12);
    ctx.lineTo(0, 8);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#888';
    ctx.font = '11px sans-serif';
    ctx.fillText('起点', start.sx + 8, start.sy - 8);
    ctx.fillText(`X ${pose.x.toFixed(2)}  Y ${pose.y.toFixed(2)}  朝向 ${((pose.theta * 180) / Math.PI).toFixed(0)}°`, 10, h - 10);
  }, [pose, trail, recording, previewing]);

  return (
    <div className="sim-map-wrap">
      <canvas ref={canvasRef} className="sim-map-canvas" width={420} height={420} />
      {(recording || previewing) && (
        <span className={`sim-map-badge ${recording ? 'rec' : 'play'}`}>
          {recording ? '录制中' : '预览中'}
        </span>
      )}
    </div>
  );
}
