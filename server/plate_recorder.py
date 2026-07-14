"""车牌稳定识别记录：连续不变超过阈值后写入，同一车牌仅保留一条记录。"""

from __future__ import annotations

import json
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

SERVER_DIR = Path(__file__).resolve().parent
DEFAULT_LOG_FILE = SERVER_DIR / 'data' / 'plate_records.jsonl'
STABLE_SECONDS = 2.0


def _fmt_ts(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')


def _pick_primary_plate(plates: list[dict[str, Any]]) -> dict[str, Any] | None:
    valid = [
        p for p in plates
        if (p.get('plate_no') or '').replace('#', '').strip()
    ]
    if not valid:
        return None
    return max(valid, key=lambda p: float(p.get('detect_conf', 0)))


class PlateRecorder:
    def __init__(self, log_file: Path | None = None, stable_seconds: float = STABLE_SECONDS):
        self.log_file = Path(log_file or DEFAULT_LOG_FILE)
        self.stable_seconds = stable_seconds
        self._lock = threading.Lock()
        self.records: list[dict[str, Any]] = []
        self._plate_no = ''
        self._plate_color = ''
        self._first_seen = 0.0
        self._last_seen = 0.0
        self._confirmed = False

    def get_records(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(r) for r in self.records]

    def update(self, plates: list[dict[str, Any]], now: float | None = None) -> None:
        import time

        now = now if now is not None else time.time()
        primary = _pick_primary_plate(plates)
        current_no = (primary or {}).get('plate_no', '').replace('#', '').strip()
        current_color = (primary or {}).get('plate_color', '')

        with self._lock:
            if not current_no:
                self._finish_episode()
                return

            if current_no == self._plate_no:
                self._last_seen = now
                if not self._confirmed and now - self._first_seen >= self.stable_seconds:
                    self._confirm_record(persist_file=True)
                elif self._confirmed:
                    self._sync_active_record(persist_file=False)
                return

            self._finish_episode()
            self._plate_no = current_no
            self._plate_color = current_color
            self._first_seen = now
            self._last_seen = now
            self._confirmed = False

    def _find_record_index(self, plate_no: str) -> int | None:
        for i, r in enumerate(self.records):
            if r['plate_no'] == plate_no:
                return i
        return None

    def _build_record(self) -> dict[str, Any]:
        return {
            'plate_no': self._plate_no,
            'plate_color': self._plate_color,
            'first_seen': _fmt_ts(self._first_seen),
            'last_seen': _fmt_ts(self._last_seen),
            'first_seen_ts': self._first_seen,
            'last_seen_ts': self._last_seen,
        }

    def _merge_with_existing(self, record: dict[str, Any], existing: dict[str, Any]) -> dict[str, Any]:
        first_ts = min(existing['first_seen_ts'], record['first_seen_ts'])
        last_ts = max(existing['last_seen_ts'], record['last_seen_ts'])
        return {
            'plate_no': record['plate_no'],
            'plate_color': record['plate_color'] or existing['plate_color'],
            'first_seen': _fmt_ts(first_ts),
            'last_seen': _fmt_ts(last_ts),
            'first_seen_ts': first_ts,
            'last_seen_ts': last_ts,
        }

    def _upsert_record(self, record: dict[str, Any]) -> None:
        idx = self._find_record_index(record['plate_no'])
        if idx is not None:
            self.records[idx] = self._merge_with_existing(record, self.records[idx])
        else:
            self.records.append(record)

    def _confirm_record(self, persist_file: bool = True) -> None:
        self._confirmed = True
        record = self._build_record()
        self._upsert_record(record)
        if persist_file:
            self._write_file()
        print(f'[plate_recorder] 已记录: {self.records[self._find_record_index(record["plate_no"])]}')

    def _sync_active_record(self, persist_file: bool = False) -> None:
        idx = self._find_record_index(self._plate_no)
        if idx is None:
            return
        record = self._build_record()
        existing = self.records[idx]
        record['first_seen_ts'] = existing['first_seen_ts']
        record['first_seen'] = existing['first_seen']
        self.records[idx] = record
        if persist_file:
            self._write_file()

    def _finish_episode(self) -> None:
        if not self._plate_no:
            return
        if self._confirmed:
            self._sync_active_record(persist_file=True)
        elif self._last_seen - self._first_seen >= self.stable_seconds:
            self._confirm_record(persist_file=True)

        self._plate_no = ''
        self._plate_color = ''
        self._first_seen = 0.0
        self._last_seen = 0.0
        self._confirmed = False

    def _write_file(self) -> None:
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        lines = [json.dumps(r, ensure_ascii=False) for r in self.records]
        self.log_file.write_text('\n'.join(lines) + ('\n' if lines else ''), encoding='utf-8')
