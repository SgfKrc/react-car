import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotRenderer } from '../components/ParkingLotRenderer';
import type { ParkingSpot } from '../types/ParkingLot';
import { FindCarMiniMap } from '../components/FindCarMiniMap';
import {
  getSpotIndex,
  runFindCarMission,
  type FindCarStatusPhase,
} from '../utils/findCarDrive';
import './UserFindCar.css';

export function UserFindCar() {
  const navigate = useNavigate();
  const { getActiveLayout } = useParkingLotStore();
  const lot = getActiveLayout();
  const occupiedSpots = lot?.spots.filter((s) => s.occupied) ?? [];

  const [selectedSpot, setSelectedSpot] = useState<ParkingSpot | null>(null);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [phase, setPhase] = useState<FindCarStatusPhase | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const openFindCar = (spot: ParkingSpot) => {
    if (!spot.occupied || running) return;
    setSelectedSpot(spot);
    setStatusText(null);
    setPhase(null);
  };

  const closeModal = () => {
    if (running) return;
    setSelectedSpot(null);
    setStatusText(null);
    setPhase(null);
  };

  const startFindCar = async () => {
    if (!selectedSpot || running) return;
    const index = getSpotIndex(selectedSpot.number);
    if (index == null) {
      setStatusText('无法识别车位编号');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setPhase('connecting');

    await runFindCarMission(index, {
      signal: controller.signal,
      onStatus: (nextPhase: FindCarStatusPhase, message: string) => {
        setPhase(nextPhase);
        setStatusText(message);
      },
    });

    setRunning(false);
    abortRef.current = null;
  };

  const selectedIndex = selectedSpot ? getSpotIndex(selectedSpot.number) : null;

  return (
    <div className="ufc-page">
      <header className="ufc-header">
        <button className="btn btn-back" onClick={() => navigate('/user')}>
          ← 返回
        </button>
        <h2>🚗 找车</h2>
      </header>

      <div className="ufc-body">
        {!lot && (
          <p className="ufc-empty">暂无当前地图，请管理员在「停车场管理」中设为当前地图</p>
        )}

        {lot && (
          <>
            <p className="ufc-hint">点击红色占用车位，或下方车辆卡片发起找车</p>
            <div className="ufc-map-wrap">
              <ParkingLotRenderer
                layout={lot}
                width={600}
                height={400}
                hideStartPoint
                clickOccupiedOnly
                onSpotClick={openFindCar}
              />
            </div>

            {occupiedSpots.length === 0 && <p className="ufc-empty">暂无已登记的车辆</p>}

            <div className="ufc-car-list">
              {occupiedSpots.map((s) => (
                <div
                  key={s.id}
                  className="ufc-car-card ufc-car-card--clickable"
                  onClick={() => openFindCar(s)}
                >
                  <span className="ufc-spot-num">{s.number}</span>
                  <span className="ufc-plate">{s.carInfo?.plate || '未登记'}</span>
                  <span className="ufc-time">
                    首次: {s.carInfo?.firstSeen || s.carInfo?.entryTime || '—'}
                  </span>
                  <span className="ufc-time">
                    末次: {s.carInfo?.lastSeen || s.carInfo?.entryTime || '—'}
                  </span>
                  {s.carInfo?.model && <span className="ufc-model">{s.carInfo.model}</span>}
                  <span className="ufc-find-tip">点击找车</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {selectedSpot && (
        <div className="ufc-overlay" onClick={closeModal}>
          <div className="ufc-modal" onClick={(e) => e.stopPropagation()}>
            <h3>🚗 找车</h3>
            <p className="ufc-modal-row">
              <span>车位</span>
              <strong>{selectedSpot.number}</strong>
            </p>
            <p className="ufc-modal-row">
              <span>车牌</span>
              <strong>{selectedSpot.carInfo?.plate || '未登记'}</strong>
            </p>
            <p className="ufc-modal-desc">小车前进至该车位，停留 5 秒后原路返回。</p>
            {lot && (running || phase) && (
              <FindCarMiniMap
                layout={lot}
                spot={selectedSpot}
                phase={phase}
                active={running || phase === 'waiting' || phase === 'returning' || phase === 'going'}
              />
            )}
            {statusText && <p className="ufc-modal-status">{statusText}</p>}
            <div className="ufc-modal-actions">
              {!running ? (
                <>
                  <button type="button" className="btn btn-outline" onClick={closeModal}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={startFindCar}
                    disabled={selectedIndex == null}
                  >
                    开始找车
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => abortRef.current?.abort()}
                >
                  停止
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
