from typing import Any, Dict, List
from pathlib import Path

import numpy as np

from open_storyline.utils.element_filter import ElementFilter
from open_storyline.utils.prompts import get_prompt
from open_storyline.utils.color import color_from_text, parse_color
from open_storyline.nodes.core_nodes.base_node import BaseNode, NodeMeta
from open_storyline.nodes.node_state import NodeState
from open_storyline.nodes.node_schema import RecommendTransitionInput, RecommendTextInput
from open_storyline.utils.parse_json import parse_json_dict
from src.open_storyline.config import Settings
from open_storyline.utils.register import NODE_REGISTRY

DEFAULT_SUBTITLE_FONT = "SiYuanHeiTi"
DEFAULT_OVERLAY_FONT_NAME = "PangMenZhengDaoBiaoTiTi"
DEFAULT_OVERLAY_COLOR = (255, 215, 0, 255)

# 悬浮文字优先选与字幕不同的类别，兼顾标题感。
_OVERLAY_CLASS_PRIORITY = {"创意字": 0, "宋体": 1, "楷体": 2, "黑体": 3}


def pick_overlay_font(candidates: List[Dict[str, Any]], subtitle_font: str) -> str:
    """从候选字体中挑一个与字幕字体/类别尽量不同的字体，结果确定可复现。"""
    valid = [cand for cand in candidates if cand.get("font_name")]
    if not valid:
        return subtitle_font

    subtitle = next((cand for cand in valid if cand["font_name"] == subtitle_font), None)
    if subtitle is None:
        return valid[0]["font_name"]

    different_font = [cand for cand in valid if cand["font_name"] != subtitle_font]
    if not different_font:
        return subtitle_font

    different_class = [
        cand
        for cand in different_font
        if cand.get("class") and cand.get("class") != subtitle.get("class")
    ]
    pool = different_class or different_font
    pool.sort(key=lambda cand: _OVERLAY_CLASS_PRIORITY.get(cand.get("class", ""), 9))
    return pool[0]["font_name"]


def resolve_overlay_color(explicit: Any, user_request: str) -> Any:
    """按“显式输入 > 用户语义 > 默认强调色”的顺序确定悬浮文字颜色。"""
    return parse_color(explicit) or color_from_text(user_request) or DEFAULT_OVERLAY_COLOR

@NODE_REGISTRY.register()
class RecommendTransitionNode(BaseNode):
    meta = NodeMeta(
        name="elementrec_transition",
        description="Recommend transition effects according to user needs and segment count, ensuring transition list length equals group count",
        node_id="elementrec_transition",
        node_kind="transition_rec",
        require_prior_kind=['group_clips'],
        default_require_prior_kind=[],
        next_available_node=["plan_timeline_pro"],
    )

    input_schema = RecommendTransitionInput

    async def default_process(
        self,
        node_state: NodeState,
        inputs: Dict[str, Any],
    ) -> Any:
        node_state.node_summary.info_for_user(f"[{self.meta.node_id}] Transition effect not used")
        return []


    async def process(self, node_state: NodeState, inputs: Dict[str, Any]) -> Any:
        duration = inputs.get('duration', 1000) # default 1000ms
        node_state.node_summary.info_for_user(
            f"[{self.meta.node_id}] Adding fade transitions: {duration}ms fade-in at start, {duration}ms fade-out at end"
        )
        return [
            {
                'type': 'fade_in',
                'position': 'opening',
                'duration': duration
            },
            {
                'type': 'fade_out',
                'position': 'ending',
                'duration': duration
            }
        ]


@NODE_REGISTRY.register()
class RecommendTextNode(BaseNode):
    meta = NodeMeta(
        name="elementrec_text",
        description="Recommend text effects according to user needs",
        node_id="elementrec_text",
        node_kind="text_rec",
        require_prior_kind=["generate_script"],
        default_require_prior_kind=[],
        next_available_node=["plan_timeline"],
    )

    input_schema = RecommendTextInput


    def __init__(self, server_cfg: Settings) -> None:
        super().__init__(server_cfg)
        self.text_filter = ElementFilter(json_path=str(server_cfg.recommend_text.font_info_path))

    async def default_process(
        self,
        node_state: NodeState,
        inputs: Dict[str, Any],
    ) -> Any:
        self.text_filter.filter()
        node_state.node_summary.info_for_user(f"[{self.meta.node_id}] Using default font")
        default_record = {"font_name": DEFAULT_SUBTITLE_FONT}
        default_record["font_color"] = inputs.get("font_color", (255, 255, 255, 255))
        default_record["overlay_font_name"] = (
            inputs.get("overlay_font_name") or DEFAULT_OVERLAY_FONT_NAME
        )
        default_record["overlay_font_color"] = resolve_overlay_color(
            inputs.get("overlay_font_color"), inputs.get("user_request", "")
        )
        return [default_record]

    async def process(
        self,
        node_state: NodeState,
        inputs: Dict[str, Any],
    ) -> Any:
        user_request = inputs.get("user_request", "")
        filter_include = inputs.get("filter_include", {})
        group_scripts = inputs.get("generate_script", {}).get("group_scripts", {})

        candidates = [dict(item) for item in self.text_filter.filter(filter_include=filter_include)]

        font_paths = [cand.pop("font_path", None) for cand in candidates]
        llm = node_state.llm
        system_prompt = get_prompt("elementrec_text.system", lang=node_state.lang)
        user_prompt = get_prompt("elementrec_text.user", lang=node_state.lang, scripts=group_scripts, candidates=candidates, user_request=user_request)
        raw = await llm.complete(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.1,
            top_p=0.9,
            max_tokens=2048,
            model_preferences=None,
        )
        try:
            selected_json = parse_json_dict(raw)
        except:
            selected_json = (raw or "").strip() if raw else "Error: Unable to parse the model output"
            node_state.node_summary.add_error(selected_json)
            return None
        subtitle_font = selected_json.get("font_name") or DEFAULT_SUBTITLE_FONT
        selected_json.update({
            "font_name": subtitle_font,
            "font_color": inputs.get("font_color", (255, 255, 255, 255)),
            "overlay_font_name": inputs.get("overlay_font_name")
            or pick_overlay_font(candidates, subtitle_font),
            "overlay_font_color": resolve_overlay_color(
                inputs.get("overlay_font_color"), user_request
            ),
        })
        node_state.node_summary.info_for_user(f"[{self.meta.node_id}] Use font `{subtitle_font}`")
        return [selected_json]
