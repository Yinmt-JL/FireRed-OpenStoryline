"""时间线合成：把 video 轨拼成整画布底片，处理补黑帧与首尾转场。"""
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .constants import (
    BACKGROUND_COLOR_RGB,
    CENTER_POSITION,
    DEFAULT_OUTPUT_FPS,
    SUBCLIP_END_SAFETY_MARGIN_S,
)
from .media_cache import MediaCache
from .moviepy_compat import (
    ColorClip,
    CompositeVideoClip,
    ImageClip,
    VideoClip,
    concatenate_videoclips,
    vfx,
)
from .units import is_image_file, milliseconds_to_seconds


def final_duration_seconds(video_items: List[Dict[str, Any]]) -> float:
    """以 video 轨最后一个时间窗的 end 作为成片总时长。"""
    end_ms = max(float((it.get("timeline_window") or {}).get("end", 0.0)) for it in video_items)
    return milliseconds_to_seconds(end_ms)


def build_base_video_concat(
    *,
    video_items: List[Dict[str, Any]],
    media_map: Dict[str, str],
    cache: MediaCache,
    canvas_size: Tuple[int, int],
    final_duration_s: float,
    transition_rec: List[Dict[str, Any]],
) -> Tuple[Any, List[Any], float]:
    """按时间窗拼接所有片段（补黑帧对齐时间轴），并应用首尾转场。"""
    # Force non-overlapping: concat only
    sorted_items = sorted(video_items, key=lambda x: float((x.get("timeline_window") or {}).get("start", 0.0)))

    clips: List[Any] = []
    clips_to_close: List[Any] = []
    current_time = 0.0

    def black_clip(duration: float) -> Any:
        c = ColorClip(size=canvas_size, color=BACKGROUND_COLOR_RGB).with_duration(max(0.0, duration))
        clips_to_close.append(c)
        return c

    for segment in sorted_items:
        timeline_window = segment.get("timeline_window", {}) or {}
        start_s = milliseconds_to_seconds(timeline_window.get("start", 0.0))
        end_s = milliseconds_to_seconds(timeline_window.get("end", 0.0))
        expected_dur = max(0.0, end_s - start_s)
        if expected_dur <= 0:
            continue

        # fill gap
        if start_s > current_time:
            clips.append(black_clip(start_s - current_time))
            current_time = start_s

        seg_clip = build_full_canvas_segment(
            segment=segment,
            media_map=media_map,
            cache=cache,
            canvas_size=canvas_size,
            expected_duration_s=expected_dur,
        )

        if seg_clip is None:
            clips.append(black_clip(expected_dur))
        else:
            clips.append(seg_clip)
            clips_to_close.append(seg_clip)

        current_time = start_s + expected_dur

    # trailing gap
    if final_duration_s > current_time:
        clips.append(black_clip(final_duration_s - current_time))

    if not clips:
        raise ValueError("no valid video segments")

    base = concatenate_videoclips(clips, method="chain").with_duration(final_duration_s)

    for transition in transition_rec:
        transition_type = transition.get("type", "")
        duration = transition.get("duration", 1000) / 1000  # ms -> s
        if transition.get("position", "") in ("opening", "ending"):
            base = get_transition_clip(base, transition_type, duration)

    fps_values = [float(it.get("fps")) for it in video_items if it.get("fps")]
    output_fps = max(fps_values) if fps_values else float(getattr(base, "fps", None) or DEFAULT_OUTPUT_FPS)

    return base, clips_to_close, output_fps


def build_full_canvas_segment(
    *,
    segment: Dict[str, Any],
    media_map: Dict[str, str],
    cache: MediaCache,
    canvas_size: Tuple[int, int],
    expected_duration_s: float,
) -> Optional[Any]:
    """把单个时间线片段（图片或视频）构造成铺满画布的剪辑。"""
    source_path = segment.get("source_path") or media_map.get(segment.get("media_id"))
    if not source_path:
        return None

    if is_image_file(source_path):
        frame = cache.get_image(source_path)
        return ImageClip(frame).with_duration(expected_duration_s)

    # video
    source = cache.get_video(source_path)
    source_window = segment.get("source_window", {}) or {}

    src_start = milliseconds_to_seconds(source_window.get("start", 0.0))

    end_ms = source_window.get("end", None)
    if end_ms is None:
        src_end = float(getattr(source, "duration", 0.0) or 0.0)
    else:
        src_end = milliseconds_to_seconds(end_ms)

    if src_end <= src_start:
        return None

    # Clamp to avoid "end_time > duration" (common near EOF due to rounding/encoding)
    source_duration_s = float(getattr(source, "duration", 0.0) or 0.0)
    if source_duration_s > 0.0:
        if src_start >= source_duration_s:
            return None
        if src_end > source_duration_s:
            src_end = source_duration_s  # <= duration

    if src_end <= src_start:
        return None

    clip = source.subclipped(src_start, src_end)

    playback_rate = float(segment.get("playback_rate", 1.0) or 1.0)
    if playback_rate != 1.0:
        clip = clip.with_speed_scaled(playback_rate)

    clip_dur = float(getattr(clip, "duration", 0.0) or 0.0)
    if clip_dur > 0.0 and expected_duration_s > clip_dur:
        last_t = max(0.0, clip_dur - SUBCLIP_END_SAFETY_MARGIN_S)
        # Freeze video/mask at last frame for the remaining duration
        clip = clip.time_transform(
            lambda t, lt=last_t: np.minimum(t, lt),
            apply_to=["mask", "audio", "video"],
            keep_duration=True,
        )

    clip = clip.with_duration(expected_duration_s)

    # pad to full canvas (keep original "center on black" look)
    if hasattr(clip, "on_color"):
        clip = clip.on_color(
            size=canvas_size,
            color=cache.background_color or BACKGROUND_COLOR_RGB,
            pos=CENTER_POSITION,
        )
    else:  # pragma: no cover
        bg = ColorClip(
            size=canvas_size, color=cache.background_color or BACKGROUND_COLOR_RGB
        ).with_duration(expected_duration_s)
        clip = CompositeVideoClip([bg, clip.with_position(CENTER_POSITION)]).with_duration(expected_duration_s)

    return clip.with_duration(expected_duration_s)


def get_transition_clip(
    clip: VideoClip,
    transition_type: str = "fade_in",
    transition_duration: float = 1.0,
):
    """应用首尾转场效果，未知类型时原样返回。"""
    all_transition = {
        "": clip,
        "fade_in": clip.with_effects([vfx.FadeIn(transition_duration)]),
        "fade_out": clip.with_effects([vfx.FadeOut(transition_duration)]),
    }

    return all_transition.get(transition_type, clip)
