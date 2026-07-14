import { useEffect, useRef, useState } from 'react';
import { useCarPose } from '../hooks/useCarPose';
import { useRosMap } from '../hooks/useRosMap';
import { useTrajectory } from '../hooks/useTrajectory';
import {
  computeViewTransform,
  occupancyToImageData,
  worldToCanvas,
} from '../utils/mapRenderer';
import './MapView.css';

interface MapViewProps {
  slamRunning?: boolean;
}

export function MapView({ slamRunning = false }: MapViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);
  const { mapData, connected: rosConnected, error: rosError } = useRosMap(true);
  const { trajectory } = useTrajectory(true);
  const { pose } = useCarPose(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas?.parentElement) return;

    const observer = new ResizeObserver(() => setTick((n) => n + 1));
    observer.observe(canvas.parentElement);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const poseXY = pose?.valid ? { x: pose.x, y: pose.y } : null;
    const transform = computeViewTransform(w, h, mapData?.meta ?? null, trajectory, poseXY);

    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, w, h);

    const mapCanvas = mapCanvasRef.current;
    if (mapData && mapCanvas) {
      const image = occupancyToImageData(mapData);
      if (image) {
        mapCanvas.width = mapData.meta.width;
        mapCanvas.height = mapData.meta.height;
        const mapCtx = mapCanvas.getContext('2d');
        mapCtx?.putImageData(image, 0, 0);

        const mapW = mapData.meta.width * mapData.meta.resolution * transform.scale;
        const mapH = mapData.meta.height * mapData.meta.resolution * transform.scale;
        const topLeft = worldToCanvas(
          mapData.meta.originX,
          mapData.meta.originY + mapData.meta.height * mapData.meta.resolution,
          mapData.meta,
          transform,
          h,
        );
        ctx.drawImage(mapCanvas, topLeft.cx, topLeft.cy, mapW, mapH);
      }
    }

    if (trajectory.length > 1) {
      ctx.beginPath();
      const first = worldToCanvas(trajectory[0].x, trajectory[0].y, mapData?.meta ?? null, transform, h);
      ctx.moveTo(first.cx, first.cy);
      for (let i = 1; i < trajectory.length; i++) {
        const p = worldToCanvas(trajectory[i].x, trajectory[i].y, mapData?.meta ?? null, transform, h);
        ctx.lineTo(p.cx, p.cy);
      }
      ctx.strokeStyle = 'rgba(76, 175, 80, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (pose?.valid) {
      const car = worldToCanvas(pose.x, pose.y, mapData?.meta ?? null, transform, h);
      const rad = -pose.theta;
      const size = 10;
      ctx.save();
      ctx.translate(car.cx, car.cy);
      ctx.rotate(rad);
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(-size * 0.6, size * 0.5);
      ctx.lineTo(-size * 0.6, -size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (!mapData && !trajectory.length && !pose?.valid) {
      ctx.fillStyle = '#666';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('等待地图/轨迹数据...', w / 2, h / 2);
    }
  }, [mapData, trajectory, pose, tick]);

  return (
    <section className="map-view">
      <div className="map-view-header">
        <span className="map-view-title">建图可视化</span>
        <div className="map-view-badges">
          <span className={`map-badge ${rosConnected ? 'on' : 'off'}`}>
            rosbridge {rosConnected ? '已连接' : '未连接'}
          </span>
          <span className={`map-badge ${mapData ? 'on' : 'off'}`}>
            地图 {mapData ? '已接收' : '等待中'}
          </span>
          <span className={`map-badge ${slamRunning ? 'active' : ''}`}>
            {slamRunning ? '建图中' : '空闲'}
          </span>
        </div>
      </div>

      {rosError && <p className="map-view-error">{rosError}</p>}

      <div className="map-view-canvas-wrap">
        <canvas ref={canvasRef} className="map-view-canvas" />
        <canvas ref={mapCanvasRef} className="map-view-hidden" />
      </div>

      <div className="map-view-legend">
        <span><i className="legend-dot map" /> 占据栅格</span>
        <span><i className="legend-dot path" /> 行驶轨迹</span>
        <span><i className="legend-dot car" /> 当前位置</span>
      </div>
    </section>
  );
}
