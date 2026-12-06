import { View, Text, Button, Video } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useMemo, useState } from 'react'
import { getApiBaseUrl } from '../../utils/config'
import { saveVideoToAlbum } from '../../utils/save-media'
import { shortId } from '../../utils/format'
import './preview.scss'

function safeDecode(value?: string): string {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export default function Preview() {
  const router = useRouter()
  const sessionId = (router.params?.sessionId as string) || ''
  const mediaId = (router.params?.mediaId as string) || ''
  // Taro H5 的 router.params 不会自动解码（query-string decode:false），
  // 这里先还原一次，避免再次 encode 造成双重编码导致后端路径校验 403。
  const path = safeDecode(router.params?.path as string)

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

  const filename = useMemo(() => {
    if (path) return path.split(/[\\/]/).pop() || 'video.mp4'
    if (mediaId) return `media-${mediaId}.mp4`
    return 'video.mp4'
  }, [path, mediaId])

  const saveToAlbum = async () => {
    if (!url || saving) return
    setSaving(true)
    try {
      await saveVideoToAlbum(url, filename)
      Taro.showToast({
        title: process.env.TARO_ENV === 'h5' ? '已开始下载' : '已保存到相册',
        icon: 'success'
      })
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

      {url && process.env.TARO_ENV === 'h5' ? (
        <Text className='preview-hint'>
          iOS Safari 若未自动下载，可长按视频选择「存储到照片」
        </Text>
      ) : null}

      {url ? <Text className='preview-url'>{url}</Text> : null}
    </View>
  )
}
