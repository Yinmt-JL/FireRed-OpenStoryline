import { getAccessToken, getApiBaseUrl } from './config'

/**
 * H5 端：拉取文件为 Blob 后触发浏览器下载。
 * iOS Safari 对 download 属性支持有限，可提示用户长按视频存储到照片。
 */
export async function saveVideoToAlbum(url: string, filename: string): Promise<void> {
  const href = /^(https?:|blob:|data:)/i.test(url) ? url : `${getApiBaseUrl()}${url}`
  const token = getAccessToken()
  const res = await fetch(href, token ? { headers: { 'X-App-Token': token } } : undefined)
  if (!res.ok) {
    throw new Error(`下载失败 (${res.status})`)
  }

  const blobUrl = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = filename || 'video.mp4'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
}
