"""ArUco 标记检测（4x4 词典，用于车位绑定）"""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np

# 与用户提供的标记格式一致：4x4 词典，边长 101mm
ARUCO_DICTS = ('DICT_4X4_50', 'DICT_4X4_100', 'DICT_4X4_250', 'DICT_4X4_1000')
MARKER_SIZE_M = 0.101
# 仅车位 1–4 有效，其它 ID 检测后丢弃、不写入绑定
ALLOWED_ARUCO_IDS = frozenset({1, 2, 3, 4})


def _make_detector_params() -> cv2.aruco.DetectorParameters:
    params = cv2.aruco.DetectorParameters()
    params.adaptiveThreshWinSizeMin = 3
    params.adaptiveThreshWinSizeMax = 33
    params.adaptiveThreshWinSizeStep = 4
    params.adaptiveThreshConstant = 7
    params.minMarkerPerimeterRate = 0.008
    params.maxMarkerPerimeterRate = 4.0
    params.polygonalApproxAccuracyRate = 0.05
    params.minCornerDistanceRate = 0.01
    params.minDistanceToBorder = 1
    params.minMarkerDistanceRate = 0.01
    params.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
    return params


def _get_detectors() -> list[tuple[str, cv2.aruco.ArucoDetector | None, Any]]:
    params = _make_detector_params()
    detectors: list[tuple[str, cv2.aruco.ArucoDetector | None, Any]] = []
    for name in ARUCO_DICTS:
        aruco_dict = cv2.aruco.getPredefinedDictionary(getattr(cv2.aruco, name))
        if hasattr(cv2.aruco, 'ArucoDetector'):
            detectors.append((name, cv2.aruco.ArucoDetector(aruco_dict, params), aruco_dict))
        else:
            detectors.append((name, None, aruco_dict))
    return detectors


def _detect_on_gray(
    gray: np.ndarray,
    detectors: list[tuple[str, cv2.aruco.ArucoDetector | None, Any]],
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    scale: float = 1.0,
) -> list[dict[str, Any]]:
    if scale != 1.0:
        proc = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    else:
        proc = gray

    found: list[dict[str, Any]] = []
    params = _make_detector_params()

    for dict_name, detector, aruco_dict in detectors:
        if detector is not None:
            corners, ids, _rejected = detector.detectMarkers(proc)
        else:
            corners, ids, _rejected = cv2.aruco.detectMarkers(
                proc, aruco_dict, parameters=params,
            )

        if ids is None or len(ids) == 0:
            continue

        inv_scale = 1.0 / scale
        for idx, marker_id in enumerate(ids.flatten().tolist()):
            pts = corners[idx][0] * inv_scale
            pts[:, 0] += offset_x
            pts[:, 1] += offset_y
            xs = pts[:, 0]
            ys = pts[:, 1]
            found.append({
                'id': int(marker_id),
                'rect': [float(xs.min()), float(ys.min()), float(xs.max()), float(ys.max())],
                'center': [float(xs.mean()), float(ys.mean())],
                'corners': pts.tolist(),
                'dict': dict_name,
            })

        if found:
            break

    return found


def _dedupe_markers(markers: list[dict[str, Any]], min_dist: float = 24.0) -> list[dict[str, Any]]:
    kept: list[dict[str, Any]] = []
    for marker in sorted(markers, key=lambda item: item['id']):
        cx, cy = marker['center']
        duplicate = False
        for prev in kept:
            px, py = prev['center']
            if np.hypot(cx - px, cy - py) < min_dist:
                duplicate = True
                break
        if not duplicate:
            kept.append(marker)
    kept.sort(key=lambda item: item['id'])
    return kept


def _regions_from_plates(plates: list[dict[str, Any]], w: int, h: int) -> list[tuple[int, int, int, int]]:
    regions: list[tuple[int, int, int, int]] = []
    for plate in plates:
        rect = plate.get('rect') or {}
        rx = float(rect.get('x', 0)) * w
        ry = float(rect.get('y', 0)) * h
        rw = float(rect.get('w', 0)) * w
        rh = float(rect.get('h', 0)) * h
        if rw <= 0 or rh <= 0:
            continue
        x1 = max(0, int(rx - rw * 1.2))
        y1 = max(0, int(ry - rh * 0.8))
        x2 = min(w, int(rx + rw * 2.2))
        y2 = min(h, int(ry + rh * 5.0))
        if x2 - x1 > 20 and y2 - y1 > 20:
            regions.append((x1, y1, x2, y2))
    return regions


def _estimate_distance_m(corners: np.ndarray, w: int, h: int, marker_size_m: float) -> float | None:
    try:
        if hasattr(cv2.aruco, 'estimatePoseSingleMarkers'):
            camera_matrix = np.array(
                [[float(max(w, h)), 0.0, w / 2.0], [0.0, float(max(w, h)), h / 2.0], [0.0, 0.0, 1.0]],
                dtype=np.float64,
            )
            dist_coeffs = np.zeros((5, 1), dtype=np.float64)
            _rvecs, tvecs, _obj = cv2.aruco.estimatePoseSingleMarkers(
                [corners], marker_size_m, camera_matrix, dist_coeffs,
            )
            return float(np.linalg.norm(tvecs[0][0]))

        half = marker_size_m / 2.0
        obj_pts = np.array(
            [[-half, half, 0], [half, half, 0], [half, -half, 0], [-half, -half, 0]],
            dtype=np.float64,
        )
        camera_matrix = np.array(
            [[float(max(w, h)), 0.0, w / 2.0], [0.0, float(max(w, h)), h / 2.0], [0.0, 0.0, 1.0]],
            dtype=np.float64,
        )
        dist_coeffs = np.zeros((4, 1), dtype=np.float64)
        ok, _rvec, tvec = cv2.solvePnP(
            obj_pts, corners.astype(np.float64), camera_matrix, dist_coeffs, flags=cv2.SOLVEPNP_IPPE,
        )
        if ok:
            return float(np.linalg.norm(tvec))
    except Exception:
        return None
    return None


class ArucoEngine:
    def __init__(self, marker_size_m: float = MARKER_SIZE_M):
        self.marker_size_m = marker_size_m
        self.ready = True
        self.error_message = ''
        self._detectors = _get_detectors()

    def detect(
        self,
        img: np.ndarray,
        plates: list[dict[str, Any]] | None = None,
    ) -> list[dict[str, Any]]:
        if img is None or img.size == 0:
            return []

        h, w = img.shape[:2]
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)

        found: list[dict[str, Any]] = []

        try:
            passes: list[tuple[np.ndarray, float, float, float]] = [
                (gray, 1.0, 0.0, 0.0),
                (enhanced, 1.0, 0.0, 0.0),
                (gray, 1.5, 0.0, 0.0),
                (enhanced, 2.0, 0.0, 0.0),
            ]

            plate_regions = _regions_from_plates(plates or [], w, h)
            for x1, y1, x2, y2 in plate_regions:
                crop = gray[y1:y2, x1:x2]
                passes.extend([
                    (crop, 1.0, float(x1), float(y1)),
                    (clahe.apply(crop), 1.5, float(x1), float(y1)),
                    (crop, 2.0, float(x1), float(y1)),
                ])

            for src, scale, ox, oy in passes:
                found.extend(_detect_on_gray(src, self._detectors, ox, oy, scale))
                if found:
                    break

            found = _dedupe_markers(found)
        except Exception as exc:
            self.error_message = str(exc)
            return []

        results: list[dict[str, Any]] = []
        for item in found:
            marker_id = int(item['id'])
            if marker_id not in ALLOWED_ARUCO_IDS:
                continue
            corners = np.array(item['corners'], dtype=np.float32)
            distance_m = _estimate_distance_m(corners, w, h, self.marker_size_m)
            results.append({
                'id': marker_id,
                'rect': item['rect'],
                'center': item['center'],
                'corners': item['corners'],
                'distance_m': distance_m,
            })

        if results:
            print(f'[aruco] 检测到 {len(results)} 个标记: {[r["id"] for r in results]}')
        return results

    def to_client_payload(self, img: np.ndarray, results: list[dict[str, Any]]) -> list[dict[str, Any]]:
        h, w = img.shape[:2]
        markers = []
        for item in results:
            x1, y1, x2, y2 = item['rect']
            cx, cy = item['center']
            markers.append({
                'id': item['id'],
                'rect': {
                    'x': round(x1 / w, 4),
                    'y': round(y1 / h, 4),
                    'w': round((x2 - x1) / w, 4),
                    'h': round((y2 - y1) / h, 4),
                },
                'center': {
                    'x': round(cx / w, 4),
                    'y': round(cy / h, 4),
                },
                'distance_m': round(item['distance_m'], 3) if item.get('distance_m') is not None else None,
            })
        return markers
