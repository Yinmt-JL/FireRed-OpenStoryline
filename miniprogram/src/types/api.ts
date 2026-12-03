export type ChatRole = 'user' | 'assistant' | 'system'

export interface ToolCall {
  id: string
  name: string
  server?: string
  status: 'running' | 'done' | 'error'
  input?: unknown
  output?: unknown
  detail?: string
  progress?: number
}

export interface VideoResult {
  path: string
  url?: string
  duration?: number
  poster?: string
}

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  createdAt: number
  streaming?: boolean
  tools?: ToolCall[]
  video?: VideoResult
  error?: boolean
}

export interface MediaItem {
  id: string
  name: string
  size: number
  path?: string
  thumbUrl?: string
  kind: 'image' | 'video' | 'audio' | 'other'
  uploadedAt: number
}

export interface SessionSnapshot {
  session_id: string
  lang?: string
  history?: unknown[]
  messages?: unknown[]
  [key: string]: unknown
}

export interface CreateSessionResult {
  session_id: string
  lang?: string
  [key: string]: unknown
}

export interface MediaInitResult {
  upload_id: string
  chunk_size?: number
  [key: string]: unknown
}

export interface MediaCompleteResult {
  media_id: string
  path?: string
  name?: string
  size?: number
  [key: string]: unknown
}

export interface WsServerEvent<T = unknown> {
  type: string
  data?: T
}

export type WsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
