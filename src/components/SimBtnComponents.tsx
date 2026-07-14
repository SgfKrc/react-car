import { useCallback, useEffect, useRef } from 'react';
import { CarDirection } from '../protocol/CarEnum';
import './SimBtnComponents.css';

const BUTTONS: { label: string; key: string; direction?: CarDirection }[] = [
  { label: '左转', key: 'Q', direction: CarDirection.LeftRotate },
  { label: '前', key: 'W', direction: CarDirection.Front },
  { label: '右转', key: 'E', direction: CarDirection.RightRotate },
  { label: '左', key: 'A', direction: CarDirection.Left },
  { label: '后', key: 'S', direction: CarDirection.After },
  { label: '右', key: 'D', direction: CarDirection.Right },
];

const MOVE_SPEED: Partial<Record<CarDirection, [number, number]>> = {
  [CarDirection.Front]: [0, 100],
  [CarDirection.After]: [0, -100],
  [CarDirection.Left]: [-100, 0],
  [CarDirection.Right]: [100, 0],
};

const ROTATE_DIRS = new Set([CarDirection.LeftRotate, CarDirection.RightRotate]);

// Keyboard mapping
const KEY_MAP: Record<string, CarDirection> = {
  q: CarDirection.LeftRotate,
  w: CarDirection.Front,
  e: CarDirection.RightRotate,
  a: CarDirection.Left,
  s: CarDirection.After,
  d: CarDirection.Right,
};

interface SimBtnComponentsProps {
  disabled?: boolean;
  disableKeyboard?: boolean;
  onSpeedChange: (speedX: number, speedY: number) => void;
  onButton?: (direction: CarDirection) => void;
}

export function SimBtnComponents({ disabled, disableKeyboard, onSpeedChange, onButton }: SimBtnComponentsProps) {
  const activeRef = useRef<'move' | 'rotate' | null>(null);
  const heldKeysRef = useRef<Set<string>>(new Set());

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

  const pressKey = useCallback(
    (direction: CarDirection) => {
      if (disabled) return;
      const speed = MOVE_SPEED[direction];
      if (speed) {
        onSpeedChange(speed[0], speed[1]);
      } else if (ROTATE_DIRS.has(direction)) {
        onButton?.(direction);
      }
    },
    [disabled, onSpeedChange, onButton],
  );

  const releaseKey = useCallback(() => {
    if (disabled) return;
    onSpeedChange(0, 0);
    onButton?.(CarDirection.Stop);
  }, [disabled, onSpeedChange, onButton]);

  // Keyboard handler (only active when not disabled and keyboard enabled)
  useEffect(() => {
    if (disabled || disableKeyboard) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const dir = KEY_MAP[key];
      if (!dir || heldKeysRef.current.has(key)) return;
      heldKeysRef.current.add(key);
      e.preventDefault();
      pressKey(dir);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!KEY_MAP[key]) return;
      heldKeysRef.current.delete(key);
      if (heldKeysRef.current.size === 0) {
        releaseKey();
      } else {
        // If there's still a key held, update to its direction
        const remaining = heldKeysRef.current.values().next().value;
        if (remaining) {
          const dir = KEY_MAP[remaining];
          if (dir) pressKey(dir);
        }
      }
    };

    const handleBlur = () => {
      heldKeysRef.current.clear();
      releaseKey();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [disabled, disableKeyboard, pressKey, releaseKey]);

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
      {BUTTONS.map((btn, i) => (
        <button
          key={i}
          type="button"
          className="sim-btn"
          disabled={disabled}
          {...makeHandlers(btn.direction!)}
        >
          <span className="sim-btn-label">{btn.label}</span>
          <span className="sim-btn-key">{btn.key}</span>
        </button>
      ))}
    </div>
  );
}
