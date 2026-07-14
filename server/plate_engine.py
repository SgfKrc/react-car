"""车牌检测 + 识别引擎（基于 YOLOv5-LPRNet-Licence-Recognition-master）"""

from __future__ import annotations

import copy
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch

SERVER_DIR = Path(__file__).resolve().parent
ROOT_DIR = SERVER_DIR.parent
REF_LIB_DIR = ROOT_DIR / 'YOLOv5-LPRNet-Licence-Recognition-master'

DEFAULT_DETECT_MODEL = ROOT_DIR / 'yolov5_best.pt'
DEFAULT_REC_MODEL = ROOT_DIR / 'plate_rec_color.pth'

if str(REF_LIB_DIR) not in sys.path:
    sys.path.insert(0, str(REF_LIB_DIR))

from models.experimental import attempt_load  # noqa: E402
from utils.datasets import letterbox  # noqa: E402
from utils.plate_rec import (  # noqa: E402
    crop_plate,
    format_plate_label,
    init_plate_model,
    recognize_plate,
)
from utils.utils import check_img_size, non_max_suppression, scale_coords  # noqa: E402

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')


def validate_model_file(path: Path, min_bytes: int = 100_000) -> bool:
    return path.is_file() and path.stat().st_size >= min_bytes


class PlateEngine:
    def __init__(
        self,
        detect_model_path: str | Path | None = None,
        rec_model_path: str | Path | None = None,
        conf_thres: float = 0.4,
        iou_thres: float = 0.5,
        img_size: int = 640,
    ):
        self.detect_model_path = Path(detect_model_path or DEFAULT_DETECT_MODEL)
        self.rec_model_path = Path(rec_model_path or DEFAULT_REC_MODEL)
        self.conf_thres = conf_thres
        self.iou_thres = iou_thres
        self.img_size = img_size
        self.detect_model = None
        self.rec_model = None
        self.detect_mode = 'none'
        self.ready = False
        self.error_message = ''

    def load(self):
        if not REF_LIB_DIR.exists():
            raise FileNotFoundError(f'参考项目不存在: {REF_LIB_DIR}')

        if not validate_model_file(self.rec_model_path):
            raise FileNotFoundError(f'识别模型无效或不存在: {self.rec_model_path}')

        self.rec_model = init_plate_model(str(self.rec_model_path), device, is_color=True)
        self._load_detect_model()
        self.ready = True

    def _load_detect_model(self):
        if not validate_model_file(self.detect_model_path):
            self.detect_mode = 'opencv'
            self.error_message = (
                f'检测模型无效 ({self.detect_model_path.name})，'
                '已降级为 OpenCV 检测'
            )
            return

        try:
            self.detect_model = attempt_load(str(self.detect_model_path), map_location=device)
            self.detect_model.eval()
            self.detect_mode = 'yolo'
        except Exception as exc:
            self.error_message = f'YOLO 模型加载失败: {exc}'
            self.detect_mode = 'opencv'

    def _preprocess(self, img: np.ndarray):
        orgimg = copy.deepcopy(img)
        h0, w0 = orgimg.shape[:2]
        r = self.img_size / max(h0, w0)
        if r != 1:
            interp = cv2.INTER_AREA if r < 1 else cv2.INTER_LINEAR
            img0 = cv2.resize(orgimg, (int(w0 * r), int(h0 * r)), interpolation=interp)
        else:
            img0 = orgimg

        stride = int(self.detect_model.stride.max())
        imgsz = check_img_size(self.img_size, s=stride)
        img_in = letterbox(img0, new_shape=imgsz)[0]
        img_in = img_in[:, :, ::-1].transpose(2, 0, 1).copy()
        tensor = torch.from_numpy(img_in).to(device).float() / 255.0
        if tensor.ndimension() == 3:
            tensor = tensor.unsqueeze(0)
        return orgimg, tensor

    def _detect_yolo(self, img: np.ndarray) -> list[dict[str, Any]]:
        orgimg, tensor = self._preprocess(img)

        with torch.no_grad():
            pred = self.detect_model(tensor, augment=False)[0]
            pred = non_max_suppression(
                pred,
                self.conf_thres,
                self.iou_thres,
                classes=None,
                agnostic=False,
            )

        results = []
        for det in pred:
            if det is None or not len(det):
                continue

            det[:, :4] = scale_coords(tensor.shape[2:], det[:, :4], orgimg.shape).round()

            for *xyxy, conf, cls in det:
                if int(cls) != 0:
                    continue

                x1, y1, x2, y2 = map(int, xyxy)
                crop = crop_plate(orgimg, xyxy)
                plate_no, plate_color, _ = recognize_plate(
                    crop, self.rec_model, device, is_color=True,
                )
                plate_no = plate_no.replace('#', '').strip()

                results.append({
                    'rect': [x1, y1, x2, y2],
                    'detect_conf': float(conf),
                    'plate_no': plate_no,
                    'plate_color': plate_color,
                    'label': format_plate_label(plate_no, plate_color, float(conf), hide_conf=True),
                })
        return results

    def _detect_opencv(self, img: np.ndarray, conf_thres: float = 0.3) -> list[dict[str, Any]]:
        h, w = img.shape[:2]
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        masks = [
            cv2.inRange(hsv, (100, 80, 60), (140, 255, 255)),
            cv2.inRange(hsv, (15, 80, 80), (40, 255, 255)),
            cv2.inRange(hsv, (35, 40, 40), (90, 255, 255)),
        ]

        detections = []
        for mask in masks:
            mask = cv2.medianBlur(mask, 5)
            contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            for cnt in contours:
                x, y, bw, bh = cv2.boundingRect(cnt)
                area = bw * bh
                if area < 1500 or bw < 60 or bh < 20:
                    continue
                ratio = bw / max(bh, 1)
                if ratio < 2.0 or ratio > 6.5:
                    continue
                conf = min(0.95, area / (w * h) * 8)
                if conf < conf_thres:
                    continue
                detections.append(([x, y, x + bw, y + bh], conf))

        detections.sort(key=lambda item: item[1], reverse=True)
        results = []
        for xyxy, conf in detections[:3]:
            crop = crop_plate(img, xyxy)
            plate_no, plate_color, _ = recognize_plate(
                crop, self.rec_model, device, is_color=True,
            )
            plate_no = plate_no.replace('#', '').strip()
            x1, y1, x2, y2 = map(int, xyxy)
            results.append({
                'rect': [x1, y1, x2, y2],
                'detect_conf': float(conf),
                'plate_no': plate_no,
                'plate_color': plate_color,
                'label': format_plate_label(plate_no, plate_color, float(conf), hide_conf=True),
            })
        return results

    def detect_and_recognize(self, img: np.ndarray) -> list[dict[str, Any]]:
        if self.rec_model is None:
            raise RuntimeError('模型未加载，请先调用 load()')

        if self.detect_mode == 'yolo':
            return self._detect_yolo(img)
        return self._detect_opencv(img)

    def to_client_payload(self, img: np.ndarray, results: list[dict[str, Any]]) -> dict[str, Any]:
        h, w = img.shape[:2]
        plates = []
        for item in results:
            x1, y1, x2, y2 = item['rect']
            plates.append({
                'rect': {
                    'x': round(x1 / w, 4),
                    'y': round(y1 / h, 4),
                    'w': round((x2 - x1) / w, 4),
                    'h': round((y2 - y1) / h, 4),
                },
                'plate_no': item.get('plate_no', ''),
                'plate_color': item.get('plate_color', ''),
                'detect_conf': item.get('detect_conf', 0),
                'label': item.get('label', item.get('plate_no', '')),
            })
        return {
            'frame_width': w,
            'frame_height': h,
            'plates': plates,
            'detect_mode': self.detect_mode,
            'warning': self.error_message,
        }
