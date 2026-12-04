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
  previews?: string[]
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

export interface MediaMeta {
  id: string
  name: string
  kind: string
  thumb_url?: string
  file_url?: string
}

/** 平台无关的文件描述：weapp 为临时路径，H5 为 File 对象 */
export interface PickedFile {
  name: string
  size: number
  source: string | File
}

export interface MediaItem extends MediaMeta {
  uploadedAt: number
}

export interface PendingMediaResult {
  pending_media: MediaMeta[]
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
  total_chunks?: number
  filename?: string
  [key: string]: unknown
}

export interface MediaCompleteResult {
  media: MediaMeta
  pending_media: MediaMeta[]
}

export interface WsServerEvent<T = unknown> {
  type: string
  data?: T
}

export type WsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
