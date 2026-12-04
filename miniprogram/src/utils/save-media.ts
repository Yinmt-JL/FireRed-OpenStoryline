import Taro from '@tarojs/taro'
import { getAccessToken } from './config'

/** 小程序端：下载后保存到相册 */
export async function saveVideoToAlbum(url: string, _filename: string): Promise<void> {
  const res = await Taro.downloadFile({
    url,
    header: { 'X-App-Token': getAccessToken() }
  })
  if (res.statusCode !== 200) {
    throw new Error(`下载失败 (${res.statusCode})`)
  }
  await Taro.saveVideoToPhotosAlbum({ filePath: res.tempFilePath })
}
