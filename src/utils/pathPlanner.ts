/**
 * Path planner for parking lot: builds an occupancy grid with 10cm
 * obstacle clearance and runs A* to find collision-free routes.
 * All coordinates are in LOT space (top-left origin, x→right, y→down in meters).
 */
export interface PathPoint {
  x: number;
  y: number;
}

const CELL = 0.05;   // 5 cm per cell → 2 cells = 10 cm clearance
const MARGIN = 0.10; // 10 cm

interface GridData {
  grid: boolean[][];  // true = blocked
  rows: number;
  cols: number;
  lotW: number;
  lotH: number;
}

/** Build occupancy grid from parking lot walls & spots */
export function buildGrid(
  lotW: number, lotH: number,
  walls: Array<{x:number;y:number;width:number;height:number}>,
  spots: Array<{x:number;y:number;width:number;height:number}>,
): GridData {
  const cols = Math.ceil(lotW / CELL);
  const rows = Math.ceil(lotH / CELL);
  const grid: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));

  const block = (l: number, t: number, r: number, b: number) => {
    const c1 = Math.max(0, Math.floor(l / CELL));
    const r1 = Math.max(0, Math.floor(t / CELL));
    const c2 = Math.min(cols - 1, Math.ceil(r / CELL));
    const r2 = Math.min(rows - 1, Math.ceil(b / CELL));
    for (let row = r1; row <= r2; row++)
      for (let col = c1; col <= c2; col++)
        grid[row][col] = true;
  };

  // Mark lot boundary itself as blocked (car can't leave the lot)
  block(-MARGIN, -MARGIN, 0, lotH + MARGIN);
  block(lotW, -MARGIN, lotW + MARGIN, lotH + MARGIN);
  block(-MARGIN, -MARGIN, lotW + MARGIN, 0);
  block(-MARGIN, lotH, lotW + MARGIN, lotH + MARGIN);

  for (const w of walls) {
    block(w.x - w.width / 2 - MARGIN, w.y - w.height / 2 - MARGIN,
          w.x + w.width / 2 + MARGIN, w.y + w.height / 2 + MARGIN);
  }
  for (const s of spots) {
    block(s.x - s.width / 2 - MARGIN, s.y - s.height / 2 - MARGIN,
          s.x + s.width / 2 + MARGIN, s.y + s.height / 2 + MARGIN);
  }

  return { grid, rows, cols, lotW, lotH };
}

/** Returns true if the point (in lot coords) is inside a blocked cell */
export function isBlocked(g: GridData, lx: number, ly: number): boolean {
  const c = Math.round(lx / CELL);
  const r = Math.round(ly / CELL);
  if (c < 0 || c >= g.cols || r < 0 || r >= g.rows) return true;
  return g.grid[r][c];
}

/** A* search from start to end (lot coords). Returns path as array of grid cells, or null. */
export function findPath(
  g: GridData,
  startLx: number, startLy: number,
  endLx: number, endLy: number,
): PathPoint[] | null {
  const sc = Math.round(startLx / CELL);
  const sr = Math.round(startLy / CELL);
  const ec = Math.round(endLx / CELL);
  const er = Math.round(endLy / CELL);

  if (sc < 0 || sc >= g.cols || sr < 0 || sr >= g.rows) return null;
  if (ec < 0 || ec >= g.cols || er < 0 || er >= g.rows) return null;
  if (g.grid[sr][sc] || g.grid[er][ec]) return null;

  // A* with binary heap
  const key = (r: number, c: number) => r * g.cols + c;
  const heuristic = (r: number, c: number) => Math.hypot(c - ec, r - er);

  const gScore: number[] = new Array(g.rows * g.cols).fill(Infinity);
  const cameFrom = new Map<number, { r: number; c: number }>();
  gScore[key(sr, sc)] = 0;

  const open = new MinHeap<{ r: number; c: number }>();
  open.push({ r: sr, c: sc }, heuristic(sr, sc));

  const dirs = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];

  while (open.size > 0) {
    const cur = open.pop()!;
    if (cur.r === er && cur.c === ec) {
      // Reconstruct path
      const path: PathPoint[] = [{ x: endLx, y: endLy }];
      let node: { r: number; c: number } | undefined = { r: er, c: ec };
      while (node) {
        const prev = cameFrom.get(key(node.r, node.c));
        if (!prev) break;
        if (prev.r === sr && prev.c === sc) break;
        path.unshift({ x: prev.c * CELL + CELL / 2, y: prev.r * CELL + CELL / 2 });
        node = prev;
      }
      path.unshift({ x: startLx, y: startLy });
      return path;
    }

    for (const [dr, dc] of dirs) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (nr < 0 || nr >= g.rows || nc < 0 || nc >= g.cols) continue;
      if (g.grid[nr][nc]) continue;
      const cost = (dr !== 0 && dc !== 0) ? 1.414 : 1;
      const tent = gScore[key(cur.r, cur.c)] + cost;
      if (tent < gScore[key(nr, nc)]) {
        gScore[key(nr, nc)] = tent;
        cameFrom.set(key(nr, nc), { r: cur.r, c: cur.c });
        open.push({ r: nr, c: nc }, tent + heuristic(nr, nc));
      }
    }
  }

  return null; // no path
}

/** Simplify path: remove colinear intermediate points */
export function simplifyPath(path: PathPoint[]): PathPoint[] {
  if (path.length <= 2) return path;
  const result: PathPoint[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const prev = result[result.length - 1];
    const next = path[i + 1];
    // Check if (prev → path[i] → next) is nearly colinear
    const cross = Math.abs(
      (path[i].x - prev.x) * (next.y - prev.y) -
      (path[i].y - prev.y) * (next.x - prev.x),
    );
    const dist = Math.hypot(next.x - prev.x, next.y - prev.y);
    if (dist < 0.001 || cross / dist > 0.05) {
      // Not colinear, keep this point
      result.push(path[i]);
    }
  }
  result.push(path[path.length - 1]);
  return result;
}

/** Check line-of-sight between two points (whether a straight line is collision-free) */
export function hasLineOfSight(g: GridData, from: PathPoint, to: PathPoint): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.ceil(dist / (CELL * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const lx = from.x + (to.x - from.x) * t;
    const ly = from.y + (to.y - from.y) * t;
    if (isBlocked(g, lx, ly)) return false;
  }
  return true;
}

/** Further simplify by checking line-of-sight between non-adjacent points */
export function shortcutPath(g: GridData, path: PathPoint[]): PathPoint[] {
  if (path.length <= 2) return path;
  const result: PathPoint[] = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let furthest = i + 1;
    for (let j = i + 2; j < path.length; j++) {
      if (hasLineOfSight(g, path[i], path[j])) {
        furthest = j;
      } else {
        break;
      }
    }
    result.push(path[furthest]);
    i = furthest;
  }
  return result;
}

// ── Minimal binary heap ──
class MinHeap<T> {
  private data: T[] = [];
  private costs: number[] = [];

  get size() { return this.data.length; }

  push(item: T, cost: number) {
    this.data.push(item);
    this.costs.push(cost);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    this.costs[0] = this.costs.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(i: number) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.costs[i] >= this.costs[p]) break;
      [this.data[i], this.data[p]] = [this.data[p], this.data[i]];
      [this.costs[i], this.costs[p]] = [this.costs[p], this.costs[i]];
      i = p;
    }
  }

  private sinkDown(i: number) {
    const n = this.data.length;
    while (true) {
      let smallest = i;
      const l = i * 2 + 1;
      const r = i * 2 + 2;
      if (l < n && this.costs[l] < this.costs[smallest]) smallest = l;
      if (r < n && this.costs[r] < this.costs[smallest]) smallest = r;
      if (smallest === i) break;
      [this.data[i], this.data[smallest]] = [this.data[smallest], this.data[i]];
      [this.costs[i], this.costs[smallest]] = [this.costs[smallest], this.costs[i]];
      i = smallest;
    }
  }
}
