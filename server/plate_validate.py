"""车牌号格式校验：须为「1 个汉字 + 6 或 7 位字母/数字」。"""

from __future__ import annotations

import re

# 汉字开头，后接 6～7 位字母或数字（不含 # 等占位符）
_PLATE_RE = re.compile(r'^[\u4e00-\u9fff][A-Za-z0-9]{6,7}$')


def normalize_plate_no(plate_no: str | None) -> str:
    text = (plate_no or '').strip()
    for ch in ('#', '·', '•', '・', '.', ' ', '-', '_'):
        text = text.replace(ch, '')
    return text


def is_valid_plate_no(plate_no: str | None) -> bool:
    """仅当格式合法时允许写入车牌记录/车位绑定。"""
    normalized = normalize_plate_no(plate_no)
    if not normalized:
        return False
    return _PLATE_RE.fullmatch(normalized) is not None
