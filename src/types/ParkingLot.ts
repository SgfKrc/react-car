export interface CarInfo {
  plate: string;
  model: string;
  billing: number;
  entryTime: string;
  /** 首次扫描到该车牌的时间 */
  firstSeen?: string;
  /** 最后一次扫描到该车牌的时间 */
  lastSeen?: string;
  /** 占用信息来源 */
  source?: 'manual' | 'recognition';
}

export interface ParkingSpot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  number: string;
  occupied: boolean;
  carInfo?: CarInfo;
  /** 从起点到此车位的路线脚本ID */
  scriptId?: string;
}

export interface Wall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExitMarker {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
}

export interface StartPoint {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface ParkingLotLayout {
  id: string;
  name: string;
  width: number;
  height: number;
  spots: ParkingSpot[];
  walls: Wall[];
  exits?: ExitMarker[];
  startPoint?: StartPoint;
  createdAt: string;
  updatedAt: string;
}

export const SPOT_DEFAULT_WIDTH = 2.5;
export const SPOT_DEFAULT_HEIGHT = 5.0;
export const WALL_DEFAULT_WIDTH = 0.4;
export const WALL_DEFAULT_HEIGHT = 0.4;
export const EXIT_DEFAULT_WIDTH = 1.0;
export const EXIT_DEFAULT_HEIGHT = 1.0;
export const START_DEFAULT_SIZE = 1.0;
