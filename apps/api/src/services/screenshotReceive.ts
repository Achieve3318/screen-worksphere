import { DEVICE_ONLINE_WITHIN_MS } from '@screenvault/shared'
import { errorCodes } from '@screenvault/types'
import type { Db } from '../db.js'
import { writeAudit } from '../auditLog.js'
import type { AuthContext } from '../context.js'
import { ApiError, notFound } from '../errors.js'
import { withId } from '../models/index.js'
import type { RealtimeHub, ReceiveStatusItem } from '../realtime.js'

type RequestMeta = { ipAddress: string | null; userAgent: string | null }

const PENDING_TIMEOUT_MS = 12_000
const UPLOAD_STALL_MS = 10 * 60_000

export async function requestScreenshotReceive(
  db: Db,
  auth: AuthContext,
  userId: string,
  meta: RequestMeta,
  realtime?: RealtimeHub,
) {
  const user = withId(
    await db.User.findOne({ _id: userId, organizationId: auth.organizationId }).lean(),
  )
  if (!user) throw notFound('That person was not found.')
  if (user.role === 'OWNER') {
    throw new ApiError(409, errorCodes.CONFLICT, 'Screenshot receive is not available for owners.')
  }
  if (user.disabledAt) {
    throw new ApiError(409, errorCodes.CONFLICT, 'This account is disabled.')
  }
  await db.ScreenshotReceiveRequest.updateMany(
    { organizationId: auth.organizationId, userId, status: 'OPEN' },
    { $set: { status: 'SUPERSEDED' } },
  )
  const created = await db.ScreenshotReceiveRequest.create({
    organizationId: auth.organizationId,
    userId,
    requestedById: auth.userId,
  })
  const row = withId(created.toObject())!
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: 'screenshot.receive_requested',
    resourceType: 'user',
    resourceId: user.id,
    metadata: { requestId: row.id },
    ...meta,
  })
  const createdAt = created.createdAt.toISOString()
  realtime?.notifyUserDevices(auth.organizationId, user.id, {
    type: 'receive.pending',
    request: {
      id: row.id,
      requestedAt: createdAt,
      requestedByName: auth.name,
    },
  })
  const status: ReceiveStatusItem = {
    userId: user.id,
    requestId: row.id,
    phase: 'pending',
    uploaded: 0,
    total: 0,
  }
  realtime?.notifyReceiveWatchers(auth.organizationId, {
    type: 'receive.status.one',
    item: status,
  })
  scheduleReceiveTimeout(db, auth.organizationId, row.id, user.id, realtime)
  return {
    id: row.id,
    userId: user.id,
    createdAt,
  }
}

function scheduleReceiveTimeout(
  db: Db,
  organizationId: string,
  requestId: string,
  userId: string,
  realtime?: RealtimeHub,
) {
  setTimeout(() => {
    void (async () => {
      const request = await db.ScreenshotReceiveRequest.findOne({
        _id: requestId,
        organizationId,
        status: 'OPEN',
      }).lean()
      if (!request) return
      const accepted = await db.ScreenshotReceiveResponse.exists({
        requestId,
        accepted: true,
      })
      if (accepted) return
      await closeReceiveRequest(db, requestId)
      realtime?.notifyReceiveWatchers(organizationId, {
        type: 'receive.status.one',
        item: {
          userId,
          requestId,
          phase: 'failed',
          uploaded: 0,
          total: 0,
        },
      })
    })()
  }, PENDING_TIMEOUT_MS).unref()
}

export async function pendingScreenshotReceive(db: Db, auth: AuthContext) {
  if (!auth.deviceId) return { request: null }
  const requests = await db.ScreenshotReceiveRequest.find({
    organizationId: auth.organizationId,
    userId: auth.userId,
    status: 'OPEN',
  })
    .sort({ createdAt: -1 })
    .lean()
  for (const requestRaw of requests) {
    const request = withId(requestRaw)!
    const existing = await db.ScreenshotReceiveResponse.findOne({
      requestId: request.id,
      deviceId: auth.deviceId,
    }).lean()
    if (existing) continue
    const requester = withId(await db.User.findById(request.requestedById).select('name').lean())
    return {
      request: {
        id: request.id,
        requestedAt: new Date(requestRaw.createdAt).toISOString(),
        requestedByName: requester?.name ?? 'Someone',
      },
    }
  }
  return { request: null }
}

export async function respondScreenshotReceive(
  db: Db,
  auth: AuthContext,
  requestId: string,
  accepted: boolean,
  meta: RequestMeta,
  realtime?: RealtimeHub,
) {
  if (!auth.deviceId) throw notFound()
  const request = withId(
    await db.ScreenshotReceiveRequest.findOne({
      _id: requestId,
      organizationId: auth.organizationId,
      userId: auth.userId,
    }).lean(),
  )
  if (!request) throw notFound('That upload request was not found.')
  const existing = await db.ScreenshotReceiveResponse.findOne({
    requestId,
    deviceId: auth.deviceId,
  }).lean()
  if (existing) {
    if (existing.accepted !== accepted) {
      throw new ApiError(409, errorCodes.CONFLICT, 'This request was already answered.')
    }
    return { ok: true as const, accepted }
  }
  if (request.status !== 'OPEN') {
    throw new ApiError(409, errorCodes.CONFLICT, 'This request is no longer waiting.')
  }
  await db.ScreenshotReceiveResponse.create({
    requestId,
    deviceId: auth.deviceId,
    accepted,
  })
  await writeAudit(db, {
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: accepted ? 'screenshot.receive_accepted' : 'screenshot.receive_declined',
    resourceType: 'user',
    resourceId: auth.userId,
    metadata: { requestId, deviceId: auth.deviceId },
    ...meta,
  })
  await publishReceiveStatusForUser(db, auth.organizationId, auth.userId, realtime)
  return { ok: true as const, accepted }
}

export async function publishReceiveStatusForUser(
  db: Db,
  organizationId: string,
  userId: string,
  realtime?: RealtimeHub,
): Promise<void> {
  if (!realtime) return
  const request = await db.ScreenshotReceiveRequest.findOne({
    organizationId,
    userId,
    status: 'OPEN',
  })
    .sort({ createdAt: -1 })
    .lean()
  if (!request) return
  const responses = await db.ScreenshotReceiveResponse.find({ requestId: request._id })
    .select('accepted createdAt')
    .lean()
  const item = await receiveProgress(db, organizationId, {
    id: request._id,
    userId: request.userId,
    createdAt: request.createdAt,
    responses,
  })
  realtime.notifyReceiveWatchers(organizationId, { type: 'receive.status.one', item })
  if (item.phase === 'complete') scheduleReceiveSettle(db, organizationId, userId, realtime)
}

function scheduleReceiveSettle(
  db: Db,
  organizationId: string,
  userId: string,
  realtime?: RealtimeHub,
) {
  setTimeout(() => {
    void publishReceiveStatusForUser(db, organizationId, userId, realtime).catch(() => undefined)
  }, 20_000).unref()
}

const UPLOAD_START_GRACE_MS = 10_000

async function closeReceiveRequest(db: Db, requestId: string) {
  await db.ScreenshotReceiveRequest.updateOne(
    { _id: requestId, status: 'OPEN' },
    { $set: { status: 'SUPERSEDED' } },
  )
}

export async function listScreenshotReceiveStatus(db: Db, auth: AuthContext) {
  const requests = await db.ScreenshotReceiveRequest.find({
    organizationId: auth.organizationId,
    status: 'OPEN',
  })
    .sort({ createdAt: -1 })
    .lean()
  const latestByUser = new Map<string, (typeof requests)[number]>()
  for (const request of requests) {
    if (!latestByUser.has(request.userId)) latestByUser.set(request.userId, request)
  }
  const items = []
  for (const request of latestByUser.values()) {
    const responses = await db.ScreenshotReceiveResponse.find({ requestId: request._id })
      .select('accepted createdAt')
      .lean()
    items.push(
      await receiveProgress(db, auth.organizationId, {
        id: request._id,
        userId: request.userId,
        createdAt: request.createdAt,
        responses,
      }),
    )
  }
  return { items }
}

async function receiveProgress(
  db: Db,
  organizationId: string,
  request: {
    id: string
    userId: string
    createdAt: Date
    responses: { accepted: boolean; createdAt: Date }[]
  },
) {
  const accepted = request.responses.filter((item) => item.accepted)
  if (accepted.length === 0) {
    const deviceWhere = {
      organizationId,
      userId: request.userId,
      revokedAt: null,
    }
    const onlineSince = new Date(Date.now() - DEVICE_ONLINE_WITHIN_MS)
    const [devices, onlineDevices] = await Promise.all([
      db.Device.countDocuments(deviceWhere),
      db.Device.countDocuments({ ...deviceWhere, lastSeenAt: { $gte: onlineSince } }),
    ])
    const declined = request.responses.filter((item) => !item.accepted).length
    if (devices > 0 && declined >= devices) {
      return {
        userId: request.userId,
        requestId: request.id,
        phase: 'declined' as const,
        uploaded: 0,
        total: 0,
      }
    }
    const ageMs = Date.now() - new Date(request.createdAt).getTime()
    if (devices === 0 || onlineDevices === 0 || ageMs >= PENDING_TIMEOUT_MS) {
      await closeReceiveRequest(db, request.id)
      return {
        userId: request.userId,
        requestId: request.id,
        phase: 'failed' as const,
        uploaded: 0,
        total: 0,
      }
    }
    return {
      userId: request.userId,
      requestId: request.id,
      phase: 'pending' as const,
      uploaded: 0,
      total: 0,
    }
  }
  const acceptedAt = accepted.reduce(
    (earliest, item) => (item.createdAt < earliest ? item.createdAt : earliest),
    accepted[0].createdAt,
  )
  const where = {
    organizationId,
    userId: request.userId,
    createdAt: { $gte: new Date(acceptedAt) },
  }
  const [total, uploaded, waiting, newestCreated, newestUploaded] = await Promise.all([
    db.Screenshot.countDocuments(where),
    db.Screenshot.countDocuments({ ...where, status: 'STORED' }),
    db.Screenshot.countDocuments({ ...where, status: 'AWAITING_UPLOAD' }),
    db.Screenshot.findOne(where).sort({ createdAt: -1 }).select('createdAt').lean(),
    db.Screenshot.findOne({ ...where, uploadedAt: { $ne: null } })
      .sort({ uploadedAt: -1 })
      .select('uploadedAt')
      .lean(),
  ])
  const lastActivity = Math.max(
    new Date(acceptedAt).getTime(),
    newestCreated ? new Date(newestCreated.createdAt).getTime() : 0,
    newestUploaded?.uploadedAt ? new Date(newestUploaded.uploadedAt).getTime() : 0,
  )
  const quietMs = Date.now() - lastActivity
  const ageMs = Date.now() - new Date(acceptedAt).getTime()
  const starting = total === 0 && ageMs < UPLOAD_START_GRACE_MS
  if (waiting > 0 || starting) {
    if (!starting && waiting > 0 && quietMs >= UPLOAD_STALL_MS) {
      await closeReceiveRequest(db, request.id)
      return {
        userId: request.userId,
        requestId: request.id,
        phase: 'failed' as const,
        uploaded,
        total,
      }
    }
    return {
      userId: request.userId,
      requestId: request.id,
      phase: 'uploading' as const,
      uploaded,
      total,
    }
  }
  if (total === 0 || quietMs >= 20_000) await closeReceiveRequest(db, request.id)
  return {
    userId: request.userId,
    requestId: request.id,
    phase: 'complete' as const,
    uploaded,
    total,
  }
}
