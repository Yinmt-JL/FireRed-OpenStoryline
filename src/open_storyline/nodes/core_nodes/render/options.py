"""渲染参数聚合：把节点输入一次性解析成只读对象，避免流水线里散落 kwargs.get。"""
from dataclasses import dataclass, field
from typing import Any, Dict, List

from .constants import DEFAULT_CRF, DEFAULT_OUTPUT_MAX_DIMENSION_PX


@dataclass(frozen=True)
class RenderOptions:
    """render_video 节点的输入参数快照，字段默认值与原有 inputs.get 行为一致。"""

    aspect_ratio: Any = None
    output_max_dimension_px: Any = DEFAULT_OUTPUT_MAX_DIMENSION_PX
    clip_compose_mode: str = "crop"
    bg_color: Any = None
    crf: Any = DEFAULT_CRF

    # text parameters
    font_color: Any = None
    font_size: Any = None
    margin_bottom: Any = None
    stroke_width: Any = None
    stroke_color: Any = None

    # audio parameters
    bgm_volume_scale: Any = None
    tts_volume_scale: Any = None
    include_video_audio: Any = None
    video_volume_scale: Any = None

    transition_rec: List[Dict[str, Any]] = field(default_factory=list)
    text_rec: List[Dict[str, Any]] = field(default_factory=list)

    @classmethod
    def from_inputs(cls, inputs: Dict[str, Any]) -> "RenderOptions":
        """从节点输入构造参数对象，缺失字段沿用原有默认值。"""
        return cls(
            aspect_ratio=inputs.get("aspect_ratio"),
            output_max_dimension_px=inputs.get("output_max_dimension_px", DEFAULT_OUTPUT_MAX_DIMENSION_PX),
            clip_compose_mode=inputs.get("clip_compose_mode", "crop"),
            bg_color=inputs.get("bg_color"),
            crf=inputs.get("crf", DEFAULT_CRF),
            font_color=inputs.get("font_color"),
            font_size=inputs.get("font_size"),
            margin_bottom=inputs.get("margin_bottom"),
            stroke_width=inputs.get("stroke_width"),
            stroke_color=inputs.get("stroke_color"),
            bgm_volume_scale=inputs.get("bgm_volume_scale"),
            tts_volume_scale=inputs.get("tts_volume_scale"),
            include_video_audio=inputs.get("include_video_audio"),
            video_volume_scale=inputs.get("video_volume_scale"),
            transition_rec=inputs.get("transition_rec") or [],
            text_rec=inputs.get("text_rec") or [],
        )
