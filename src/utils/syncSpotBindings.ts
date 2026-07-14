import type { ParkingLotLayout, ParkingSpot } from '../types/ParkingLot';
import type { StableSpotRecord } from '../hooks/usePlateRecognition';

const STORAGE_KEY = 'parking-lot-layouts';
const ACTIVE_ID_KEY = 'parking-lot-active';
export const PARKING_LOT_CHANGED_EVENT = 'parking-lot-layouts-changed';

export function notifyParkingLotChanged() {
  window.dispatchEvent(new Event(PARKING_LOT_CHANGED_EVENT));
}

/** 车位编号与 ArUco ID 匹配：A01/01/1 ↔ 1 */
export function spotNumberMatchesAruco(spotNumber: string, arucoId: number): boolean {
  const digits = spotNumber.replace(/\D/g, '');
  if (!digits) return false;
  return Number.parseInt(digits, 10) === arucoId;
}

function findSpotForAruco(spots: ParkingSpot[], arucoId: number): ParkingSpot | undefined {
  return spots.find((s) => spotNumberMatchesAruco(s.number, arucoId));
}

function loadLayouts(): ParkingLotLayout[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as ParkingLotLayout[];
  } catch {
    return [];
  }
}

/**
 * 将稳定的车牌↔车位绑定写入管理员当前地图（localStorage）。
 * 管理端与用户端共用同一份数据。
 */
export function applySpotBindingsToActiveLot(bindings: StableSpotRecord[]): boolean {
  if (!bindings.length) return false;

  const activeId = localStorage.getItem(ACTIVE_ID_KEY);
  if (!activeId) return false;

  const layouts = loadLayouts();
  const idx = layouts.findIndex((l) => l.id === activeId);
  if (idx < 0) return false;

  const layout = layouts[idx];
  let changed = false;

  const spots = layout.spots.map((spot) => {
    const binding = bindings.find((b) => spotNumberMatchesAruco(spot.number, b.aruco_id));
    if (!binding) return spot;

    const plate = binding.plate_no.replace('#', '').trim();
    if (!plate) return spot;

    const firstSeen =
      binding.plate_first_seen || binding.first_seen || new Date().toLocaleString('zh-CN');
    const lastSeen =
      binding.plate_last_seen || binding.last_seen || firstSeen;

    const prev = spot.carInfo;
    const same =
      spot.occupied &&
      prev?.plate === plate &&
      prev?.firstSeen === firstSeen &&
      prev?.lastSeen === lastSeen;

    if (same) return spot;

    changed = true;
    return {
      ...spot,
      occupied: true,
      carInfo: {
        plate,
        model: prev?.model ?? binding.plate_color ?? '',
        billing: prev?.billing ?? 0,
        entryTime: firstSeen,
        firstSeen,
        lastSeen,
        source: 'recognition' as const,
      },
    };
  });

  // 校验：是否每个绑定都找到了车位（便于调试）
  for (const b of bindings) {
    if (!findSpotForAruco(layout.spots, b.aruco_id)) {
      console.warn(`[syncSpotBindings] 当前地图无匹配车位 ArUco #${b.aruco_id}（请使用 A01–A04 等编号）`);
    }
  }

  if (!changed) return false;

  layouts[idx] = {
    ...layout,
    spots,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts));
  notifyParkingLotChanged();
  return true;
}
