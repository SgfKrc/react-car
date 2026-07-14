import { useCallback, useEffect, useRef } from 'react';
import { carApi } from '../tcp/CarApi';
import { CarEncode } from '../protocol/CarEncode';
import './CarRockerComponents.css';

function mapValue(v: number, size: number): number {
  if (size <= 0) return 0;
  const mapped = (v / size) * 200 - 100;
  return Math.max(-100, Math.min(100, mapped));
}

export function CarRockerComponents({ size = 210 }: { size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const centerRef = useRef({ x: size / 2, y: size / 2 });
  const knobRef = useRef({ x: size / 2, y: size / 2 });
  const draggingRef = useRef(false);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x: cx, y: cy } = centerRef.current;
    const { x: kx, y: ky } = knobRef.current;
    const radius = size / 2;

    ctx.clearRect(0, 0, size, size);

    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    bgGrad.addColorStop(0, '#f8f4f0');
    bgGrad.addColorStop(0.7, '#ece6df');
    bgGrad.addColorStop(1, '#ddd5cc');
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 140, 66, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius + 16);
    ctx.lineTo(cx, cy + radius - 16);
    ctx.moveTo(cx - radius + 16, cy);
    ctx.lineTo(cx + radius - 16, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(kx, ky);
    ctx.strokeStyle = 'rgba(255, 140, 66, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const knobR = radius * 0.26;
    const knobGrad = ctx.createRadialGradient(kx - 4, ky - 4, 0, kx, ky, knobR);
    knobGrad.addColorStop(0, '#ffb074');
    knobGrad.addColorStop(1, '#ff8c42');
    ctx.beginPath();
    ctx.arc(kx, ky, knobR, 0, Math.PI * 2);
    ctx.fillStyle = knobGrad;
    ctx.fill();
    ctx.strokeStyle = '#e67a35';
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [size]);

  const sendFromKnob = useCallback(() => {
    const { x: cx, y: cy } = centerRef.current;
    const { x: kx, y: ky } = knobRef.current;
    const maxR = size / 2 - 8;
    const dx = kx - cx;
    const dy = ky - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR / dist : 1;
    const speedX = mapValue(dx * clamped + maxR, maxR * 2);
    const speedY = -mapValue(dy * clamped + maxR, maxR * 2);
    carApi.send(CarEncode.CtrlCarEncode(speedX, speedY));
  }, [size]);

  const resetKnob = useCallback(() => {
    knobRef.current = { ...centerRef.current };
    draw();
    carApi.send(CarEncode.CtrlCarEncode(0, 0));
  }, [draw]);

  useEffect(() => {
    centerRef.current = { x: size / 2, y: size / 2 };
    knobRef.current = { x: size / 2, y: size / 2 };
    draw();
  }, [size, draw]);

  const handlePointer = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { x: cx, y: cy } = centerRef.current;
      const maxR = size / 2 - 8;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        knobRef.current = { x: cx + (dx / dist) * maxR, y: cy + (dy / dist) * maxR };
      } else {
        knobRef.current = { x, y };
      }
      draw();
      sendFromKnob();
    },
    [size, draw, sendFromKnob],
  );

  return (
    <canvas
      ref={canvasRef}
      className="rocker-canvas"
      width={size}
      height={size}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        draggingRef.current = true;
        handlePointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (draggingRef.current) handlePointer(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
        resetKnob();
      }}
      onPointerLeave={() => {
        if (draggingRef.current) {
          draggingRef.current = false;
          resetKnob();
        }
      }}
    />
  );
}
