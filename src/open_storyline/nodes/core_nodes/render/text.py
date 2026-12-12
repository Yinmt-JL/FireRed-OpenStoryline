"""文字渲染：把文字样式、位置与排期解耦，字幕只是其中一种预设。"""
import os
from dataclasses import dataclass, replace
from typing import Any, Dict, List, Optional, Tuple, Union

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .constants import (
    SUBTITLE_BASE_HEIGHT_PX,
    SUBTITLE_FONT_COLOR,
    SUBTITLE_FONT_SIZE_AT_BASE,
    SUBTITLE_FONT_SIZE_MAX,
    SUBTITLE_FONT_SIZE_MIN,
    SUBTITLE_MARGIN_BOTTOM_AT_BASE,
    SUBTITLE_MARGIN_BOTTOM_MAX,
    SUBTITLE_MARGIN_BOTTOM_MIN,
    SUBTITLE_MAX_WIDTH_RATIO,
    SUBTITLE_PADDING_X,
    SUBTITLE_PADDING_Y,
    SUBTITLE_STROKE_COLOR,
    SUBTITLE_STROKE_WIDTH_AT_BASE,
    SUBTITLE_STROKE_WIDTH_MAX,
    SUBTITLE_STROKE_WIDTH_MIN,
)
from .moviepy_compat import ImageClip
from .units import clamp_int, make_mask_clip, milliseconds_to_seconds

Position = Tuple[Union[int, str], Union[int, str]]


@dataclass(frozen=True)
class TextStyle:
    """文字样式；字号/描边为像素值，字幕场景由 scale_text_style 按画布高度缩放。"""

    font_name: Optional[str] = None
    font_size: int = SUBTITLE_FONT_SIZE_AT_BASE
    color: Tuple[int, int, int, int] = SUBTITLE_FONT_COLOR
    stroke_width: int = SUBTITLE_STROKE_WIDTH_AT_BASE
    stroke_color: Tuple[int, int, int, int] = SUBTITLE_STROKE_COLOR
    align: str = "center"
    max_width_ratio: float = SUBTITLE_MAX_WIDTH_RATIO
    padding_x: int = SUBTITLE_PADDING_X
    padding_y: int = SUBTITLE_PADDING_Y
    bg_color: Optional[Tuple[int, int, int, int]] = None


@dataclass(frozen=True)
class TextPlacement:
    """文字位置：九宫格锚点 + 距对应边的像素偏移（bottom/top 指上下边距，left/right 指左右边距）。"""

    anchor: str = "bottom-center"
    offset_x: int = 0
    offset_y: int = 0


class FontResolver:
    """按字体名解析字体文件路径，并缓存已加载的 ImageFont。"""

    def __init__(self, font_info: Optional[List[Dict[str, str]]] = None) -> None:
        self._name_to_path: Dict[str, str] = {
            font["font_name"]: font.get("font_path", "") for font in (font_info or [])
        }
        self._font_cache: Dict[Tuple[str, int], ImageFont.FreeTypeFont] = {}

    def path_for(self, font_name: Optional[str]) -> Optional[str]:
        """返回字体名对应的文件路径；未知字体返回 None。"""
        if not font_name:
            return None
        return self._name_to_path.get(font_name) or None

    def get_font(self, font_name: Optional[str], font_size: int) -> ImageFont.FreeTypeFont:
        """加载并缓存字体；路径缺失或加载失败时回退到默认字体。"""
        path = self.path_for(font_name)
        cache_key = (path or "", font_size)
        cached = self._font_cache.get(cache_key)
        if cached is not None:
            return cached

        font: ImageFont.FreeTypeFont
        try:
            if path and os.path.exists(path):
                font = ImageFont.truetype(font=path, size=font_size)
            else:
                font = ImageFont.load_default()
        except Exception:
            font = ImageFont.load_default()

        self._font_cache[cache_key] = font
        return font


def resolve_position(
    placement: TextPlacement,
    clip_size: Tuple[int, int],
    canvas_size: Tuple[int, int],
) -> Position:
    """把九宫格锚点 + 偏移换算成 moviepy 可用的位置（居中方向保留 "center" 交给 moviepy）。"""
    canvas_w, canvas_h = canvas_size
    clip_w, clip_h = clip_size
    anchor = placement.anchor or "bottom-center"

    if "-" in anchor:
        vertical, horizontal = anchor.split("-", 1)
    elif anchor in ("top", "bottom", "left", "right"):
        vertical, horizontal = (anchor, "center") if anchor in ("top", "bottom") else ("center", anchor)
    else:
        vertical, horizontal = "center", "center"

    if horizontal == "left":
        x: Union[int, str] = max(0, placement.offset_x)
    elif horizontal == "right":
        x = max(0, canvas_w - placement.offset_x - clip_w)
    else:
        x = "center"

    if vertical == "bottom":
        y: Union[int, str] = max(0, canvas_h - placement.offset_y - clip_h)
    elif vertical == "top":
        y = max(0, placement.offset_y)
    else:
        y = "center" if placement.offset_y == 0 else max(0, (canvas_h - clip_h) // 2 + placement.offset_y)

    return (x, y)


def scale_text_style(style: TextStyle, canvas_h: int) -> TextStyle:
    """按 1080 基准高度缩放字号与描边，并套用字幕的字号/描边上下限。"""
    scale = (canvas_h / SUBTITLE_BASE_HEIGHT_PX) if canvas_h > 0 else 1.0
    return replace(
        style,
        font_size=clamp_int(style.font_size * scale, SUBTITLE_FONT_SIZE_MIN, SUBTITLE_FONT_SIZE_MAX),
        stroke_width=clamp_int(
            style.stroke_width * scale, SUBTITLE_STROKE_WIDTH_MIN, SUBTITLE_STROKE_WIDTH_MAX
        ),
    )


class PillowTextRenderer:
    """用 Pillow 绘制文字图像并包装成带时间窗的 ImageClip。"""

    def __init__(self, font_resolver: FontResolver) -> None:
        self._resolver = font_resolver

    def render_subtitles(
        self,
        subtitle_items: List[Dict[str, Any]],
        *,
        video_size: Tuple[int, int],
        font_color: Tuple[int, int, int, int],
        **kwargs,
    ) -> List[ImageClip]:
        """字幕预设：底部居中、统一全局样式，行为与旧字幕渲染器保持一致。"""
        font_name = kwargs.get("font_name")
        if not self._resolver.path_for(font_name):
            return []

        canvas_h = video_size[1]
        scale = (canvas_h / SUBTITLE_BASE_HEIGHT_PX) if canvas_h > 0 else 1.0

        font_size: int = kwargs.get("font_size") or SUBTITLE_FONT_SIZE_AT_BASE
        margin_bottom: int = kwargs.get("margin_bottom") or SUBTITLE_MARGIN_BOTTOM_AT_BASE
        stroke_width: int = kwargs.get("stroke_width") or SUBTITLE_STROKE_WIDTH_AT_BASE
        stroke_color: Tuple = kwargs.get("stroke_color") or SUBTITLE_STROKE_COLOR

        margin_bottom = clamp_int(
            margin_bottom * scale, SUBTITLE_MARGIN_BOTTOM_MIN, SUBTITLE_MARGIN_BOTTOM_MAX
        )

        style = scale_text_style(
            TextStyle(
                font_name=font_name,
                font_size=font_size,
                color=font_color,
                stroke_width=stroke_width,
                stroke_color=stroke_color,
            ),
            canvas_h,
        )
        placement = TextPlacement(anchor="bottom-center", offset_y=margin_bottom)

        return self.render_texts(
            subtitle_items,
            canvas_size=video_size,
            style=style,
            placement=placement,
        )

    def render_texts(
        self,
        items: List[Dict[str, Any]],
        *,
        canvas_size: Tuple[int, int],
        style: TextStyle,
        placement: TextPlacement,
    ) -> List[ImageClip]:
        """渲染任意文字条目：每条取 text 与 timeline_window，位置与样式一致。"""
        clips: List[ImageClip] = []
        for item in items:
            text = str(item.get("text", "")).strip()
            tw = item.get("timeline_window", {}) or {}
            start_s = milliseconds_to_seconds(tw.get("start", 0.0))
            end_s = milliseconds_to_seconds(tw.get("end", 0.0))

            clip = self.render_item(
                text,
                start_s=start_s,
                end_s=end_s,
                canvas_size=canvas_size,
                style=style,
                placement=placement,
            )
            if clip is not None:
                clips.append(clip)

        return clips

    def render_item(
        self,
        text: str,
        *,
        start_s: float,
        end_s: float,
        canvas_size: Tuple[int, int],
        style: TextStyle,
        placement: TextPlacement,
    ) -> Optional[ImageClip]:
        """渲染单条文字；空文本或非正时长返回 None。"""
        dur = end_s - start_s
        if not text or dur <= 0:
            return None

        canvas_w, _ = canvas_size
        max_text_w = max(1, int(canvas_w * style.max_width_ratio))
        rgb_arr, alpha_mask = self.draw_text_image(
            text, style=style, max_width_px=max_text_w
        )

        clip = ImageClip(rgb_arr).with_mask(make_mask_clip(alpha_mask))
        position = resolve_position(placement, (rgb_arr.shape[1], rgb_arr.shape[0]), canvas_size)
        return clip.with_start(start_s).with_duration(dur).with_position(position)

    def draw_text_image(
        self,
        text: str,
        *,
        style: TextStyle,
        max_width_px: int,
    ) -> Tuple[np.ndarray, np.ndarray]:
        """把文本绘制成 RGB 数组与 alpha 掩码；可单独测试排版效果。"""
        font = self._resolver.get_font(style.font_name, style.font_size)

        wrapped = self._wrap_text_by_width(text, font, max_width_px)

        measure = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
        draw = ImageDraw.Draw(measure)
        bbox = draw.multiline_textbbox(
            (0, 0), wrapped, font=font, align=style.align, stroke_width=style.stroke_width
        )
        text_w = bbox[2] - bbox[0]
        text_h = bbox[3] - bbox[1]

        img_w = int(text_w + style.padding_x * 2)
        img_h = int(text_h + style.padding_y * 2)

        rgba = Image.new("RGBA", (img_w, img_h), style.bg_color or (0, 0, 0, 0))
        draw = ImageDraw.Draw(rgba)
        draw.multiline_text(
            (style.padding_x - bbox[0], style.padding_y - bbox[1]),
            wrapped,
            font=font,
            fill=tuple(style.color),
            align=style.align,
            stroke_width=style.stroke_width,
            stroke_fill=tuple(style.stroke_color),
        )

        rgba_arr = np.array(rgba, dtype=np.uint8)
        rgb_arr = rgba_arr[:, :, :3]
        alpha_mask = rgba_arr[:, :, 3].astype(np.float32) / 255.0
        return rgb_arr, alpha_mask

    @staticmethod
    def _wrap_text_by_width(text: str, font: ImageFont.FreeTypeFont, max_width_px: int) -> str:
        text = text.strip()
        if not text:
            return ""

        dummy = Image.new("RGB", (10, 10))
        draw = ImageDraw.Draw(dummy)

        lines: List[str] = []
        for paragraph in text.splitlines():
            paragraph = paragraph.strip()
            if not paragraph:
                lines.append("")
                continue

            current = ""
            for ch in paragraph:
                candidate = current + ch
                if draw.textlength(candidate, font=font) <= max_width_px or not current:
                    current = candidate
                else:
                    lines.append(current)
                    current = ch
            if current:
                lines.append(current)

        return "\n".join(lines)
