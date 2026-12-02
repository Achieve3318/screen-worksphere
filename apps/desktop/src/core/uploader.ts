import {
  backoffMs,
  classifyHttpStatus,
  sha256Hex,
  UPLOAD_CONCURRENCY,
  UPLOAD_SESSION_ITEM_LIMIT,
} from '@screenvault/shared'
import type { LocalShot, ScreenshotQueue } from './queue.js'

export class UploadHttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`)
    this.name = 'UploadHttpError'
  }
}

export type UploadItemResult = {
  screenshotId: string
  status: 'accepted' | 'already_stored' | 'awaiting_complete' | 'rejected'
  failureCode?: string
}

export type UploadTransport = {
  createSession(items: Record<string, unknown>[]): Promise<{ items: UploadItemResult[] }>
  putContent(
    id: string,
    bytes: Buffer,
    checksum: string,
    contentType: string,
    signal: AbortSignal,
  ): Promise<void>
  complete(id: string, checksum: string, signal: AbortSignal): Promise<void>
  refreshAuth(): Promise<void>
}

export type UploadProgress = {
  completedFiles: number
  totalFiles: number
  completedBytes: number
  totalBytes: number
}

const PERMANENT = new Set([
  'integrity',
  'too_large',
  'conflict',
  'missing_file',
  'forbidden',
  'validation',
])
const SPLIT_STATUSES = new Set([400, 409, 413])
const ACTIVITY_MS_MAX = 7 * 24 * 60 * 60 * 1000

export async function runUpload(options: {
  queue: ScreenshotQueue
  transport: UploadTransport
  decrypt: (encrypted: Buffer, screenshotId: string) => Buffer
  readFile: (filePath: string) => Promise<Buffer>
  signal: AbortSignal
  concurrency?: number
  sleep?: (ms: number) => Promise<void>
  onProgress?: (progress: UploadProgress) => void
}): Promise<{ uploaded: number; failed: number; cancelled: boolean; revoked: boolean }> {
  const rows = options.queue.listEligible()
  const progress: UploadProgress = {
    completedFiles: 0,
    totalFiles: rows.length,
    completedBytes: 0,
    totalBytes: rows.reduce((sum, row) => sum + row.encryptedSize, 0),
  }
  options.onProgress?.(progress)
  if (rows.length === 0) return { uploaded: 0, failed: 0, cancelled: false, revoked: false }

  let uploaded = 0
  let failed = 0
  let revoked = false
  for (let offset = 0; offset < rows.length; offset += UPLOAD_SESSION_ITEM_LIMIT) {
    if (options.signal.aborted) break
    const chunk = rows.slice(offset, offset + UPLOAD_SESSION_ITEM_LIMIT)
    const chunkResult = await uploadChunk(chunk, options, progress)
    uploaded += chunkResult.uploaded
    failed += chunkResult.failed
    if (chunkResult.revoked || chunkResult.cancelled) {
      return {
        uploaded,
        failed,
        cancelled: chunkResult.cancelled,
        revoked: chunkResult.revoked,
      }
    }
  }
  return { uploaded, failed, cancelled: options.signal.aborted, revoked }
}

async function uploadChunk(
  inputRows: LocalShot[],
  options: {
    queue: ScreenshotQueue
    transport: UploadTransport
    decrypt: (encrypted: Buffer, screenshotId: string) => Buffer
    readFile: (filePath: string) => Promise<Buffer>
    signal: AbortSignal
    concurrency?: number
    sleep?: (ms: number) => Promise<void>
    onProgress?: (progress: UploadProgress) => void
  },
  progress: UploadProgress,
): Promise<{ uploaded: number; failed: number; cancelled: boolean; revoked: boolean }> {
  let failed = 0
  const rows: LocalShot[] = []
  for (const row of inputRows) {
    if (options.signal.aborted) return { uploaded: 0, failed, cancelled: true, revoked: false }
    const sized = await withReadableSize(row, options)
    if (!sized) {
      failed += 1
      progress.completedFiles += 1
      options.onProgress?.(progress)
      continue
    }
    rows.push(sized)
  }
  if (rows.length === 0) return { uploaded: 0, failed, cancelled: false, revoked: false }

  let session: { items: UploadItemResult[] }
  try {
    session = await withRetry(
      () => options.transport.createSession(rows.map(toSessionItem)),
      options,
    )
  } catch (error) {
    if (isSessionExpired(error)) throw error
    if (isAbort(error) || options.signal.aborted)
      return { uploaded: 0, failed, cancelled: true, revoked: false }
    if (error instanceof UploadHttpError && error.status === 403) {
      return { uploaded: 0, failed: failed + rows.length, cancelled: false, revoked: true }
    }
    if (rows.length > 1 && error instanceof UploadHttpError && SPLIT_STATUSES.has(error.status)) {
      const mid = Math.floor(rows.length / 2)
      const left = await uploadChunk(rows.slice(0, mid), options, progress)
      if (left.cancelled || left.revoked) {
        return { ...left, failed: failed + left.failed }
      }
      const right = await uploadChunk(rows.slice(mid), options, progress)
      return {
        uploaded: left.uploaded + right.uploaded,
        failed: failed + left.failed + right.failed,
        cancelled: right.cancelled,
        revoked: right.revoked,
      }
    }
    const code = failureCode(error)
    for (const row of rows) options.queue.markFailed(row.id, code)
    return { uploaded: 0, failed: failed + rows.length, cancelled: false, revoked: false }
  }

  const byId = new Map(session.items.map((item) => [item.screenshotId, item]))
  let uploaded = 0
  let revoked = false
  let cursor = 0
  const workerCount = Math.min(options.concurrency ?? UPLOAD_CONCURRENCY, rows.length)

  const workers = Array.from({ length: workerCount }, async () => {
    while (!options.signal.aborted && !revoked) {
      const index = cursor
      cursor += 1
      const row = rows[index]
      if (!row) return
      const outcome = byId.get(row.id)
      if (outcome?.status === 'rejected') {
        options.queue.markFailed(row.id, permanentCode(outcome.failureCode))
        failed += 1
        progress.completedFiles += 1
        options.onProgress?.(progress)
        continue
      }
      options.queue.markUploading(row.id, new Date().toISOString())
      try {
        const status = outcome?.status ?? 'accepted'
        if (status !== 'already_stored') {
          if (!row.encryptedFilePath) throw new UploadHttpError(422)
          const encrypted = await options.readFile(row.encryptedFilePath)
          const plaintext = options.decrypt(encrypted, row.id)
          if (sha256Hex(plaintext) !== row.checksum) {
            options.queue.markFailed(row.id, 'integrity')
            failed += 1
            continue
          }
          if (status === 'accepted') {
            await withRetry(
              () =>
                options.transport.putContent(
                  row.id,
                  plaintext,
                  row.checksum,
                  row.contentType,
                  options.signal,
                ),
              options,
            )
          }
          await withRetry(
            () => options.transport.complete(row.id, row.checksum, options.signal),
            options,
          )
        }
        options.queue.markUploaded(row.id, new Date().toISOString())
        uploaded += 1
        progress.completedFiles += 1
        progress.completedBytes += row.encryptedSize
        options.onProgress?.(progress)
      } catch (error) {
        if (isAbort(error) || options.signal.aborted) {
          options.queue.markPending(row.id)
          return
        }
        if (error instanceof UploadHttpError && error.status === 403) {
          options.queue.markPending(row.id)
          revoked = true
          return
        }
        const code = failureCode(error)
        options.queue.markFailed(row.id, code)
        failed += 1
        progress.completedFiles += 1
        options.onProgress?.(progress)
      }
    }
  })

  await Promise.all(workers)
  if (options.signal.aborted) {
    for (const row of rows) options.queue.markPending(row.id)
  }
  return { uploaded, failed, cancelled: options.signal.aborted, revoked }
}

async function withRetry<T>(
  operation: () => Promise<T>,
  options: {
    transport: UploadTransport
    signal: AbortSignal
    sleep?: (ms: number) => Promise<void>
  },
): Promise<T> {
  let refreshed = false
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (options.signal.aborted) throw abortError()
    try {
      return await operation()
    } catch (error) {
      if (isAbort(error) || options.signal.aborted) throw abortError()
      if (isSessionExpired(error)) throw error
      if (!(error instanceof UploadHttpError)) {
        if (attempt === 5) throw error
        await (options.sleep ?? delay)(backoffMs(attempt))
        continue
      }
      const kind = classifyHttpStatus(error.status)
      if (kind === 'auth' && !refreshed) {
        refreshed = true
        await options.transport.refreshAuth()
        continue
      }
      if (kind === 'forbidden' || kind === 'too_large' || kind === 'conflict' || kind === 'fatal')
        throw error
      if (attempt === 5) throw error
      await (options.sleep ?? delay)(backoffMs(attempt))
    }
  }
  throw new UploadHttpError(500)
}

function toSessionItem(row: LocalShot): Record<string, unknown> {
  return {
    screenshotId: row.id,
    captureEventId: row.captureEventId,
    displayId: row.displayId.slice(0, 128),
    displayIndex: boundedInt(row.displayIndex, 32),
    displayName: clip(row.displayName, 128),
    width: boundedInt(row.width, 20_000),
    height: boundedInt(row.height, 20_000),
    originalWidth: boundedInt(row.originalWidth, 20_000),
    originalHeight: boundedInt(row.originalHeight, 20_000),
    scaleFactor: Math.min(8, Math.max(0.1, row.scaleFactor || 1)),
    fileSize: row.plaintextSize,
    checksum: row.checksum,
    contentType: row.contentType,
    capturedAt: row.capturedAt,
    timezone: clip(row.timezone, 100) || 'UTC',
    workNote: clip(row.workNote, 500),
    activeApp: clip(row.activeApp, 128),
    activeWindow: clip(row.activeWindow, 300),
    idle: row.idle,
    activeMs: boundedInt(row.activeMs, ACTIVITY_MS_MAX),
    intervalMs: boundedInt(row.intervalMs, ACTIVITY_MS_MAX),
    encryptionVersion: boundedInt(row.encryptionVersion, 10) || 1,
  }
}

async function withReadableSize(
  row: LocalShot,
  options: {
    queue: ScreenshotQueue
    decrypt: (encrypted: Buffer, screenshotId: string) => Buffer
    readFile: (filePath: string) => Promise<Buffer>
  },
): Promise<LocalShot | null> {
  if (row.plaintextSize > 0) return row
  if (!row.encryptedFilePath) {
    options.queue.markFailed(row.id, 'missing_file')
    return null
  }
  try {
    const encrypted = await options.readFile(row.encryptedFilePath)
    const plaintext = options.decrypt(encrypted, row.id)
    if (sha256Hex(plaintext) !== row.checksum || plaintext.length === 0) {
      options.queue.markFailed(row.id, 'integrity')
      return null
    }
    options.queue.setPlaintextSize(row.id, plaintext.length)
    return { ...row, plaintextSize: plaintext.length }
  } catch {
    options.queue.markFailed(row.id, 'integrity')
    return null
  }
}

function permanentCode(code: string | undefined): string {
  return code && PERMANENT.has(code) ? code : 'validation'
}

function clip(value: string | null, max: number): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

function boundedInt(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(max, Math.round(value)))
}

function failureCode(error: unknown): string {
  if (error instanceof UploadHttpError) {
    const kind = classifyHttpStatus(error.status)
    if (kind === 'too_large') return 'too_large'
    if (kind === 'conflict') return 'conflict'
    if (kind === 'forbidden') return 'forbidden'
    return 'network'
  }
  return 'network'
}

function isSessionExpired(error: unknown): boolean {
  return error instanceof Error && error.name === 'SessionExpiredError'
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function abortError(): Error {
  const error = new Error('Upload cancelled')
  error.name = 'AbortError'
  return error
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const permanentFailureCodes = PERMANENT
