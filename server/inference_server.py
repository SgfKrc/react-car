"""
车牌实时识别推理服务
- 代理小车 MJPEG 视频流（解决浏览器跨域）
- WebSocket 推送检测结果
- 使用 yolov5_best.pt + plate_rec_color.pth

启动: python server/inference_server.py
"""

from __future__ import annotations

import asyncio
import json
import sys
import threading
import time
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2
import numpy as np
import uvicorn
from fastapi import Body, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from plate_engine import PlateEngine
from plate_recorder import PlateRecorder
from aruco_engine import ArucoEngine
from spot_binder import SpotBinder, attach_plate_scan_times, bind_plates_to_arucos

INFERENCE_PORT = 8899
DEFAULT_CAR_IP = '192.168.43.169'
DEFAULT_VIDEO_PORT = 6500
DEFAULT_POSE_PORT = 6400

# 常见 MJPEG 路径（不含 /index2，那是 HTML 页面不是视频流）
STREAM_CANDIDATES = [
    '/video_feed',
    '/video',
    '/stream',
    '/?action=stream',
    '/cam.mjpg',
]

engine = PlateEngine()
aruco_engine = ArucoEngine()
plate_recorder = PlateRecorder()
spot_binder = SpotBinder()
engine_lock = threading.Lock()
frame_lock = threading.Lock()

state: dict[str, Any] = {
    'car_ip': DEFAULT_CAR_IP,
    'video_port': DEFAULT_VIDEO_PORT,
    'pose_port': DEFAULT_POSE_PORT,
    'stream_url': '',
    'running': False,
    'fps': 0.0,
    'last_result': {'plates': [], 'arucos': [], 'bindings': [], 'detect_mode': 'none', 'warning': ''},
    'clients': set(),
    'infer_interval': 0.25,  # 约 4 FPS 推理，减轻 CPU 压力
    'latest_jpeg': None,
    'has_frame': False,
}


def build_stream_urls(ip: str, port: int) -> list[str]:
    base = f'http://{ip}:{port}'
    return [base + path for path in STREAM_CANDIDATES]


def open_video_capture(ip: str, port: int) -> tuple[cv2.VideoCapture | None, str]:
    for url in build_stream_urls(ip, port):
        cap = cv2.VideoCapture(url)
        if cap.isOpened():
            ok, frame = cap.read()
            if ok and frame is not None:
                return cap, url
        cap.release()
    return None, ''


def mask_top_left_overlay(frame: np.ndarray) -> np.ndarray:
    """遮盖小车视频流左上角的帧率水印，避免被误检为车牌。"""
    out = frame.copy()
    h, w = out.shape[:2]
    mask_h = min(max(int(h * 0.1), 32), h // 3)
    mask_w = min(max(int(w * 0.18), 140), w // 2)

    sample = out[mask_h:min(mask_h * 2, h), mask_w:min(mask_w * 2, w)]
    if sample.size:
        fill = sample.mean(axis=(0, 1)).astype(np.uint8)
        out[0:mask_h, 0:mask_w] = fill
    else:
        out[0:mask_h, 0:mask_w] = 0
    return out


def broadcast_result(payload: dict[str, Any]):
    state['last_result'] = payload
    dead = []
    for ws in list(state['clients']):
        try:
            asyncio.run_coroutine_threadsafe(ws.send_json(payload), app.state.loop)
        except Exception:
            dead.append(ws)
    for ws in dead:
        state['clients'].discard(ws)


def inference_loop():
    cap = None
    stream_url = ''
    last_infer = 0.0

    while state['running']:
        if cap is None or not cap.isOpened():
            cap, stream_url = open_video_capture(state['car_ip'], state['video_port'])
            state['stream_url'] = stream_url
            if cap is None:
                broadcast_result({
                    'plates': [],
                    'arucos': [],
                    'bindings': [],
                    'detect_mode': engine.detect_mode,
                    'warning': f'无法连接视频流 {state["car_ip"]}:{state["video_port"]}',
                    'error': True,
                })
                time.sleep(2)
                continue

        ok, frame = cap.read()
        if not ok or frame is None:
            cap.release()
            cap = None
            with frame_lock:
                state['latest_jpeg'] = None
                state['has_frame'] = False
            time.sleep(0.5)
            continue

        frame = mask_top_left_overlay(frame)

        ok, buf = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        if ok:
            with frame_lock:
                state['latest_jpeg'] = buf.tobytes()
                state['has_frame'] = True

        now = time.time()
        if now - last_infer >= state['infer_interval']:
            last_infer = now
            try:
                with engine_lock:
                    results = engine.detect_and_recognize(frame)
                    payload = engine.to_client_payload(frame, results)
                    aruco_results = aruco_engine.detect(frame, plates=payload.get('plates', []))
                    payload['arucos'] = aruco_engine.to_client_payload(frame, aruco_results)
                    payload['bindings'] = bind_plates_to_arucos(
                        payload.get('plates', []),
                        payload.get('arucos', []),
                    )
                payload['timestamp'] = now
                payload['stream_url'] = stream_url
                plate_recorder.update(payload.get('plates', []), now)
                spot_binder.update(payload.get('bindings', []), now)
                payload['plate_records'] = plate_recorder.get_records()
                payload['spot_bindings'] = attach_plate_scan_times(
                    spot_binder.get_records(),
                    payload['plate_records'],
                )
                payload['bindings'] = attach_plate_scan_times(
                    payload.get('bindings', []),
                    payload['plate_records'],
                )
                broadcast_result(payload)
            except Exception as exc:
                broadcast_result({
                    'plates': [],
                    'arucos': [],
                    'bindings': [],
                    'detect_mode': engine.detect_mode,
                    'warning': str(exc),
                    'error': True,
                    'timestamp': now,
                })

        state['fps'] = 1.0 / max(now - state.get('_last_frame_ts', now), 1e-6)
        state['_last_frame_ts'] = now
        time.sleep(0.01)

    if cap is not None:
        cap.release()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.loop = asyncio.get_running_loop()
    try:
        with engine_lock:
            engine.load()
        print(f'[inference] 识别模型已加载，检测模式: {engine.detect_mode}')
        if engine.error_message:
            print(f'[inference] 警告: {engine.error_message}')
    except Exception as exc:
        print(f'[inference] 模型加载失败: {exc}')

    state['running'] = True
    thread = threading.Thread(target=inference_loop, daemon=True)
    thread.start()
    print(f'[inference] 服务已启动 http://localhost:{INFERENCE_PORT}')
    yield
    state['running'] = False
    thread.join(timeout=2)


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],
    allow_methods=['*'],
    allow_headers=['*'],
)


@app.get('/api/health')
def health():
    return {
        'ok': engine.ready,
        'detect_mode': engine.detect_mode,
        'aruco_ready': aruco_engine.ready,
        'marker_size_mm': 101,
        'aruco_dict': 'DICT_4X4_50',
        'warning': engine.error_message,
        'car_ip': state['car_ip'],
        'video_port': state['video_port'],
        'stream_url': state['stream_url'],
    }


@app.post('/api/config')
async def set_config(body: dict[str, Any]):
    ip = body.get('ip', state['car_ip'])
    port = int(body.get('video_port', state['video_port']))
    pose_port = int(body.get('pose_port', state['pose_port']))
    interval = float(body.get('infer_interval', state['infer_interval']))
    state['car_ip'] = ip
    state['video_port'] = port
    state['pose_port'] = pose_port
    state['infer_interval'] = max(0.1, min(interval, 2.0))
    return {'ok': True, 'car_ip': ip, 'video_port': port, 'pose_port': pose_port}


def _request_car_api(
    path: str,
    ip: str,
    port: int,
    method: str = 'GET',
    body: dict[str, Any] | None = None,
    timeout: int = 15,
) -> Any:
    url = f'http://{ip}:{port}{path}'
    payload = None
    headers: dict[str, str] = {}
    if body is not None:
        payload = json.dumps(body).encode('utf-8')
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=payload, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            content_type = resp.headers.get('Content-Type', '')
            raw = resp.read()
            if 'application/json' in content_type:
                return json.loads(raw.decode('utf-8'))
            return raw
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode('utf-8', errors='replace')
        raise HTTPException(status_code=exc.code, detail=detail or str(exc)) from exc
    except urllib.error.URLError as exc:
        raise HTTPException(
            status_code=502,
            detail=f'无法连接小车 API {url}: {exc.reason or exc}',
        ) from exc


@app.get('/api/car_pose')
def car_pose(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    state['car_ip'] = ip
    state['pose_port'] = port
    url = f'http://{ip}:{port}/api/pose'
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            return json.loads(resp.read().decode('utf-8'))
    except urllib.error.URLError as exc:
        raise HTTPException(
            status_code=502,
            detail=f'无法连接小车位姿服务 {url}: {exc.reason or exc}',
        ) from exc


@app.get('/api/mapping/status')
def mapping_status(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/mapping/status', ip, port)


@app.get('/api/slam/status')
def slam_status(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/slam/status', ip, port)


@app.post('/api/slam/start')
def slam_start(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/slam/start', ip, port, method='POST', timeout=30)


@app.post('/api/slam/stop')
def slam_stop(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/slam/stop', ip, port, method='POST', timeout=30)


@app.get('/api/map/info')
def map_info(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/map/info', ip, port)


@app.post('/api/map/save')
def map_save(
    body: dict[str, Any] = Body(...),
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/map/save', ip, port, method='POST', body=body, timeout=60)


@app.get('/api/trajectory')
def trajectory(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/trajectory', ip, port)


@app.post('/api/trajectory/clear')
def trajectory_clear(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
):
    return _request_car_api('/api/trajectory/clear', ip, port, method='POST')


@app.get('/api/trajectory/export')
def trajectory_export(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_POSE_PORT),
    format: str = Query('csv'),
):
    from fastapi.responses import Response

    data = _request_car_api(f'/api/trajectory/export?format={format}', ip, port)
    if isinstance(data, bytes):
        media = 'text/csv' if format == 'csv' else 'application/json'
        filename = f'trajectory.{format}'
        return Response(
            content=data,
            media_type=media,
            headers={'Content-Disposition': f'attachment; filename="{filename}"'},
        )
    return data


@app.get('/api/last_result')
def last_result():
    return state['last_result']


@app.get('/api/spot_bindings')
def spot_bindings(limit: int = Query(50, ge=1, le=500)):
    log_file = spot_binder.log_file
    records = spot_binder.get_records()
    if log_file.exists() and not records:
        lines = log_file.read_text(encoding='utf-8').splitlines()
        for line in lines[-limit:]:
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return {'records': records[-limit:], 'file': str(log_file)}


@app.get('/api/plate_records')
def plate_records(limit: int = Query(50, ge=1, le=500)):
    log_file = plate_recorder.log_file
    if not log_file.exists():
        return {'records': [], 'file': str(log_file)}
    lines = log_file.read_text(encoding='utf-8').splitlines()
    records = []
    for line in lines[-limit:]:
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return {'records': records, 'file': str(log_file)}


@app.get('/video/stream')
def video_stream(
    ip: str = Query(DEFAULT_CAR_IP),
    port: int = Query(DEFAULT_VIDEO_PORT),
):
    # 复用推理线程的帧，避免对小车发起第二路视频连接
    state['car_ip'] = ip
    state['video_port'] = port

    def generate():
        last_sent = None
        while state['running']:
            with frame_lock:
                data = state['latest_jpeg']
            if data and data is not last_sent:
                last_sent = data
                yield (
                    b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + data + b'\r\n'
                )
            time.sleep(0.04)

    return StreamingResponse(
        generate(),
        media_type='multipart/x-mixed-replace; boundary=frame',
    )


@app.websocket('/ws/plate')
async def ws_plate(websocket: WebSocket):
    await websocket.accept()
    state['clients'].add(websocket)
    await websocket.send_json(state['last_result'])
    try:
        while True:
            msg = await websocket.receive_text()
            try:
                data = json.loads(msg)
                if data.get('type') == 'config':
                    state['car_ip'] = data.get('ip', state['car_ip'])
                    state['video_port'] = int(data.get('video_port', state['video_port']))
                    state['pose_port'] = int(data.get('pose_port', state['pose_port']))
            except json.JSONDecodeError:
                pass
    except WebSocketDisconnect:
        pass
    finally:
        state['clients'].discard(websocket)


if __name__ == '__main__':
    uvicorn.run(app, host='0.0.0.0', port=INFERENCE_PORT, log_level='info')
