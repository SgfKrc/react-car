"""车位绑定：将物理距离最近的 ArUco 与车牌配对（ArUco N ↔ 最近车牌 → 车位 N）"""

from __future__ import annotations

import json
import math
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

from plate_validate import is_valid_plate_no, normalize_plate_no

SERVER_DIR = Path(__file__).resolve().parent
DEFAULT_LOG_FILE = SERVER_DIR / 'data' / 'spot_bindings.jsonl'
STABLE_SECONDS = 2.0
MAX_BIND_DISTANCE_NORM = 0.45


def _fmt_ts(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')


def _rect_center(rect: dict[str, float]) -> tuple[float, float]:
    return rect['x'] + rect['w'] / 2.0, rect['y'] + rect['h'] / 2.0


def _item_center(item: dict[str, Any]) -> tuple[float, float]:
    center = item.get('center')
    if isinstance(center, dict) and 'x' in center and 'y' in center:
        if 'w' in center and 'h' in center:
            return _rect_center(center)
        return float(center['x']), float(center['y'])
    rect = item.get('rect')
    if isinstance(rect, dict) and 'x' in rect and 'y' in rect:
        return _rect_center(rect)
    return 0.0, 0.0


def bind_plates_to_arucos(
    plates: list[dict[str, Any]],
    arucos: list[dict[str, Any]],
    max_distance: float = MAX_BIND_DISTANCE_NORM,
) -> list[dict[str, Any]]:
    """每个 ArUco 匹配距离最近且未被占用的合法车牌（一对一）。"""
    valid_plates = []
    for p in plates:
        plate_no = normalize_plate_no(p.get('plate_no'))
        if not is_valid_plate_no(plate_no):
            continue
        item = dict(p)
        item['plate_no'] = plate_no
        valid_plates.append(item)
    if not valid_plates or not arucos:
        return []

    bindings: list[dict[str, Any]] = []
    used_plates: set[str] = set()

    for aruco in sorted(arucos, key=lambda item: item['id']):
        acx, acy = _item_center(aruco)
        aruco_depth = aruco.get('distance_m')

        best: dict[str, Any] | None = None
        best_dist = float('inf')

        for plate in valid_plates:
            plate_no = plate['plate_no']
            if plate_no in used_plates:
                continue

            pcx, pcy = _rect_center(plate['rect'])
            dist_norm = math.hypot(pcx - acx, pcy - acy)

            if aruco_depth is not None and aruco_depth > 0:
                dist_m = dist_norm * aruco_depth
            else:
                dist_m = dist_norm

            if dist_norm < best_dist:
                best_dist = dist_norm
                best = {
                    'aruco_id': aruco['id'],
                    'spot_id': aruco['id'],
                    'spot_label': f'车位{aruco["id"]}',
                    'plate_no': plate_no,
                    'plate_color': plate.get('plate_color', ''),
                    'distance_norm': round(dist_norm, 4),
                    'distance_m': round(float(dist_m), 3),
                    'aruco_distance_m': aruco_depth,
                }

        if best and best['distance_norm'] <= max_distance:
            used_plates.add(best['plate_no'])
            bindings.append(best)

    return bindings


def attach_plate_scan_times(
    bindings: list[dict[str, Any]],
    plate_records: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """为绑定记录附加车牌首次/末次扫描时间。"""
    times: dict[str, dict[str, str]] = {}
    for record in plate_records:
        plate_no = normalize_plate_no(record.get('plate_no'))
        if not is_valid_plate_no(plate_no):
            continue
        times[plate_no] = {
            'plate_first_seen': record.get('first_seen', ''),
            'plate_last_seen': record.get('last_seen', ''),
        }

    enriched: list[dict[str, Any]] = []
    for binding in bindings:
        item = dict(binding)
        plate_no = normalize_plate_no(item.get('plate_no'))
        if not is_valid_plate_no(plate_no):
            continue
        item['plate_no'] = plate_no
        if plate_no in times:
            item.update(times[plate_no])
        enriched.append(item)
    return enriched


class SpotBinder:
    """稳定确认后持久化车位绑定记录。"""

    def __init__(self, log_file: Path | None = None, stable_seconds: float = STABLE_SECONDS):
        self.log_file = Path(log_file or DEFAULT_LOG_FILE)
        self.stable_seconds = stable_seconds
        self._lock = threading.Lock()
        self.records: list[dict[str, Any]] = []
        self._pending: dict[int, dict[str, Any]] = {}
        self._pending_since: dict[int, float] = {}

    def get_records(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(r) for r in self.records]

    def update(self, bindings: list[dict[str, Any]], now: float) -> None:
        current_ids = {item['aruco_id'] for item in bindings}
        current_map = {item['aruco_id']: item for item in bindings}

        with self._lock:
            for aruco_id in list(self._pending.keys()):
                if aruco_id not in current_ids:
                    del self._pending[aruco_id]
                    self._pending_since.pop(aruco_id, None)

            for aruco_id, binding in current_map.items():
                prev = self._pending.get(aruco_id)
                same = (
                    prev
                    and prev.get('plate_no') == binding.get('plate_no')
                    and prev.get('aruco_id') == binding.get('aruco_id')
                )
                if same:
                    if now - self._pending_since.get(aruco_id, now) >= self.stable_seconds:
                        self._confirm(binding, now)
                else:
                    self._pending[aruco_id] = dict(binding)
                    self._pending_since[aruco_id] = now

    def _find_index(self, aruco_id: int) -> int | None:
        for i, record in enumerate(self.records):
            if record['aruco_id'] == aruco_id:
                return i
        return None

    def _confirm(self, binding: dict[str, Any], now: float) -> None:
        record = {
            **binding,
            'first_seen': _fmt_ts(self._pending_since.get(binding['aruco_id'], now)),
            'last_seen': _fmt_ts(now),
            'first_seen_ts': self._pending_since.get(binding['aruco_id'], now),
            'last_seen_ts': now,
        }
        idx = self._find_index(binding['aruco_id'])
        if idx is not None:
            existing = self.records[idx]
            record['first_seen_ts'] = min(existing['first_seen_ts'], record['first_seen_ts'])
            record['first_seen'] = _fmt_ts(record['first_seen_ts'])
            self.records[idx] = record
        else:
            self.records.append(record)
            print(f'[spot_binder] 已绑定: {record["spot_label"]} ↔ {record["plate_no"]}')
        self._write_file()

    def _write_file(self) -> None:
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        lines = [json.dumps(r, ensure_ascii=False) for r in self.records]
        self.log_file.write_text('\n'.join(lines) + ('\n' if lines else ''), encoding='utf-8')
