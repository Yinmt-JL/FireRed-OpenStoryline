import Taro from '@tarojs/taro'
import { create } from 'zustand'
import type { ChatMessage, MediaItem, SessionSnapshot, ToolCall } from '../types/api'

export interface SessionIndexItem {
  sessionId: string
  title: string
  lastMessage: string
  createdAt: number
  updatedAt: number
}

const SESSION_INDEX_KEY = 'os_session_index'

export function loadSessionIndex(): SessionIndexItem[] {
  try {
    const raw = Taro.getStorageSync(SESSION_INDEX_KEY)
    return Array.isArray(raw) ? (raw as SessionIndexItem[]) : []
  } catch {
    return []
  }
}

export function saveSessionIndex(list: SessionIndexItem[]): void {
  Taro.setStorageSync(SESSION_INDEX_KEY, list)
}

export function upsertSessionIndex(item: SessionIndexItem): void {
  const list = loadSessionIndex()
  const index = list.findIndex((it) => it.sessionId === item.sessionId)
  if (index >= 0) {
    list[index] = { ...list[index], ...item }
  } else {
    list.unshift(item)
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt)
  saveSessionIndex(list)
}

export function removeSessionIndex(sessionId: string): void {
  saveSessionIndex(loadSessionIndex().filter((it) => it.sessionId !== sessionId))
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function normalizeSnapshot(snapshot: SessionSnapshot): ChatMessage[] {
  const source = Array.isArray(snapshot.messages)
    ? snapshot.messages
    : Array.isArray(snapshot.history)
      ? snapshot.history
      : []

  return source
    .map((item, index) => {
      const raw = item as Record<string, any>
      const role: ChatMessage['role'] =
        raw?.role === 'user' ? 'user' : raw?.role === 'system' ? 'system' : 'assistant'
      const content =
        typeof raw?.content === 'string'
          ? raw.content
          : typeof raw?.content?.text === 'string'
            ? raw.content.text
            : ''
      const ts = typeof raw?.ts === 'number' ? raw.ts : undefined
      return {
        id: raw?.id ?? `history-${index}`,
        role,
        content,
        createdAt: raw?.createdAt ?? (ts ? ts * 1000 : Date.now())
      } as ChatMessage
    })
    .filter((message) => message.content)
}

interface SessionState {
  sessionId: string
  messages: ChatMessage[]
  mediaItems: MediaItem[]
  isStreaming: boolean

  setSessionId: (id: string) => void
  applySnapshot: (snapshot: SessionSnapshot) => void
  appendUserMessage: (content: string) => void
  appendAssistantMessage: (content: string) => void
  appendAssistantDelta: (content: string) => void
  upsertTool: (tool: ToolCall) => void
  setStreaming: (value: boolean) => void
  startAssistant: () => void
  flushAssistant: () => void
  finishAssistant: (text: string) => void
  handleError: (message: string, partialText?: string) => void
  clearMessages: () => void
  setMediaItems: (items: MediaItem[]) => void
  reset: () => void
}

export const useSessionStore = create<SessionState>((set) => ({
  sessionId: '',
  messages: [],
  mediaItems: [],
  isStreaming: false,

  setSessionId: (id) => set({ sessionId: id }),

  applySnapshot: (snapshot) =>
    set({
      sessionId: snapshot.session_id,
      messages: normalizeSnapshot(snapshot),
      isStreaming: Boolean(snapshot.turn_running)
    }),

  appendUserMessage: (content) =>
    set((state) => ({
      messages: [
        ...state.messages,
        { id: makeId('user'), role: 'user', content, createdAt: Date.now() }
      ]
    })),

  appendAssistantMessage: (content) =>
    set((state) => ({
      messages: [
        ...state.messages,
        { id: makeId('ai'), role: 'assistant', content, createdAt: Date.now() }
      ]
    })),

  appendAssistantDelta: (content) =>
    set((state) => {
      const messages = [...state.messages]
      const last = messages[messages.length - 1]
      if (last && last.role === 'assistant' && last.streaming) {
        messages[messages.length - 1] = { ...last, content: last.content + content }
      } else {
        messages.push({
          id: makeId('ai'),
          role: 'assistant',
          content,
          createdAt: Date.now(),
          streaming: true,
          tools: []
        })
      }
      return { messages }
    }),

  upsertTool: (tool) =>
    set((state) => {
      const messages = [...state.messages]
      let targetIndex = -1
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].role === 'assistant') {
          targetIndex = i
          break
        }
      }
      if (targetIndex < 0) {
        messages.push({
          id: makeId('ai'),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          streaming: true,
          tools: [tool]
        })
        return { messages }
      }
      const target = messages[targetIndex]
      const tools = [...(target.tools || [])]
      const idx = tools.findIndex((it) => (tool.id ? it.id === tool.id : it.name === tool.name))
      if (idx >= 0) tools[idx] = { ...tools[idx], ...tool }
      else tools.push(tool)
      messages[targetIndex] = { ...target, tools }
      return { messages }
    }),

  setStreaming: (value) =>
    set((state) => {
      if (!value) {
        const messages = state.messages.map((m) =>
          m.streaming ? { ...m, streaming: false } : m
        )
        return { isStreaming: false, messages }
      }
      return { isStreaming: true }
    }),

  startAssistant: () =>
    set((state) => ({
      isStreaming: true,
      messages: [
        ...state.messages,
        {
          id: makeId('ai'),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          streaming: true,
          tools: []
        }
      ]
    })),

  flushAssistant: () =>
    set((state) => ({
      messages: state.messages.map((message) =>
        message.streaming ? { ...message, streaming: false } : message
      )
    })),

  finishAssistant: (text) =>
    set((state) => {
      const messages = [...state.messages]
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].role !== 'assistant') continue
        const target = messages[i]
        const hasTools = (target.tools?.length || 0) > 0
        const content = (text || target.content || '').trim()
        if (!content && !hasTools) {
          messages.splice(i, 1)
        } else {
          messages[i] = {
            ...target,
            content: text || target.content,
            streaming: false
          }
        }
        break
      }
      return { messages, isStreaming: false }
    }),

  handleError: (message, partialText) =>
    set((state) => {
      const messages = state.messages.map((item) =>
        item.streaming ? { ...item, streaming: false } : item
      )
      const last = messages[messages.length - 1]
      if (last && last.role === 'assistant' && !last.content && !(last.tools?.length || 0)) {
        messages.pop()
      }
      if (partialText) {
        const current = messages[messages.length - 1]
        if (current && current.role === 'assistant' && !current.error) {
          messages[messages.length - 1] = { ...current, content: partialText }
        }
      }
      messages.push({
        id: makeId('err'),
        role: 'assistant',
        content: message,
        createdAt: Date.now(),
        error: true
      })
      return { messages, isStreaming: false }
    }),

  clearMessages: () => set({ messages: [], isStreaming: false }),

  setMediaItems: (items) => set({ mediaItems: items }),

  reset: () => set({ sessionId: '', messages: [], mediaItems: [], isStreaming: false })
}))
