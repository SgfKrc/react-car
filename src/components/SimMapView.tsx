import { useEffect, useRef } from 'react';
import { SimPose } from '../hooks/useCarSimulation';
import { ParkingLotLayout } from '../types/ParkingLot';
import './SimMapView.css';

interface SimMapViewProps {
  pose: SimPose;
  trail: Array<{ x: number; y: number }>;
  recording?: boolean;
  previewing?: boolean;
  /** Optional parking lot layout to render as background */
  parkingLot?: ParkingLotLayout;
}

const MAP_RANGE = 4;
const PADDING = 28;

export function SimMapView({ pose, trail, recording, previewing, parkingLot }: SimMapViewProps) {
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

    // ── Parking lot background ──
    if (parkingLot) {
      // We need a scale that fits the parking lot. Use a smaller scale
      // so the lot is visible behind the simulation (max ~70% of canvas)
      const lotScale = Math.min(
        (w * 0.7) / parkingLot.width,
        (h * 0.7) / parkingLot.height,
        scale * 1.5,
      );

      // Center the lot
      const lotOx = w / 2 - (parkingLot.width * lotScale) / 2;
      const lotOy = h / 2 - (parkingLot.height * lotScale) / 2;

      const l2sx = (mx: number) => lotOx + mx * lotScale;
      const l2sy = (my: number) => lotOy + my * lotScale;

      // Lot bg
      ctx.fillStyle = '#e8e0d8';
      ctx.fillRect(lotOx, lotOy, parkingLot.width * lotScale, parkingLot.height * lotScale);

      // Lot border
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lotOx, lotOy, parkingLot.width * lotScale, parkingLot.height * lotScale);

      // Grid
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 0.5;
      const step = Math.max(1, Math.floor(3 / lotScale));
      for (let m = 0; m <= parkingLot.width; m += step) {
        const x = l2sx(m);
        ctx.beginPath(); ctx.moveTo(x, lotOy); ctx.lineTo(x, lotOy + parkingLot.height * lotScale); ctx.stroke();
      }
      for (let m = 0; m <= parkingLot.height; m += step) {
        const y = l2sy(m);
        ctx.beginPath(); ctx.moveTo(lotOx, y); ctx.lineTo(lotOy + parkingLot.width * lotScale, y); ctx.stroke();
      }

      // Walls
      for (const w2 of parkingLot.walls) {
        const x = l2sx(w2.x - w2.width / 2);
        const y = l2sy(w2.y - w2.height / 2);
        ctx.fillStyle = '#495057';
        ctx.fillRect(x, y, w2.width * lotScale, w2.height * lotScale);
      }

      // Spots
      for (const s of parkingLot.spots) {
        const x = l2sx(s.x - s.width / 2);
        const y = l2sy(s.y - s.height / 2);
        const sw = s.width * lotScale;
        const sh = s.height * lotScale;

        ctx.fillStyle = s.occupied ? 'rgba(255,205,210,0.7)' : 'rgba(165,214,167,0.7)';
        ctx.fillRect(x, y, sw, sh);
        ctx.strokeStyle = s.occupied ? '#c62828' : '#555';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x, y, sw, sh);

        const fsz = Math.max(6, Math.min(lotScale * 0.35, 11));
        if (lotScale > 12) {
          ctx.fillStyle = s.occupied ? '#c62828' : '#333';
          ctx.font = `bold ${fsz}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.number, x + sw / 2, y + sh / 2);
        }
      }
    }

    // ── Original grid overlay ──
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

    // ── Trail ──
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

    // ── Robot ──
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

    // ── Labels ──
    ctx.fillStyle = '#888';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('起点', start.sx + 8, start.sy - 8);
    ctx.fillText(
      `X ${pose.x.toFixed(2)}  Y ${pose.y.toFixed(2)}  朝向 ${((pose.theta * 180) / Math.PI).toFixed(0)}°`,
      10,
      h - 10,
    );

    // Parking lot name
    if (parkingLot) {
      ctx.fillStyle = '#666';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`停车场: ${parkingLot.name}`, w - 10, 14);
    }
  }, [pose, trail, recording, previewing, parkingLot]);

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
