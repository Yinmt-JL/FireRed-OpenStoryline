"""导出：构造 ffmpeg 参数并把合成好的剪辑写成 mp4。"""
import asyncio
import os
from typing import Any

from open_storyline.utils.logging import MCPMoviePyLogger

from .constants import AUDIO_CODEC, TEMP_AUDIO_FILENAME, VIDEO_CODEC


def build_ffmpeg_params(crf: Any) -> list[str]:
    """按 crf 构造 ffmpeg 参数；每次返回新列表，避免并发渲染互相污染。"""
    return ["-preset", "veryfast", "-crf", f"{crf}", "-threads", "0"]


async def write_video_file(
    *,
    clip: Any,
    output_path: str,
    fps: float,
    crf: Any,
    temp_dir: str,
    node_state: Any,
) -> None:
    """在线程池中写盘，并把 moviepy 进度回传给 MCP。"""
    loop = asyncio.get_running_loop()

    def report(progress: float, total: float | None, message: str | None):
        asyncio.run_coroutine_threadsafe(
            node_state.mcp_ctx.report_progress(progress, total, message),
            loop,
        )

    logger = MCPMoviePyLogger(report)

    await asyncio.to_thread(
        clip.write_videofile,
        output_path,
        codec=VIDEO_CODEC,
        audio_codec=AUDIO_CODEC,
        temp_audiofile=os.path.join(temp_dir, TEMP_AUDIO_FILENAME),
        remove_temp=True,
        fps=fps,
        ffmpeg_params=build_ffmpeg_params(crf),
        logger=logger,
    )
