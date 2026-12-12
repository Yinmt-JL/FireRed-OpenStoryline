"""渲染编排：解析参数 → 组装底片 → 叠加字幕 → 混音 → 导出。"""
import json
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Dict

from open_storyline.nodes.node_state import NodeState

from .audio import AudioTrackComposer
from .composition import build_base_video_concat, final_duration_seconds
from .constants import TEMP_DIRECTORY_PREFIX
from .export import write_video_file
from .media_cache import MediaCache
from .moviepy_compat import CompositeVideoClip
from .options import RenderOptions
from .text import FontResolver, PillowTextRenderer
from .units import ClipScope, build_media_id_to_path_map, resolve_output_canvas_size


class RenderVideoPipeline:
    """render_video 的核心流水线：只做编排，具体能力下沉到各子模块。"""

    def __init__(self, *, server_cache_dir: Path, font_info_path: Path) -> None:
        self._server_cache_dir = server_cache_dir
        self.font_info_path = font_info_path
        with open(font_info_path, encoding="utf-8") as f:
            self.font_info = json.load(f)
        self._font_resolver = FontResolver(self.font_info)

    async def render(self, *, node_state: NodeState, inputs: Dict[str, Any]) -> Dict[str, Any]:
        options = RenderOptions.from_inputs(inputs)
        load_media: Dict[str, Any] = inputs["load_media"]
        tracks: Dict[str, Any] = (inputs.get("plan_timeline") or {}).get("tracks", {}) or {}

        video_items = tracks.get("video", []) or []
        subtitle_items = tracks.get("subtitles", []) or []
        voiceover_items = tracks.get("voiceover", []) or []
        bgm_items = tracks.get("bgm", []) or []

        if not video_items:
            raise ValueError("timeline result has no video track")

        output_canvas_size = resolve_output_canvas_size(
            aspect_ratio=options.aspect_ratio,
            output_max_dimension_px=options.output_max_dimension_px,
            video_items=video_items,
        )
        media_map = build_media_id_to_path_map(load_media)

        cache = MediaCache(
            include_video_audio=options.include_video_audio,
            canvas_size=output_canvas_size,
            clip_compose_mode=options.clip_compose_mode,
            bg_color=options.bg_color,
        )

        font_name = (
            options.text_rec[0].get("font_name")
            if len(options.text_rec) > 0
            else None
        )
        text_renderer = PillowTextRenderer(self._font_resolver)
        audio_composer = AudioTrackComposer(cache=cache)

        artifact_id: str = node_state.artifact_id
        session_id: str = node_state.session_id
        outputs_dir: Path = self._server_cache_dir / session_id / artifact_id
        outputs_dir.mkdir(parents=True, exist_ok=True)

        output_name = f"output_{uuid.uuid4().hex[:8]}_{int(time.time() * 1000)}.mp4"
        output_path = str((outputs_dir / output_name).resolve())

        scope = ClipScope()
        try:
            with tempfile.TemporaryDirectory(prefix=TEMP_DIRECTORY_PREFIX) as temp_dir:
                final_duration_s = final_duration_seconds(video_items)

                # Build base video: only concat video track
                base_clip, clips_to_close, output_fps = build_base_video_concat(
                    video_items=video_items,
                    media_map=media_map,
                    cache=cache,
                    canvas_size=output_canvas_size,
                    final_duration_s=final_duration_s,
                    transition_rec=options.transition_rec,
                )
                for clip in clips_to_close:
                    scope.track(clip)
                scope.track(base_clip)

                # Build subtitle: add subtitle track on base video while `subtitle_clips` is not empty.
                subtitle_clips = text_renderer.render_subtitles(
                    subtitle_items,
                    video_size=output_canvas_size,
                    font_color=options.font_color,
                    font_name=font_name,
                    font_size=options.font_size,
                    margin_bottom=options.margin_bottom,
                    stroke_width=options.stroke_width,
                    stroke_color=options.stroke_color,
                )
                for clip in subtitle_clips:
                    scope.track(clip)

                if subtitle_clips:
                    final_clip = CompositeVideoClip([base_clip, *subtitle_clips]).with_duration(
                        final_duration_s
                    )
                else:
                    final_clip = base_clip

                # Build audios: add music and tts track
                final_audio = audio_composer.compose(
                    voiceover_items=voiceover_items,
                    bgm_items=bgm_items,
                    video_audio_clip=final_clip.audio if options.include_video_audio else None,
                    final_duration_s=final_duration_s,
                    tts_volume_scale=options.tts_volume_scale,
                    bgm_volume_scale=options.bgm_volume_scale,
                    video_volume_scale=options.video_volume_scale,
                )
                if final_audio is not None:
                    final_clip = final_clip.with_audio(final_audio)

                scope.track(final_clip)

                await write_video_file(
                    clip=final_clip,
                    output_path=output_path,
                    fps=output_fps,
                    crf=options.crf,
                    temp_dir=temp_dir,
                    node_state=node_state,
                )

                node_state.node_summary.info_for_user(
                    f"Video generated successfully, duration: {final_duration_s} seconds, path: {output_path}",
                    preview_urls=[output_path],
                )

                node_state.node_summary.info_for_llm(
                    f"Video generated successfully, duration: {final_duration_s} seconds, path: {output_path}"
                )
                return {
                    "output_path": output_path,
                    "output_basename": output_name,
                    "duration_s": float(final_duration_s),
                    "output_size": {
                        "width": int(output_canvas_size[0]),
                        "height": int(output_canvas_size[1]),
                    },
                }
        finally:
            scope.close()
            cache.close()
