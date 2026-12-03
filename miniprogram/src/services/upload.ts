import Taro from '@tarojs/taro'
import { getAccessToken, getApiBaseUrl } from '../utils/config'
import type { MediaCompleteResult, MediaInitResult } from '../types/api'
import { ApiError, request } from './request'

export interface UploadProgress {
  uploaded: number
  total: number
  percent: number
}

export interface UploadOptions {
  /** 服务端未返回 chunk_size 时使用 */
  chunkSize?: number
  onProgress?: (progress: UploadProgress) => void
}

const DEFAULT_CHUNK_SIZE = 1024 * 1024

function getFs() {
  return Taro.getFileSystemManager()
}

/**
 * 分片上传：
 * init → 逐片 uploadFile → complete
 *
 * 说明：P1 先按「读取整文件 → 内存切片 → 写临时文件 → 上传」实现，
 * P3 再根据后端 offset 语义与性能要求做流式优化。
 */
export async function uploadResumable(
  sessionId: string,
  filePath: string,
  filename: string,
  size: number,
  options: UploadOptions = {}
): Promise<MediaCompleteResult> {
  const init = await request<MediaInitResult>(`/api/sessions/${sessionId}/media/init`, {
    method: 'POST',
    data: { filename, size }
  })

  const uploadId = init.upload_id
  const chunkSize = options.chunkSize || init.chunk_size || DEFAULT_CHUNK_SIZE
  const fs = getFs()
  const raw = fs.readFileSync(filePath) as ArrayBuffer
  const totalBytes = raw.byteLength
  const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize))

  for (let index = 0; index < totalChunks; index += 1) {
    const start = index * chunkSize
    const end = Math.min(start + chunkSize, totalBytes)
    const chunk = raw.slice(start, end)
    const tempPath = `${Taro.env.USER_DATA_PATH}/upload_${uploadId}_${index}.part`

    fs.writeFileSync(tempPath, chunk)
    try {
      await uploadChunk(sessionId, uploadId, tempPath, index, totalChunks)
    } finally {
      try {
        fs.unlinkSync(tempPath)
      } catch {
        // ignore cleanup failure
      }
    }

    options.onProgress?.({
      uploaded: end,
      total: totalBytes,
      percent: Math.round((end / totalBytes) * 100)
    })
  }

  return request<MediaCompleteResult>(
    `/api/sessions/${sessionId}/media/${uploadId}/complete`,
    { method: 'POST' }
  )
}

function uploadChunk(
  sessionId: string,
  uploadId: string,
  filePath: string,
  index: number,
  totalChunks: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    Taro.uploadFile({
      url: `${getApiBaseUrl()}/api/sessions/${sessionId}/media/${uploadId}/chunk`,
      filePath,
      name: 'file',
      formData: {
        offset: String(index),
        total: String(totalChunks)
      },
      header: {
        'X-App-Token': getAccessToken()
      },
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve()
        } else {
          reject(new ApiError(`分片上传失败 (${res.statusCode})`, res.statusCode))
        }
      },
      fail: (err) => {
        reject(new ApiError(err.errMsg || '分片上传失败'))
      }
    })
  })
}
