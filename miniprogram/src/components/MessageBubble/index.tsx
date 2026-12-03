import { View } from '@tarojs/components'
import type { ChatMessage } from '../../types/api'
import MarkdownView from '../MarkdownView'
import ToolCallCard from '../ToolCallCard'
import './index.scss'

interface Props {
  message: ChatMessage
  sessionId?: string
}

export default function MessageBubble({ message, sessionId }: Props) {
  const tools = message.tools || []

  if (message.role === 'system') return null

  if (message.role === 'user') {
    return (
      <View className='msg msg-user'>
        <View className='bubble bubble-user'>{message.content}</View>
      </View>
    )
  }

  const showTyping = Boolean(message.streaming) && !message.content && tools.length === 0

  return (
    <View className='msg msg-ai'>
      <View className='ai-avatar'>AA</View>
      <View className='msg-body'>
        {message.content ? (
          <View className={`bubble bubble-ai ${message.error ? 'bubble-error' : ''}`}>
            {message.error ? (
              <View className='bubble-text'>{message.content}</View>
            ) : (
              <MarkdownView content={message.content} streaming={message.streaming} />
            )}
          </View>
        ) : null}

        {showTyping ? (
          <View className='bubble bubble-ai typing-bubble'>
            <View className='typing-dot' />
            <View className='typing-dot' />
            <View className='typing-dot' />
          </View>
        ) : null}

        {tools.length > 0 ? (
          <View className='tool-list'>
            {tools.map((tool) => (
              <ToolCallCard key={tool.id || tool.name} tool={tool} sessionId={sessionId} />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  )
}
