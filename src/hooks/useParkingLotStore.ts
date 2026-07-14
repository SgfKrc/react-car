import { useState, useCallback } from 'react';
import { ParkingLotLayout, ParkingSpot } from '../types/ParkingLot';

const STORAGE_KEY = 'parking-lot-layouts';

function loadAll(): ParkingLotLayout[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveAll(layouts: ParkingLotLayout[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts));
}

let idCounter = Date.now();
export function genId() {
  return `id_${++idCounter}`;
}

export function useParkingLotStore() {
  const [layouts, setLayouts] = useState<ParkingLotLayout[]>(loadAll);

  const saveLayout = useCallback((layout: Omit<ParkingLotLayout, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
    const now = new Date().toISOString();
    const existing = layouts.find((l) => l.id === layout.id);
    let updated: ParkingLotLayout[];
    if (existing) {
      updated = layouts.map((l) =>
        l.id === layout.id ? { ...layout, id: layout.id!, createdAt: existing.createdAt, updatedAt: now } as ParkingLotLayout : l,
      );
    } else {
      const fresh: ParkingLotLayout = {
        ...layout,
        id: genId(),
        createdAt: now,
        updatedAt: now,
      } as ParkingLotLayout;
      updated = [...layouts, fresh];
    }
    setLayouts(updated);
    saveAll(updated);
    return updated.find((l) => l.id === layout.id || (layout.id && l.id === layout.id))!;
  }, [layouts]);

  const deleteLayout = useCallback((id: string) => {
    const updated = layouts.filter((l) => l.id !== id);
    setLayouts(updated);
    saveAll(updated);
  }, [layouts]);

  const getLayout = useCallback((id: string) => layouts.find((l) => l.id === id) ?? null, [layouts]);

  const updateSpot = useCallback(
    (layoutId: string, spotId: string, updates: Partial<ParkingSpot>) => {
      const updated = layouts.map((l) => {
        if (l.id !== layoutId) return l;
        return {
          ...l,
          spots: l.spots.map((s) => (s.id === spotId ? { ...s, ...updates } : s)),
          updatedAt: new Date().toISOString(),
        };
      });
      setLayouts(updated);
      saveAll(updated);
    },
    [layouts],
  );

  const reload = useCallback(() => {
    setLayouts(loadAll());
  }, []);

  /** 当前启用的地图ID（管理员设置，用户端显示） */
  const ACTIVE_ID_KEY = 'parking-lot-active';
  const getActiveId = useCallback(() => localStorage.getItem(ACTIVE_ID_KEY), []);
  const setActiveId = useCallback((id: string | null) => {
    if (id) localStorage.setItem(ACTIVE_ID_KEY, id);
    else localStorage.removeItem(ACTIVE_ID_KEY);
  }, []);
  const getActiveLayout = useCallback(() => {
    const id = getActiveId();
    if (!id) return null;
    return layouts.find(l => l.id === id) ?? null;
  }, [layouts, getActiveId]);

  return { layouts, saveLayout, deleteLayout, getLayout, updateSpot, reload, getActiveId, setActiveId, getActiveLayout };
}
