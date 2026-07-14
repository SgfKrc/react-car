# 车牌识别推理服务

基于 `YOLOv5-LPRNet-Licence-Recognition-master`（你已调通的本地摄像头识别代码）。

## 启动

```bash
cd car-control-react
pip install -r server/requirements.txt
npm run inference    # 推理服务 8899
npm run bridge       # TCP 桥接 8888
npm run dev          # 前端 5173
```

## 服务地址

- 视频代理：`http://localhost:8899/video/stream?ip=小车IP&port=6500`
- WebSocket：`ws://localhost:8899/ws/plate`

## 模型文件

放在 `car-control-react/` 目录：

| 文件 | 用途 |
|------|------|
| `yolov5_best.pt` | YOLOv5 车牌检测 |
| `plate_rec_color.pth` | 车牌号码 + 颜色识别 |

## 工作流程

1. 推理服务拉取小车 MJPEG 视频流
2. YOLOv5 检测车牌位置
3. plate_rec_color 识别车牌号码和颜色
4. WebSocket 推送结果，前端在视频上绘制绿框和车牌文字
