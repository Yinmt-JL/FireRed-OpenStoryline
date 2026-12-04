import Taro from '@tarojs/taro'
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

function getFs() {
  return Taro.getFileSystemManager()
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 按 position/length 读取，避免把整个视频读进内存 */
function readChunk(filePath: string, position: number, length: number): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    getFs().readFile({
      filePath,
      position,
      length,
      success: (res) => resolve(res.data as ArrayBuffer),
      fail: (err) => reject(new ApiError(err.errMsg || '读取文件失败'))
    } as any)
  })
}

/** 兜底：基础库不支持 position/length 时整文件读取 */
function readWholeFile(filePath: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    getFs().readFile({
      filePath,
      success: (res) => resolve(res.data as ArrayBuffer),
      fail: (err) => reject(new ApiError(err.errMsg || '读取文件失败'))
    } as any)
  })
}

/**
 * 分片上传（小程序实现，对齐后端协议）：
 * init → 逐片 POST chunk(index + chunk 文件) → complete
 */
export async function uploadResumable(
  sessionId: string,
  file: PickedFile,
  options: UploadOptions = {}
): Promise<MediaItem> {
  if (typeof file.source !== 'string') {
    throw new ApiError('当前平台不支持该文件来源')
  }
  const filePath = file.source
  const { name: filename, size } = file

  const init = await request<MediaInitResult>(`/api/sessions/${sessionId}/media/init`, {
    method: 'POST',
    data: { filename, size }
  })

  const uploadId = init.upload_id
  const chunkSize = options.chunkSize || init.chunk_size || DEFAULT_CHUNK_SIZE
  const totalChunks = init.total_chunks || Math.max(1, Math.ceil(size / chunkSize))
  const fs = getFs()

  let uploaded = 0
  let fallbackBuffer: ArrayBuffer | null = null

  const readSlice = async (position: number, length: number): Promise<ArrayBuffer> => {
    try {
      return await readChunk(filePath, position, length)
    } catch {
      if (!fallbackBuffer) fallbackBuffer = await readWholeFile(filePath)
      return fallbackBuffer.slice(position, Math.min(position + length, fallbackBuffer.byteLength))
    }
  }

  for (let index = 0; index < totalChunks; index += 1) {
    const position = index * chunkSize
    const length = Math.min(chunkSize, Math.max(0, size - position))
    if (length <= 0) break

    const buffer = await readSlice(position, length)
    const tempPath = `${Taro.env.USER_DATA_PATH}/upload_${uploadId}_${index}.part`
    fs.writeFileSync(tempPath, buffer)

    try {
      await uploadChunkWithRetry(sessionId, uploadId, tempPath, index)
    } finally {
      try {
        fs.unlinkSync(tempPath)
      } catch {
        // ignore cleanup failure
      }
    }

    uploaded += length
    options.onProgress?.({
      uploaded,
      total: size,
      percent: Math.min(100, Math.round((uploaded / size) * 100))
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
  filePath: string,
  index: number
): Promise<void> {
  let lastError: Error | null = null
  for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
    try {
      await uploadChunk(sessionId, uploadId, filePath, index)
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
  filePath: string,
  index: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    Taro.uploadFile({
      url: `${getApiBaseUrl()}/api/sessions/${sessionId}/media/${uploadId}/chunk`,
      filePath,
      name: 'chunk',
      formData: {
        index: String(index)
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
