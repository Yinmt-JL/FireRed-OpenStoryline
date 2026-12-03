import Taro from '@tarojs/taro'

export interface LocalConfig {
  apiBaseUrl?: string
  accessToken?: string
}

/**
 * 可选加载本机私有配置 src/config/local.ts：
 * - 该文件被 .gitignore 忽略，不存在时不影响构建
 * - 使用 require.context 做可选依赖，避免静态 import 在缺失时构建失败
 */
function loadLocalConfig(): LocalConfig {
  try {
    const context = require.context('../config', false, /^\.\/local\.ts$/)
    if (context.keys().length > 0) {
      const mod = context('./local.ts')
      return (mod?.default || mod) as LocalConfig
    }
  } catch {
    // 未创建本地配置时忽略
  }
  return {}
}

const LOCAL = loadLocalConfig()

export const STORAGE_KEYS = {
  apiBaseUrl: 'os_api_base_url',
  appToken: 'os_app_token'
} as const

function normalizeBaseUrl(value: string): string {
  return (value || '').trim().replace(/\/+$/, '')
}

/**
 * 服务器地址不由代码内置，必须在「我的」页面配置后写入本地缓存。
 * 未配置时回退到本机 local.ts（若存在），否则返回空字符串。
 */
export function getApiBaseUrl(): string {
  const saved = Taro.getStorageSync(STORAGE_KEYS.apiBaseUrl)
  return normalizeBaseUrl(saved || LOCAL.apiBaseUrl || '')
}

export function getWsBaseUrl(): string {
  return getApiBaseUrl().replace(/^http/, 'ws')
}

export function getAccessToken(): string {
  const saved = Taro.getStorageSync(STORAGE_KEYS.appToken)
  return (saved || LOCAL.accessToken || '').trim()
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
