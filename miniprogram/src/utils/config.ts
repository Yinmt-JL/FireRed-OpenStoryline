import Taro from '@tarojs/taro'

export const STORAGE_KEYS = {
  apiBaseUrl: 'os_api_base_url',
  appToken: 'os_app_token'
} as const

/**
 * 服务器地址不由代码内置，必须在「我的」页面配置后写入本地缓存。
 * 未配置时返回空字符串，由调用方提示用户。
 */
export function getApiBaseUrl(): string {
  const saved = Taro.getStorageSync(STORAGE_KEYS.apiBaseUrl)
  return saved || ''
}

export function getWsBaseUrl(): string {
  return getApiBaseUrl().replace(/^http/, 'ws')
}

export function getAccessToken(): string {
  const saved = Taro.getStorageSync(STORAGE_KEYS.appToken)
  return saved || ''
}

export function setApiBaseUrl(value: string): void {
  const normalized = value.trim().replace(/\/+$/, '')
  if (normalized) Taro.setStorageSync(STORAGE_KEYS.apiBaseUrl, normalized)
}

export function setAccessToken(value: string): void {
  const normalized = value.trim()
  if (normalized) Taro.setStorageSync(STORAGE_KEYS.appToken, normalized)
}

export function resetConfig(): void {
  Taro.removeStorageSync(STORAGE_KEYS.apiBaseUrl)
  Taro.removeStorageSync(STORAGE_KEYS.appToken)
}

export function maskToken(token: string): string {
  if (!token) return ''
  if (token.length <= 8) return '********'
  return `${token.slice(0, 4)}****${token.slice(-4)}`
}
