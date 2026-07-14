import { useEffect, useRef } from 'react';
import { ParkingLotLayout } from '../types/ParkingLot';
import './ParkingLotRenderer.css';

interface Props {
  layout: ParkingLotLayout;
  /** If true, fit the whole lot into the canvas; otherwise use the scale the editor stored */
  fit?: boolean;
  /** Override canvas width/height (default 420×420) */
  width?: number;
  height?: number;
}

export function ParkingLotRenderer({ layout, fit = true, width = 420, height = 420 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const PAD = 20;
    const availW = width - PAD * 2;
    const availH = height - PAD * 2;
    const scale = fit
      ? Math.min(availW / layout.width, availH / layout.height, 50)
      : Math.min(availW / layout.width, availH / layout.height);

    const ox = PAD + (availW - layout.width * scale) / 2;
    const oy = PAD + (availH - layout.height * scale) / 2;

    const m2sx = (mx: number) => ox + mx * scale;
    const m2sy = (my: number) => oy + my * scale;

    // Background
    ctx.fillStyle = '#f7f5f2';
    ctx.fillRect(0, 0, width, height);

    // Lot bg
    ctx.fillStyle = '#e8e0d8';
    ctx.fillRect(ox, oy, layout.width * scale, layout.height * scale);

    // Grid
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#aaa';
    ctx.font = '9px sans-serif';
    const step = Math.max(1, Math.floor(20 / scale));
    for (let m = 0; m <= layout.width; m += step) {
      const x = m2sx(m);
      ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x, oy + layout.height * scale); ctx.stroke();
      if (step > 1 || m % 5 === 0) { ctx.textAlign = 'center'; ctx.fillText(`${m}`, x, oy - 4); }
    }
    for (let m = 0; m <= layout.height; m += step) {
      const y = m2sy(m);
      ctx.beginPath(); ctx.moveTo(ox, y); ctx.lineTo(ox + layout.width * scale, y); ctx.stroke();
      if (step > 1 || m % 5 === 0) { ctx.textAlign = 'right'; ctx.fillText(`${m}`, ox - 4, y + 3); }
    }

    // Border
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, layout.width * scale, layout.height * scale);

    // Walls
    for (const w of layout.walls) {
      const x = m2sx(w.x - w.width / 2);
      const y = m2sy(w.y - w.height / 2);
      ctx.fillStyle = '#495057';
      ctx.fillRect(x, y, w.width * scale, w.height * scale);
      ctx.strokeStyle = '#212529';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w.width * scale, w.height * scale);
    }

    // Spots
    for (const s of layout.spots) {
      const x = m2sx(s.x - s.width / 2);
      const y = m2sy(s.y - s.height / 2);
      const sw = s.width * scale;
      const sh = s.height * scale;

      ctx.fillStyle = s.occupied ? '#ffcdd2' : '#a5d6a7';
      ctx.fillRect(x, y, sw, sh);
      ctx.strokeStyle = s.occupied ? '#c62828' : '#555';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, sw, sh);

      const fsz = Math.max(8, Math.min(scale * 0.4, 13));
      ctx.fillStyle = s.occupied ? '#c62828' : '#333';
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.number, x + sw / 2, y + sh / 2);

      if (s.occupied && s.carInfo) {
        ctx.font = `${fsz - 1}px sans-serif`;
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#555';
        ctx.fillText(s.carInfo.plate, x + sw / 2, y - 2);
      }
    }

    // Legend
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

    ctx.fillStyle = '#ffcdd2';
    ctx.fillRect(10, 28, 12, 12);
    ctx.strokeStyle = '#c62828';
    ctx.strokeRect(10, 28, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText('占用', 26, 28);

    ctx.fillStyle = '#495057';
    ctx.fillRect(10, 46, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText('墙/柱', 26, 46);

    // Title
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(layout.name, width - 10, 10);
  }, [layout, fit, width, height]);

  return <canvas ref={canvasRef} className="plr-canvas" style={{ width, height }} />;
}
