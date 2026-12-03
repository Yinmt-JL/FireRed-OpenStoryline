import { View, Text, Button, Video } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useMemo, useState } from 'react'
import { getAccessToken, getApiBaseUrl } from '../../utils/config'
import { shortId } from '../../utils/format'
import './preview.scss'

export default function Preview() {
  const router = useRouter()
  const sessionId = (router.params?.sessionId as string) || ''
  const mediaId = (router.params?.mediaId as string) || ''
  const path = (router.params?.path as string) || ''

  const [saving, setSaving] = useState(false)

  const url = useMemo(() => {
    if (!sessionId) return ''
    const base = getApiBaseUrl()
    if (mediaId) return `${base}/api/sessions/${sessionId}/media/${mediaId}/file`
    if (path) {
      if (/^https?:\/\//i.test(path)) return path
      return `${base}/api/sessions/${sessionId}/preview?path=${encodeURIComponent(path)}`
    }
    return ''
  }, [sessionId, mediaId, path])

  const saveToAlbum = async () => {
    if (!url || saving) return
    setSaving(true)
    try {
      const res = await Taro.downloadFile({
        url,
        header: { 'X-App-Token': getAccessToken() }
      })
      if (res.statusCode !== 200) {
        throw new Error(`下载失败 (${res.statusCode})`)
      }
      await Taro.saveVideoToPhotosAlbum({ filePath: res.tempFilePath })
      Taro.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (err) {
      Taro.showToast({ title: (err as Error)?.message || '保存失败', icon: 'none' })
    } finally {
      setSaving(false)
    }
  }

  const isFinal = Boolean(path) && !mediaId

  return (
    <View className='page preview-page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>{isFinal ? '成片预览' : '素材预览'}</View>
          <View className='page-sub'>
            {sessionId ? `会话 ${shortId(sessionId)}` : '未指定会话'}
          </View>
        </View>
      </View>

      {url ? (
        <Video
          className='preview-video'
          src={url}
          controls
          showCenterPlayBtn
          showFullscreenBtn
          enableProgressGesture
          objectFit='contain'
        />
      ) : (
        <View className='card empty preview-empty'>
          <View className='empty-icon'>▶</View>
          <View className='empty-title'>还没有可预览的文件</View>
          <View className='empty-desc'>从素材页选择视频，或在对话中触发生成后进入</View>
        </View>
      )}

      <View className='preview-actions'>
        {url ? (
          <Button
            className={`btn-primary ${saving ? 'is-disabled' : ''}`}
            disabled={saving}
            onClick={saveToAlbum}
          >
            {saving ? '保存中…' : '保存到相册'}
          </Button>
        ) : null}
        <Button className='btn-ghost' onClick={() => Taro.navigateBack()}>
          返回
        </Button>
      </View>

      {url ? <Text className='preview-url'>{url}</Text> : null}
    </View>
  )
}
