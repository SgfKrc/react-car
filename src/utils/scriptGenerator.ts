/**
 * Generate script frames from a planned path.
 * Converts a path in lot coords to timed movement commands
 * with 0.5s stops between actions.
 */
import { CarDirection } from '../protocol/CarEnum';
import { CarEncode } from '../protocol/CarEncode';
import type { ScriptFrame } from '../services/ScriptRecorder';
import type { PathPoint } from './pathPlanner';

const MAX_V = 0.3;       // m/s — must match useCarSimulation
const MAX_OMEGA = 1.8;   // rad/s
const STOP_DURATION = 500; // ms between actions

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export interface SimControlFrame {
  t: number;
  speedX: number;
  speedY: number;
  rotate: CarDirection | null;
}

/**
 * Convert a path (lot coords → top-left origin, y-down) into timed
 * movement frames the simulation / script playback can consume.
 * @param path  waypoints in lot coords
 * @param lotW  parking lot width (meters)
 * @param lotH  parking lot height (meters)
 * @param startTheta  initial car heading in sim radians (default PI/2 = up)
 */
export function pathToFrames(
  path: PathPoint[],
  lotW: number, lotH: number,
  startTheta: number = Math.PI / 2,
  endTheta?: number,
): SimControlFrame[] {
  if (path.length < 2) return [];

  const frames: SimControlFrame[] = [];
  let t = 0;
  let currentTheta = startTheta;

  for (let i = 0; i < path.length - 1; i++) {
    const sx1 = path[i].x - lotW / 2;
    const sy1 = -(path[i].y - lotH / 2);
    const sx2 = path[i + 1].x - lotW / 2;
    const sy2 = -(path[i + 1].y - lotH / 2);

    const dx = sx2 - sx1;
    const dy = sy2 - sy1;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) continue;

    const targetTheta = Math.atan2(dy, dx);
    const angleDiff = normalizeAngle(targetTheta - currentTheta);

    // 1. Rotate to face target
    if (Math.abs(angleDiff) > 0.02) {
      const rotTime = Math.abs(angleDiff) / MAX_OMEGA;
      const rotMs = Math.max(50, Math.round(rotTime * 1000));

      const rotateDir = angleDiff > 0 ? CarDirection.LeftRotate : CarDirection.RightRotate;
      frames.push({ t, speedX: 0, speedY: 0, rotate: rotateDir });
      t += rotMs;
      frames.push({ t, speedX: 0, speedY: 0, rotate: CarDirection.Stop });
      t += STOP_DURATION;

      currentTheta = targetTheta;
    }

    // 2. Move forward
    if (dist > 0.01) {
      const moveTime = dist / MAX_V;
      const moveMs = Math.max(50, Math.round(moveTime * 1000));

      frames.push({ t, speedX: 0, speedY: 100, rotate: null });
      t += moveMs;
      frames.push({ t, speedX: 0, speedY: 0, rotate: null });
      t += STOP_DURATION;
    }
  }

  // Stop any remaining movement
  frames.push({ t, speedX: 0, speedY: 0, rotate: CarDirection.Stop });
  t += STOP_DURATION;

  // ── Final rotation to target endTheta (e.g. PI/2 for initial heading) ──
  if (endTheta !== undefined) {
    const finalAngle = normalizeAngle(endTheta - currentTheta);
    if (Math.abs(finalAngle) > 0.02) {
      const rotTime = Math.abs(finalAngle) / MAX_OMEGA;
      const rotMs = Math.max(50, Math.round(rotTime * 1000));
      const rotateDir = finalAngle > 0 ? CarDirection.LeftRotate : CarDirection.RightRotate;
      frames.push({ t, speedX: 0, speedY: 0, rotate: rotateDir });
      t += rotMs;
      frames.push({ t, speedX: 0, speedY: 0, rotate: CarDirection.Stop });
    }
  }

  return frames;
}

/**
 * Append a frame that rotates the car to a target theta.
 * Returns the final theta after rotation.
 */
export function appendRotateToTheta(
  frames: SimControlFrame[],
  currentTheta: number,
  targetTheta: number,
): number {
  const angleDiff = normalizeAngle(targetTheta - currentTheta);
  if (Math.abs(angleDiff) < 0.02) return currentTheta;

  const lastT = frames.length > 0 ? frames[frames.length - 1].t : 0;
  let t = lastT;
  const rotTime = Math.abs(angleDiff) / MAX_OMEGA;
  const rotMs = Math.max(50, Math.round(rotTime * 1000));

  const rotateDir = angleDiff > 0 ? CarDirection.LeftRotate : CarDirection.RightRotate;
  frames.push({ t, speedX: 0, speedY: 0, rotate: rotateDir });
  t += rotMs;
  frames.push({ t, speedX: 0, speedY: 0, rotate: CarDirection.Stop });

  return targetTheta;
}

/** Convert SimControlFrames to ScriptRecorder ScriptFrames (with encoded messages) */
export function framesToScript(frames: SimControlFrame[]): ScriptFrame[] {
  return frames.map(f => {
    const r = f.rotate;
    let message: string;
    if (r != null && r !== CarDirection.Stop && r !== CarDirection.Brake) {
      message = CarEncode.ButtonCarEncode(r);
    } else if (f.speedX !== 0 || f.speedY !== 0) {
      message = CarEncode.CtrlCarEncode(f.speedX, f.speedY);
    } else {
      message = CarEncode.ButtonCarEncode(CarDirection.Stop);
    }
    return { t: f.t, message, speedX: f.speedX, speedY: f.speedY, rotate: f.rotate };
  });
}
