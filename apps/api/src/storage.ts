import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile, access } from 'node:fs/promises'
import path from 'node:path'
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export interface StoredObject {
  body: Buffer
  contentType: string
}

export interface ScreenshotStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<StoredObject | null>
  delete(key: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  exists(key: string): Promise<boolean>
  getSignedReadUrl(key: string, ttlSeconds: number): Promise<string>
}

export function assertSafeKey(key: string): void {
  if (
    !key ||
    key.includes('..') ||
    key.startsWith('/') ||
    key.startsWith('\\') ||
    path.isAbsolute(key)
  ) {
    throw new Error('Invalid storage key.')
  }
}

export function sanitizeUserFolder(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80)
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'Unknown'
  return cleaned
}

export function imageExtension(contentType: string): string {
  switch (contentType.split(';')[0]?.trim()) {
    case 'image/jpeg':
      return '.jpg'
    case 'image/png':
      return '.png'
    case 'image/gif':
      return '.gif'
    case 'image/webp':
      return '.webp'
    default:
      return '.webp'
  }
}

export function contentTypeFromKey(key: string): string {
  const lower = key.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'application/octet-stream'
}

export function captureFileStamp(capturedAt: Date, timeZone: string): string {
  let zone = timeZone
  try {
    Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch {
    zone = 'UTC'
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(capturedAt)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  const hour = value('hour') === '24' ? '00' : value('hour')
  return `${value('year')}-${value('month')}-${value('day')}_${hour}-${value('minute')}-${value('second')}`
}

export function allocateUserImageKey(input: {
  folder: string
  capturedAt: Date
  timeZone: string
  displayIndex: number
  contentType: string
  taken: Set<string>
}): string {
  const stamp = captureFileStamp(input.capturedAt, input.timeZone)
  const extension = imageExtension(input.contentType)
  const preferred = input.displayIndex > 0 ? `${stamp}_${input.displayIndex + 1}` : stamp
  let name = `${preferred}${extension}`
  let key = `users/${input.folder}/${name}`
  let suffix = input.displayIndex > 0 ? input.displayIndex + 2 : 2
  while (input.taken.has(key)) {
    name = `${stamp}_${suffix}${extension}`
    key = `users/${input.folder}/${name}`
    suffix += 1
  }
  input.taken.add(key)
  return key
}

export function thumbnailKeyFor(originalKey: string): string {
  const slash = originalKey.lastIndexOf('/')
  const directory = slash >= 0 ? originalKey.slice(0, slash) : ''
  const file = slash >= 0 ? originalKey.slice(slash + 1) : originalKey
  const base = file.includes('.') ? file.replace(/\.[^.]+$/, '') : file
  return `${directory}/thumbnails/${base}.webp`
}

type SignerPayload = { key: string; exp: number }

export function signStorageToken(payload: SignerPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${signature}`
}

export function verifyStorageToken(token: string, secret: string): SignerPayload | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [body, signature] = parts
  if (!body || !signature) return null
  const expected = createHmac('sha256', secret).update(body).digest('base64url')
  const left = Buffer.from(signature)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignerPayload
    if (typeof payload.key !== 'string' || typeof payload.exp !== 'number') return null
    if (payload.exp < Math.floor(Date.now() / 1000)) return null
    assertSafeKey(payload.key)
    return payload
  } catch {
    return null
  }
}

export class LocalFilesystemStorage implements ScreenshotStorage {
  constructor(
    private readonly root: string,
    private readonly publicBaseUrl: string,
    private readonly signingSecret: string,
  ) {}

  private resolve(key: string): string {
    assertSafeKey(key)
    const full = path.resolve(this.root, key)
    const root = path.resolve(this.root)
    if (!full.startsWith(root + path.sep) && full !== root) {
      throw new Error('Invalid storage key.')
    }
    return full
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const full = this.resolve(key)
    await mkdir(path.dirname(full), { recursive: true })
    const temporary = `${full}.${randomUUID()}.tmp`
    await writeFile(temporary, body)
    await replaceFile(temporary, full)
    if (contentTypeFromKey(key) === contentType) await rm(`${full}.content-type`, { force: true })
    else await writeFile(`${full}.content-type`, contentType)
  }

  async get(key: string): Promise<StoredObject | null> {
    const full = this.resolve(key)
    try {
      const [body, contentType] = await Promise.all([
        readFile(full),
        readFile(`${full}.content-type`, 'utf8').catch(() => contentTypeFromKey(key)),
      ])
      return { body, contentType }
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    const full = this.resolve(key)
    await rm(full, { force: true })
    await rm(`${full}.content-type`, { force: true })
  }

  async rename(from: string, to: string): Promise<void> {
    const source = this.resolve(from)
    const target = this.resolve(to)
    await mkdir(path.dirname(target), { recursive: true })
    await rename(source, target)
    await rm(`${source}.content-type`, { force: true })
    await rm(`${target}.content-type`, { force: true })
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.resolve(key))
      return true
    } catch {
      return false
    }
  }

  async getSignedReadUrl(key: string, ttlSeconds: number): Promise<string> {
    assertSafeKey(key)
    const token = signStorageToken(
      { key, exp: Math.floor(Date.now() / 1000) + ttlSeconds },
      this.signingSecret,
    )
    return `${this.publicBaseUrl}/api/v1/media/${token}`
  }
}

export class MemoryStorage implements ScreenshotStorage {
  readonly objects = new Map<string, StoredObject>()

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key)
    this.objects.set(key, { body: Buffer.from(body), contentType })
  }

  async get(key: string): Promise<StoredObject | null> {
    assertSafeKey(key)
    const found = this.objects.get(key)
    return found ? { body: Buffer.from(found.body), contentType: found.contentType } : null
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key)
  }

  async rename(from: string, to: string): Promise<void> {
    assertSafeKey(from)
    assertSafeKey(to)
    const found = this.objects.get(from)
    if (!found) throw new Error('Stored object was not found.')
    if (this.objects.has(to)) throw new Error('Stored object already exists.')
    this.objects.set(to, found)
    this.objects.delete(from)
  }

  async exists(key: string): Promise<boolean> {
    return this.objects.has(key)
  }

  async getSignedReadUrl(key: string, ttlSeconds: number): Promise<string> {
    assertSafeKey(key)
    return `memory://${key}?ttl=${ttlSeconds}`
  }
}

export class S3CompatibleStorage implements ScreenshotStorage {
  private readonly client: S3Client

  constructor(
    private readonly config: {
      endpoint?: string
      region: string
      bucket: string
      accessKeyId: string
      secretAccessKey: string
      forcePathStyle: boolean
    },
  ) {
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    })
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key)
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    )
  }

  async get(key: string): Promise<StoredObject | null> {
    assertSafeKey(key)
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      )
      const bytes = await result.Body?.transformToByteArray()
      if (!bytes) return null
      return {
        body: Buffer.from(bytes),
        contentType: result.ContentType ?? 'application/octet-stream',
      }
    } catch (error) {
      if (isMissingS3(error)) return null
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key)
    await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }))
  }

  async rename(from: string, to: string): Promise<void> {
    assertSafeKey(from)
    assertSafeKey(to)
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.config.bucket,
        CopySource: `${this.config.bucket}/${from}`,
        Key: to,
      }),
    )
    await this.delete(from)
  }

  async exists(key: string): Promise<boolean> {
    assertSafeKey(key)
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }))
      return true
    } catch (error) {
      if (isMissingS3(error)) return false
      throw error
    }
  }

  async getSignedReadUrl(key: string, ttlSeconds: number): Promise<string> {
    assertSafeKey(key)
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      { expiresIn: ttlSeconds },
    )
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

function isMissingS3(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name = 'name' in error ? String(error.name) : ''
  const status =
    '$metadata' in error &&
    error.$metadata &&
    typeof error.$metadata === 'object' &&
    'httpStatusCode' in error.$metadata
      ? Number(error.$metadata.httpStatusCode)
      : 0
  return name === 'NotFound' || name === 'NoSuchKey' || status === 404
}

const REPLACE_DELAYS_MS = [0, 50, 100, 200, 400, 800, 1600, 3200]

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
}

function isReplaceRetry(error: unknown): boolean {
  const code = errorCode(error)
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' || code === 'EEXIST'
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Rename a finished temp file onto its destination, waiting out Windows file locks. */
async function replaceFile(temporary: string, destination: string): Promise<void> {
  let last: unknown
  for (const delay of REPLACE_DELAYS_MS) {
    if (delay) await delayMs(delay)
    try {
      await rename(temporary, destination)
      return
    } catch (error) {
      last = error
      if (!isReplaceRetry(error)) throw error
      // Destination already exists, or it is locked. Copy overwrites; a lock is retried.
      try {
        await copyFile(temporary, destination)
      } catch (copyError) {
        last = copyError
        if (!isReplaceRetry(copyError)) throw copyError
        continue
      }
      await rm(temporary, { force: true }).catch(() => undefined)
      return
    }
  }
  throw last
}
