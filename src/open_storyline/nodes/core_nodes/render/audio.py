"""音轨合成：把原声、配音与 BGM 按时间窗混合成一条音频。"""
from typing import Any, Dict, List

from .constants import (
    AUDIO_DURATION_TOLERANCE_SECONDS,
    BGM_VOLUME_SCALE,
    SUBCLIP_END_SAFETY_MARGIN_S,
    TTS_VOLUME_SCALE,
    VIDEO_VOLUME_SCALE,
)
from .media_cache import MediaCache
from .moviepy_compat import AudioFileClip, CompositeAudioClip, concatenate_audioclips
from .units import milliseconds_to_seconds


class AudioTrackComposer:
    """把配音、BGM 与原声叠加为最终音轨。"""

    def __init__(self, *, cache: MediaCache) -> None:
        self._cache = cache

    def compose(
        self,
        *,
        voiceover_items: List[Dict[str, Any]],
        bgm_items: List[Dict[str, Any]],
        video_audio_clip: AudioFileClip,
        final_duration_s: float,
        **kwargs,
    ):
        layers: List[Any] = []

        # video original audio
        if video_audio_clip is not None:
            video_volume_scale = kwargs.get("video_volume_scale") or VIDEO_VOLUME_SCALE
            video_layer = video_audio_clip.with_start(0).with_volume_scaled(video_volume_scale)

            if video_layer.duration is not None:
                src_end = max(0.0, min(video_layer.duration, final_duration_s) - SUBCLIP_END_SAFETY_MARGIN_S)
                video_layer = video_layer.subclipped(0, src_end)

            layers.append(video_layer)

        # voiceover
        for item in voiceover_items:
            path = item.get("path")
            if not path:
                continue
            src = self._cache.get_audio(path)

            sw = item.get("source_window", {}) or {}
            tw = item.get("timeline_window", {}) or {}

            src_start = milliseconds_to_seconds(sw.get("start", 0.0))
            src_end = milliseconds_to_seconds(sw.get("end", 0.0))

            src_end = max(src_start, src_end - SUBCLIP_END_SAFETY_MARGIN_S)
            src_end = self._clamp_end_to_duration(src, src_end)
            if src_end <= src_start:
                continue

            tl_start = milliseconds_to_seconds(tw.get("start", 0.0))
            tl_end = milliseconds_to_seconds(tw.get("end", 0.0))
            expected = max(0.0, tl_end - tl_start)

            max_available = max(0.0, src_end - src_start)
            expected = min(expected, max_available)

            if expected <= 0:
                continue

            sub_end = src_start + expected

            sub_end = self._clamp_end_to_duration(src, sub_end)
            if sub_end <= src_start:
                continue

            clip = src.subclipped(src_start, sub_end).with_start(tl_start)
            clip = clip.with_volume_scaled(kwargs.get("tts_volume_scale") or TTS_VOLUME_SCALE)
            layers.append(clip)

        # bgm (concat then loop/trim)
        if bgm_items:
            segments: List[Any] = []
            for item in bgm_items:
                path = item.get("path")
                if not path:
                    continue
                src = self._cache.get_audio(path)
                sw = item.get("source_window", {}) or {}
                src_start = milliseconds_to_seconds(sw.get("start", 0.0))
                src_end = milliseconds_to_seconds(sw.get("end", 0.0))

                src_end = max(src_start, src_end - SUBCLIP_END_SAFETY_MARGIN_S)
                src_end = self._clamp_end_to_duration(src, src_end)
                if src_end <= src_start:
                    continue
                segments.append(src.subclipped(src_start, src_end))

            if segments:
                bgm = concatenate_audioclips(segments).with_volume_scaled(
                    kwargs.get("bgm_volume_scale") or BGM_VOLUME_SCALE
                )
                if bgm.duration is not None:
                    if bgm.duration < final_duration_s - AUDIO_DURATION_TOLERANCE_SECONDS:
                        bgm = self._loop_audio(bgm, final_duration_s)
                    elif bgm.duration > final_duration_s + AUDIO_DURATION_TOLERANCE_SECONDS:
                        bgm = bgm.subclipped(0, max(0.0, final_duration_s - SUBCLIP_END_SAFETY_MARGIN_S))
                layers.append(bgm)

        if not layers:
            return None
        return CompositeAudioClip(layers).with_duration(final_duration_s)

    @staticmethod
    def _loop_audio(audio_clip: Any, duration_s: float) -> Any:
        try:
            n = int(duration_s // audio_clip.duration) + 2
            looped = concatenate_audioclips([audio_clip] * max(1, n))
            return looped.subclipped(0, duration_s)
        except Exception:
            return audio_clip

    @staticmethod
    def _clamp_end_to_duration(clip: Any, end_s: float) -> float:
        duration = getattr(clip, "duration", None)
        if duration is None:
            return end_s
        return min(end_s, max(0.0, duration - SUBCLIP_END_SAFETY_MARGIN_S))
