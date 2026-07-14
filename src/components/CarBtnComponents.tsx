import { useCallback } from 'react';
import { carApi } from '../tcp/CarApi';
import { CarDirection } from '../protocol/CarEnum';
import './CarBtnComponents.css';

const BUTTONS: { label: string; direction?: CarDirection; empty?: boolean }[] = [
  { label: '左转', direction: CarDirection.LeftRotate },
  { label: '前', direction: CarDirection.Front },
  { label: '右转', direction: CarDirection.RightRotate },
  { label: '左', direction: CarDirection.Left },
  { label: '停', direction: CarDirection.Brake },
  { label: '右', direction: CarDirection.Right },
  { label: '', empty: true },
  { label: '后', direction: CarDirection.After },
  { label: '', empty: true },
];

export function CarBtnComponents() {
  const makeHandlers = useCallback((direction: CarDirection) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      carApi.carBtnCtrl(direction);
    },
    onPointerUp: () => carApi.carBtnCtrl(CarDirection.Stop),
    onPointerLeave: () => carApi.carBtnCtrl(CarDirection.Stop),
  }), []);

  return (
    <div className="car-btn-grid">
      {BUTTONS.map((btn, i) =>
        btn.empty ? (
          <div key={i} className="car-btn-empty" />
        ) : (
          <button key={i} type="button" className="car-btn" {...makeHandlers(btn.direction!)}>
            {btn.label}
          </button>
        ),
      )}
    </div>
  );
}
