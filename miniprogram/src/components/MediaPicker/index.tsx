import Taro from '@tarojs/taro'
import type { PickedFile } from '../../types/api'

function basename(path: string): string {
  return (path || '').split(/[\\/]/).pop() || `media-${Date.now()}`
}

/** 小程序端选择图片/视频，返回平台无关的文件描述 */
export async function pickMedia(count = 9): Promise<PickedFile[]> {
  try {
    const res = await Taro.chooseMedia({
      count,
      mediaType: ['image', 'video'],
      sourceType: ['album', 'camera']
    })
    return (res.tempFiles || []).map((file) => ({
      name: basename(file.tempFilePath),
      size: file.size || 0,
      source: file.tempFilePath
    }))
  } catch {
    return []
  }
}
