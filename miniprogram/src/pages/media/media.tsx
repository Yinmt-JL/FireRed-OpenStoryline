import { View, Text, Button, Image } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { sessionApi, uploadResumable } from '../../services'
import { useSessionStore } from '../../store/sessionStore'
import type { MediaMeta } from '../../types/api'
import { getApiBaseUrl } from '../../utils/config'
import { formatBytes, shortId } from '../../utils/format'
import './media.scss'

interface UploadTask {
  key: string
  name: string
  size: number
  percent: number
  status: 'uploading' | 'done' | 'error'
  error?: string
}

const KIND_LABEL: Record<string, string> = {
  image: '图片',
  video: '视频',
  audio: '音频',
  other: '文件'
}

export default function Media() {
  const router = useRouter()
  const sessionId = (router.params?.sessionId as string) || ''
  const pending = useSessionStore((state) => state.mediaItems)

  const [tasks, setTasks] = useState<UploadTask[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    if (!sessionId) return
    try {
      const res = await sessionApi.pendingMedia(sessionId)
      useSessionStore.getState().setMediaItems(
        (res.pending_media || []).map((item) => ({ ...item, uploadedAt: Date.now() }))
      )
    } catch {
      // 服务未配置或网络异常时保留现有列表
    }
  }

  useDidShow(() => {
    refresh()
  })

  const pickAndUpload = async () => {
    if (!sessionId) {
      Taro.showToast({ title: '请先进入会话', icon: 'none' })
      return
    }
    if (busy) return

    let files: Array<{ tempFilePath: string; size?: number }> = []
    try {
      const res = await Taro.chooseMedia({
        count: 9,
        mediaType: ['image', 'video'],
        sourceType: ['album', 'camera']
      })
      files = (res.tempFiles || []) as Array<{ tempFilePath: string; size?: number }>
    } catch {
      return
    }
    if (!files.length) return

    setBusy(true)
    for (const file of files) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const filename =
        (file.tempFilePath || '').split(/[\\/]/).pop() || `media-${Date.now()}`
      const size = file.size || 0

      setTasks((prev) => [
        ...prev,
        { key, name: filename, size, percent: 0, status: 'uploading' }
      ])

      if (size <= 0) {
        setTasks((prev) =>
          prev.map((task) =>
            task.key === key ? { ...task, status: 'error', error: '文件大小无效' } : task
          )
        )
        continue
      }

      try {
        const media = await uploadResumable(sessionId, file.tempFilePath, filename, size, {
          onProgress: (progress) => {
            setTasks((prev) =>
              prev.map((task) =>
                task.key === key ? { ...task, percent: progress.percent } : task
              )
            )
          }
        })
        setTasks((prev) =>
          prev.map((task) =>
            task.key === key ? { ...task, percent: 100, status: 'done' } : task
          )
        )
        useSessionStore
          .getState()
          .setMediaItems([media, ...useSessionStore.getState().mediaItems])
      } catch (err) {
        setTasks((prev) =>
          prev.map((task) =>
            task.key === key
              ? { ...task, status: 'error', error: (err as Error)?.message || '上传失败' }
              : task
          )
        )
      }
    }
    setBusy(false)
    refresh()
  }

  const openMedia = (item: MediaMeta) => {
    if (!sessionId) return
    if (item.kind === 'video') {
      Taro.navigateTo({
        url: `/pages/preview/preview?sessionId=${sessionId}&mediaId=${item.id}`
      })
      return
    }
    const url = `${getApiBaseUrl()}${item.file_url || ''}`
    Taro.previewImage({ urls: [url], current: url })
  }

  const removeMedia = (item: MediaMeta) => {
    if (!sessionId) return
    Taro.showModal({
      title: '移除素材',
      content: `确定移除「${item.name}」？`,
      success: async (res) => {
        if (!res.confirm) return
        try {
          const result = await sessionApi.deletePendingMedia(sessionId, item.id)
          useSessionStore.getState().setMediaItems(
            (result.pending_media || []).map((media) => ({
              ...media,
              uploadedAt: Date.now()
            }))
          )
          Taro.showToast({ title: '已移除', icon: 'none' })
        } catch (err) {
          Taro.showToast({ title: (err as Error)?.message || '移除失败', icon: 'none' })
        }
      }
    })
  }

  return (
    <View className='page media-page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>素材</View>
          <View className='page-sub'>
            {sessionId ? `会话 ${shortId(sessionId)}` : '请从对话页进入'}
          </View>
        </View>
      </View>

      <Button
        className={`btn-primary ${busy ? 'is-disabled' : ''}`}
        disabled={busy}
        onClick={pickAndUpload}
      >
        {busy ? '上传中…' : '+ 选择图片 / 视频'}
      </Button>
      <View className='upload-hint'>单个文件会自动分片上传，失败的分片会自动重试 3 次</View>

      {tasks.length > 0 ? (
        <View className='task-list'>
          {tasks.map((task) => (
            <View key={task.key} className={`task-card task-${task.status}`}>
              <View className='task-row'>
                <Text className='task-name'>{task.name}</Text>
                <Text className='task-size'>{formatBytes(task.size)}</Text>
              </View>
              {task.status === 'uploading' ? (
                <View className='task-bar'>
                  <View className='task-bar-inner' style={{ width: `${task.percent}%` }} />
                </View>
              ) : null}
              <View className='task-row'>
                <Text className='task-status'>
                  {task.status === 'done'
                    ? '上传完成'
                    : task.status === 'error'
                      ? task.error || '上传失败'
                      : `上传中 ${task.percent}%`}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View className='section-label'>待发送素材</View>

      {pending.length === 0 ? (
        <View className='empty'>
          <View className='empty-icon'>+</View>
          <View className='empty-title'>还没有素材</View>
          <View className='empty-desc'>上传后会在下一轮对话中自动带给 AI</View>
        </View>
      ) : (
        <View className='media-grid'>
          {pending.map((item) => (
            <View key={item.id} className='media-card' onClick={() => openMedia(item)}>
              <Image
                className='media-thumb'
                src={`${getApiBaseUrl()}${item.thumb_url || ''}`}
                mode='aspectFill'
              />
              <View
                className='media-del'
                onClick={(event) => {
                  event.stopPropagation()
                  removeMedia(item)
                }}
              >
                ×
              </View>
              <View className='media-meta'>
                <View className='media-name'>{item.name}</View>
                <View className='media-kind'>{KIND_LABEL[item.kind] || item.kind}</View>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
