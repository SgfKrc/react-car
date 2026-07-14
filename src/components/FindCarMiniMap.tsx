import { useEffect, useRef, useState } from 'react';
import type { ParkingLotLayout, ParkingSpot } from '../types/ParkingLot';
import {
  distanceForSpotIndex,
  getSpotIndex,
  moveDurationMs,
  type FindCarStatusPhase,
} from '../utils/findCarDrive';
import './FindCarMiniMap.css';

interface Props {
  layout: ParkingLotLayout;
  spot: ParkingSpot;
  phase: FindCarStatusPhase | null;
  active: boolean;
}

const W = 320;
const H = 280;

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size = 10,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.55, size * 0.55);
  ctx.lineTo(-size * 0.55, -size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function FindCarMiniMap({ layout, spot, phase, active }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const [arrivedFlash, setArrivedFlash] = useState(false);
  const animRef = useRef<number | null>(null);
  const phaseStartRef = useRef(0);

  const spotIndex = getSpotIndex(spot.number) ?? 1;
  const moveMs = moveDurationMs(distanceForSpotIndex(spotIndex));

  const start = layout.startPoint
    ? { x: layout.startPoint.x, y: layout.startPoint.y }
    : { x: layout.width * 0.72, y: layout.height * 0.9 };
  const target = { x: spot.x, y: spot.y };

  useEffect(() => {
    if (animRef.current != null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }

    if (!active || !phase) {
      setProgress(0);
      setArrivedFlash(false);
      return;
    }

    if (phase === 'connecting') {
      setProgress(0);
      setArrivedFlash(false);
      return;
    }

    if (phase === 'waiting') {
      setProgress(1);
      setArrivedFlash(true);
      return;
    }

    if (phase === 'done') {
      setProgress(0);
      setArrivedFlash(false);
      return;
    }

    if (phase === 'error' || phase === 'aborted') {
      setArrivedFlash(false);
      return;
    }

    const going = phase === 'going';
    const returning = phase === 'returning';
    if (!going && !returning) return;

    setArrivedFlash(false);
    phaseStartRef.current = performance.now();
    const from = going ? 0 : 1;
    const to = going ? 1 : 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - phaseStartRef.current) / moveMs);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      setProgress(lerp(from, to, eased));
      if (t < 1) {
        animRef.current = requestAnimationFrame(tick);
      } else {
        setProgress(to);
        if (going) setArrivedFlash(true);
        animRef.current = null;
      }
    };
    animRef.current = requestAnimationFrame(tick);

    return () => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    };
  }, [phase, active, moveMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const PAD = 18;
    const scale = Math.min((W - PAD * 2) / layout.width, (H - PAD * 2) / layout.height);
    const ox = PAD + (W - PAD * 2 - layout.width * scale) / 2;
    const oy = PAD + (H - PAD * 2 - layout.height * scale) / 2;
    const m2sx = (x: number) => ox + x * scale;
    const m2sy = (y: number) => oy + y * scale;

    // 画布底 & 场地区（对齐主地图）
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e8e0d8';
    ctx.fillRect(ox, oy, layout.width * scale, layout.height * scale);

    // 网格 + 刻度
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
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${m}`, x, oy - 3);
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
        ctx.textBaseline = 'middle';
        ctx.fillText(`${m}`, ox - 4, y);
      }
    }

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, layout.width * scale, layout.height * scale);

    // 墙/柱
    for (const w of layout.walls) {
      const x = m2sx(w.x - w.width / 2);
      const y = m2sy(w.y - w.height / 2);
      ctx.fillStyle = '#495057';
      ctx.fillRect(x, y, w.width * scale, w.height * scale);
      ctx.strokeStyle = '#212529';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w.width * scale, w.height * scale);
    }

    // 全部车位（空闲绿 / 占用红 + 车牌）
    for (const s of layout.spots) {
      const x = m2sx(s.x - s.width / 2);
      const y = m2sy(s.y - s.height / 2);
      const sw = s.width * scale;
      const sh = s.height * scale;
      const isTarget = s.id === spot.id;

      ctx.fillStyle = s.occupied ? '#e53935' : '#a5d6a7';
      ctx.fillRect(x, y, sw, sh);
      ctx.strokeStyle = s.occupied ? '#b71c1c' : '#555';
      ctx.lineWidth = isTarget ? 2.5 : 1.5;
      ctx.strokeRect(x, y, sw, sh);

      if (isTarget && arrivedFlash) {
        ctx.strokeStyle = '#ffeb3b';
        ctx.lineWidth = 3;
        ctx.strokeRect(x - 3, y - 3, sw + 6, sh + 6);
        ctx.fillStyle = 'rgba(255, 235, 59, 0.22)';
        ctx.fillRect(x - 3, y - 3, sw + 6, sh + 6);
      }

      const fsz = Math.max(8, Math.min(scale * 0.38, 13));
      ctx.textAlign = 'center';
      ctx.fillStyle = s.occupied ? '#fff' : '#333';
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.textBaseline = 'middle';

      if (s.occupied && s.carInfo?.plate) {
        ctx.fillText(s.number, x + sw / 2, y + sh * 0.32);
        ctx.font = `bold ${Math.max(7, fsz - 1)}px sans-serif`;
        ctx.fillText(s.carInfo.plate, x + sw / 2, y + sh * 0.62);
      } else {
        ctx.fillText(s.number, x + sw / 2, y + sh / 2);
      }
    }

    // 出口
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
        ctx.font = `bold ${Math.max(8, scale * 0.3)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.name || '出口', x + (e.width * scale) / 2, y + (e.height * scale) / 2);
      }
    }

    // 轨迹全路径（浅红底）+ 已行驶段（鲜红箭头线）
    const angle = Math.atan2(target.y - start.y, target.x - start.x);
    const carX = lerp(start.x, target.x, progress);
    const carY = lerp(start.y, target.y, progress);

    ctx.beginPath();
    ctx.moveTo(m2sx(start.x), m2sy(start.y));
    ctx.lineTo(m2sx(target.x), m2sy(target.y));
    ctx.strokeStyle = 'rgba(229, 57, 53, 0.28)';
    ctx.lineWidth = Math.max(4, scale * 0.18);
    ctx.lineCap = 'round';
    ctx.stroke();

    if (progress > 0.01) {
      ctx.beginPath();
      ctx.moveTo(m2sx(start.x), m2sy(start.y));
      ctx.lineTo(m2sx(carX), m2sy(carY));
      ctx.strokeStyle = '#e53935';
      ctx.lineWidth = Math.max(5, scale * 0.22);
      ctx.stroke();
      ctx.fillStyle = '#e53935';
      drawArrowHead(ctx, m2sx(carX), m2sy(carY), angle, Math.max(9, scale * 0.35));
    } else {
      // 待命：在起点方向画箭头指示目标
      ctx.fillStyle = '#e53935';
      const tipX = lerp(start.x, target.x, 0.12);
      const tipY = lerp(start.y, target.y, 0.12);
      drawArrowHead(ctx, m2sx(tipX), m2sy(tipY), angle, Math.max(9, scale * 0.35));
    }

    // 小车菱形标记（在箭头后）
    ctx.save();
    ctx.translate(m2sx(carX), m2sy(carY));
    ctx.rotate(angle);
    ctx.fillStyle = '#ff8c42';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, 5);
    ctx.lineTo(-5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 图例（对齐主地图）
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
    ctx.fillText('占用', 26, 28);

    ctx.fillStyle = '#495057';
    ctx.fillRect(10, 46, 12, 12);
    ctx.fillStyle = '#555';
    ctx.fillText('墙/柱', 26, 46);

    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(layout.name, W - 10, 10);

    if (arrivedFlash) {
      ctx.fillStyle = 'rgba(198, 40, 40, 0.92)';
      const label = `已到达 ${spot.number}`;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(label).width;
      const bx = W / 2;
      const by = H - 22;
      ctx.beginPath();
      ctx.roundRect(bx - tw / 2 - 10, by - 12, tw + 20, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, bx, by);
    }
  }, [layout, spot, start.x, start.y, target.x, target.y, progress, arrivedFlash]);

  const tip =
    phase === 'waiting' || arrivedFlash
      ? `已到达车位 ${spot.number} · ${spot.carInfo?.plate || ''}`
      : phase === 'returning'
        ? '正在返回起点'
        : phase === 'going'
          ? '前往目标车位途中'
          : phase === 'done'
            ? '找车完成，已返回'
            : active
              ? '准备出发…'
              : '';

  return (
    <div className={`fcm-wrap ${arrivedFlash ? 'fcm-wrap--arrived' : ''}`}>
      <canvas ref={canvasRef} className="fcm-canvas" style={{ width: W, height: H }} />
      {tip && <div className={`fcm-tip ${arrivedFlash ? 'fcm-tip--arrived' : ''}`}>{tip}</div>}
    </div>
  );
}
