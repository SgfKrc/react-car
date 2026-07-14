import { useCallback, useRef } from 'react';
import { CarDirection } from '../protocol/CarEnum';
import './SimBtnComponents.css';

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

const MOVE_SPEED: Partial<Record<CarDirection, [number, number]>> = {
  [CarDirection.Front]: [0, 100],
  [CarDirection.After]: [0, -100],
  [CarDirection.Left]: [-100, 0],
  [CarDirection.Right]: [100, 0],
};

const ROTATE_DIRS = new Set([CarDirection.LeftRotate, CarDirection.RightRotate]);

interface SimBtnComponentsProps {
  disabled?: boolean;
  onSpeedChange: (speedX: number, speedY: number) => void;
  onButton?: (direction: CarDirection) => void;
}

export function SimBtnComponents({ disabled, onSpeedChange, onButton }: SimBtnComponentsProps) {
  const activeRef = useRef<'move' | 'rotate' | null>(null);

  const press = useCallback(
    (direction: CarDirection) => {
      if (disabled) return;
      if (direction === CarDirection.Brake) {
        activeRef.current = 'move';
        onSpeedChange(0, 0);
        onButton?.(CarDirection.Brake);
        return;
      }
      const speed = MOVE_SPEED[direction];
      if (speed) {
        activeRef.current = 'move';
        onSpeedChange(speed[0], speed[1]);
      } else if (ROTATE_DIRS.has(direction)) {
        activeRef.current = 'rotate';
        onButton?.(direction);
      }
    },
    [disabled, onSpeedChange, onButton],
  );

  const release = useCallback(() => {
    if (disabled) return;
    if (activeRef.current === 'move') {
      onSpeedChange(0, 0);
    } else if (activeRef.current === 'rotate') {
      onButton?.(CarDirection.Stop);
    }
    activeRef.current = null;
  }, [disabled, onSpeedChange, onButton]);

  const makeHandlers = useCallback(
    (direction: CarDirection) => ({
      onPointerDown: (e: React.PointerEvent) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        press(direction);
      },
      onPointerUp: release,
      onPointerLeave: release,
    }),
    [press, release],
  );

  return (
    <div className={`sim-btn-grid ${disabled ? 'disabled' : ''}`}>
      {BUTTONS.map((btn, i) =>
        btn.empty ? (
          <div key={i} className="sim-btn-empty" />
        ) : (
          <button
            key={i}
            type="button"
            className="sim-btn"
            disabled={disabled}
            {...makeHandlers(btn.direction!)}
          >
            {btn.label}
          </button>
        ),
      )}
    </div>
  );
}
