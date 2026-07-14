import { useNavigate } from 'react-router-dom';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { ParkingLotRenderer } from '../components/ParkingLotRenderer';
import './UserFindCar.css';

export function UserFindCar() {
  const navigate = useNavigate();
  const { layouts } = useParkingLotStore();
  const lot = layouts[0] ?? null;
  const occupiedSpots = lot?.spots.filter(s => s.occupied) ?? [];

  return (
    <div className="ufc-page">
      <header className="ufc-header">
        <button className="btn btn-back" onClick={() => navigate('/user')}>← 返回</button>
        <h2>🚗 找车</h2>
      </header>

      <div className="ufc-body">
        {!lot && <p className="ufc-empty">暂无停车场数据</p>}

        {lot && (
          <>
            <div className="ufc-map-wrap">
              <ParkingLotRenderer layout={lot} width={600} height={400} />
            </div>

            {occupiedSpots.length === 0 && <p className="ufc-empty">暂无已登记的车辆</p>}

            <div className="ufc-car-list">
              {occupiedSpots.map(s => (
                <div key={s.id} className="ufc-car-card">
                  <span className="ufc-spot-num">{s.number}</span>
                  <span className="ufc-plate">{s.carInfo?.plate || '未登记'}</span>
                  <span className="ufc-model">{s.carInfo?.model || '—'}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
