"""素材缓存：统一加载视频/图片，缩放到画布并缓存可复用的剪辑或帧。"""
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageOps

from .constants import MAX_MEDIA_DIMENSION_PX
from .moviepy_compat import AudioFileClip, VideoFileClip
from .units import center_crop_calc, close_quietly, make_even


class MediaCache:
    """按路径缓存视频剪辑、音频剪辑与图片整画布帧。"""

    def __init__(
        self,
        *,
        include_video_audio: bool,
        canvas_size: Tuple[int, int],
        clip_compose_mode: str = "padding",
        bg_color: Optional[Tuple | List] = None,
    ) -> None:
        self._include_video_audio = include_video_audio
        self._canvas_size = canvas_size
        self._clip_compose_mode = clip_compose_mode
        self.background_color = tuple(bg_color) if bg_color else (0, 0, 0)  # RGB

        self._video_sources: Dict[str, VideoFileClip] = {}
        self._audio_sources: Dict[str, AudioFileClip] = {}
        self._audio_to_close: List[AudioFileClip] = []

        # Key optimization: cache full-canvas RGB frames for images
        self._image_padded_frame_cache: Dict[str, np.ndarray] = {}
        self._video_size_cache: Dict[str, Tuple[int, int]] = {}

    def close(self) -> None:
        for v in self._video_sources.values():
            close_quietly(v)
        for a in self._audio_to_close:
            close_quietly(a)

    def get_audio(self, path: str) -> AudioFileClip:
        cached = self._audio_sources.get(path)
        if cached is not None:
            return cached
        clip = AudioFileClip(path)
        self._audio_sources[path] = clip
        self._audio_to_close.append(clip)
        return clip

    def get_video(self, path: str) -> VideoFileClip:
        cached = self._video_sources.get(path)
        if cached is not None:
            return cached

        src_w, src_h = self._probe_video_size(path)
        canvas_w, canvas_h = self._canvas_size

        # fit into canvas and <=1080
        max_w = min(canvas_w, MAX_MEDIA_DIMENSION_PX)
        max_h = min(canvas_h, MAX_MEDIA_DIMENSION_PX)

        if src_w > 0 and src_h > 0:
            scale = min(max_w / float(src_w), max_h / float(src_h))

            target_w = make_even(int(src_w * scale))
            target_h = make_even(int(src_h * scale))
            src_ratio = src_w / float(src_h)
            canvas_ratio = canvas_w / float(canvas_h)

        clip = VideoFileClip(path, audio=self._include_video_audio, target_resolution=(src_w, src_h))

        # maybe crop
        if self._clip_compose_mode == "crop":
            x0, y0, x1, y1 = center_crop_calc((canvas_w, canvas_h), clip.size)
            clip = clip.cropped(x0, y0, x1, y1)

        # resize to canvas
        if src_ratio >= canvas_ratio:
            clip = clip.resized(width=target_w)
        else:
            clip = clip.resized(height=target_h)

        self._video_sources[path] = clip
        return clip

    def get_image(self, path: str) -> np.ndarray:
        cached = self._image_padded_frame_cache.get(path)
        if cached is not None:
            return cached

        canvas_w, canvas_h = self._canvas_size

        with Image.open(path) as image:
            try:
                image = ImageOps.exif_transpose(image)
            except Exception:
                pass

            # drop alpha channel: RGBA -> alpha composite on black -> RGB
            image = image.convert("RGBA")
            black_bg = Image.new("RGBA", image.size, (0, 0, 0, 255))
            try:
                image = Image.alpha_composite(black_bg, image).convert("RGB")
            except Exception:
                image = image.convert("RGB")

            # maybe crop
            if self._clip_compose_mode == "crop":
                x0, y0, x1, y1 = center_crop_calc(self._canvas_size, image.size)
                image = image.crop(box=(x0, y0, x1, y1))

            # resize to fit (<=1080 and <=canvas)
            try:
                resample = Image.Resampling.LANCZOS
            except Exception:  # pragma: no cover
                resample = Image.LANCZOS  # type: ignore

            scale = min(canvas_w / float(image.width), canvas_h / float(image.height))
            image = image.resize((make_even(scale * image.width), make_even(scale * image.height)), resample=resample)
            resized = np.array(image, dtype=np.uint8)

        # build full-canvas frame (black + centered image)
        canvas = np.full((canvas_h, canvas_w, 3), fill_value=self.background_color, dtype=np.uint8)
        h, w = resized.shape[0], resized.shape[1]
        x0 = max(0, (canvas_w - w) // 2)
        y0 = max(0, (canvas_h - h) // 2)
        x1 = min(canvas_w, x0 + w)
        y1 = min(canvas_h, y0 + h)
        canvas[y0:y1, x0:x1] = resized[0 : (y1 - y0), 0 : (x1 - x0)]

        self._image_padded_frame_cache[path] = canvas
        return canvas

    def _probe_video_size(self, path: str) -> Tuple[int, int]:
        cached = self._video_size_cache.get(path)
        if cached is not None:
            return cached

        w = h = 0
        # simplest: open once (metadata fetch), then close
        try:
            tmp = VideoFileClip(path, audio=False)
            w = int(getattr(tmp, "w", 0) or 0)
            h = int(getattr(tmp, "h", 0) or 0)
            close_quietly(tmp)
        except Exception:
            w, h = 0, 0

        self._video_size_cache[path] = (w, h)
        return w, h
