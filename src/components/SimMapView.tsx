import { useEffect, useRef, useCallback } from 'react';
import { SimPose } from '../hooks/useCarSimulation';
import { ParkingLotLayout } from '../types/ParkingLot';
import type { PathPoint } from '../utils/pathPlanner';
import './SimMapView.css';

export interface MapWaypoint extends PathPoint {
  /** lot coords — needed for consistency with path planner */
}

interface SimMapViewProps {
  pose: SimPose;
  trail: Array<{ x: number; y: number }>;
  recording?: boolean;
  previewing?: boolean;
  parkingLot?: ParkingLotLayout;

  /** Route planning extras */
  waypoints?: PathPoint[];
  routePath?: PathPoint[] | null;
  startPos?: PathPoint | null;       // custom start position (lot coords)
  plannerMode?: 'place_start' | 'place_waypoint' | 'idle';
  onMapClick?: (lotX: number, lotY: number) => void;
}

const MAP_RANGE = 4;
const PADDING = 28;

export function SimMapView({
  pose, trail, recording, previewing, parkingLot,
  waypoints, routePath, startPos, plannerMode, onMapClick,
}: SimMapViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // ── Click handler → convert screen coords → lot coords (disabled during preview) ──
  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onMapClick || !parkingLot || previewing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const cw = canvas.width;   // internal resolution (420)
    const ch = canvas.height;

    // Account for object-fit: contain letterboxing
    const scaleX = rect.width / cw;
    const scaleY = rect.height / ch;
    const contentScale = Math.min(scaleX, scaleY);
    const contentW = cw * contentScale;
    const contentH = ch * contentScale;
    const offX = (rect.width - contentW) / 2;
    const offY = (rect.height - contentH) / 2;

    // Mouse position in canvas-pixel space
    const sx = (e.clientX - rect.left - offX) / contentScale;
    const sy = (e.clientY - rect.top - offY) / contentScale;

    // Canvas pixel → lot coords
    const lotW = parkingLot.width;
    const lotH = parkingLot.height;
    const lotScale = Math.min((cw * 0.92) / lotW, (ch * 0.92) / lotH);
    const ox = cw / 2 - (lotW * lotScale) / 2;
    const oy = ch / 2 - (lotH * lotScale) / 2;

    const lotX = (sx - ox) / lotScale;
    const lotY = (sy - oy) / lotScale;

    if (lotX >= 0 && lotX <= lotW && lotY >= 0 && lotY <= lotH) {
      onMapClick(lotX, lotY);
    }
  }, [parkingLot, onMapClick, previewing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const gridScale = (Math.min(w, h) - PADDING * 2) / (MAP_RANGE * 2);

    // ── Compute unified scale from parking lot when available ──
    let useScale = gridScale;
    let useOx = w / 2;
    let useOy = h / 2;

    if (parkingLot) {
      const lotScale = Math.min(
        (w * 0.92) / parkingLot.width,
        (h * 0.92) / parkingLot.height,
      );
      useScale = lotScale;
      useOx = w / 2 - (parkingLot.width * lotScale) / 2;
      useOy = h / 2 - (parkingLot.height * lotScale) / 2;
    }

    const toScreen = (x: number, y: number) => {
      if (parkingLot) {
        return {
          sx: useOx + (x + parkingLot.width / 2) * useScale,
          sy: useOy + (parkingLot.height / 2 - y) * useScale,
        };
      }
      return { sx: w / 2 + x * gridScale, sy: h / 2 - y * gridScale };
    };

    // Helper to convert lot coords → screen coords (for waypoints / route)
    const lotToScreen = (lx: number, ly: number) => ({
      sx: useOx + lx * useScale,
      sy: useOy + ly * useScale,
    });

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // ── Parking lot background ──
    if (parkingLot) {
      ctx.fillStyle = '#e8e0d8';
      ctx.fillRect(useOx, useOy, parkingLot.width * useScale, parkingLot.height * useScale);

      ctx.strokeStyle = '#555';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(useOx, useOy, parkingLot.width * useScale, parkingLot.height * useScale);

      // Grid
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 0.5;
      const step = Math.max(1, Math.floor(3 / useScale));
      for (let m = 0; m <= parkingLot.width; m += step) {
        const x = useOx + m * useScale;
        ctx.beginPath(); ctx.moveTo(x, useOy); ctx.lineTo(x, useOy + parkingLot.height * useScale); ctx.stroke();
      }
      for (let m = 0; m <= parkingLot.height; m += step) {
        const y = useOy + m * useScale;
        ctx.beginPath(); ctx.moveTo(useOx, y); ctx.lineTo(useOy + parkingLot.width * useScale, y); ctx.stroke();
      }

      // Walls
      for (const w2 of parkingLot.walls) {
        const x = useOx + (w2.x - w2.width / 2) * useScale;
        const y = useOy + (w2.y - w2.height / 2) * useScale;
        ctx.fillStyle = '#495057';
        ctx.fillRect(x, y, w2.width * useScale, w2.height * useScale);
      }

      // Spots
      for (const s of parkingLot.spots) {
        const x = useOx + (s.x - s.width / 2) * useScale;
        const y = useOy + (s.y - s.height / 2) * useScale;
        const sw = s.width * useScale;
        const sh = s.height * useScale;

        ctx.fillStyle = s.occupied ? 'rgba(255,205,210,0.7)' : 'rgba(165,214,167,0.7)';
        ctx.fillRect(x, y, sw, sh);
        ctx.strokeStyle = s.occupied ? '#c62828' : '#555';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x, y, sw, sh);

        const fsz = Math.max(6, Math.min(useScale * 0.35, 11));
        if (useScale > 12) {
          ctx.fillStyle = s.occupied ? '#c62828' : '#333';
          ctx.font = `bold ${fsz}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.number, x + sw / 2, y + sh / 2);
        }
      }
    }

    if (parkingLot) {
      // Exits
      if (parkingLot.exits) {
        for (const e of parkingLot.exits) {
          const x = useOx + (e.x - e.width / 2) * useScale;
          const y = useOy + (e.y - e.height / 2) * useScale;
          ctx.fillStyle = 'rgba(165,214,167,0.6)';
          ctx.fillRect(x, y, e.width * useScale, e.height * useScale);
          ctx.strokeStyle = '#2e7d32';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(x, y, e.width * useScale, e.height * useScale);
          ctx.fillStyle = '#2e7d32';
          ctx.font = `bold ${Math.max(7, useScale * 0.3)}px sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(e.name || '出口', x + e.width * useScale / 2, y + e.height * useScale / 2);
        }
      }
      // Start point
      if (parkingLot.startPoint) {
        const sp = parkingLot.startPoint;
        const sz = Math.max(0.5, sp.width ?? 1);
        const half = sz / 2;
        const bx = useOx + (sp.x - half) * useScale;
        const by = useOy + (sp.y - half) * useScale;
        ctx.fillStyle = 'rgba(25,118,210,0.08)';
        ctx.fillRect(bx, by, sz * useScale, sz * useScale);
        ctx.strokeStyle = 'rgba(25,118,210,0.25)';
        ctx.lineWidth = 0.5; ctx.setLineDash([3, 3]);
        ctx.strokeRect(bx, by, sz * useScale, sz * useScale); ctx.setLineDash([]);
        const cx = useOx + sp.x * useScale;
        const cy = useOy + sp.y * useScale;
        const r = Math.max(4, Math.min(useScale * sz * 0.18, 12));
        ctx.fillStyle = '#1976d2';
        ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.max(6, useScale * 0.14)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('S', cx, cy);
      }
    }
    // ── Custom start position marker (hidden during preview) ──
    if (startPos && parkingLot && !previewing) {
      const p = lotToScreen(startPos.x, startPos.y);
      ctx.save();
      ctx.strokeStyle = '#2e7d32';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(46, 125, 50, 0.2)';
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2e7d32';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('起点', p.sx, p.sy - 16);
      ctx.restore();
    }

    // ── Waypoint markers (hidden during preview) ──
    if (waypoints && parkingLot && !previewing) {
      for (let i = 0; i < waypoints.length; i++) {
        const p = lotToScreen(waypoints[i].x, waypoints[i].y);
        ctx.save();
        ctx.fillStyle = '#1565c0';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), p.sx, p.sy);
        ctx.restore();
      }
    }

    // ── Route path (hidden during preview) ──
    if (routePath && routePath.length >= 2 && parkingLot && !previewing) {
      ctx.save();
      ctx.strokeStyle = '#1565c0';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      const p0 = lotToScreen(routePath[0].x, routePath[0].y);
      ctx.moveTo(p0.sx, p0.sy);
      for (let i = 1; i < routePath.length; i++) {
        const p = lotToScreen(routePath[i].x, routePath[i].y);
        ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();

      // Draw arrows along the path
      const arrowLen = Math.min(14, useScale * 0.6);
      const totalLen = routePath.length;
      for (let i = 1; i < totalLen; i++) {
        const a = lotToScreen(routePath[i - 1].x, routePath[i - 1].y);
        const b = lotToScreen(routePath[i].x, routePath[i].y);
        const segLen = Math.hypot(b.sx - a.sx, b.sy - a.sy);
        if (segLen < 1) continue;
        const angle = Math.atan2(b.sy - a.sy, b.sx - a.sx);
        let placed = 0;
        while (placed + arrowLen * 2 < segLen) {
          placed += arrowLen * 2;
          const t = placed / segLen;
          const cx = a.sx + (b.sx - a.sx) * t;
          const cy = a.sy + (b.sy - a.sy) * t;
          // Arrow head
          ctx.fillStyle = '#1565c0';
          ctx.beginPath();
          ctx.moveTo(cx + arrowLen * 0.7 * Math.cos(angle), cy + arrowLen * 0.7 * Math.sin(angle));
          ctx.lineTo(cx + arrowLen * 0.3 * Math.cos(angle + 2.4), cy + arrowLen * 0.3 * Math.sin(angle + 2.4));
          ctx.lineTo(cx + arrowLen * 0.3 * Math.cos(angle - 2.4), cy + arrowLen * 0.3 * Math.sin(angle - 2.4));
          ctx.closePath();
          ctx.fill();
        }
      }

      // End marker
      const last = lotToScreen(routePath[routePath.length - 1].x, routePath[routePath.length - 1].y);
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.arc(last.sx, last.sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏁', last.sx, last.sy);
      ctx.restore();
    }

    // ── Small grid overlay (only when no parking lot) ──
    if (!parkingLot) {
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
      const origin = toScreen(0, 0);
      ctx.arc(origin.sx, origin.sy, 0.25 * gridScale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const start = toScreen(0, 0);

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
    if (!startPos) {
      ctx.fillText('起点', start.sx + 8, start.sy - 8);
    }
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

    // Planner mode hint
    if (plannerMode && plannerMode !== 'idle' && parkingLot && !previewing) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(w / 2 - 100, 6, 200, 22);
      ctx.fillStyle = '#fff';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        plannerMode === 'place_start' ? '点击地图放置起点' : '点击地图添加路径点',
        w / 2, 17,
      );
    }
  }, [pose, trail, recording, previewing, parkingLot, waypoints, routePath, startPos, plannerMode]);

  // Use pointer cursor during planning modes
  const cursorStyle = plannerMode && plannerMode !== 'idle' && !previewing ? 'crosshair' : undefined;

  return (
    <div className="sim-map-wrap">
      <canvas
        ref={canvasRef}
        className="sim-map-canvas"
        width={420}
        height={420}
        onClick={handleClick}
        style={{ cursor: cursorStyle }}
      />
      {(recording || previewing) && (
        <span className={`sim-map-badge ${recording ? 'rec' : 'play'}`}>
          {recording ? '录制中' : '预览中'}
        </span>
      )}
    </div>
  );
}
