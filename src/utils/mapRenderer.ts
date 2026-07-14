export interface MapMeta {
  resolution: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

export interface OccupancyGridData {
  meta: MapMeta;
  data: number[];
}

export interface TrajectoryPoint {
  timestamp: number;
  x: number;
  y: number;
  theta: number;
}

export interface ViewTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function parseOccupancyGrid(msg: Record<string, unknown>): OccupancyGridData | null {
  const info = msg.info as Record<string, unknown> | undefined;
  const data = msg.data as number[] | undefined;
  if (!info || !data?.length) return null;

  const origin = info.origin as Record<string, unknown> | undefined;
  const position = origin?.position as Record<string, number> | undefined;

  return {
    meta: {
      resolution: Number(info.resolution) || 0.05,
      width: Number(info.width) || 0,
      height: Number(info.height) || 0,
      originX: position?.x ?? 0,
      originY: position?.y ?? 0,
    },
    data,
  };
}

export function occupancyToImageData(grid: OccupancyGridData): ImageData | null {
  const { meta, data } = grid;
  if (!meta.width || !meta.height) return null;

  const image = new ImageData(meta.width, meta.height);
  for (let i = 0; i < data.length && i < image.data.length / 4; i++) {
    const value = data[i];
    let r: number;
    let g: number;
    let b: number;
    if (value < 0) {
      r = g = b = 180;
    } else if (value === 0) {
      r = g = b = 255;
    } else {
      const intensity = Math.max(0, 255 - Math.min(100, value) * 2.55);
      r = g = b = intensity;
    }
    const px = i * 4;
    image.data[px] = r;
    image.data[px + 1] = g;
    image.data[px + 2] = b;
    image.data[px + 3] = 255;
  }
  return image;
}

export function worldToCanvas(
  x: number,
  y: number,
  meta: MapMeta | null,
  transform: ViewTransform,
  canvasHeight: number,
): { cx: number; cy: number } {
  if (meta) {
    const px = (x - meta.originX) / meta.resolution;
    const py = (y - meta.originY) / meta.resolution;
    return {
      cx: px * transform.scale + transform.offsetX,
      cy: canvasHeight - (py * transform.scale + transform.offsetY),
    };
  }
  return {
    cx: x * transform.scale + transform.offsetX,
    cy: canvasHeight - (y * transform.scale + transform.offsetY),
  };
}

export function computeViewTransform(
  canvasW: number,
  canvasH: number,
  meta: MapMeta | null,
  trajectory: TrajectoryPoint[],
  pose?: { x: number; y: number } | null,
): ViewTransform {
  const padding = 40;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  if (meta?.width && meta?.height) {
    minX = meta.originX;
    minY = meta.originY;
    maxX = meta.originX + meta.width * meta.resolution;
    maxY = meta.originY + meta.height * meta.resolution;
  }

  for (const p of trajectory) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  if (pose) {
    minX = Math.min(minX, pose.x);
    minY = Math.min(minY, pose.y);
    maxX = Math.max(maxX, pose.x);
    maxY = Math.max(maxY, pose.y);
  }

  if (!Number.isFinite(minX)) {
    return { scale: 50, offsetX: canvasW / 2, offsetY: canvasH / 2 };
  }

  const rangeX = Math.max(maxX - minX, 1);
  const rangeY = Math.max(maxY - minY, 1);
  const scaleX = (canvasW - padding * 2) / rangeX;
  const scaleY = (canvasH - padding * 2) / rangeY;
  const scale = Math.min(scaleX, scaleY, 200);

  return {
    scale,
    offsetX: padding - minX * scale,
    offsetY: padding - minY * scale,
  };
}
