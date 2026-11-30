import { currentToken, refreshSession } from './api'

export type ReceiveStatusItem = {
  userId: string
  requestId: string
  phase: 'pending' | 'uploading' | 'complete' | 'declined' | 'failed'
  uploaded: number
  total: number
}

type RealtimeHandlers = {
  onReceiveStatus?: (items: ReceiveStatusItem[]) => void
  onReceiveOne?: (item: ReceiveStatusItem) => void
  onReady?: () => void
  onOffline?: () => void
}

function wsUrl(token: string): string {
  const http = process.env.NEXT_PUBLIC_SCREENVAULT_API_URL || 'http://127.0.0.1:8888'
  const url = new URL('/api/v1/ws', http)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('token', token)
  return url.toString()
}

export function connectRealtime(handlers: RealtimeHandlers): () => void {
  let stopped = false
  let socket: WebSocket | null = null
  let retry: number | null = null

  async function open() {
    if (stopped) return
    let token = currentToken()
    if (!token) {
      const ok = await refreshSession().catch(() => false)
      token = ok ? currentToken() : null
    }
    if (!token || stopped) {
      handlers.onOffline?.()
      if (!stopped) retry = window.setTimeout(() => void open(), 3000)
      return
    }
    const next = new WebSocket(wsUrl(token))
    socket = next
    next.onopen = () => {
      handlers.onReady?.()
    }
    next.onclose = () => {
      if (socket === next) socket = null
      handlers.onOffline?.()
      if (!stopped) retry = window.setTimeout(() => void open(), 3000)
    }
    next.onmessage = (event) => {
      let message: {
        type?: string
        items?: ReceiveStatusItem[]
        item?: ReceiveStatusItem
      } | null = null
      try {
        message = JSON.parse(String(event.data)) as {
          type?: string
          items?: ReceiveStatusItem[]
          item?: ReceiveStatusItem
        }
      } catch {
        return
      }
      if (message?.type === 'ping') {
        if (next.readyState === WebSocket.OPEN) next.send(JSON.stringify({ type: 'pong' }))
        return
      }
      if (message?.type === 'receive.status' && message.items) {
        handlers.onReceiveStatus?.(message.items)
      }
      if (message?.type === 'receive.status.one' && message.item) {
        handlers.onReceiveOne?.(message.item)
      }
    }
  }

  void open()

  return () => {
    stopped = true
    if (retry) window.clearTimeout(retry)
    socket?.close()
    socket = null
  }
}
