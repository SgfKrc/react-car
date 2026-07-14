import cv2
import numpy as np
import torch

from models.plateNet import myNet_ocr_color

PLATE_COLORS = ['黑色', '蓝色', '绿色', '白色', '黄色']
PLATE_NAME = r"#京沪津渝冀晋蒙辽吉黑苏浙皖闽赣鲁豫鄂湘粤桂琼川贵云藏陕甘青宁新学警港澳挂使领民航危0123456789ABCDEFGHJKLMNPQRSTUVWXYZ险品"
MEAN_VALUE, STD_VALUE = 0.588, 0.193


def decode_plate(preds):
    pre = 0
    chars, indices = [], []
    for i, p in enumerate(preds):
        if p != 0 and p != pre:
            chars.append(p)
            indices.append(i)
        pre = p
    return chars, indices


def preprocess_plate(img, device):
    img = cv2.resize(img, (168, 48))
    img = img.astype(np.float32)
    img = (img / 255.0 - MEAN_VALUE) / STD_VALUE
    img = img.transpose(2, 0, 1)
    tensor = torch.from_numpy(img).to(device).unsqueeze(0)
    return tensor


def init_plate_model(model_path, device, is_color=True):
    checkpoint = torch.load(model_path, map_location=device, weights_only=False)
    cfg = checkpoint['cfg']
    color_num = 5 if is_color else 0
    model = myNet_ocr_color(
        num_classes=len(PLATE_NAME),
        export=True,
        cfg=cfg,
        color_num=color_num,
    )
    model.load_state_dict(checkpoint['state_dict'], strict=False)
    model.to(device).eval()
    return model


@torch.no_grad()
def recognize_plate(img, model, device, is_color=True):
    if img is None or img.size == 0:
        return '', '', 0.0

    tensor = preprocess_plate(img, device)
    preds, color_preds = model(tensor)

    preds = torch.softmax(preds, dim=-1)
    prob, index = preds.max(dim=-1)
    index = index.view(-1).detach().cpu().numpy()
    prob = prob.view(-1).detach().cpu().numpy()

    char_ids, keep_idx = decode_plate(index)
    prob = prob[keep_idx]
    plate = ''.join(PLATE_NAME[i] for i in char_ids)

    plate_color = ''
    color_conf = 0.0
    if is_color:
        color_preds = torch.softmax(color_preds, dim=-1)
        color_conf, color_index = torch.max(color_preds, dim=-1)
        color_conf = float(color_conf.item())
        plate_color = PLATE_COLORS[int(color_index.item())]

    return plate, plate_color, color_conf


def crop_plate(im0, xyxy):
    x1, y1, x2, y2 = map(int, xyxy)
    h, w = im0.shape[:2]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    if x2 <= x1 or y2 <= y1:
        return None
    return im0[y1:y2, x1:x2].copy()


def format_plate_label(plate, plate_color='', det_conf=0.0, hide_conf=False):
    plate = plate.replace('#', '').strip()
    if plate_color and plate:
        text = f'{plate_color} {plate}'
    else:
        text = plate or '未知'
    if not hide_conf:
        text = f'{text} {det_conf:.2f}'
    return text
