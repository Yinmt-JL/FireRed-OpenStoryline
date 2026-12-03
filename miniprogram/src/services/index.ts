import { request } from './request'
import type {
  CreateSessionResult,
  MediaCompleteResult,
  MediaInitResult,
  MediaMeta,
  PendingMediaResult,
  SessionSnapshot
} from '../types/api'

export * from './request'
export * from './ws'
export * from './upload'

export const sessionApi = {
  create: () => request<CreateSessionResult>('/api/sessions', { method: 'POST' }),

  get: (sessionId: string) => request<SessionSnapshot>(`/api/sessions/${sessionId}`),

  clear: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/sessions/${sessionId}/clear`, { method: 'POST' }),

  cancel: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/sessions/${sessionId}/cancel`, { method: 'POST' }),

  initMedia: (sessionId: string, filename: string, size: number) =>
    request<MediaInitResult>(`/api/sessions/${sessionId}/media/init`, {
      method: 'POST',
      data: { filename, size }
    }),

  completeMedia: (sessionId: string, uploadId: string) =>
    request<MediaCompleteResult>(
      `/api/sessions/${sessionId}/media/${uploadId}/complete`,
      { method: 'POST' }
    ),

  pendingMedia: (sessionId: string) =>
    request<PendingMediaResult>(`/api/sessions/${sessionId}/media/pending`),

  deletePendingMedia: (sessionId: string, mediaId: string) =>
    request<{ ok: boolean; pending_media: MediaMeta[] }>(
      `/api/sessions/${sessionId}/media/pending/${mediaId}`,
      { method: 'DELETE' }
    )
}
