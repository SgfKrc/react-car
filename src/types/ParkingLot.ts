export interface CarInfo {
  plate: string;
  model: string;
  billing: number;
  entryTime: string;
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
}

export interface Wall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ParkingLotLayout {
  id: string;
  name: string;
  width: number;
  height: number;
  spots: ParkingSpot[];
  walls: Wall[];
  createdAt: string;
  updatedAt: string;
}

export const SPOT_DEFAULT_WIDTH = 2.5;
export const SPOT_DEFAULT_HEIGHT = 5.0;
export const WALL_DEFAULT_WIDTH = 0.4;
export const WALL_DEFAULT_HEIGHT = 0.4;
