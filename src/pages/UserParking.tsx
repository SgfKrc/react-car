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
import './UserParking.css';

export function UserParking() {
  const navigate = useNavigate();
  const { getActiveLayout } = useParkingLotStore();
  const lot = getActiveLayout();

  const [selectedSpot, setSelectedSpot] = useState<ParkingSpot | null>(null);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [phase, setPhase] = useState<FindCarStatusPhase | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const totalSpots = lot?.spots.length ?? 0;
  const occupiedSpots = lot?.spots.filter((s) => s.occupied).length ?? 0;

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
      setStatusText('无法识别车位编号，请使用 A01、A02… 或 1、2…');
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

  const cancelFindCar = () => {
    abortRef.current?.abort();
  };

  const selectedIndex = selectedSpot ? getSpotIndex(selectedSpot.number) : null;

  return (
    <div className="up-page">
      <header className="up-header">
        <h2>🅿 停车场</h2>
        <div className="up-header-links">
          <button className="btn btn-sm" onClick={() => navigate('/user/find-car')}>
            🚗 找车
          </button>
          <button className="btn btn-sm" onClick={() => navigate('/user/find-exit')}>
            🚪 寻出口
          </button>
          <button
            className="btn btn-sm btn-outline"
            onClick={() => navigate('/login')}
            style={{ marginLeft: 8 }}
          >
            🔒 管理员
          </button>
        </div>
      </header>

      <div className="up-body">
        {statusText && !selectedSpot && <div className="up-nav-status">{statusText}</div>}

        {!lot && (
          <div className="up-empty">
            <p>暂无当前地图</p>
            <p className="up-empty-sub">请管理员在「停车场管理」中将布局设为当前地图</p>
            <button className="btn btn-link" onClick={() => navigate('/login')}>
              管理员登录
            </button>
          </div>
        )}

        {lot && (
          <>
            <p className="up-hint">点击红色占用车位可发起找车</p>
            <div className="up-map-wrap">
              <ParkingLotRenderer
                layout={lot}
                width={700}
                height={500}
                hideStartPoint
                clickOccupiedOnly
                onSpotClick={openFindCar}
              />
            </div>

            <div className="up-stats">
              <span>
                总车位: <strong>{totalSpots}</strong>
              </span>
              <span className="up-dot up-dot-occupied" /> 占用: <strong>{occupiedSpots}</strong>
              <span className="up-dot up-dot-free" /> 空闲:{' '}
              <strong>{totalSpots - occupiedSpots}</strong>
            </div>

            <div className="up-spot-list">
              {lot.spots.map((s) => (
                <div
                  key={s.id}
                  className={`up-spot-card ${s.occupied ? 'occ' : 'free'} ${s.occupied ? 'up-spot-card--clickable' : ''}`}
                  onClick={() => s.occupied && openFindCar(s)}
                >
                  <span className="up-spot-num">{s.number}</span>
                  {s.occupied ? (
                    <div className="up-spot-car">
                      <span className="up-spot-plate">{s.carInfo?.plate || '已占用'}</span>
                      <span>首次: {s.carInfo?.firstSeen || s.carInfo?.entryTime || '—'}</span>
                      <span>末次: {s.carInfo?.lastSeen || s.carInfo?.entryTime || '—'}</span>
                      {s.carInfo?.model && <span>车型: {s.carInfo.model}</span>}
                      <span className="up-spot-find-tip">点击找车</span>
                    </div>
                  ) : (
                    <span className="up-spot-status">🟩 空闲</span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {selectedSpot && (
        <div className="up-overlay" onClick={closeModal}>
          <div className="up-modal" onClick={(e) => e.stopPropagation()}>
            <h3>🚗 找车</h3>
            <p className="up-modal-row">
              <span>车位</span>
              <strong>{selectedSpot.number}</strong>
            </p>
            <p className="up-modal-row">
              <span>车牌</span>
              <strong>{selectedSpot.carInfo?.plate || '未登记'}</strong>
            </p>
            <p className="up-modal-desc">
              小车从当前位置前进至该车位，停留 5 秒后原路返回。
            </p>
            {lot && (running || phase) && (
              <FindCarMiniMap
                layout={lot}
                spot={selectedSpot}
                phase={phase}
                active={running || phase === 'waiting' || phase === 'returning' || phase === 'going'}
              />
            )}
            {statusText && <p className="up-modal-status">{statusText}</p>}
            <div className="up-modal-actions">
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
                <button type="button" className="btn btn-danger" onClick={cancelFindCar}>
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
