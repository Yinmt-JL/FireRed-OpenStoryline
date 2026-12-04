import { getAccessToken, getApiBaseUrl } from '../utils/config'
import type {
  MediaCompleteResult,
  MediaInitResult,
  MediaItem,
  PickedFile
} from '../types/api'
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

const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024
const MAX_RETRY = 3

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 分片上传（H5 实现）：
 * init → File.slice 逐片 POST chunk → complete
 * slice 为懒读取，内存占用低，适合手机浏览器上传大视频。
 */
export async function uploadResumable(
  sessionId: string,
  file: PickedFile,
  options: UploadOptions = {}
): Promise<MediaItem> {
  const source = file.source
  if (typeof source === 'string' || !(source instanceof File)) {
    throw new ApiError('当前平台不支持该文件来源')
  }
  const { name: filename, size } = file

  const init = await request<MediaInitResult>(`/api/sessions/${sessionId}/media/init`, {
    method: 'POST',
    data: { filename, size }
  })

  const uploadId = init.upload_id
  const chunkSize = options.chunkSize || init.chunk_size || DEFAULT_CHUNK_SIZE
  const totalChunks = init.total_chunks || Math.max(1, Math.ceil(size / chunkSize))

  for (let index = 0; index < totalChunks; index += 1) {
    const start = index * chunkSize
    const end = Math.min(start + chunkSize, size)
    if (end <= start) break

    await uploadChunkWithRetry(sessionId, uploadId, source.slice(start, end), index)

    options.onProgress?.({
      uploaded: end,
      total: size,
      percent: Math.min(100, Math.round((end / size) * 100))
    })
  }

  const result = await request<MediaCompleteResult>(
    `/api/sessions/${sessionId}/media/${uploadId}/complete`,
    { method: 'POST' }
  )

  return { ...result.media, uploadedAt: Date.now() }
}

async function uploadChunkWithRetry(
  sessionId: string,
  uploadId: string,
  blob: Blob,
  index: number
): Promise<void> {
  let lastError: Error | null = null
  for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
    try {
      await uploadChunk(sessionId, uploadId, blob, index)
      return
    } catch (err) {
      lastError = err as Error
      if (attempt < MAX_RETRY) await sleep(300 * attempt)
    }
  }
  throw lastError || new ApiError('分片上传失败')
}

function uploadChunk(
  sessionId: string,
  uploadId: string,
  blob: Blob,
  index: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('index', String(index))
    form.append('chunk', blob, `${uploadId}_${index}.part`)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${getApiBaseUrl()}/api/sessions/${sessionId}/media/${uploadId}/chunk`)

    const token = getAccessToken()
    if (token) xhr.setRequestHeader('X-App-Token', token)

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
      } else {
        reject(new ApiError(`分片上传失败 (${xhr.status})`, xhr.status))
      }
    }
    xhr.onerror = () => reject(new ApiError('分片上传失败'))
    xhr.send(form)
  })
}
