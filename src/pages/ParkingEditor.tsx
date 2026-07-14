import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ParkingSpot,
  Wall,
  ExitMarker,
  StartPoint,
  ParkingLotLayout,
  SPOT_DEFAULT_WIDTH,
  SPOT_DEFAULT_HEIGHT,
  WALL_DEFAULT_WIDTH,
  WALL_DEFAULT_HEIGHT,
  EXIT_DEFAULT_WIDTH,
  EXIT_DEFAULT_HEIGHT,
  START_DEFAULT_SIZE,
} from '../types/ParkingLot';
import { useParkingLotStore, genId } from '../hooks/useParkingLotStore';
import './ParkingEditor.css';

const PADDING = 44;

/** Find any item (spot/wall/exit/start) by ID */
function findItem(id: string, spots: ParkingSpot[], walls: Wall[], exits: ExitMarker[], startPt: StartPoint | null):
  { x: number; y: number; width: number; height: number } | null {
  const s = spots.find(s => s.id === id); if (s) return s;
  const w = walls.find(w => w.id === id); if (w) return w;
  const e = exits.find(e => e.id === id); if (e) return e;
  if (startPt?.id === id) return { x: startPt.x, y: startPt.y, width: startPt.width ?? 1, height: startPt.height ?? 1 };
  return null;
}

interface DragState {
  itemId: string;
  startItemX: number;
  startItemY: number;
  startMouseMx: number;
  startMouseMy: number;
}

interface DistLine {
  x1: number; y1: number; x2: number; y2: number;
  dist: number;
  isBoundary: boolean;
}

type Tool = 'select' | 'spot' | 'wall' | 'exit' | 'start';

function rectsOverlap(
  ax: number, ay: number, aw: number, ah: number,
  bx: number, by: number, bw: number, bh: number,
) {
  const al = ax - aw / 2, ar = ax + aw / 2, at = ay - ah / 2, ab = ay + ah / 2;
  const bl = bx - bw / 2, br = bx + bw / 2, bt = by - bh / 2, bb = by + bh / 2;
  return al < br && ar > bl && at < bb && ab > bt;
}

export function ParkingEditor() {
  const navigate = useNavigate();
  const { layouts, saveLayout } = useParkingLotStore();

  const [lotW, setLotW] = useState(20);
  const [lotH, setLotH] = useState(15);
  const [lotWInput, setLotWInput] = useState('20');
  const [lotHInput, setLotHInput] = useState('15');

  const [spots, setSpots] = useState<ParkingSpot[]>([]);
  const [walls, setWalls] = useState<Wall[]>([]);
  const [exits, setExits] = useState<ExitMarker[]>([]);
  const [startPt, setStartPt] = useState<StartPoint | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [spotSW, setSpotSW] = useState(String(SPOT_DEFAULT_WIDTH));
  const [spotSH, setSpotSH] = useState(String(SPOT_DEFAULT_HEIGHT));
  const [wallSW, setWallSW] = useState(String(WALL_DEFAULT_WIDTH));
  const [wallSH, setWallSH] = useState(String(WALL_DEFAULT_HEIGHT));
  const [exitSW, setExitSW] = useState(String(EXIT_DEFAULT_WIDTH));
  const [exitSH, setExitSH] = useState(String(EXIT_DEFAULT_HEIGHT));
  const [startSize, setStartSize] = useState(String(START_DEFAULT_SIZE));

  const [gridSize, setGridSize] = useState('1');  // grid line spacing (m)
  const gridSizeNum = Math.max(0.1, Math.min(10, Number(gridSize) || 1));

  const [layoutName, setLayoutName] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(20);
  const [canvasPx, setCanvasPx] = useState({ w: 800, h: 600 });

  const dragRef = useRef<DragState | null>(null);
  const [distLines, setDistLines] = useState<DistLine[]>([]);

  const [previewPos, setPreviewPos] = useState<{ mx: number; my: number } | null>(null);
  const [previewOverlap, setPreviewOverlap] = useState(false);

  const [heldItemId, setHeldItemId] = useState<string | null>(null);
  const [heldOverlap, setHeldOverlap] = useState(false);
  const heldOrigRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  /* ── Recalc scale on resize / lot change (no upper cap, fills container) ── */
  useEffect(() => {
    const calc = () => {
      const el = containerRef.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      const s = Math.min((cw - PADDING * 2) / lotW, (ch - PADDING * 2) / lotH);
      setScale(Math.max(s, 6));
      setCanvasPx({ w: cw, h: ch });
    };
    calc();
    const ro = new ResizeObserver(calc);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [lotW, lotH, gridSizeNum]);

  const m2s = useCallback(
    (mx: number, my: number) => ({ sx: PADDING + mx * scale, sy: PADDING + my * scale }),
    [scale],
  );
  const s2m = useCallback(
    (sx: number, sy: number) => ({ mx: (sx - PADDING) / scale, my: (sy - PADDING) / scale }),
    [scale],
  );

  /** Check if a proposed item overlaps any existing item (spots + walls) */
  const checkOverlap = useCallback(
    (x: number, y: number, w: number, h: number, excludeId?: string): boolean => {
      for (const s of spots) {
        if (s.id === excludeId) continue;
        if (rectsOverlap(x, y, w, h, s.x, s.y, s.width, s.height)) return true;
      }
      for (const w2 of walls) {
        if (w2.id === excludeId) continue;
        if (rectsOverlap(x, y, w, h, w2.x, w2.y, w2.width, w2.height)) return true;
      }
      return false;
    },
    [spots, walls],
  );

  /** Snap to nearest edges (used only on final placement, not during drag) */
  const snapPosition = useCallback(
    (mx: number, my: number, w: number, h: number, excludeId?: string): { mx: number; my: number } => {
      const hw = w / 2, hh = h / 2;
      const left = mx - hw, right = mx + hw, top = my - hh, bottom = my + hh;
      const thresh = Math.max(0.1, lotW / 50);

      const itemEdges: Array<{ l: number; r: number; t: number; b: number }> = [];
      for (const s of spots) {
        if (s.id === excludeId) itemEdges.push({ l: s.x - s.width / 2, r: s.x + s.width / 2, t: s.y - s.height / 2, b: s.y + s.height / 2 });
      }
      for (const w2 of walls) {
        if (w2.id === excludeId) itemEdges.push({ l: w2.x - w2.width / 2, r: w2.x + w2.width / 2, t: w2.y - w2.height / 2, b: w2.y + w2.height / 2 });
      }
      const lotEdges = [
        { l: 0, r: 0, t: 0, b: lotH },
        { l: lotW, r: lotW, t: 0, b: lotH },
        { l: 0, r: lotW, t: 0, b: 0 },
        { l: 0, r: lotW, t: lotH, b: lotH },
      ];

      let snappedX = mx, snappedY = my;
      let minDistX = thresh, minDistY = thresh;

      for (const e of [...itemEdges, ...lotEdges]) {
        const dL = Math.abs(left - e.r); if (dL <= minDistX) { snappedX = e.r + hw; minDistX = dL; }
        const dR = Math.abs(right - e.l); if (dR <= minDistX) { snappedX = e.l - hw; minDistX = dR; }
        const dT = Math.abs(top - e.b); if (dT <= minDistY) { snappedY = e.b + hh; minDistY = dT; }
        const dB = Math.abs(bottom - e.t); if (dB <= minDistY) { snappedY = e.t - hh; minDistY = dB; }
      }
      // Same-direction edge alignment (items only, not lot boundary)
      for (const e of itemEdges) {
        const dLL = Math.abs(left - e.l); if (dLL <= minDistX) { snappedX = e.l + hw; minDistX = dLL; }
        const dRR = Math.abs(right - e.r); if (dRR <= minDistX) { snappedX = e.r - hw; minDistX = dRR; }
        const dTT = Math.abs(top - e.t); if (dTT <= minDistY) { snappedY = e.t + hh; minDistY = dTT; }
        const dBB = Math.abs(bottom - e.b); if (dBB <= minDistY) { snappedY = e.b - hh; minDistY = dBB; }
        // Center alignment
        const eCx = (e.l + e.r) / 2; if (Math.abs(mx - eCx) <= minDistX) { snappedX = eCx; minDistX = Math.abs(mx - eCx); }
        const eCy = (e.t + e.b) / 2; if (Math.abs(my - eCy) <= minDistY) { snappedY = eCy; minDistY = Math.abs(my - eCy); }
      }
      return { mx: snappedX, my: snappedY };
    },
    [spots, walls, lotW, lotH],
  );

  /** Compute distance lines from item edges to nearest obstacle in 4 directions */
  const computeDistLines = useCallback(
    (mx: number, my: number, w: number, h: number): DistLine[] => {
      const left = mx - w / 2, right = mx + w / 2, top = my - h / 2, bottom = my + h / 2;
      const midX = (left + right) / 2, midY = (top + bottom) / 2;

      const others: Array<{ l: number; r: number; t: number; b: number }> = [];
      for (const s of spots) others.push({ l: s.x - s.width / 2, r: s.x + s.width / 2, t: s.y - s.height / 2, b: s.y + s.height / 2 });
      for (const w2 of walls) others.push({ l: w2.x - w2.width / 2, r: w2.x + w2.width / 2, t: w2.y - w2.height / 2, b: w2.y + w2.height / 2 });

      const res: DistLine[] = [];

      const rayDist = (
        start: number, dir: number, boundary: number,
        getLimits: (o: { l: number; r: number; t: number; b: number }) => [number, number],
        hitTest: (o: { l: number; r: number; t: number; b: number }) => boolean,
      ): { dist: number; isBoundary: boolean } => {
        let nearest = Math.abs(boundary - start);
        let isBoundary = true;
        for (const o of others) {
          if (!hitTest(o)) continue;
          const [lo, hi] = getLimits(o);
          const d = dir > 0 ? lo - start : start - hi;
          if (d > -0.001 && d < nearest) { nearest = Math.max(0, d); isBoundary = false; }
        }
        return { dist: nearest, isBoundary };
      };

      const leftHit = rayDist(left, -1, 0, (o) => [o.l, o.r], (o) => midY >= o.t && midY <= o.b);
      if (leftHit.dist >= 0) res.push({ x1: left, y1: midY, x2: left - leftHit.dist, y2: midY, dist: leftHit.dist, isBoundary: leftHit.isBoundary });

      const rightHit = rayDist(right, 1, lotW, (o) => [o.l, o.r], (o) => midY >= o.t && midY <= o.b);
      if (rightHit.dist >= 0) res.push({ x1: right, y1: midY, x2: right + rightHit.dist, y2: midY, dist: rightHit.dist, isBoundary: rightHit.isBoundary });

      const topHit = rayDist(top, -1, 0, (o) => [o.t, o.b], (o) => midX >= o.l && midX <= o.r);
      if (topHit.dist >= 0) res.push({ x1: midX, y1: top, x2: midX, y2: top - topHit.dist, dist: topHit.dist, isBoundary: topHit.isBoundary });

      const bottomHit = rayDist(bottom, 1, lotH, (o) => [o.t, o.b], (o) => midX >= o.l && midX <= o.r);
      if (bottomHit.dist >= 0) res.push({ x1: midX, y1: bottom, x2: midX, y2: bottom + bottomHit.dist, dist: bottomHit.dist, isBoundary: bottomHit.isBoundary });

      return res.map(d => ({
        x1: PADDING + d.x1 * scale, y1: PADDING + d.y1 * scale,
        x2: PADDING + d.x2 * scale, y2: PADDING + d.y2 * scale,
        dist: d.dist, isBoundary: d.isBoundary,
      }));
    },
    [spots, walls, lotW, lotH, scale],
  );

  /* ── Drawing ── */
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvasPx.w, H = canvasPx.h;
    cvs.width = W * dpr;
    cvs.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const L = PADDING, T = PADDING;
    const R = PADDING + lotW * scale, B2 = PADDING + lotH * scale;

    ctx.fillStyle = '#e8e0d8';
    ctx.fillRect(L, T, R - L, B2 - T);

    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#999';
    ctx.font = '10px sans-serif';
    // Grid lines with custom spacing (integer steps, final boundary auto-added)
    const gs = gridSizeNum;
    const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.001 ? Math.round(v) + 'm' : v.toFixed(1) + 'm');
    const maxCols = Math.floor(lotW / gs);
    for (let i = 0; i <= maxCols; i++) {
      const m = i * gs;
      const x = PADDING + m * scale;
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, B2); ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillText(fmt(m), x, T - 6);
    }
    // Final boundary grid line at exact lotW
    const lastColX = PADDING + lotW * scale;
    ctx.beginPath(); ctx.moveTo(lastColX, T); ctx.lineTo(lastColX, B2); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillText(fmt(lotW), lastColX, T - 6);

    const maxRows = Math.floor(lotH / gs);
    for (let j = 0; j <= maxRows; j++) {
      const m = j * gs;
      const y = PADDING + m * scale;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(fmt(m), L - 6, y + 4);
    }
    const lastRowY = PADDING + lotH * scale;
    ctx.beginPath(); ctx.moveTo(L, lastRowY); ctx.lineTo(R, lastRowY); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(fmt(lotH), L - 6, lastRowY + 4);

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(L, T, R - L, B2 - T);

    for (const w of walls) {
      const { sx, sy } = m2s(w.x - w.width / 2, w.y - w.height / 2);
      const sw = w.width * scale, sh = w.height * scale;
      const sel = selectedId === w.id;
      ctx.fillStyle = sel ? '#6c757d' : '#495057';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = sel ? '#ff8c42' : '#212529';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.strokeRect(sx, sy, sw, sh);
    }

    for (const s of spots) {
      const { sx, sy } = m2s(s.x - s.width / 2, s.y - s.height / 2);
      const sw = s.width * scale, sh = s.height * scale;
      const sel = selectedId === s.id;
      ctx.clearRect(sx, sy, sw, sh);
      ctx.strokeStyle = sel ? '#ff8c42' : '#000';
      ctx.lineWidth = sel ? 5 : 4;
      ctx.strokeRect(sx, sy, sw, sh);
      const fsz = Math.max(10, Math.min(scale * 0.4, 14));
      ctx.fillStyle = '#333';
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.number, sx + sw / 2, sy + sh / 2);
    }

    // ── Exits (green, no collision)
    for (const e of exits) {
      const { sx, sy } = m2s(e.x - e.width / 2, e.y - e.height / 2);
      const sw = e.width * scale, sh = e.height * scale;
      const sel = selectedId === e.id;
      ctx.fillStyle = sel ? '#81c784' : '#a5d6a7';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = sel ? '#ff8c42' : '#2e7d32';
      ctx.lineWidth = sel ? 2 : 1.5;
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.fillStyle = '#2e7d32';
      ctx.font = `bold ${Math.max(10, Math.min(scale * 0.4, 14))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(e.name || '出口', sx + sw / 2, sy + sh / 2);
    }

    // ── Start point (blue diamond with size)
    if (startPt) {
      const sz = Math.max(0.5, startPt.width ?? START_DEFAULT_SIZE);
      const half = sz / 2;
      const { sx: bx, sy: by } = m2s(startPt.x - half, startPt.y - half);
      const bw = sz * scale, bh = sz * scale;
      const sel = selectedId === startPt.id;
      // Translucent area
      ctx.fillStyle = sel ? 'rgba(66,165,245,0.12)' : 'rgba(25,118,210,0.08)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = sel ? '#ff8c42' : 'rgba(25,118,210,0.25)';
      ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.strokeRect(bx, by, bw, bh); ctx.setLineDash([]);
      // Diamond marker at center
      const { sx, sy } = m2s(startPt.x, startPt.y);
      const r = Math.max(6, Math.min(scale * sz * 0.25, 18));
      ctx.fillStyle = sel ? '#42a5f5' : '#1976d2';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = sel ? '#ff8c42' : '#fff';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(8, scale * 0.2)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('S', sx, sy);
    }

    // Preview (spot/wall tool cursor follows)
    if (previewPos && (tool === 'spot' || tool === 'wall')) {
      const pw = tool === 'spot' ? (Number(spotSW) || SPOT_DEFAULT_WIDTH) : (Number(wallSW) || WALL_DEFAULT_WIDTH);
      const ph = tool === 'spot' ? (Number(spotSH) || SPOT_DEFAULT_HEIGHT) : (Number(wallSH) || WALL_DEFAULT_HEIGHT);
      const { sx, sy } = m2s(previewPos.mx - pw / 2, previewPos.my - ph / 2);
      const sw = pw * scale, sh = ph * scale;
      ctx.globalAlpha = 0.6;
      if (tool === 'spot') {
        ctx.fillStyle = previewOverlap ? '#ffcdd2' : '#e3f2fd';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = previewOverlap ? '#c62828' : '#1565c0';
        ctx.lineWidth = previewOverlap ? 2 : 1.5;
        ctx.setLineDash([4, 4]); ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = previewOverlap ? '#ffcdd2' : 'rgba(73,80,87,0.5)';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = previewOverlap ? '#c62828' : '#212529';
        ctx.lineWidth = previewOverlap ? 2 : 1.5;
        ctx.setLineDash([4, 4]); ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]);
      }
      ctx.globalAlpha = 1;
    } else if (previewPos && tool === 'exit') {
      const { sx, sy } = m2s(previewPos.mx - EXIT_DEFAULT_WIDTH / 2, previewPos.my - EXIT_DEFAULT_HEIGHT / 2);
      const sw = EXIT_DEFAULT_WIDTH * scale, sh = EXIT_DEFAULT_HEIGHT * scale;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#a5d6a7';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = '#2e7d32';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]); ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    } else if (previewPos && tool === 'start') {
      const { sx, sy } = m2s(previewPos.mx, previewPos.my);
      const r = Math.max(8, scale * 0.3);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#1976d2';
      ctx.beginPath(); ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r, sy); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r, sy); ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Held-item overlap warning
    if (heldOverlap && heldItemId) {
      const held = spots.find(s => s.id === heldItemId) ?? walls.find(w => w.id === heldItemId) ?? exits.find(e => e.id === heldItemId) ?? null;
      if (held) {
        const { sx, sy } = m2s(held.x - held.width / 2, held.y - held.height / 2);
        const sw = held.width * scale, sh = held.height * scale;
        ctx.strokeStyle = '#c62828';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]); ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]);
        ctx.fillStyle = '#c62828';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('⚠ 重叠！不可放置', sx + sw / 2, sy + sh + 4);
      }
    }

    // Distance lines
    if (distLines.length > 0) {
      for (const d of distLines) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = d.isBoundary ? 'rgba(200,0,0,0.35)' : '#e65100';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
        ctx.setLineDash([]);
        const mx = (d.x1 + d.x2) / 2;
        const my = (d.y1 + d.y2) / 2 - 7;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(mx - 28, my - 7, 56, 16);
        ctx.fillStyle = d.isBoundary ? '#888' : '#e65100';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${d.dist.toFixed(2)}m`, mx, my + 1);
      }
    }
  }, [spots, walls, exits, startPt, selectedId, scale, canvasPx, lotW, lotH, distLines, m2s, previewPos, previewOverlap, tool, spotSW, spotSH, wallSW, wallSH, heldOverlap, heldItemId]);

  /* ── Hit test ── */
  const hitTest = useCallback(
    (sx: number, sy: number) => {
      const pt = s2m(sx, sy);
      // Check start point first (small diamond)
      if (startPt && Math.abs(pt.mx - startPt.x) <= 0.4 && Math.abs(pt.my - startPt.y) <= 0.4)
        return { type: 'start' as const, id: startPt.id };
      for (let i = exits.length - 1; i >= 0; i--) {
        const e = exits[i];
        if (pt.mx >= e.x - e.width / 2 && pt.mx <= e.x + e.width / 2 && pt.my >= e.y - e.height / 2 && pt.my <= e.y + e.height / 2)
          return { type: 'exit' as const, id: e.id };
      }
      for (let i = walls.length - 1; i >= 0; i--) {
        const w = walls[i];
        if (pt.mx >= w.x - w.width / 2 && pt.mx <= w.x + w.width / 2 && pt.my >= w.y - w.height / 2 && pt.my <= w.y + w.height / 2)
          return { type: 'wall' as const, id: w.id };
      }
      for (let i = spots.length - 1; i >= 0; i--) {
        const s = spots[i];
        if (pt.mx >= s.x - s.width / 2 && pt.mx <= s.x + s.width / 2 && pt.my >= s.y - s.height / 2 && pt.my <= s.y + s.height / 2)
          return { type: 'spot' as const, id: s.id };
      }
      return null;
    },
    [spots, walls, exits, startPt, s2m],
  );

  /* ── Mouse down ── */
  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const pt = s2m(sx, sy);

      if (tool === 'select') {
        const hit = hitTest(sx, sy);
        if (hit) {
          const item = hit.type === 'spot' ? spots.find(s => s.id === hit.id)
            : hit.type === 'wall' ? walls.find(w => w.id === hit.id)
            : hit.type === 'exit' ? exits.find(e => e.id === hit.id)
            : hit.type === 'start' ? startPt
            : null;
          if (!item) return;

          if (!heldItemId) {
            // First click → pick up
            setSelectedId(hit.id);
            setHeldItemId(hit.id);
            heldOrigRef.current = { x: item.x, y: item.y };
            dragRef.current = {
              itemId: hit.id,
              startItemX: item.x,
              startItemY: item.y,
              startMouseMx: pt.mx,
              startMouseMy: pt.my,
            };
          } else if (heldItemId === hit.id) {
            // Second click → place
            if ('width' in item) {
              const snapped = snapPosition(item.x, item.y, (item as any).width, (item as any).height, item.id);
              const overlap = checkOverlap(snapped.mx, snapped.my, (item as any).width, (item as any).height, item.id);
              if (overlap) {
                // Revert
                setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : s));
                setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : w));
                setExits(p => p.map(e => e.id === heldItemId ? { ...e, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : e));
                if (startPt?.id === heldItemId) setStartPt({ ...startPt, x: heldOrigRef.current.x, y: heldOrigRef.current.y });
                setHeldItemId(null); setHeldOverlap(false); dragRef.current = null; setDistLines([]);
                return;
              }
            }
            // No collision — update position and place
            // (If there WAS overlap we already returned above)
            setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: item.x, y: item.y } : s));
            setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: item.x, y: item.y } : w));
            setExits(p => p.map(e => e.id === heldItemId ? { ...e, x: item.x, y: item.y } : e));
            if (startPt?.id === heldItemId) setStartPt({ ...startPt, x: item.x, y: item.y });
            setHeldItemId(null);
            setHeldOverlap(false);
            dragRef.current = null;
            setDistLines([]);
          } else {
            // Click on different item → revert old, pick up new
            const held = spots.find(s => s.id === heldItemId) ?? walls.find(w => w.id === heldItemId);
            if (held) {
              setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : s));
              setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : w));
            }
            setSelectedId(hit.id);
            setHeldItemId(hit.id);
            heldOrigRef.current = { x: item.x, y: item.y };
            dragRef.current = {
              itemId: hit.id,
              startItemX: item.x,
              startItemY: item.y,
              startMouseMx: pt.mx,
              startMouseMy: pt.my,
            };
          }
        } else {
          // Click on empty space → try to place held item
          if (heldItemId) {
            const held = spots.find(s => s.id === heldItemId) ?? walls.find(w => w.id === heldItemId);
            if (held) {
              const snapped = snapPosition(held.x, held.y, held.width, held.height, heldItemId);
              const overlap = checkOverlap(snapped.mx, snapped.my, held.width, held.height, heldItemId);
              if (!overlap) {
                setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: snapped.mx, y: snapped.my } : s));
                setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: snapped.mx, y: snapped.my } : w));
              } else {
                setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : s));
                setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : w));
              }
              setHeldItemId(null);
              setHeldOverlap(false);
              dragRef.current = null;
              setDistLines([]);
            }
          } else {
            setSelectedId(null);
          }
        }
      } else if (tool === 'spot' || tool === 'wall') {
        if (!previewPos) return;
        const pw = tool === 'spot' ? (Number(spotSW) || SPOT_DEFAULT_WIDTH) : (Number(wallSW) || WALL_DEFAULT_WIDTH);
        const ph = tool === 'spot' ? (Number(spotSH) || SPOT_DEFAULT_HEIGHT) : (Number(wallSH) || WALL_DEFAULT_HEIGHT);
        const snapped = snapPosition(previewPos.mx, previewPos.my, pw, ph);
        if (!checkOverlap(snapped.mx, snapped.my, pw, ph)) {
          if (tool === 'spot') {
            const num = `A${String(spots.length + 1).padStart(2, '0')}`;
            setSpots(p => [...p, { id: genId(), x: snapped.mx, y: snapped.my, width: pw, height: ph, number: num, occupied: false }]);
          } else {
            setWalls(p => [...p, { id: genId(), x: snapped.mx, y: snapped.my, width: pw, height: ph }]);
          }
        }
      } else if (tool === 'exit') {
        if (!previewPos) return;
        const nextN = exits.length + 1;
        const ew = Number(exitSW) || EXIT_DEFAULT_WIDTH;
        const eh = Number(exitSH) || EXIT_DEFAULT_HEIGHT;
        setExits(p => [...p, { id: genId(), x: previewPos.mx, y: previewPos.my, width: ew, height: eh, name: `出口${nextN}` }]);
        setSelectedId(null);
      } else if (tool === 'start') {
        if (!previewPos) return;
        const sz = Number(startSize) || START_DEFAULT_SIZE;
        if (!startPt) {
          setStartPt({ id: genId(), x: previewPos.mx, y: previewPos.my, width: sz, height: sz });
        }
        setSelectedId(startPt?.id ?? null);
      }
    },
    [tool, hitTest, s2m, spots, walls, spotSW, spotSH, wallSW, wallSH, exitSW, exitSH, startSize, previewPos, snapPosition, checkOverlap, heldItemId, exits, startPt],
  );

  /* ── Mouse move (NO SNAP during drag — only smooth follow + overlap prevention) ── */
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const pt = s2m(sx, sy);

      // ── Held-item: smooth follow, no snap ──
      if (heldItemId) {
        const drag = dragRef.current;
        if (!drag) return;
        const deltaX = pt.mx - drag.startMouseMx;
        const deltaY = pt.my - drag.startMouseMy;
        let newX = drag.startItemX + deltaX;
        let newY = drag.startItemY + deltaY;

        const item = findItem(heldItemId, spots, walls, exits, startPt);
        if (item) {
          const hw = item.width / 2, hh = item.height / 2;
          newX = Math.max(hw, Math.min(lotW - hw, newX));
          newY = Math.max(hh, Math.min(lotH - hh, newY));
        }

        // Per-axis overlap resolution: try full move, then X-only, then Y-only
        let finalX = newX, finalY = newY, overlap = false;
        if (item) {
          if (checkOverlap(newX, newY, item.width, item.height, heldItemId)) {
            if (!checkOverlap(newX, item.y, item.width, item.height, heldItemId)) {
              finalY = item.y; // X only
            } else if (!checkOverlap(item.x, newY, item.width, item.height, heldItemId)) {
              finalX = item.x; // Y only
            } else {
              finalX = item.x; finalY = item.y; overlap = true; // stuck
            }
          }
        }
        if (!overlap) {
          setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: finalX, y: finalY } : s));
          setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: finalX, y: finalY } : w));
          setExits(p => p.map(e => e.id === heldItemId ? { ...e, x: finalX, y: finalY } : e));
          if (startPt?.id === heldItemId) setStartPt({ ...startPt, x: finalX, y: finalY });
        }
        setHeldOverlap(overlap);

        if (item) {
          setDistLines(computeDistLines(finalX, finalY, item.width, item.height));
        }
        return;
      }

      // ── Legacy drag: smooth follow, no snap ──
      const drag = dragRef.current;
      if (drag) {
        const deltaX = pt.mx - drag.startMouseMx;
        const deltaY = pt.my - drag.startMouseMy;
        let newX = drag.startItemX + deltaX;
        let newY = drag.startItemY + deltaY;

        const item = spots.find(s => s.id === drag.itemId) ?? walls.find(w => w.id === drag.itemId);
        if (item) {
          const hw = item.width / 2, hh = item.height / 2;
          newX = Math.max(hw, Math.min(lotW - hw, newX));
          newY = Math.max(hh, Math.min(lotH - hh, newY));
        }

        // Per-axis overlap resolution
        let finalX = newX, finalY = newY, overlap = false;
        if (item) {
          if (checkOverlap(newX, newY, item.width, item.height, drag.itemId)) {
            if (!checkOverlap(newX, item.y, item.width, item.height, drag.itemId)) {
              finalY = item.y;
            } else if (!checkOverlap(item.x, newY, item.width, item.height, drag.itemId)) {
              finalX = item.x;
            } else {
              finalX = item.x; finalY = item.y; overlap = true;
            }
          }
        }
        if (!overlap && item) {
          setSpots(p => p.map(s => s.id === drag.itemId ? { ...s, x: finalX, y: finalY } : s));
          setWalls(p => p.map(w => w.id === drag.itemId ? { ...w, x: finalX, y: finalY } : w));
        }

        if (item) {
          setDistLines(computeDistLines(finalX, finalY, item.width, item.height));
        }
        return;
      }

      // ── Preview mode (spot/wall/exit/start tool) ──
      if (tool === 'spot' || tool === 'wall') {
        const pw = tool === 'spot' ? (Number(spotSW) || SPOT_DEFAULT_WIDTH) : (Number(wallSW) || WALL_DEFAULT_WIDTH);
        const ph = tool === 'spot' ? (Number(spotSH) || SPOT_DEFAULT_HEIGHT) : (Number(wallSH) || WALL_DEFAULT_HEIGHT);
        const clampedMx = Math.max(pw / 2, Math.min(lotW - pw / 2, pt.mx));
        const clampedMy = Math.max(ph / 2, Math.min(lotH - ph / 2, pt.my));
        setPreviewPos({ mx: clampedMx, my: clampedMy });
        setPreviewOverlap(checkOverlap(clampedMx, clampedMy, pw, ph));
        setDistLines(computeDistLines(clampedMx, clampedMy, pw, ph));
      } else if (tool === 'exit') {
        const ew = Number(exitSW) || EXIT_DEFAULT_WIDTH;
        const eh = Number(exitSH) || EXIT_DEFAULT_HEIGHT;
        const clampedMx = Math.max(ew / 2, Math.min(lotW - ew / 2, pt.mx));
        const clampedMy = Math.max(eh / 2, Math.min(lotH - eh / 2, pt.my));
        setPreviewPos({ mx: clampedMx, my: clampedMy });
        setPreviewOverlap(false);
        setDistLines(computeDistLines(clampedMx, clampedMy, ew, eh));
      } else if (tool === 'start') {
        const sz = Number(startSize) || START_DEFAULT_SIZE;
        const half = sz / 2;
        const clampedMx = Math.max(half, Math.min(lotW - half, pt.mx));
        const clampedMy = Math.max(half, Math.min(lotH - half, pt.my));
        setPreviewPos({ mx: clampedMx, my: clampedMy });
        setPreviewOverlap(false);
        setDistLines([]);
      } else if (!heldItemId) {
        // Select mode, nothing held — show dist lines for selected item
        if (selectedId) {
          const sel = spots.find(s => s.id === selectedId) ?? walls.find(w => w.id === selectedId);
          if (sel) setDistLines(computeDistLines(sel.x, sel.y, sel.width, sel.height));
        } else {
          setPreviewPos(null);
          setDistLines([]);
        }
      }
    },
    [s2m, spots, walls, tool, spotSW, spotSH, wallSW, wallSH, exitSW, exitSH, startSize, lotW, lotH, checkOverlap, computeDistLines, heldItemId, selectedId],
  );

  /* ── Mouse up / leave ── */
  const endDrag = useCallback(() => {
    if (!heldItemId) dragRef.current = null;
  }, [heldItemId]);

  const handleMouseLeave = useCallback(() => {
    dragRef.current = null;
    setPreviewPos(null);
    if (!heldItemId && !selectedId) setDistLines([]);
  }, [heldItemId, selectedId]);

  /* ── Delete ── */
  const handleDelete = useCallback(() => {
    if (!selectedId || heldItemId) return;
    setSpots(p => p.filter(s => s.id !== selectedId));
    setWalls(p => p.filter(w => w.id !== selectedId));
    setExits(p => p.filter(e => e.id !== selectedId));
    if (startPt?.id === selectedId) setStartPt(null);
    setSelectedId(null);
  }, [selectedId, heldItemId, startPt]);

  /* ── Edit spot number ── */
  const handleSpotNumberChange = useCallback((id: string, num: string) => {
    setSpots(p => p.map(s => s.id === id ? { ...s, number: num } : s));
  }, []);

  /* ── Edit exit name ── */
  const handleExitNameChange = useCallback((id: string, name: string) => {
    setExits(p => p.map(e => e.id === id ? { ...e, name } : e));
  }, []);

  /* ── Save ── */
  const handleSave = useCallback(() => {
    if (!layoutName.trim()) { setSaveMsg('请输入布局名称'); return; }
    const existing = layouts.find(l => l.name === layoutName.trim());
    const saved = saveLayout({ ...(existing ? { id: existing.id } : {}), name: layoutName.trim(), width: lotW, height: lotH, spots, walls, exits: exits.length > 0 ? exits : undefined, startPoint: startPt ?? undefined } as any);
    setSaveMsg(`✅ 已保存: ${saved.name}`);
    setTimeout(() => setSaveMsg(''), 2500);
  }, [layoutName, lotW, lotH, spots, walls, exits, startPt, saveLayout, layouts]);

  /* ── Load ── */
  const handleLoad = useCallback((layout: ParkingLotLayout) => {
    setLotW(layout.width); setLotH(layout.height);
    setLotWInput(String(layout.width)); setLotHInput(String(layout.height));
    setSpots(layout.spots); setWalls(layout.walls);
    setExits(layout.exits ?? []);
    setStartPt(layout.startPoint ?? null);
    setLayoutName(layout.name);
    setSelectedId(null); setHeldItemId(null); setHeldOverlap(false);
    setPreviewPos(null); dragRef.current = null; setDistLines([]);
  }, []);

  const applyLotSize = useCallback(() => {
    setLotW(Math.max(0.5, Math.min(200, Number(lotWInput) || 20)));
    setLotH(Math.max(0.5, Math.min(200, Number(lotHInput) || 15)));
  }, [lotWInput, lotHInput]);

  /* ── Keyboard ── */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (heldItemId) {
          setSpots(p => p.map(s => s.id === heldItemId ? { ...s, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : s));
          setWalls(p => p.map(w => w.id === heldItemId ? { ...w, x: heldOrigRef.current.x, y: heldOrigRef.current.y } : w));
        }
        setHeldItemId(null); setHeldOverlap(false);
        setTool('select'); setSelectedId(null);
        dragRef.current = null; setPreviewPos(null); setDistLines([]);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !heldItemId) handleDelete();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedId, handleDelete, heldItemId]);

  const selItem = selectedId
    ? spots.find(s => s.id === selectedId) ?? walls.find(w => w.id === selectedId) ?? exits.find(e => e.id === selectedId) ?? startPt?.id === selectedId ? startPt : null
    : null;

  return (
    <div className="ped-page">
      <header className="ped-header">
        <button className="btn btn-back" onClick={() => navigate('/index')}>← 返回</button>
        <h2>停车场编辑器</h2>
        {saveMsg && <span className="ped-save-msg">{saveMsg}</span>}
      </header>

      <div className="ped-body">
        <aside className="ped-sidebar">
          <section className="ped-section">
            <h3>停车场大小</h3>
            <div className="ped-row">
              <label>宽(m) <input value={lotWInput} onChange={e => setLotWInput(e.target.value)} className="ped-input-sm" /></label>
              <label>高(m) <input value={lotHInput} onChange={e => setLotHInput(e.target.value)} className="ped-input-sm" /></label>
              <button className="btn btn-sm" onClick={applyLotSize}>应用</button>
            </div>
            <p className="ped-note">设置后点击"应用"更新地图大小</p>
          </section>

          <section className="ped-section">
            <h3>网格</h3>
            <div className="ped-row">
              <label>间距(m) <input value={gridSize} onChange={e => setGridSize(e.target.value)} className="ped-input-sm" /></label>
              <span className="ped-note" style={{ fontSize: 11 }}>{gridSizeNum}m</span>
            </div>
            <p className="ped-note">网格线间距（0.1~10m），小地图自动放大占满屏幕</p>
          </section>

          <section className="ped-section">
            <h3>工具</h3>
            <div className="ped-tools">
              <button className={`ped-tool ${tool === 'select' ? 'active' : ''}`} onClick={() => { setTool('select'); setPreviewPos(null); }}>🖱 选择 / 拖动</button>
              <button className={`ped-tool ${tool === 'spot' ? 'active' : ''}`} onClick={() => { setTool('spot'); setSelectedId(null); }}>🅿 停车位</button>
              <button className={`ped-tool ${tool === 'wall' ? 'active' : ''}`} onClick={() => { setTool('wall'); setSelectedId(null); }}>🧱 墙面 / 柱子</button>
              <button className={`ped-tool ${tool === 'exit' ? 'active' : ''}`} onClick={() => { setTool('exit'); setSelectedId(null); }}>🚪 出口</button>
              <button className={`ped-tool ${tool === 'start' ? 'active' : ''}`} onClick={() => { setTool('start'); setSelectedId(null); }}>📍 起点</button>
            </div>
          </section>

          {tool === 'spot' && (
            <section className="ped-section">
              <h3>车位尺寸 (m)</h3>
              <div className="ped-row">
                <label>宽 <input value={spotSW} onChange={e => setSpotSW(e.target.value)} className="ped-input-sm" /></label>
                <label>高 <input value={spotSH} onChange={e => setSpotSH(e.target.value)} className="ped-input-sm" /></label>
              </div>
              <div className="ped-presets">
                {[['标准 2.5×5','2.5','5.0'],['微型 2.3×4.5','2.3','4.5'],['平行 2.5×6','2.5','6.0']].map(([l,w,h]) => (
                  <button key={l} className="btn btn-sm" onClick={() => { setSpotSW(w); setSpotSH(h); }}>{l}</button>
                ))}
              </div>
              <p className="ped-note">悬停预览 · 点击放置 · 放置时自动吸附</p>
            </section>
          )}

          {tool === 'wall' && (
            <section className="ped-section">
              <h3>墙面尺寸 (m)</h3>
              <div className="ped-row">
                <label>宽 <input value={wallSW} onChange={e => setWallSW(e.target.value)} className="ped-input-sm" /></label>
                <label>高 <input value={wallSH} onChange={e => setWallSH(e.target.value)} className="ped-input-sm" /></label>
              </div>
              <p className="ped-note">悬停预览 · 点击放置 · 放置时自动吸附</p>
            </section>
          )}

          {tool === 'exit' && (
            <section className="ped-section">
              <h3>出口尺寸 (m)</h3>
              <div className="ped-row">
                <label>宽 <input value={exitSW} onChange={e => setExitSW(e.target.value)} className="ped-input-sm" /></label>
                <label>高 <input value={exitSH} onChange={e => setExitSH(e.target.value)} className="ped-input-sm" /></label>
              </div>
              <p className="ped-note">悬停预览 · 点击放置</p>
            </section>
          )}

          {tool === 'start' && (
            <section className="ped-section">
              <h3>起点尺寸 (m)</h3>
              <div className="ped-row">
                <label>边长 <input value={startSize} onChange={e => setStartSize(e.target.value)} className="ped-input-sm" /></label>
              </div>
              <p className="ped-note">点击放置起点 · 同一布局只有一个起点</p>
            </section>
          )}

          {selItem && (
            <section className="ped-section">
              <h3>选中物体</h3>
              <p className="ped-info">
                位置: ({selItem.x.toFixed(2)}, {selItem.y.toFixed(2)})<br />
                {'width' in selItem ? `尺寸: ${(selItem as any).width.toFixed(2)} × ${(selItem as any).height.toFixed(2)} m` : '起点标记'}
              </p>
              {'number' in selItem && (
                <div className="ped-row">
                  <span style={{ fontSize: 12, color: '#555' }}>编号:</span>
                  <input className="ped-input-sm" value={(selItem as ParkingSpot).number} onChange={e => handleSpotNumberChange(selItem.id, e.target.value)} style={{ width: 70 }} />
                </div>
              )}
              {'name' in selItem && (
                <div className="ped-row">
                  <span style={{ fontSize: 12, color: '#555' }}>名称:</span>
                  <input className="ped-input" value={(selItem as ExitMarker).name} onChange={e => handleExitNameChange(selItem.id, e.target.value)} style={{ flex: 1 }} />
                </div>
              )}
              <button className="btn btn-sm btn-danger" onClick={handleDelete} style={{ marginTop: 6 }}>删除 (Del)</button>
            </section>
          )}

          <section className="ped-section">
            <h3>保存 / 加载</h3>
            <div className="ped-row">
              <input className="ped-input" placeholder="布局名称" value={layoutName} onChange={e => setLayoutName(e.target.value)} />
            </div>
            <button className="btn btn-primary ped-save-btn" onClick={handleSave}>保存布局</button>
          </section>

          {layouts.length > 0 && (
            <section className="ped-section">
              <h3>已有布局</h3>
              <div className="ped-load-list">
                {layouts.map(l => (
                  <button key={l.id} className="ped-load-item" onClick={() => handleLoad(l)}>
                    {l.name}
                    <span className="ped-load-meta">{l.width}×{l.height}m · {l.spots.length}车位 · {l.walls.length}墙 · {(l.exits?.length ?? 0)}出口{l.startPoint ? ' · 有起点' : ''}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>

        <main className="ped-canvas-wrap" ref={containerRef}>
          <canvas
            ref={canvasRef}
            className="ped-canvas"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={endDrag}
            onMouseLeave={handleMouseLeave}
          />
          <div className="ped-statusbar">
            比例尺: 1m = {scale.toFixed(0)}px &nbsp;|&nbsp;
            模式: {tool === 'select' ? '选择拖动(点击拿起,再点放下)' : tool === 'spot' ? '放置车位(悬停预览+点击放置)' : '放置墙面(悬停预览+点击放置)'} &nbsp;|&nbsp;
            吸附阈值: {(lotW / 50).toFixed(2)}m &nbsp;|&nbsp;
            {spots.length}车位 / {walls.length}墙 / {exits.length}出口{startPt ? ' / 1起点' : ''} &nbsp;|&nbsp;
            ESC=选择 Del=删除
          </div>
        </main>
      </div>
    </div>
  );
}
