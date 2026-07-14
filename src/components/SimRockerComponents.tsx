import { useCallback, useEffect, useRef } from 'react';
import './SimRockerComponents.css';

function mapValue(v: number, size: number): number {
  if (size <= 0) return 0;
  const mapped = (v / size) * 200 - 100;
  return Math.max(-100, Math.min(100, mapped));
}

interface SimRockerComponentsProps {
  size?: number;
  disabled?: boolean;
  onSpeedChange: (speedX: number, speedY: number) => void;
}

export function SimRockerComponents({ size = 210, disabled, onSpeedChange }: SimRockerComponentsProps) {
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
    bgGrad.addColorStop(0, '#f3f0ff');
    bgGrad.addColorStop(0.7, '#ebe6ff');
    bgGrad.addColorStop(1, '#ddd5f0');
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 58, 183, 0.25)';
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
    ctx.strokeStyle = 'rgba(103, 58, 183, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const knobR = radius * 0.26;
    const knobGrad = ctx.createRadialGradient(kx - 4, ky - 4, 0, kx, ky, knobR);
    knobGrad.addColorStop(0, '#b39ddb');
    knobGrad.addColorStop(1, '#673ab7');
    ctx.beginPath();
    ctx.arc(kx, ky, knobR, 0, Math.PI * 2);
    ctx.fillStyle = knobGrad;
    ctx.fill();
    ctx.strokeStyle = '#512da8';
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [size]);

  const emitSpeed = useCallback(() => {
    const { x: cx, y: cy } = centerRef.current;
    const { x: kx, y: ky } = knobRef.current;
    const maxR = size / 2 - 8;
    const dx = kx - cx;
    const dy = ky - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR / dist : 1;
    const speedX = mapValue(dx * clamped + maxR, maxR * 2);
    const speedY = -mapValue(dy * clamped + maxR, maxR * 2);
    onSpeedChange(speedX, speedY);
  }, [size, onSpeedChange]);

  const resetKnob = useCallback(() => {
    knobRef.current = { ...centerRef.current };
    draw();
    onSpeedChange(0, 0);
  }, [draw, onSpeedChange]);

  useEffect(() => {
    centerRef.current = { x: size / 2, y: size / 2 };
    knobRef.current = { x: size / 2, y: size / 2 };
    draw();
  }, [size, draw]);

  const handlePointer = useCallback(
    (clientX: number, clientY: number) => {
      if (disabled) return;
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
      emitSpeed();
    },
    [size, draw, emitSpeed, disabled],
  );

  return (
    <canvas
      ref={canvasRef}
      className={`sim-rocker-canvas ${disabled ? 'disabled' : ''}`}
      width={size}
      height={size}
      onPointerDown={(e) => {
        if (disabled) return;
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
