import Taro from '@tarojs/taro'
import { getAccessToken, getApiBaseUrl, getWsBaseUrl } from '../utils/config'
import type { WsServerEvent, WsStatus } from '../types/api'

type MessageListener = (data: unknown, event: WsServerEvent) => void
type StatusListener = (status: WsStatus) => void

const HEARTBEAT_INTERVAL = 30000
const MAX_RECONNECT_DELAY = 30000

/**
 * WebSocket 客户端：
 * - 连接 /ws/sessions/{id}/chat?token=xxx
 * - 30s 心跳 ping，防止被微信断开
 * - 指数退避重连（1s → 2s → 4s ... 上限 30s）
 * - 按事件类型订阅
 */
class WsClient {
  private task: any = null
  private sessionId = ''
  private manualClosed = true
  private reconnectAttempt = 0
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Map<string, Set<MessageListener>>()
  private statusListeners = new Set<StatusListener>()
  private status: WsStatus = 'disconnected'
  private generation = 0

  getStatus(): WsStatus {
    return this.status
  }

  onStatus(callback: StatusListener): () => void {
    this.statusListeners.add(callback)
    callback(this.status)
    return () => this.statusListeners.delete(callback)
  }

  on(type: string, callback: MessageListener): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(callback)
    return () => {
      this.listeners.get(type)?.delete(callback)
    }
  }

  connect(sessionId: string): void {
    if (!getApiBaseUrl() && process.env.TARO_ENV !== 'h5') {
      this.setStatus('disconnected')
      return
    }
    if (this.task) this.close()
    this.sessionId = sessionId
    this.manualClosed = false
    this.reconnectAttempt = 0
    this.open()
  }

  private async open(): Promise<void> {
    const generation = ++this.generation
    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting')
    const url = `${getWsBaseUrl()}/ws/sessions/${this.sessionId}/chat?token=${encodeURIComponent(
      getAccessToken()
    )}`

    let task: any
    try {
      // Taro 4 的 connectSocket 类型为 Promise<SocketTask>，await 兼容两种实现
      task = await Taro.connectSocket({ url })
    } catch {
      this.scheduleReconnect()
      return
    }
    this.task = task

    task.onOpen(() => {
      if (generation !== this.generation) return
      this.reconnectAttempt = 0
      this.setStatus('connected')
      this.startHeartbeat()
    })

    task.onMessage((res: { data: unknown }) => {
      if (generation !== this.generation) return
      const raw = typeof res.data === 'string' ? res.data : ''
      if (!raw) return
      let event: WsServerEvent
      try {
        event = JSON.parse(raw) as WsServerEvent
      } catch {
        return
      }
      this.emit('*', event.data, event)
      this.emit(event.type, event.data, event)
    })

    task.onError(() => {
      if (generation !== this.generation) return
      this.cleanupTimers()
      if (!this.manualClosed) this.scheduleReconnect()
    })

    task.onClose((res: { code?: number; reason?: string }) => {
      if (generation !== this.generation) return
      this.cleanupTimers()
      const code = res?.code ?? 0
      const reason = res?.reason || ''
      if (code) console.warn('[ws] closed', code, reason)
      if (this.manualClosed) {
        this.setStatus('disconnected')
        return
      }
      // 会话不存在/已失效：不要无限重连，交给页面清理
      if (code === 4404 || code === 4401 || code === 4403 || code === 1008) {
        const payload = { code, reason }
        this.setStatus('disconnected')
        this.emit('session.invalid', payload, {
          type: 'session.invalid',
          data: payload
        } as WsServerEvent)
        return
      }
      this.scheduleReconnect()
    })
  }

  private scheduleReconnect(): void {
    if (this.manualClosed || this.reconnectTimer) return
    const delay = Math.min(MAX_RECONNECT_DELAY, 1000 * 2 ** this.reconnectAttempt)
    this.reconnectAttempt += 1
    this.setStatus('reconnecting')
    this.reconnectTimer = setTimeout(() => this.open(), delay)
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => {
      this.send({ type: 'ping' })
    }, HEARTBEAT_INTERVAL)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private cleanupTimers(): void {
    this.stopHeartbeat()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  send(payload: Record<string, unknown>): boolean {
    if (!this.task) return false
    try {
      this.task.send({ data: JSON.stringify(payload) })
      return true
    } catch {
      return false
    }
  }

  sendChat(text: string): boolean {
    return this.send({ type: 'chat.send', data: { text } })
  }

  clearChat(): boolean {
    return this.send({ type: 'chat.clear' })
  }

  /** 网络恢复后立即重连，跳过退避等待 */
  reconnectNow(): void {
    if (!this.sessionId) return
    this.manualClosed = true
    this.cleanupTimers()
    this.generation += 1
    if (this.task) {
      try {
        this.task.close({})
      } catch {
        // ignore
      }
      this.task = null
    }
    this.manualClosed = false
    this.reconnectAttempt = 0
    this.open()
  }

  close(): void {
    this.manualClosed = true
    this.generation += 1
    this.cleanupTimers()
    if (this.task) {
      try {
        this.task.close({})
      } catch {
        // ignore
      }
      this.task = null
    }
    this.setStatus('disconnected')
  }

  private emit(type: string, data: unknown, event: WsServerEvent): void {
    this.listeners.get(type)?.forEach((callback) => callback(data, event))
  }

  private setStatus(status: WsStatus): void {
    if (this.status === status) return
    this.status = status
    this.statusListeners.forEach((callback) => callback(status))
  }
}

export const wsClient = new WsClient()

export default wsClient
