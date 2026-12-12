"""render_video 节点入口：注册 MCP 节点并把输入委托给渲染流水线。"""
from pathlib import Path
from typing import Any, Dict

from src.open_storyline.config import Settings
from open_storyline.nodes.core_nodes.base_node import BaseNode, NodeMeta
from open_storyline.nodes.core_nodes.render.pipeline import RenderVideoPipeline
from open_storyline.nodes.node_schema import RenderVideoInput
from open_storyline.nodes.node_state import NodeState
from open_storyline.utils.register import NODE_REGISTRY


@NODE_REGISTRY.register()
class RenderVideoNode(BaseNode):
    meta = NodeMeta(
        name="render_video",
        description="Render final video from the timeline",
        node_id="render_video",
        node_kind="render_video",
        require_prior_kind=["load_media", "plan_timeline", "transition_rec", "text_rec"],
        default_require_prior_kind=["load_media", "plan_timeline", "transition_rec", "text_rec"],
    )

    input_schema = RenderVideoInput

    def __init__(self, server_cfg: Settings) -> None:
        super().__init__(server_cfg)
        self._pipeline = RenderVideoPipeline(
            server_cache_dir=self.server_cache_dir,
            font_info_path=Path(server_cfg.recommend_text.font_info_path),
        )

    async def default_process(self, node_state: NodeState, inputs: Dict[str, Any]) -> Any:
        return await self.process(node_state, inputs)

    async def process(self, node_state: NodeState, inputs: Dict[str, Any]) -> Dict[str, Any]:
        return await self._pipeline.render(node_state=node_state, inputs=inputs)
