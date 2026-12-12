"""渲染通用工具：时间换算、尺寸对齐、画布推断、媒体路径映射与资源释放。"""
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .constants import (
    DEFAULT_OUTPUT_ASPECT_RATIO,
    DEFAULT_OUTPUT_MAX_DIMENSION_PX,
    MAX_MEDIA_DIMENSION_PX,
    MILLISECONDS_PER_SECOND,
)
from .moviepy_compat import ImageClip


def close_quietly(obj: Any) -> None:
    """静默关闭 MoviePy 剪辑，忽略关闭过程中的异常。"""
    try:
        if obj is not None:
            obj.close()
    except Exception:
        pass


class ClipScope:
    """集中登记需要关闭的剪辑，退出时按后进先出顺序释放，避免重复/遗漏关闭。"""

    def __init__(self) -> None:
        self._clips: List[Any] = []
        self._seen_ids: set[int] = set()

    def track(self, clip: Any) -> Any:
        """登记一个剪辑（同一对象只登记一次），并原样返回便于链式使用。"""
        if clip is not None and id(clip) not in self._seen_ids:
            self._seen_ids.add(id(clip))
            self._clips.append(clip)
        return clip

    def close(self) -> None:
        while self._clips:
            close_quietly(self._clips.pop())

    def __enter__(self) -> "ClipScope":
        return self

    def __exit__(self, *exc_info: Any) -> bool:
        self.close()
        return False


def milliseconds_to_seconds(value: Any) -> float:
    """把毫秒值换算为秒，供 moviepy 时间轴使用。"""
    try:
        return float(value) / MILLISECONDS_PER_SECOND
    except Exception:
        return 0.0


def clamp_int(value: float, minimum: int, maximum: int) -> int:
    """把整数限制在给定的最小值与最大值区间内。"""
    return int(max(minimum, min(maximum, round(value))))


def make_even(value: int) -> int:
    """把尺寸调整为不小于 2 的偶数，避免编码器因奇数宽高失败。"""
    v = int(value)
    if v < 2:
        v = 2
    if v % 2 == 1:
        v -= 1
    return max(2, v)


def parse_aspect_ratio(value: Any) -> Optional[float]:
    """
    解析宽高比，接受 "16:9"、浮点数或 (w, h) 元组。

    Returns:
        Optional[float]: 解析成功返回宽高比值，否则返回 None。
    """
    if value is None:
        return None

    if isinstance(value, (int, float)):
        r = float(value)
        return r if r > 0 else None

    if isinstance(value, str):
        text = value.strip()
        if ":" in text:
            parts = text.split(":")
            if len(parts) == 2:
                try:
                    w = float(parts[0].strip())
                    h = float(parts[1].strip())
                    if w > 0 and h > 0:
                        return w / h
                except Exception:
                    return None
        else:
            try:
                r = float(text)
                return r if r > 0 else None
            except Exception:
                return None

    if isinstance(value, (tuple, list)) and len(value) == 2:
        try:
            w = float(value[0])
            h = float(value[1])
            if w > 0 and h > 0:
                return w / h
        except Exception:
            return None

    return None


def resolve_output_canvas_size(
    *,
    aspect_ratio: Any = None,
    output_max_dimension_px: Any = DEFAULT_OUTPUT_MAX_DIMENSION_PX,
    video_items: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[int, int]:
    """
    计算输出画布尺寸。

    Requirement:
      1) output aspect ratio decided by inputs
      2) output max dimension px decided by inputs
    """

    # Adaptively select the canvas size based on the proportion of the size of the material.
    def find_dominant_aspect_ratio(ratios: List[float]) -> Optional[float]:
        if not ratios:
            return None
        standard_ratios = [9 / 16, 3 / 4, 1.0, 4 / 3, 16 / 9]
        counts = [0] * len(standard_ratios)

        for r in ratios:
            idx = min(range(len(standard_ratios)), key=lambda i: abs(standard_ratios[i] - r))
            counts[idx] += 1

        # apply max count idx
        max_count = max(counts)
        max_count_idx = counts.index(max_count)

        return standard_ratios[max_count_idx]

    items = video_items or []

    # Specify the aspect ratio and the longest side
    ratio = (
        parse_aspect_ratio(aspect_ratio)
        or find_dominant_aspect_ratio(
            [item.get("size")[0] / item.get("size")[1] for item in items if item and item.get("size")]
        )
        or DEFAULT_OUTPUT_ASPECT_RATIO
    )

    max_dim = output_max_dimension_px
    try:
        max_dim = int(max_dim)
    except Exception:
        max_dim = DEFAULT_OUTPUT_MAX_DIMENSION_PX
    max_dim = max(2, min(MAX_MEDIA_DIMENSION_PX, max_dim))

    if ratio >= 1.0:
        width = max_dim
        height = max(2, int(round(width / ratio)))
    else:
        height = max_dim
        width = max(2, int(round(height * ratio)))

    return (make_even(width), make_even(height))


def build_media_id_to_path_map(load_media: Dict[str, Any]) -> Dict[str, str]:
    """把 load_media 结果整理成 media_id -> 本地路径 的映射。"""
    mapping: Dict[str, str] = {}
    for item in (load_media.get("videos") or []) + (load_media.get("images") or []):
        media_id = item.get("media_id")
        path = item.get("path")
        if media_id and path:
            mapping[media_id] = path
    return mapping


def is_image_file(path: str) -> bool:
    """按扩展名判断素材是否为图片。"""
    try:
        return Path(path).suffix.lower() in {".png", ".jpg", ".jpeg", ".bmp", ".webp", ".tif", ".tiff"}
    except Exception:
        return False


def make_mask_clip(mask: np.ndarray) -> ImageClip:
    """把 alpha 数组包装成 MoviePy mask；兼容 is_mask / ismask 两种参数名。"""
    # moviepy versions may accept is_mask / ismask
    try:
        return ImageClip(mask, is_mask=True)
    except TypeError:  # pragma: no cover
        return ImageClip(mask, ismask=True)


def center_crop_calc(canvas_size: Tuple[int, int], media_size: Tuple[int, int]) -> Tuple[int, int, int, int]:
    """计算居中裁剪框，返回 (x0, y0, x1, y1)。"""
    # unpack sizes
    canvas_width, canvas_height = canvas_size
    media_width, media_height = media_size

    canvas_ratio = canvas_width / canvas_height
    media_ratio = media_width / media_height

    if media_ratio > canvas_ratio:
        # crop left and right
        crop_width = int(media_height * canvas_ratio)
        x1 = (media_width - crop_width) // 2
        return x1, 0, x1 + crop_width, media_height

    elif media_ratio < canvas_ratio:
        # crop top and bottom
        crop_height = int(media_width / canvas_ratio)
        y1 = (media_height - crop_height) // 2
        return 0, y1, media_width, y1 + crop_height

    else:
        # same ratio, no crop
        return 0, 0, media_width, media_height
