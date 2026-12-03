import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import type { ToolCall } from '../../types/api'
import './index.scss'

interface Props {
  tool: ToolCall
  sessionId?: string
}

const VIDEO_PATTERN = /\.(mp4|mov|m4v|webm)(\?.*)?$/i

function stringify(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const STATUS_TEXT: Record<ToolCall['status'], string> = {
  running: '进行中',
  done: '已完成',
  error: '失败'
}

export default function ToolCallCard({ tool, sessionId }: Props) {
  const [expanded, setExpanded] = useState(false)

  const argsText = stringify(tool.input)
  const outputText = stringify(tool.output)
  const hasDetail = Boolean(argsText || outputText || tool.detail)
  const percent =
    typeof tool.progress === 'number'
      ? Math.round(tool.progress <= 1 ? tool.progress * 100 : tool.progress)
      : null

  const previews = (tool.previews || []).filter((item) => Boolean(item))
  const videoPreview = previews.find((item) => VIDEO_PATTERN.test(item))

  const openPreview = () => {
    if (!sessionId || !videoPreview) return
    Taro.navigateTo({
      url: `/pages/preview/preview?sessionId=${sessionId}&path=${encodeURIComponent(videoPreview)}`
    })
  }

  return (
    <View className={`tool-card tool-${tool.status}`}>
      <View
        className='tool-head'
        onClick={() => {
          if (hasDetail) setExpanded((value) => !value)
        }}
      >
        <View className='tool-dot' />
        <View className='tool-title'>
          <Text className='tool-name'>{tool.name || 'tool'}</Text>
          {tool.server ? <Text className='tool-server'>{tool.server}</Text> : null}
        </View>
        <Text className='tool-tag'>{STATUS_TEXT[tool.status]}</Text>
        {hasDetail ? (
          <Text className={`tool-chevron ${expanded ? 'is-open' : ''}`}>›</Text>
        ) : null}
      </View>

      {videoPreview ? (
        <View className='tool-preview' onClick={openPreview}>
          <Text className='tool-preview-label'>查看成片</Text>
          <Text className='tool-preview-name'>
            {videoPreview.split(/[\\/]/).pop() || videoPreview}
          </Text>
          <Text className='tool-chevron is-open'>›</Text>
        </View>
      ) : null}

      {tool.status === 'running' && percent !== null ? (
        <View className='tool-progress'>
          <View
            className='tool-progress-bar'
            style={{ width: `${Math.min(100, Math.max(2, percent))}%` }}
          />
        </View>
      ) : null}

      {tool.status === 'running' && tool.detail && !expanded ? (
        <Text className='tool-detail'>{tool.detail}</Text>
      ) : null}

      {expanded ? (
        <View className='tool-body'>
          {argsText ? (
            <View className='tool-block'>
              <Text className='tool-block-label'>参数</Text>
              <Text className='tool-code'>{argsText}</Text>
            </View>
          ) : null}
          {outputText ? (
            <View className='tool-block'>
              <Text className='tool-block-label'>结果</Text>
              <Text className='tool-code'>{outputText}</Text>
            </View>
          ) : null}
          {tool.detail ? <Text className='tool-detail'>{tool.detail}</Text> : null}
        </View>
      ) : null}
    </View>
  )
}
