import { useCallback, useEffect, useRef, useState } from 'react';
import { CarDirection } from '../protocol/CarEnum';

export interface SimPose {
  x: number;
  y: number;
  theta: number;
}

export interface SimControl {
  speedX: number;
  speedY: number;
  rotate: CarDirection | null;
}

const MAX_V = 0.6; // PRESET_SPEED=100 → 0.6 m/s (60cm/s) 匹配真实小车
const MAX_OMEGA = 1.4; // rad/s — 实测真实小车转速 ≈80°/s
const TRAIL_MIN_DIST = 0.04;
const INITIAL_THETA = Math.PI / 2;

function createOrigin(): SimPose {
  return { x: 0, y: 0, theta: INITIAL_THETA };
}

export function useCarSimulation() {
  const [pose, setPose] = useState<SimPose>(createOrigin);
  const [trail, setTrail] = useState<Array<{ x: number; y: number }>>([{ x: 0, y: 0 }]);
  const poseRef = useRef<SimPose>(createOrigin());
  const controlRef = useRef<SimControl>({ speedX: 0, speedY: 0, rotate: null });
  const lastTimeRef = useRef(0);

  const setControl = useCallback((control: SimControl) => {
    controlRef.current = control;
  }, []);

  const reset = useCallback(() => {
    const origin = createOrigin();
    poseRef.current = origin;
    controlRef.current = { speedX: 0, speedY: 0, rotate: null };
    setPose(origin);
    setTrail([{ x: 0, y: 0 }]);
    lastTimeRef.current = 0;
  }, []);

  const resetTo = useCallback((x: number, y: number, theta: number) => {
    const pose: SimPose = { x, y, theta };
    poseRef.current = pose;
    controlRef.current = { speedX: 0, speedY: 0, rotate: null };
    setPose(pose);
    setTrail([{ x, y }]);
    lastTimeRef.current = 0;
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      if (!lastTimeRef.current) lastTimeRef.current = now;
      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.05);
      lastTimeRef.current = now;

      const { speedX, speedY, rotate } = controlRef.current;
      const moving = Math.abs(speedX) > 0.5 || Math.abs(speedY) > 0.5;
      const turning = rotate === CarDirection.LeftRotate || rotate === CarDirection.RightRotate;

      if (moving || turning) {
        let { x, y, theta } = poseRef.current;

        if (rotate === CarDirection.LeftRotate) {
          theta += MAX_OMEGA * dt;
        } else if (rotate === CarDirection.RightRotate) {
          theta -= MAX_OMEGA * dt;
        }

        if (moving) {
          const forward = (speedY / 100) * MAX_V;
          const lateral = (speedX / 100) * MAX_V;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          x += (forward * cos + lateral * sin) * dt;
          y += (forward * sin - lateral * cos) * dt;
        }

        const next = { x, y, theta };
        poseRef.current = next;
        setPose(next);

        if (moving) {
          setTrail((t) => {
            const last = t[t.length - 1];
            if (!last || Math.hypot(x - last.x, y - last.y) > TRAIL_MIN_DIST) {
              return [...t, { x, y }];
            }
            return t;
          });
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return { pose, trail, setControl, reset, resetTo };
}
