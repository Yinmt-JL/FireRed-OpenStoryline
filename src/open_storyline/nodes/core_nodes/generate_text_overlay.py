"""悬浮文字生成节点：调用即视为需要生成；用户提供文字时原样透传。"""
import json
from typing import Any, Dict, List, Optional

from open_storyline.nodes.core_nodes.base_node import BaseNode, NodeMeta
from open_storyline.nodes.node_schema import GenerateTextOverlayInput
from open_storyline.nodes.node_state import NodeState
from open_storyline.utils.color import parse_color
from open_storyline.utils.parse_json import parse_json_dict
from open_storyline.utils.prompts import get_prompt
from open_storyline.utils.register import NODE_REGISTRY

# 仅保留明显的负向表达否决，正向意图由调用方（agent/Skill）判断。
_REJECTION_PATTERNS = (
    "不要花字",
    "不要标题",
    "不要悬浮文字",
    "不要浮动文字",
    "不要贴字",
    "不用花字",
    "不用标题",
    "不用加标题",
    "不用悬浮文字",
    "去掉花字",
    "去掉标题",
    "去掉悬浮文字",
    "别加花字",
    "别加标题",
    "no overlay",
    "no text overlay",
    "without overlay",
    "without title",
)

_ALLOWED_ANCHORS = {
    "top-left",
    "top-center",
    "top-right",
    "center-left",
    "center",
    "center-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
}

_MAX_TEXT_LENGTH = 30


def is_explicitly_rejected(user_request: str) -> bool:
    """只拦截用户明确表达“不要/去掉”的情况，避免与调用意图直接矛盾。"""
    if not user_request:
        return False
    lowered = user_request.lower()
    return any(pattern in lowered for pattern in _REJECTION_PATTERNS)


def normalize_overlays(items: Any, *, group_ids: Optional[set] = None) -> List[Dict[str, Any]]:
    """清洗用户/模型产出的条目：字段白名单、长度截断、锚点与颜色校验。"""
    if not isinstance(items, list):
        return []

    overlays: List[Dict[str, Any]] = []
    seen_group_ids = set()
    for item in items:
        if not isinstance(item, dict):
            continue

        text = str(item.get("text") or "").strip()
        if not text:
            continue
        text = text[:_MAX_TEXT_LENGTH]

        group_id = str(item.get("group_id") or "").strip()
        if group_ids is not None and group_id not in group_ids:
            continue
        if group_id:
            if group_id in seen_group_ids:
                continue
            seen_group_ids.add(group_id)

        overlay: Dict[str, Any] = {"text": text}
        if group_id:
            overlay["group_id"] = group_id

        timeline_window = item.get("timeline_window")
        if isinstance(timeline_window, dict):
            try:
                start_ms = int(timeline_window.get("start", 0))
                end_ms = int(timeline_window.get("end", 0))
            except (TypeError, ValueError):
                start_ms = end_ms = 0
            if end_ms > start_ms >= 0:
                overlay["timeline_window"] = {"start": start_ms, "end": end_ms}

        anchor = str(item.get("anchor") or "").strip()
        if anchor in _ALLOWED_ANCHORS:
            overlay["anchor"] = anchor
        elif anchor:
            overlay["anchor"] = "top-center"

        for key in ("offset_x", "offset_y", "font_size", "stroke_width"):
            if item.get(key) is None:
                continue
            try:
                overlay[key] = int(item[key])
            except (TypeError, ValueError):
                continue

        font_name = item.get("font_name")
        if isinstance(font_name, str) and font_name.strip():
            overlay["font_name"] = font_name.strip()

        for key in ("color", "stroke_color", "bg_color"):
            if item.get(key) is None:
                continue
            parsed = parse_color(item[key])
            if parsed is not None:
                overlay[key] = parsed

        # 既没有 group_id 也没有时间窗的条目无法定位，直接丢弃。
        if "group_id" not in overlay and "timeline_window" not in overlay:
            continue

        overlays.append(overlay)

    return overlays


def _build_groups_block(group_scripts: List[Dict[str, Any]]) -> str:
    groups = []
    for script in group_scripts or []:
        group_id = str(script.get("group_id") or "")
        if not group_id:
            continue
        groups.append(
            {
                "group_id": group_id,
                "raw_text": str(script.get("raw_text") or "")[:300],
            }
        )
    return json.dumps(groups, ensure_ascii=False)


@NODE_REGISTRY.register()
class GenerateTextOverlayNode(BaseNode):
    meta = NodeMeta(
        name="generate_text_overlay",
        description=(
            "Generate floating text overlay content from the script only when the user explicitly asks for it. "
            "User-provided overlays are passed through unchanged without calling the LLM."
        ),
        node_id="generate_text_overlay",
        node_kind="text_overlay",
        require_prior_kind=["generate_script"],
        default_require_prior_kind=[],
        next_available_node=["plan_timeline"],
    )

    input_schema = GenerateTextOverlayInput

    async def default_process(
        self,
        node_state: NodeState,
        inputs: Dict[str, Any],
    ) -> Any:
        return {"text_overlays": normalize_overlays(inputs.get("text_overlays", []))}

    async def process(self, node_state: NodeState, inputs: Dict[str, Any]) -> Any:
        mode = inputs.get("mode", "auto")
        if mode == "skip":
            return {"text_overlays": []}

        # 1) 用户结构化提供 → 原样使用，不做意图判断、不调 LLM。
        provided = normalize_overlays(inputs.get("text_overlays", []))
        if provided:
            node_state.node_summary.info_for_user(
                f"[{self.meta.node_id}] Use {len(provided)} user-provided overlay(s)"
            )
            return {"text_overlays": provided}

        # 2) default 只透传用户条目（此时为空）。
        if mode == "default":
            return {"text_overlays": []}

        # 3) 调用即视为意图；只保留显式关闭与负向否决。
        if inputs.get("enable_text_overlays") is False:
            return {"text_overlays": []}

        user_request = inputs.get("user_request", "")
        if is_explicitly_rejected(user_request):
            node_state.node_summary.info_for_user(
                f"[{self.meta.node_id}] User explicitly rejected overlays"
            )
            return {"text_overlays": []}

        group_scripts = (inputs.get("generate_script") or {}).get("group_scripts", [])
        if not group_scripts:
            node_state.node_summary.info_for_user(
                f"[{self.meta.node_id}] No group script, skip overlay generation"
            )
            return {"text_overlays": []}

        try:
            raw = await node_state.llm.complete(
                system_prompt=get_prompt("generate_text_overlay.system", lang=node_state.lang),
                user_prompt=get_prompt(
                    "generate_text_overlay.user",
                    lang=node_state.lang,
                    groups=_build_groups_block(group_scripts),
                    user_request=user_request or "No requirements",
                    max_overlays=int(inputs.get("max_overlays") or 3),
                ),
                temperature=0.3,
                top_p=0.9,
                max_tokens=1024,
                model_preferences=None,
            )
        except Exception as exc:  # noqa: BLE001 - 悬浮文字失败不能阻塞整片渲染
            node_state.node_summary.add_error(
                f"text overlay generation failed: {type(exc).__name__}: {exc}"
            )
            return {"text_overlays": []}

        try:
            parsed = parse_json_dict(raw)
        except Exception:  # noqa: BLE001
            node_state.node_summary.add_error("text overlay generation returned invalid JSON")
            return {"text_overlays": []}

        if not isinstance(parsed, dict):
            node_state.node_summary.add_error("text overlay generation returned non-object JSON")
            return {"text_overlays": []}

        group_ids = {
            str(script.get("group_id"))
            for script in group_scripts
            if script.get("group_id")
        }
        overlays = normalize_overlays(parsed.get("text_overlays", []), group_ids=group_ids)
        max_overlays = max(0, int(inputs.get("max_overlays") or 3))
        overlays = overlays[:max_overlays]

        node_state.node_summary.info_for_user(
            f"[{self.meta.node_id}] Generated {len(overlays)} overlay(s)"
        )
        return {"text_overlays": overlays}
