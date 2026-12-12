"""MoviePy 版本兼容层：优先 v2 API，失败时回退到 moviepy.editor。"""

try:
    from moviepy import (
        VideoFileClip,
        AudioFileClip,
        ImageClip,
        VideoClip,
        ColorClip,
        CompositeVideoClip,
        CompositeAudioClip,
        concatenate_videoclips,
        concatenate_audioclips,
        vfx,
    )
except Exception:  # pragma: no cover
    from moviepy.editor import (  # type: ignore
        VideoFileClip,
        AudioFileClip,
        ImageClip,
        VideoClip,
        ColorClip,
        CompositeVideoClip,
        CompositeAudioClip,
        concatenate_videoclips,
        concatenate_audioclips,
        vfx,
    )

__all__ = [
    "VideoFileClip",
    "AudioFileClip",
    "ImageClip",
    "VideoClip",
    "ColorClip",
    "CompositeVideoClip",
    "CompositeAudioClip",
    "concatenate_videoclips",
    "concatenate_audioclips",
    "vfx",
]
