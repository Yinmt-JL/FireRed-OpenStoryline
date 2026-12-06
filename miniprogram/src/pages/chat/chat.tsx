import { View, Text, Input, ScrollView, Image } from '@tarojs/components'
import Taro, { useRouter, useUnload } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import MessageBubble from '../../components/MessageBubble'
import { wsClient } from '../../services'
import {
  loadSessionIndex,
  removeSessionIndex,
  upsertSessionIndex,
  useSessionStore
} from '../../store/sessionStore'
import { useWsStore } from '../../store/wsStore'
import type { MediaItem, MediaMeta, SessionSnapshot } from '../../types/api'
import { getApiBaseUrl } from '../../utils/config'
import { shortId } from '../../utils/format'
import './chat.scss'

const STATUS_TEXT: Record<string, string> = {
  connected: '在线',
  connecting: '连接中',
  reconnecting: '重连中',
  disconnected: '离线'
}

function safeDecode(value?: string): string {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function extractPreviews(summary: unknown): string[] {
  if (!summary) return []
  let value: unknown = summary
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return []
    }
  }
  const raw = (value as { preview_urls?: unknown })?.preview_urls
  return Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === 'string')
    : []
}

export default function Chat() {
  const router = useRouter()
  const sessionId = (router.params?.sessionId as string) || ''
  const title =
    safeDecode(router.params?.title as string) || `会话 ${shortId(sessionId)}`

  const messages = useSessionStore((state) => state.messages)
  const isStreaming = useSessionStore((state) => state.isStreaming)
  const mediaItems = useSessionStore((state) => state.mediaItems)
  const status = useWsStore((state) => state.status)

  const [text, setText] = useState('')
  const [scrollTop, setScrollTop] = useState(0)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    if (!sessionId) return

    const store = useSessionStore.getState()
    store.reset()
    store.setSessionId(sessionId)

    const offs = [
      wsClient.on('session.snapshot', (data) => {
        const snapshot = data as SessionSnapshot & { pending_media?: MediaMeta[] }
        store.applySnapshot(snapshot)
        if (Array.isArray(snapshot.pending_media)) {
          store.setMediaItems(
            snapshot.pending_media.map((item) => ({ ...item, uploadedAt: Date.now() }))
          )
        }
      }),
      wsClient.on('assistant.start', () => {
        store.startAssistant()
      }),
      wsClient.on('assistant.delta', (data) => {
        const payload = data as { delta?: string } | undefined
        if (payload?.delta) store.appendAssistantDelta(payload.delta)
      }),
      wsClient.on('assistant.flush', () => {
        store.flushAssistant()
      }),
      wsClient.on('assistant.end', (data) => {
        const payload = data as { text?: string } | undefined
        store.finishAssistant(payload?.text || '')
        if (payload?.text) syncIndex(payload.text)
      }),
      wsClient.on('tool.start', (data) => {
        const payload = data as any
        store.upsertTool({
          id: payload?.tool_call_id || payload?.name || 'tool',
          name: payload?.name || 'tool',
          server: payload?.server,
          status: 'running',
          input: payload?.args
        })
      }),
      wsClient.on('tool.progress', (data) => {
        const payload = data as any
        store.upsertTool({
          id: payload?.tool_call_id || payload?.name || 'tool',
          name: payload?.name || 'tool',
          server: payload?.server,
          status: 'running',
          progress: typeof payload?.progress === 'number' ? payload.progress : undefined,
          detail: payload?.message
        })
      }),
      wsClient.on('tool.end', (data) => {
        const payload = data as any
        const name = String(payload?.name || '')
        // 渲染节点，以及用 read_node_history 回查渲染节点取成片时，
        // 都应显示「查看成片」；split_shots / search_media 等中间结果不显示。
        const isFinalRender = /render_video|read_node_history/i.test(name)
        store.upsertTool({
          id: payload?.tool_call_id || payload?.name || 'tool',
          name: payload?.name || 'tool',
          server: payload?.server,
          status: payload?.is_error ? 'error' : 'done',
          output: payload?.summary,
          previews: isFinalRender ? extractPreviews(payload?.summary) : []
        })
      }),
      wsClient.on('error', (data) => {
        const payload = data as { message?: string; partial_text?: string } | undefined
        const message = payload?.message || '服务端返回错误'
        store.handleError(message, payload?.partial_text)
        Taro.showToast({ title: message.slice(0, 18), icon: 'none' })
      }),
      wsClient.on('chat.cleared', () => {
        store.clearMessages()
      }),
      wsClient.on('session.invalid', (data) => {
        const payload = data as { code?: number; reason?: string } | undefined
        console.warn('[chat] session invalid', payload)
        Taro.showToast({ title: '会话不存在或已过期', icon: 'none' })
        if (sessionId) removeSessionIndex(sessionId)
        setTimeout(() => {
          Taro.reLaunch({ url: '/pages/index/index' })
        }, 1200)
      })
    ]

    const offStatus = wsClient.onStatus((next) => {
      useWsStore.getState().setStatus(next)
    })

    wsClient.connect(sessionId)

    return () => {
      offs.forEach((off) => off())
      offStatus()
      wsClient.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  useUnload(() => {
    wsClient.close()
  })

  useEffect(() => {
    let disposed = false

    Taro.getNetworkType({
      success: (res) => {
        if (!disposed) setOffline(res.networkType === 'none')
      }
    })

    const handler = (res: { isConnected: boolean }) => {
      setOffline(!res.isConnected)
      if (res.isConnected) {
        Taro.showToast({ title: '网络已恢复', icon: 'none' })
        if (wsClient.getStatus() !== 'connected') wsClient.reconnectNow()
      } else {
        Taro.showToast({ title: '网络已断开', icon: 'none' })
      }
    }

    Taro.onNetworkStatusChange(handler)
    return () => {
      disposed = true
      Taro.offNetworkStatusChange(handler)
    }
  }, [])

  const lastMessage = messages[messages.length - 1]
  const lastContentLength = lastMessage
    ? lastMessage.content.length + (lastMessage.tools?.length || 0)
    : 0

  useEffect(() => {
    setScrollTop((value) => value + 100000)
  }, [messages.length, lastContentLength])

  const syncIndex = (content: string) => {
    if (!sessionId) return
    const existing = loadSessionIndex().find((item) => item.sessionId === sessionId)
    upsertSessionIndex({
      sessionId,
      title: existing?.title || title,
      lastMessage: content,
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    })
  }

  const canSend = Boolean(text.trim()) && !isStreaming && status === 'connected'

  const handleSend = () => {
    const content = text.trim()
    if (!content) return
    if (isStreaming) {
      Taro.showToast({ title: '上一条还在生成中', icon: 'none' })
      return
    }
    if (status !== 'connected') {
      Taro.showToast({ title: '连接尚未建立', icon: 'none' })
      return
    }

    useSessionStore.getState().appendUserMessage(content)
    setText('')
    syncIndex(content)

    const ok = wsClient.sendChat(content)
    if (!ok) {
      useSessionStore.getState().handleError('消息发送失败，请稍后重试')
    }
  }

  const handleClear = () => {
    if (status !== 'connected') {
      Taro.showToast({ title: '连接尚未建立', icon: 'none' })
      return
    }
    Taro.showModal({
      title: '清空对话',
      content: '将清空当前会话历史，确定继续？',
      success: (res) => {
        if (res.confirm) wsClient.clearChat()
      }
    })
  }

  const goMedia = () => {
    if (!sessionId) return
    Taro.navigateTo({
      url: `/pages/media/media?sessionId=${sessionId}&title=${encodeURIComponent(title)}`
    })
  }

  const openMedia = (item: MediaItem) => {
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

  return (
    <View className='chat-page'>
      <View className='chat-header'>
        <View className='chat-heading'>
          <Text className='chat-title'>{title}</Text>
          <Text className='chat-sub'>
            {sessionId ? `会话 ${shortId(sessionId)}` : '未指定会话'}
          </Text>
        </View>
        <View className='chat-head-actions'>
          <View className={`conn-pill conn-${status}`}>{STATUS_TEXT[status] || '离线'}</View>
          <View className='clear-btn' onClick={handleClear}>
            清空
          </View>
        </View>
      </View>

      {offline ? (
        <View className='conn-banner conn-banner-offline'>网络已断开，请检查网络设置</View>
      ) : status !== 'connected' ? (
        <View className='conn-banner'>
          {status === 'reconnecting'
            ? '连接中断，正在自动重连…'
            : status === 'connecting'
              ? '正在连接服务器…'
              : '未连接服务器，请检查「我的」中的地址与 Token'}
        </View>
      ) : null}

      <ScrollView
        className='chat-scroll'
        scrollY
        scrollTop={scrollTop}
        scrollWithAnimation
      >
        <View className='chat-list'>
          {messages.length === 0 ? (
            <View className='empty chat-empty'>
              <View className='empty-icon'>+</View>
              <View className='empty-title'>开始创作</View>
              <View className='empty-desc'>描述你想要的剪辑效果，AI 会调用工具完成</View>
            </View>
          ) : (
            messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                sessionId={sessionId}
              />
            ))
          )}
        </View>
      </ScrollView>

      {mediaItems.length > 0 ? (
        <ScrollView className='media-strip' scrollX>
          {mediaItems.map((item) => (
            <View key={item.id} className='media-chip' onClick={() => openMedia(item)}>
              <Image
                className='media-chip-img'
                src={`${getApiBaseUrl()}${item.thumb_url || ''}`}
                mode='aspectFill'
              />
              <Text className='media-chip-kind'>
                {item.kind === 'video' ? '视频' : '图片'}
              </Text>
            </View>
          ))}
        </ScrollView>
      ) : null}

      <View className='composer'>
        <View className='add-btn' onClick={goMedia}>
          ＋
        </View>
        <Input
          className='composer-input'
          value={text}
          placeholder='描述你想要的剪辑效果…'
          placeholderStyle='color:#64748B'
          confirmType='send'
          cursorSpacing={24}
          adjustPosition
          onInput={(event) => setText(event.detail.value)}
          onConfirm={handleSend}
        />
        <View className={`send-btn ${canSend ? '' : 'is-disabled'}`} onClick={handleSend}>
          <Text className='send-arrow'>↑</Text>
        </View>
      </View>
    </View>
  )
}
