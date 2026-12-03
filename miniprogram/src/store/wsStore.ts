import { create } from 'zustand'
import type { WsStatus } from '../types/api'

interface WsState {
  status: WsStatus
  lastPongTs: number
  setStatus: (status: WsStatus) => void
  touchPong: () => void
}

export const useWsStore = create<WsState>((set) => ({
  status: 'disconnected',
  lastPongTs: 0,
  setStatus: (status) => set({ status }),
  touchPong: () => set({ lastPongTs: Date.now() })
}))
