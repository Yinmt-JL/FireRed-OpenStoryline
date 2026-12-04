import Taro from '@tarojs/taro'
import { getAccessToken, getApiBaseUrl, STORAGE_KEYS } from '../utils/config'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

export class ApiError extends Error {
  statusCode: number

  constructor(message: string, statusCode = 0) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
  }
}

export interface RequestOptions {
  method?: HttpMethod
  data?: unknown
  header?: Record<string, string>
  timeout?: number
}

/**
 * 统一请求封装：
 * - 自动注入 X-App-Token
 * - 401 时清空本地 Token
 * - 非 2xx 统一抛 ApiError
 */
export async function request<T = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { method = 'GET', data, header, timeout = 30000 } = options

  const baseUrl = getApiBaseUrl()
  // H5 同源部署时 baseUrl 为空，请求走相对路径 /api
  if (!baseUrl && process.env.TARO_ENV !== 'h5') {
    throw new ApiError('请先在「我的」中配置接口地址')
  }

  let res: Taro.request.SuccessCallbackResult<unknown>
  try {
    res = await Taro.request<unknown>({
      url: `${baseUrl}${path}`,
      method,
      data,
      timeout,
      header: {
        'Content-Type': 'application/json',
        'X-App-Token': getAccessToken(),
        ...header
      }
    })
  } catch (err) {
    const errMsg = (err as { errMsg?: string })?.errMsg || '网络请求失败'
    throw new ApiError(errMsg)
  }

  if (res.statusCode === 401) {
    Taro.removeStorageSync(STORAGE_KEYS.appToken)
    throw new ApiError('鉴权失败，请在「我的」里检查 Token', 401)
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const payload = res.data as { detail?: unknown; message?: unknown } | undefined
    const raw = payload?.detail ?? payload?.message ?? `请求失败 (${res.statusCode})`
    const message = typeof raw === 'string' ? raw : JSON.stringify(raw)
    throw new ApiError(message, res.statusCode)
  }

  return res.data as T
}
