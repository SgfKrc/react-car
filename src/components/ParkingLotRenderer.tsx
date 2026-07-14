import { useEffect, useRef, type MouseEvent } from 'react';
import { ParkingLotLayout, ParkingSpot } from '../types/ParkingLot';
import './ParkingLotRenderer.css';

interface Props {
  layout: ParkingLotLayout;
  /** If true, fit the whole lot into the canvas; otherwise use the scale the editor stored */
  fit?: boolean;
  /** Override canvas width/height (default 420×420) */
  width?: number;
  height?: number;
  /** 隐藏起点标记（用户端使用） */
  hideStartPoint?: boolean;
  /** 点击车位回调（用户端找车） */
  onSpotClick?: (spot: ParkingSpot) => void;
  /** 仅允许点击占用车位 */
  clickOccupiedOnly?: boolean;
}

interface ViewTransform {
  scale: number;
  ox: number;
  oy: number;
}

function computeTransform(
  layout: ParkingLotLayout,
  width: number,
  height: number,
  fit: boolean,
): ViewTransform {
  const PAD = 8;
  const availW = width - PAD * 2;
  const availH = height - PAD * 2;
  const scale = fit
    ? Math.min(availW / layout.width, availH / layout.height, 500)
    : Math.min(availW / layout.width, availH / layout.height);
  const ox = PAD + (availW - layout.width * scale) / 2;
  const oy = PAD + (availH - layout.height * scale) / 2;
  return { scale, ox, oy };
}

function hitTestSpot(
  layout: ParkingLotLayout,
  mx: number,
  my: number,
  occupiedOnly: boolean,
): ParkingSpot | null {
  // 后绘制在上层，倒序命中
  for (let i = layout.spots.length - 1; i >= 0; i--) {
    const s = layout.spots[i];
    if (occupiedOnly && !s.occupied) continue;
    const halfW = s.width / 2;
    const halfH = s.height / 2;
    if (
      mx >= s.x - halfW &&
      mx <= s.x + halfW &&
      my >= s.y - halfH &&
      my <= s.y + halfH
    ) {
      return s;
    }
  }
  return null;
}

export function ParkingLotRenderer({
  layout,
  fit = true,
  width = 420,
  height = 420,
  hideStartPoint,
  onSpotClick,
  clickOccupiedOnly = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<ViewTransform>({ scale: 1, ox: 0, oy: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { scale, ox, oy } = computeTransform(layout, width, height, fit);
    transformRef.current = { scale, ox, oy };

    const m2sx = (mx: number) => ox + mx * scale;
    const m2sy = (my: number) => oy + my * scale;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#e8e0d8';
    ctx.fillRect(ox, oy, layout.width * scale, layout.height * scale);

    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#aaa';
    ctx.font = '9px sans-serif';
    const step = Math.max(1, Math.floor(20 / scale));
    for (let m = 0; m <= layout.width; m += step) {
      const x = m2sx(m);
      ctx.beginPath();
      ctx.moveTo(x, oy);
      ctx.lineTo(x, oy + layout.height * scale);
      ctx.stroke();
      if (step > 1 || m % 5 === 0) {
        ctx.textAlign = 'center';
        ctx.fillText(`${m}`, x, oy - 4);
      }
    }
    for (let m = 0; m <= layout.height; m += step) {
      const y = m2sy(m);
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + layout.width * scale, y);
      ctx.stroke();
      if (step > 1 || m % 5 === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(`${m}`, ox - 4, y + 3);
      }
    }

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, layout.width * scale, layout.height * scale);

    for (const w of layout.walls) {
      const x = m2sx(w.x - w.width / 2);
      const y = m2sy(w.y - w.height / 2);
      ctx.fillStyle = '#495057';
      ctx.fillRect(x, y, w.width * scale, w.height * scale);
      ctx.strokeStyle = '#212529';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w.width * scale, w.height * scale);
    }

    for (const s of layout.spots) {
      const x = m2sx(s.x - s.width / 2);
      const y = m2sy(s.y - s.height / 2);
      const sw = s.width * scale;
      const sh = s.height * scale;

      ctx.fillStyle = s.occupied ? '#e53935' : '#a5d6a7';
      ctx.fillRect(x, y, sw, sh);
      ctx.strokeStyle = s.occupied ? '#b71c1c' : '#555';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, sw, sh);

      const fsz = Math.max(8, Math.min(scale * 0.38, 13));
      ctx.textAlign = 'center';
      ctx.fillStyle = s.occupied ? '#fff' : '#333';
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.textBaseline = 'middle';

      if (s.occupied && s.carInfo?.plate) {
        ctx.fillText(s.number, x + sw / 2, y + sh * 0.32);
        const plateSize = Math.max(7, fsz - 1);
        ctx.font = `bold ${plateSize}px sans-serif`;
        ctx.fillText(s.carInfo.plate, x + sw / 2, y + sh * 0.62);
      } else {
        ctx.fillText(s.number, x + sw / 2, y + sh / 2);
      }
    }

    if (layout.exits) {
      for (const e of layout.exits) {
        const x = m2sx(e.x - e.width / 2);
        const y = m2sy(e.y - e.height / 2);
        ctx.fillStyle = '#a5d6a7';
        ctx.fillRect(x, y, e.width * scale, e.height * scale);
        ctx.strokeStyle = '#2e7d32';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, e.width * scale, e.height * scale);
        ctx.fillStyle = '#2e7d32';
        ctx.font = `bold ${Math.max(8, scale * 0.35)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.name || '出口', x + (e.width * scale) / 2, y + (e.height * scale) / 2);
      }
    }

    if (layout.startPoint && !hideStartPoint) {
      const sz = Math.max(0.5, layout.startPoint.width ?? 1);
      const half = sz / 2;
      const bx = m2sx(layout.startPoint.x - half);
      const by = m2sy(layout.startPoint.y - half);
      const bw = sz * scale;
      const bh = sz * scale;
      ctx.fillStyle = 'rgba(25,118,210,0.06)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(25,118,210,0.2)';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);
      const sx = m2sx(layout.startPoint.x);
      const sy = m2sy(layout.startPoint.y);
      const r = Math.max(5, Math.min(scale * sz * 0.2, 14));
      ctx.fillStyle = '#1976d2';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(7, scale * 0.18)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('S', sx, sy);
    }

    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#a5d6a7';
    ctx.fillRect(10, 10, 12, 12);
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.strokeRect(10, 10, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText('空闲', 26, 10);

    ctx.fillStyle = '#e53935';
    ctx.fillRect(10, 28, 12, 12);
    ctx.strokeStyle = '#b71c1c';
    ctx.strokeRect(10, 28, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText(onSpotClick ? '占用(点击找车)' : '占用', 26, 28);

    ctx.fillStyle = '#495057';
    ctx.fillRect(10, 46, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText('墙/柱', 26, 46);

    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(layout.name, width - 10, 10);
  }, [layout, fit, width, height, hideStartPoint, onSpotClick]);

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!onSpotClick) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const y = ((e.clientY - rect.top) / rect.height) * height;
    const { scale, ox, oy } = transformRef.current;
    if (scale <= 0) return;
    const mx = (x - ox) / scale;
    const my = (y - oy) / scale;
    const spot = hitTestSpot(layout, mx, my, clickOccupiedOnly);
    if (spot) onSpotClick(spot);
  };

  return (
    <canvas
      ref={canvasRef}
      className={`plr-canvas ${onSpotClick ? 'plr-canvas--clickable' : ''}`}
      style={{ width, height }}
      onClick={handleClick}
    />
  );
}
