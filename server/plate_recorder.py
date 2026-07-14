"""车牌稳定识别记录：支持同屏多车牌各自计时，稳定后写入。"""

from __future__ import annotations

import json
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from plate_validate import is_valid_plate_no, normalize_plate_no

SERVER_DIR = Path(__file__).resolve().parent
DEFAULT_LOG_FILE = SERVER_DIR / 'data' / 'plate_records.jsonl'
STABLE_SECONDS = 2.0
# 某车牌连续若干秒未再出现，视为离开画面并结算本段
MISSING_GRACE_SECONDS = 1.0


def _fmt_ts(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')


class PlateRecorder:
    def __init__(self, log_file: Path | None = None, stable_seconds: float = STABLE_SECONDS):
        self.log_file = Path(log_file or DEFAULT_LOG_FILE)
        self.stable_seconds = stable_seconds
        self._lock = threading.Lock()
        self.records: list[dict[str, Any]] = []
        # plate_no -> episode state
        self._active: dict[str, dict[str, Any]] = {}

    def get_records(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(r) for r in self.records]

    def update(self, plates: list[dict[str, Any]], now: float | None = None) -> None:
        now = now if now is not None else time.time()

        # 同一帧多车牌：仅合法格式，同号取最高置信度
        seen: dict[str, dict[str, Any]] = {}
        for plate in plates:
            plate_no = normalize_plate_no(plate.get('plate_no', ''))
            if not is_valid_plate_no(plate_no):
                continue
            conf = float(plate.get('detect_conf', 0))
            prev = seen.get(plate_no)
            if prev is None or conf > float(prev.get('detect_conf', 0)):
                seen[plate_no] = {
                    'plate_no': plate_no,
                    'plate_color': plate.get('plate_color', ''),
                    'detect_conf': conf,
                }

        with self._lock:
            # 更新本帧出现的车牌
            for plate_no, info in seen.items():
                episode = self._active.get(plate_no)
                if episode is None:
                    self._active[plate_no] = {
                        'plate_no': plate_no,
                        'plate_color': info['plate_color'],
                        'first_seen': now,
                        'last_seen': now,
                        'confirmed': False,
                    }
                    continue

                episode['last_seen'] = now
                episode['plate_color'] = info['plate_color'] or episode['plate_color']
                if not episode['confirmed'] and now - episode['first_seen'] >= self.stable_seconds:
                    self._confirm_episode(episode, persist_file=True)
                elif episode['confirmed']:
                    self._sync_episode(episode, persist_file=False)

            # 离开画面过久的车牌：结算后移除
            expired = [
                plate_no
                for plate_no, episode in self._active.items()
                if plate_no not in seen and now - episode['last_seen'] >= MISSING_GRACE_SECONDS
            ]
            for plate_no in expired:
                episode = self._active.pop(plate_no)
                self._finish_episode(episode)

    def _find_record_index(self, plate_no: str) -> int | None:
        for i, r in enumerate(self.records):
            if r['plate_no'] == plate_no:
                return i
        return None

    def _build_record(self, episode: dict[str, Any]) -> dict[str, Any]:
        return {
            'plate_no': episode['plate_no'],
            'plate_color': episode['plate_color'],
            'first_seen': _fmt_ts(episode['first_seen']),
            'last_seen': _fmt_ts(episode['last_seen']),
            'first_seen_ts': episode['first_seen'],
            'last_seen_ts': episode['last_seen'],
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

    def _confirm_episode(self, episode: dict[str, Any], persist_file: bool = True) -> None:
        episode['confirmed'] = True
        record = self._build_record(episode)
        self._upsert_record(record)
        if persist_file:
            self._write_file()
        print(f'[plate_recorder] 已记录: {self.records[self._find_record_index(record["plate_no"])]}')

    def _sync_episode(self, episode: dict[str, Any], persist_file: bool = False) -> None:
        idx = self._find_record_index(episode['plate_no'])
        if idx is None:
            return
        record = self._build_record(episode)
        existing = self.records[idx]
        record['first_seen_ts'] = existing['first_seen_ts']
        record['first_seen'] = existing['first_seen']
        self.records[idx] = record
        if persist_file:
            self._write_file()

    def _finish_episode(self, episode: dict[str, Any]) -> None:
        if episode['confirmed']:
            self._sync_episode(episode, persist_file=True)
        elif episode['last_seen'] - episode['first_seen'] >= self.stable_seconds:
            self._confirm_episode(episode, persist_file=True)

    def _write_file(self) -> None:
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        lines = [json.dumps(r, ensure_ascii=False) for r in self.records]
        self.log_file.write_text('\n'.join(lines) + ('\n' if lines else ''), encoding='utf-8')
