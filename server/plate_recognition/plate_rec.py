import cv2
import numpy as np
import torch

from .plateNet import myNet_ocr_color

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
color = ['黑色', '蓝色', '绿色', '白色', '黄色']
plateName = r'#京沪津渝冀晋蒙辽吉黑苏浙皖闽赣鲁豫鄂湘粤桂琼川贵云藏陕甘青宁新学警港澳挂使领民航危0123456789ABCDEFGHJKLMNPQRSTUVWXYZ险品'
mean_value, std_value = (0.588, 0.193)


def decode_plate(preds):
    pre = 0
    new_preds = []
    index = []
    for i in range(len(preds)):
        if preds[i] != 0 and preds[i] != pre:
            new_preds.append(preds[i])
            index.append(i)
            pre = preds[i]
    return new_preds, index


def image_processing(img, dev):
    img = cv2.resize(img, (168, 48))
    img = np.reshape(img, (48, 168, 3))
    img = img.astype(np.float32)
    img = (img / 255.0 - mean_value) / std_value
    img = img.transpose([2, 0, 1])
    tensor = torch.from_numpy(img).to(dev).view(1, 3, 48, 168)
    return tensor


def get_plate_result(img, dev, model, is_color=False):
    input_tensor = image_processing(img, dev)
    if is_color:
        preds, color_preds = model(input_tensor)
        color_preds = torch.softmax(color_preds, dim=-1)
        color_conf, color_index = torch.max(color_preds, dim=-1)
        color_conf = color_conf.item()
    else:
        preds = model(input_tensor)

    preds = torch.softmax(preds, dim=-1)
    prob, index = preds.max(dim=-1)
    index = index.view(-1).detach().cpu().numpy()
    prob = prob.view(-1).detach().cpu().numpy()

    new_preds, new_index = decode_plate(index)
    prob = prob[new_index]
    plate = ''.join(plateName[i] for i in new_preds)

    if is_color:
        return plate, prob, color[color_index], color_conf
    return plate, prob


def init_model(dev, model_path, is_color=False):
    checkpoint = torch.load(model_path, map_location=dev, weights_only=False)
    model_state = checkpoint['state_dict']
    cfg = checkpoint['cfg']
    color_classes = 5 if is_color else 0
    model = myNet_ocr_color(
        num_classes=len(plateName),
        export=True,
        cfg=cfg,
        color_num=color_classes,
    )
    model.load_state_dict(model_state, strict=False)
    model.to(dev)
    model.eval()
    return model
