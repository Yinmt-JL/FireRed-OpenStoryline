"""颜色解析与用户语义颜色匹配，供字幕/悬浮文字共用。"""
import re
from typing import Any, Optional, Tuple

RGBA = Tuple[int, int, int, int]

_HEX_PATTERN = re.compile(r"^#?([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$")
_HEX_SEARCH_PATTERN = re.compile(r"#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?")

# 用户常用中文颜色词 → RGBA；按顺序匹配，先命中先返回。
COLOR_KEYWORDS: Tuple[Tuple[str, RGBA], ...] = (
    ("金", (255, 215, 0, 255)),
    ("黄", (255, 215, 0, 255)),
    ("红", (230, 40, 40, 255)),
    ("橙", (245, 140, 40, 255)),
    ("蓝", (60, 130, 220, 255)),
    ("绿", (60, 180, 90, 255)),
    ("紫", (150, 90, 200, 255)),
    ("粉", (255, 120, 170, 255)),
    ("白", (255, 255, 255, 255)),
    ("黑", (0, 0, 0, 255)),
)


def parse_color(value: Any, default_alpha: int = 255) -> Optional[RGBA]:
    """把 RGBA 元组/列表或 #RRGGBB(#RRGGBBAA) 解析成 RGBA；非法输入返回 None。"""
    if isinstance(value, str):
        matched = _HEX_PATTERN.match(value.strip())
        if not matched:
            return None
        rgb_hex, alpha_hex = matched.group(1), matched.group(2)
        channels = [int(rgb_hex[i:i + 2], 16) for i in (0, 2, 4)]
        alpha = int(alpha_hex, 16) if alpha_hex else default_alpha
        return (channels[0], channels[1], channels[2], alpha)

    if isinstance(value, (list, tuple)) and len(value) in (3, 4):
        try:
            channels = [int(channel) for channel in value]
        except (TypeError, ValueError):
            return None
        alpha = channels[3] if len(channels) == 4 else default_alpha
        return (
            _clamp_channel(channels[0]),
            _clamp_channel(channels[1]),
            _clamp_channel(channels[2]),
            _clamp_channel(alpha),
        )

    return None


def color_from_text(text: Optional[str]) -> Optional[RGBA]:
    """从用户自然语言里提取颜色：优先十六进制，其次中文颜色关键词。"""
    if not text:
        return None

    hex_match = _HEX_SEARCH_PATTERN.search(text)
    if hex_match:
        parsed = parse_color(hex_match.group(0))
        if parsed is not None:
            return parsed

    for keyword, color in COLOR_KEYWORDS:
        if keyword in text:
            return color

    return None


def _clamp_channel(value: int) -> int:
    return max(0, min(255, int(value)))
