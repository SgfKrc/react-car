/**
 * 找车行驶：按车位序号前进（1号=60cm，2号=120cm…），停 5 秒后原路返回。
 * 线速度按摇杆满量程约 0.5 m/s 估算。
 */
import { carApi } from '../tcp/CarApi';
import { CarEncode } from '../protocol/CarEncode';
import { tcpClient } from '../tcp/TCPClientManager';

/** 每个车位序号对应的前进距离（米） */
export const SPOT_STEP_M = 0.6;
/** 前进/后退指令速度（-100~100） */
const DRIVE_SPEED = 100;
/** 满速前进时的线速度估算（m/s） */
const ASSUMED_V_MPS = 0.5;
/** 到达后停留时长 */
export const DWELL_MS = 5000;

export function getSpotIndex(spotNumber: string): number | null {
  const digits = spotNumber.replace(/\D/g, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

export function distanceForSpotIndex(index: number): number {
  return index * SPOT_STEP_M;
}

export function moveDurationMs(distanceM: number): number {
  return Math.max(200, Math.round((distanceM / ASSUMED_V_MPS) * 1000));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => resolve(), ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function ensureConnected(): Promise<boolean> {
  if (tcpClient.isConnect()) return true;
  const result = await tcpClient.connect();
  return result.ok;
}

export type FindCarStatusPhase =
  | 'connecting'
  | 'going'
  | 'waiting'
  | 'returning'
  | 'done'
  | 'error'
  | 'aborted';

export interface FindCarOptions {
  onStatus?: (phase: FindCarStatusPhase, message: string) => void;
  signal?: AbortSignal;
}

/**
 * 执行找车：前进 → 停 5 秒 → 后退同距 → 停车。
 */
export async function runFindCarMission(
  spotIndex: number,
  options: FindCarOptions = {},
): Promise<boolean> {
  const { onStatus, signal } = options;
  const dist = distanceForSpotIndex(spotIndex);
  const moveMs = moveDurationMs(dist);

  const report = (phase: FindCarStatusPhase, message: string) => {
    onStatus?.(phase, message);
  };

  try {
    report('connecting', '正在连接小车...');
    const ok = await ensureConnected();
    if (!ok) {
      report('error', '无法连接小车，请确认桥接服务已启动');
      return false;
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    report('going', `正在前往 ${spotIndex} 号车位...`);
    carApi.send(CarEncode.CtrlCarEncode(0, DRIVE_SPEED));
    await sleep(moveMs, signal);
    carApi.send(CarEncode.CtrlCarEncode(0, 0));

    report('waiting', '已到达，停留 5 秒...');
    await sleep(DWELL_MS, signal);

    report('returning', '正在返回起点...');
    carApi.send(CarEncode.CtrlCarEncode(0, -DRIVE_SPEED));
    await sleep(moveMs, signal);
    carApi.send(CarEncode.CtrlCarEncode(0, 0));

    report('done', '找车完成，已返回原位');
    return true;
  } catch (err) {
    carApi.send(CarEncode.CtrlCarEncode(0, 0));
    if (err instanceof DOMException && err.name === 'AbortError') {
      report('aborted', '已取消找车');
      return false;
    }
    report('error', '找车过程出错');
    return false;
  }
}
