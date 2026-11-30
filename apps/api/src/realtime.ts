import type { WebSocket } from 'ws'
import type { AuthContext } from './context.js'

export type ReceiveStatusItem = {
  userId: string
  requestId: string
  phase: 'pending' | 'uploading' | 'complete' | 'declined' | 'failed'
  uploaded: number
  total: number
}

export type RealtimeOutbound =
  | { type: 'ready' }
  | { type: 'ping' }
  | {
      type: 'receive.pending'
      request: { id: string; requestedAt: string; requestedByName: string }
    }
  | { type: 'receive.status'; items: ReceiveStatusItem[] }
  | { type: 'receive.status.one'; item: ReceiveStatusItem }
  | { type: 'policy'; policy: unknown }

type Client = {
  socket: WebSocket
  auth: AuthContext
}

export class RealtimeHub {
  private readonly clients = new Set<Client>()

  add(socket: WebSocket, auth: AuthContext): void {
    const client: Client = { socket, auth }
    this.clients.add(client)
    socket.on('close', () => {
      this.clients.delete(client)
    })
    this.send(socket, { type: 'ready' })
  }

  hasUserDevice(organizationId: string, userId: string): boolean {
    for (const client of this.clients) {
      if (
        client.auth.organizationId === organizationId &&
        client.auth.userId === userId &&
        client.auth.deviceId
      ) {
        return true
      }
    }
    return false
  }

  notifyUserDevices(organizationId: string, userId: string, message: RealtimeOutbound): void {
    for (const client of this.clients) {
      if (
        client.auth.organizationId === organizationId &&
        client.auth.userId === userId &&
        client.auth.deviceId
      ) {
        this.send(client.socket, message)
      }
    }
  }

  notifyReceiveWatchers(organizationId: string, message: RealtimeOutbound): void {
    for (const client of this.clients) {
      if (
        client.auth.organizationId === organizationId &&
        (client.auth.role === 'OWNER' || client.auth.role === 'ADMIN')
      ) {
        this.send(client.socket, message)
      }
    }
  }

  notifyOrganization(organizationId: string, message: RealtimeOutbound): void {
    for (const client of this.clients) {
      if (client.auth.organizationId === organizationId) this.send(client.socket, message)
    }
  }

  private send(socket: WebSocket, message: RealtimeOutbound): void {
    if (socket.readyState !== socket.OPEN) return
    try {
      socket.send(JSON.stringify(message))
    } catch {
      // Dropped clients are removed on close.
    }
  }
}
