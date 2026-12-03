import { View, Text, Button } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { sessionApi } from '../../services'
import {
  loadSessionIndex,
  upsertSessionIndex,
  type SessionIndexItem
} from '../../store/sessionStore'
import { formatRelativeTime, shortId } from '../../utils/format'
import './index.scss'

export default function Index() {
  const [sessions, setSessions] = useState<SessionIndexItem[]>([])
  const [creating, setCreating] = useState(false)

  useDidShow(() => {
    setSessions(loadSessionIndex())
  })

  const handleCreate = async () => {
    if (creating) return
    setCreating(true)
    try {
      const res = await sessionApi.create()
      const sessionId = res.session_id
      const title = `会话 ${shortId(sessionId)}`
      upsertSessionIndex({
        sessionId,
        title,
        lastMessage: '新会话',
        createdAt: Date.now(),
        updatedAt: Date.now()
      })
      setSessions(loadSessionIndex())
      Taro.navigateTo({
        url: `/pages/chat/chat?sessionId=${sessionId}&title=${encodeURIComponent(title)}`
      })
    } catch (err) {
      const message = (err as Error)?.message || '创建会话失败'
      Taro.showToast({ title: message, icon: 'none' })
    } finally {
      setCreating(false)
    }
  }

  const openSession = (item: SessionIndexItem) => {
    Taro.navigateTo({
      url: `/pages/chat/chat?sessionId=${item.sessionId}&title=${encodeURIComponent(item.title)}`
    })
  }

  return (
    <View className='page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>创作</View>
          <View className='page-sub'>今天想剪点什么？</View>
        </View>
        <View className='brand-badge'>OS</View>
      </View>

      <Button
        className={`btn-primary ${creating ? 'is-disabled' : ''}`}
        disabled={creating}
        onClick={handleCreate}
      >
        {creating ? '创建中…' : '+ 新建会话'}
      </Button>

      <View className='section-label'>最近会话</View>

      {sessions.length === 0 ? (
        <View className='empty'>
          <View className='empty-icon'>+</View>
          <View className='empty-title'>还没有会话</View>
          <View className='empty-desc'>点击上方「新建会话」，开始你的第一支短片</View>
        </View>
      ) : (
        <View className='session-list'>
          {sessions.map((item) => (
            <View
              key={item.sessionId}
              className='session-card'
              onClick={() => openSession(item)}
            >
              <View className='session-thumb'>{item.title.slice(0, 1)}</View>
              <View className='session-main'>
                <View className='session-title'>{item.title}</View>
                <View className='session-preview'>{item.lastMessage || '新会话'}</View>
              </View>
              <View className='session-meta'>
                <Text className='tiny'>{formatRelativeTime(item.updatedAt)}</Text>
                <Text className='chevron'>›</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
