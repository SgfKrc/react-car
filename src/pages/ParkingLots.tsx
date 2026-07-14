import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ParkingLotLayout, ParkingSpot } from '../types/ParkingLot';
import { useParkingLotStore } from '../hooks/useParkingLotStore';
import { scriptRecorder } from '../services/ScriptRecorder';
import './ParkingLots.css';

export function ParkingLots() {
  const navigate = useNavigate();
  const { layouts, updateSpot, activeId, setActiveId } = useParkingLotStore();
  const [selLayoutId, setSelLayoutId] = useState<string | null>(null);
  const [editSpot, setEditSpot] = useState<ParkingSpot | null>(null);
  const [form, setForm] = useState({ plate: '', model: '', billing: 0 });

  const allScripts = useMemo(() => scriptRecorder.loadScripts(), []);

  const selectedLayout =
    layouts.find((l) => l.id === (selLayoutId ?? activeId ?? layouts[0]?.id)) ?? null;

  /** Open edit modal for a spot */
  const openEdit = (spot: ParkingSpot) => {
    setEditSpot(spot);
    setForm({
      plate: spot.carInfo?.plate ?? '',
      model: spot.carInfo?.model ?? '',
      billing: spot.carInfo?.billing ?? 0,
    });
  };

  /** Toggle occupied */
  const toggleOccupied = (layoutId: string, spot: ParkingSpot) => {
    if (spot.occupied) {
      updateSpot(layoutId, spot.id, { occupied: false, carInfo: undefined });
    } else {
      const now = new Date().toLocaleString('zh-CN');
      updateSpot(layoutId, spot.id, {
        occupied: true,
        carInfo: { plate: '', model: '', billing: 0, entryTime: now },
      });
      openEdit({ ...spot, occupied: true, carInfo: { plate: '', model: '', billing: 0, entryTime: now } });
    }
  };

  /** Save car info */
  const saveCarInfo = () => {
    if (!editSpot || !selectedLayout) return;
    const now = new Date().toLocaleString('zh-CN');
    updateSpot(selectedLayout.id, editSpot.id, {
      occupied: true,
      carInfo: {
        plate: form.plate,
        model: form.model,
        billing: form.billing,
        entryTime: editSpot.carInfo?.entryTime ?? now,
        firstSeen: editSpot.carInfo?.firstSeen ?? now,
        lastSeen: now,
        source: editSpot.carInfo?.source ?? 'manual',
      },
    });
    setEditSpot(null);
  };

  /** Bind a script to a spot */
  const bindScript = (spotId: string, scriptId: string) => {
    if (!selectedLayout) return;
    updateSpot(selectedLayout.id, spotId, { scriptId: scriptId || undefined });
  };

  const totalSpots = selectedLayout?.spots.length ?? 0;
  const occupiedSpots = selectedLayout?.spots.filter(s => s.occupied).length ?? 0;

  const spotScriptLabel = (scriptId?: string) => {
    if (!scriptId) return '未绑定';
    const s = allScripts.find(sc => sc.id === scriptId);
    return s ? s.name : '已删除的脚本';
  };

  return (
    <div className="pl-page">
      <header className="pl-header">
        <button className="btn btn-back" onClick={() => navigate('/index')}>← 返回</button>
        <h2>停车场管理</h2>
        <button className="btn btn-sm btn-outline" onClick={() => navigate('/parking-editor')}>
          + 新建布局
        </button>
      </header>

      <div className="pl-body">
        {/* ── Layout selector sidebar ── */}
        <aside className="pl-sidebar">
          <h3>布局列表</h3>

          {layouts.length === 0 && (
            <div className="pl-empty-state">
              <p className="pl-empty">暂无已保存的布局</p>
              <button className="btn btn-primary" onClick={() => navigate('/parking-editor')}>
                前往编辑器创建
              </button>
            </div>
          )}

          <div className="pl-layout-list">
            {layouts.map(l => (
              <button
                key={l.id}
                className={`pl-layout-item ${selectedLayout?.id === l.id ? 'active' : ''}`}
                onClick={() => setSelLayoutId(l.id)}
              >
                <span className="pl-layout-name">{l.name}</span>
                <span className="pl-layout-meta">{l.spots.filter(s => s.occupied).length}/{l.spots.length} 占用</span>
              </button>
            ))}
          </div>

          {selectedLayout && (
            <div className="pl-summary">
              <p>总车位: {totalSpots}</p>
              <p>已占用: {occupiedSpots}</p>
              <p>空闲: {totalSpots - occupiedSpots}</p>
              <p>尺寸: {selectedLayout.width} × {selectedLayout.height} m</p>
              <button className="btn btn-sm btn-outline" onClick={() => navigate('/parking-editor')} style={{ width: '100%', marginTop: 8 }}>
                ✏ 编辑此布局
              </button>
              <button
                className={`btn btn-sm ${activeId === selectedLayout.id ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setActiveId(activeId === selectedLayout.id ? null : selectedLayout.id)}
                style={{ width: '100%', marginTop: 4 }}
              >
                {activeId === selectedLayout.id ? '✅ 当前地图' : '📌 设为当前地图'}
              </button>
            </div>
          )}
        </aside>

        {/* ── Spot grid ── */}
        <main className="pl-main">
          {!selectedLayout && (
            <div className="pl-hint">
              <span>请先在编辑器中创建停车场布局</span>
              <button className="btn btn-primary" onClick={() => navigate('/parking-editor')} style={{ marginTop: 16 }}>
                前往停车场编辑器
              </button>
            </div>
          )}

          {selectedLayout && selectedLayout.spots.length === 0 && (
            <div className="pl-hint">
              <span>此布局中还没有停车位</span>
              <button className="btn btn-primary" onClick={() => navigate('/parking-editor')} style={{ marginTop: 16 }}>
                去添加车位
              </button>
            </div>
          )}

              {selectedLayout && selectedLayout.spots.length > 0 && (
            <div className="pl-spot-grid">
              {selectedLayout.spots.map((spot) => (
                <div
                  key={spot.id}
                  className={`pl-spot-card ${spot.occupied ? 'occupied' : 'vacant'}`}
                  onClick={() => openEdit(spot)}
                >
                  <span className="pl-spot-num">{spot.number}</span>
                  {spot.occupied ? (
                    <div className="pl-spot-car">
                      <span className="pl-spot-plate">{spot.carInfo?.plate || '已占用'}</span>
                      <span className="pl-spot-time">
                        首次: {spot.carInfo?.firstSeen || spot.carInfo?.entryTime || '—'}
                      </span>
                      <span className="pl-spot-time">
                        末次: {spot.carInfo?.lastSeen || spot.carInfo?.entryTime || '—'}
                      </span>
                      {spot.carInfo?.model && <span>车型: {spot.carInfo.model}</span>}
                    </div>
                  ) : (
                    <span className="pl-spot-status">🟩 空闲</span>
                  )}
                  {spot.scriptId && (
                    <span className="pl-spot-script">📜 {spotScriptLabel(spot.scriptId)}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* ── Edit modal ── */}
      {editSpot && (
        <div className="pl-overlay" onClick={() => setEditSpot(null)}>
          <div className="pl-modal" onClick={e => e.stopPropagation()}>
            <h3>编辑车位 {editSpot.number}</h3>

            <label className="pl-modal-row">
              <span>占用状态</span>
              <button
                className={`btn btn-sm ${editSpot.occupied ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => {
                  if (selectedLayout) toggleOccupied(selectedLayout.id, editSpot);
                }}
              >
                {editSpot.occupied ? '设为空闲' : '设为占用'}
              </button>
            </label>

            {editSpot.occupied && (
              <>
                <label className="pl-modal-row">
                  <span>车牌号</span>
                  <input value={form.plate} onChange={e => setForm(f => ({ ...f, plate: e.target.value }))} placeholder="如: 京A12345" />
                </label>
                <label className="pl-modal-row">
                  <span>车型</span>
                  <input value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value }))} placeholder="如: 特斯拉 Model 3" />
                </label>
                <label className="pl-modal-row">
                  <span>计费 (¥)</span>
                  <input type="number" value={form.billing} onChange={e => setForm(f => ({ ...f, billing: Number(e.target.value) }))} />
                </label>
                <p className="pl-modal-time">
                  入场时间: {editSpot.carInfo?.entryTime ?? '—'}
                </p>
                <button className="btn btn-primary" onClick={saveCarInfo} style={{ width: '100%' }}>
                  保存信息
                </button>
              </>
            )}

            {/* ── Script binding ── */}
            <div className="pl-modal-section">
              <h4>路线脚本</h4>
              <p className="pl-modal-desc">绑定从起点到此车位的导航脚本</p>
              <select
                className="pl-script-select"
                value={editSpot.scriptId ?? ''}
                onChange={e => bindScript(editSpot.id, e.target.value)}
              >
                <option value="">未绑定</option>
                {allScripts.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({(s.duration / 1000).toFixed(1)}s)
                  </option>
                ))}
              </select>
            </div>

            <button className="btn btn-primary" onClick={() => setEditSpot(null)} style={{ width: '100%', marginTop: 8 }}>
              完成
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
