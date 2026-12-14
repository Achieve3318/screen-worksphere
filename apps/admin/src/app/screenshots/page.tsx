'use client'

import { Progress } from 'antd'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { api, authorizedBlob, type SessionUser } from '../../lib/api'
import { notifyStorageChanged } from '../../lib/storageUsage'

type Shot = {
  id: string
  displayId: string
  displayIndex: number
  displayName: string | null
  width: number
  height: number
  capturedAt: string
  contentPath: string
  thumbnailPath: string
}

type EventItem = {
  id: string
  capturedAt: string
  timezone: string
  workNote: string | null
  activeApp: string | null
  activeWindow: string | null
  idle: boolean
  activeMs: number | null
  intervalMs: number | null
  user: { id: string; name: string }
  device: { id: string; name: string; platform: string }
  screenshots: Shot[]
}

type Option = { id: string; name: string }

type MinuteSpan = { start: number; end: number }

type DayActivity = {
  date: string
  count: number
  trackedMs: number
  totalMs?: number
  activeMs?: number
  hours: number[]
  spans?: MinuteSpan[][]
}

export default function ScreenshotsPage() {
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])
  const today = localDateInput()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [day, setDay] = useState(today)
  const [userId, setUserId] = useState('')
  const [items, setItems] = useState<EventItem[]>([])
  const [days, setDays] = useState<DayActivity[]>([])
  const [users, setUsers] = useState<Option[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const pagingRef = useRef({
    cursor: null as string | null,
    buffer: [] as EventItem[],
    busy: false,
    hasMore: false,
  })
  const listAbortRef = useRef<AbortController | null>(null)
  const [open, setOpen] = useState<{ eventIndex: number; shotIndex: number } | null>(null)
  const [search, setSearch] = useState('')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [newestFirst, setNewestFirst] = useState(false)
  const [hour, setHour] = useState<number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [confirmedHours, setConfirmedHours] = useState<Set<string>>(() => loadConfirmedHours())
  const [me, setMe] = useState<{ id: string; name: string; role: SessionUser['role'] } | null>(null)
  const [meReady, setMeReady] = useState(false)
  const canDelete = me?.role === 'OWNER' || me?.role === 'ADMIN'

  function toggleHourConfirmed(hourValue: number) {
    if (!userId) return
    const key = hourConfirmKey(userId, day, hourValue)
    setConfirmedHours((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      saveConfirmedHours(next)
      return next
    })
  }

  function isHourConfirmed(hourValue: number): boolean {
    if (!userId) return false
    return confirmedHours.has(hourConfirmKey(userId, day, hourValue))
  }

  useEffect(() => {
    void api<{ id: string; name: string; role: SessionUser['role'] }>('/api/v1/auth/me')
      .then(setMe)
      .catch(() => undefined)
      .finally(() => setMeReady(true))
  }, [])

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.getElementById('screenshot-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    void api<{ items: Array<Option & { role: string }> }>('/api/v1/users')
      .then((body) => setUsers(body.items.filter((user) => user.role !== 'OWNER')))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!meReady || users.length === 0) return
    if (userId && users.some((user) => user.id === userId)) return
    const mine = me && users.some((user) => user.id === me.id) ? me.id : users[0]!.id
    setUserId(mine)
  }, [meReady, me, userId, users])

  useEffect(() => {
    const range = activityRange(month)
    const params = new URLSearchParams({
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      timeZone,
    })
    if (!userId) return
    params.set('userId', userId)
    let cancelled = false
    void api<{ days: DayActivity[] }>(`/api/v1/capture-activity?${params.toString()}`)
      .then((body) => {
        if (!cancelled) setDays(body.days)
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught.message)
      })
    return () => {
      cancelled = true
    }
  }, [month, userId, timeZone, reloadKey])

  useEffect(() => {
    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller
    pagingRef.current = { cursor: null, buffer: [], busy: true, hasMore: false }
    if (!userId) {
      setLoading(false)
      setLoadingMore(false)
      setHasMore(false)
      setItems([])
      pagingRef.current.busy = false
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadingMore(false)
    setError(null)
    setItems([])
    setHasMore(false)
    const range = dayRange(day, hour)
    void collectShots({
      userId,
      from: range.from,
      to: range.to,
      order: newestFirst ? 'desc' : 'asc',
      cursor: null,
      buffer: [],
      signal: controller.signal,
    })
      .then((page) => {
        if (cancelled) return
        pagingRef.current = {
          cursor: page.cursor,
          buffer: page.buffer,
          busy: false,
          hasMore: page.hasMore,
        }
        setItems(page.items)
        setHasMore(page.hasMore)
        setLoading(false)
      })
      .catch((caught: unknown) => {
        if (cancelled || isAbort(caught)) return
        pagingRef.current.busy = false
        setLoading(false)
        setError(caught instanceof Error ? caught.message : 'Screenshots could not be loaded.')
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [day, userId, hour, newestFirst, reloadKey])

  useEffect(() => {
    const node = sentinelRef.current
    if (!node || loading || !hasMore) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadOlderShots()
      },
      { rootMargin: '320px' },
    )
    observer.observe(node)
    return () => observer.disconnect()

    async function loadOlderShots() {
      const paging = pagingRef.current
      if (paging.busy || !paging.hasMore || !userId) return
      const controller = new AbortController()
      listAbortRef.current = controller
      paging.busy = true
      setLoadingMore(true)
      setError(null)
      try {
        const range = dayRange(day, hour)
        const page = await collectShots({
          userId,
          from: range.from,
          to: range.to,
          order: newestFirst ? 'desc' : 'asc',
          cursor: paging.cursor,
          buffer: paging.buffer,
          signal: controller.signal,
        })
        if (controller.signal.aborted) {
          if (pagingRef.current === paging) paging.busy = false
          return
        }
        pagingRef.current = {
          cursor: page.cursor,
          buffer: page.buffer,
          busy: false,
          hasMore: page.hasMore,
        }
        setItems((current) => {
          const seen = new Set(current.map((event) => event.id))
          return [...current, ...page.items.filter((event) => !seen.has(event.id))]
        })
        setHasMore(page.hasMore)
      } catch (caught) {
        if (isAbort(caught)) return
        paging.busy = false
        setError(caught instanceof Error ? caught.message : 'Screenshots could not be loaded.')
      } finally {
        if (!controller.signal.aborted) setLoadingMore(false)
      }
    }
  }, [loading, hasMore, items.length, day, userId, hour, newestFirst])

  const activity = useMemo(() => new Map(days.map((entry) => [entry.date, entry])), [days])
  const selected = activity.get(day)
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
  const monthTotal = days
    .filter((entry) => entry.date.startsWith(monthKey))
    .reduce((sum, entry) => sum + dayTotal(entry), 0)
  const monthActive = days
    .filter((entry) => entry.date.startsWith(monthKey))
    .reduce((sum, entry) => sum + dayActive(entry), 0)
  const week = weekBounds(day)
  const weekTotal = days
    .filter((entry) => entry.date >= week.start && entry.date <= week.end)
    .reduce((sum, entry) => sum + dayTotal(entry), 0)
  const weekActive = days
    .filter((entry) => entry.date >= week.start && entry.date <= week.end)
    .reduce((sum, entry) => sum + dayActive(entry), 0)
  const selectedDate = parseLocalDate(day)
  const query = search.trim().toLowerCase()
  const visible = useMemo(() => {
    const matched = query
      ? items.filter((event) =>
          [event.user.name, event.device.name, event.workNote, event.activeApp, event.activeWindow]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(query),
        )
      : items
    if (hour == null) return matched
    return matched.filter((event) => new Date(event.capturedAt).getHours() === hour)
  }, [items, query, hour])
  const note = [...visible].reverse().find((event) => event.workNote)?.workNote ?? null
  const program = topProgram(visible)
  const orderedShots = useMemo(() => {
    const rows = visible.map((event, eventIndex) => ({ event, eventIndex }))
    return rows.sort((left, right) => {
      const delta = +new Date(left.event.capturedAt) - +new Date(right.event.capturedAt)
      return newestFirst ? -delta : delta
    })
  }, [visible, newestFirst])
  const groups = useMemo(() => groupEvents(orderedShots, newestFirst), [orderedShots, newestFirst])
  const previousCount = activity.get(shiftDay(day, -1))?.count ?? 0
  const visibleShotCount = visible.reduce((sum, event) => sum + event.screenshots.length, 0)
  const shotCount =
    hour == null ? (selected?.count ?? visibleShotCount) : (selected?.hours?.[hour] ?? visibleShotCount)
  const shotDelta =
    previousCount === 0 ? null : Math.round(((shotCount - previousCount) / previousCount) * 100)
  const peopleToday = new Set(visible.map((event) => event.user.id)).size
  const devicesToday = new Set(visible.map((event) => event.device.id)).size
  const personName = users.find((user) => user.id === userId)?.name ?? 'this person'
  async function deleteDay() {
    if (!userId) return
    const label = selectedDate.toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
    const scope = hour == null ? label : `${label}, ${hour}:00–${hour + 1}:00`
    if (
      !window.confirm(
        `Delete screenshots for ${personName} on ${scope}? Screenshots outside that time stay. Work time and active time will stay.`,
      )
    ) {
      return
    }
    setDeleting(true)
    setError(null)
    try {
      await api('/api/v1/screenshots/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({
          userId,
          date: day,
          timeZone,
          hour,
        }),
      })
      setOpen(null)
      setReloadKey((value) => value + 1)
      notifyStorageChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Screenshots could not be deleted.')
    } finally {
      setDeleting(false)
    }
  }
  return (
    <section className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e6ece8] bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-[#1f8a5b]">
            <CameraIcon />
          </span>
          <div>
            <h1 className="text-xl font-semibold">Screenshots</h1>
            <p className="text-sm text-[var(--sv-muted)]">
              Browse and review captured screenshots from your team.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8aa094]">
              <SearchIcon />
            </span>
            <input
              id="screenshot-search"
              className="w-80 rounded-xl border border-[#e6ece8] bg-[#f7faf8] py-2 pr-16 pl-9 text-sm"
              placeholder="Search by user, device, or note..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-md border border-[#e6ece8] bg-white px-1.5 py-0.5 text-[10px] text-[var(--sv-muted)]">
              Ctrl K
            </span>
          </label>
          <span className="grid h-10 w-10 place-items-center rounded-full border border-[#e6ece8] text-[var(--sv-muted)]">
            <BellIcon />
          </span>
          <span className="grid h-10 w-10 place-items-center rounded-full border border-[#e6ece8] text-[var(--sv-muted)]">
            <SunIcon />
          </span>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-[#1f8a5b] text-xs font-semibold text-white">
            {me ? initials(me.name) : 'SV'}
          </span>
        </div>
      </header>

      <div className="px-6 py-4">
        <div className="mb-3 flex justify-end">
          <Filter
            value={userId}
            onChange={(next) => {
              setUserId(next)
              setHour(null)
            }}
            options={users}
          />
        </div>

        <div className="overflow-hidden rounded-3xl border border-[#e6ece8] bg-white shadow-[0_10px_30px_-24px_rgba(22,56,47,0.45)]">
          <MonthStrip
            month={month}
            day={day}
            today={today}
            hour={hour}
            hourCounts={activity.get(day)?.hours ?? []}
            hourSpans={activity.get(day)?.spans ?? []}
            activity={activity}
            confirmedHours={
              userId
                ? new Set(
                    [...confirmedHours]
                      .filter((key) => key.startsWith(`${userId}:${day}:`))
                      .map((key) => Number(key.split(':').at(-1))),
                  )
                : new Set()
            }
            onMonth={(next) => setMonth(next)}
            onDay={(next) => {
              setDay(next)
              setHour(null)
              setItems([])
              setLoading(true)
            }}
            onHour={(next) => setHour((current) => (current === next ? null : next))}
            onToday={() => {
              setMonth(startOfMonth(new Date()))
              setDay(localDateInput())
              setHour(null)
            }}
          />
          <div className="grid items-center gap-4 border-t border-[#eef2ef] px-5 py-5 xl:grid-cols-[minmax(12rem,0.9fr)_minmax(18rem,1.2fr)_minmax(14rem,0.8fr)]">
            <div>
              <select
                className="border-0 bg-transparent p-0 text-sm font-medium"
                value={userId}
                onChange={(event) => {
                  setUserId(event.target.value)
                  setHour(null)
                }}
                aria-label="Person"
              >
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-sm text-[var(--sv-muted)]">
                {selectedDate.toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
              <Duration ms={selected ? dayTotal(selected) : 0} />
              <p className="mt-2 text-sm text-[var(--sv-muted)]">Total</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-[var(--sv-ink)]">
                {formatDuration(selected ? dayActive(selected) : 0)}
                <span className="ml-2 text-base font-medium text-[var(--sv-muted)]">active</span>
              </p>
              <p className="mt-2 text-sm text-[var(--sv-muted)]">
                Week {formatDuration(weekTotal)} · {formatDuration(weekActive)} active
              </p>
              <p className="text-sm text-[var(--sv-muted)]">
                Month {formatDuration(monthTotal)} · {formatDuration(monthActive)} active
              </p>
              {canDelete ? (
                <button
                  type="button"
                  className="mt-4 rounded-xl border border-[#ff4d4f] bg-[#ff4d4f] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-[#ff7875] hover:bg-[#ff7875] disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={deleting || loading || !userId || shotCount === 0}
                  onClick={() => void deleteDay()}
                >
                  {deleting ? 'Deleting…' : 'Delete screenshots'}
                </button>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Stat
                icon={<CameraIcon />}
                value={String(shotCount)}
                label="Screenshots"
                delta={shotDelta}
              />
              <Stat icon={<PeopleIcon />} value={String(peopleToday)} label="Active users" />
              <Stat icon={<MonitorIcon />} value={String(devicesToday)} label="Devices" />
            </div>
            <div className="rounded-2xl bg-[#f6faf7] px-4 py-3">
              <p className="text-[11px] font-medium tracking-wide text-[var(--sv-muted)] uppercase">
                Note
              </p>
              <p className="mt-1 truncate text-sm">{note ?? 'No note'}</p>
              <p className="mt-3 text-[11px] font-medium tracking-wide text-[var(--sv-muted)] uppercase">
                Active program
              </p>
              <p className="mt-1 flex items-center gap-2 truncate text-sm">
                <AppMark name={program ?? 'App'} />
                {program ?? 'No program recorded'}
              </p>
            </div>
          </div>
          <div className="px-5 pb-5">
            <HourBar events={items} />
          </div>
        </div>

        {error ? <p className="mt-3 text-sm text-[var(--sv-danger)]">{error}</p> : null}
        {loading ? (
          <p className="mt-6 text-sm text-[var(--sv-muted)]">Loading screenshots…</p>
        ) : null}
        {!loading && visible.length === 0 ? (
          <p className="mt-6 text-sm text-[var(--sv-muted)]">
            {hour == null
              ? 'No screenshots on this day.'
              : `No screenshots between ${hour}:00 and ${hour + 1}:00.`}
          </p>
        ) : null}

        <div className="mt-5 space-y-6">
          {groups.map((group, index) => {
            const groupHour = Number(group.key.split('-').at(-1))
            const confirmed = Number.isFinite(groupHour) && isHourConfirmed(groupHour)
            return (
            <section key={group.key}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2
                    className={`text-base font-semibold ${
                      confirmed ? 'text-[#1f8a5b]' : 'text-[#8fceb0]'
                    }`}
                  >
                    {group.label}
                  </h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      confirmed
                        ? 'bg-emerald-100 text-[#1f8a5b]'
                        : 'bg-emerald-50 text-[#8fceb0]'
                    }`}
                  >
                    {group.shots} screenshot{group.shots === 1 ? '' : 's'}
                  </span>
                  {Number.isFinite(groupHour) ? (
                    <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--sv-muted)]">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-[#c5d6cc] text-[#1f8a5b] accent-[#1f8a5b]"
                        checked={confirmed}
                        onChange={() => toggleHourConfirmed(groupHour)}
                      />
                      Confirmed
                    </label>
                  ) : null}
                </div>
                {index === 0 ? (
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-xl border border-[#e6ece8] bg-white p-1">
                      <button
                        className={`grid h-8 w-8 place-items-center rounded-lg ${layout === 'grid' ? 'bg-[#16382f] text-white' : 'text-[var(--sv-muted)]'}`}
                        aria-label="Grid"
                        onClick={() => setLayout('grid')}
                      >
                        <GridIcon />
                      </button>
                      <button
                        className={`grid h-8 w-8 place-items-center rounded-lg ${layout === 'list' ? 'bg-[#16382f] text-white' : 'text-[var(--sv-muted)]'}`}
                        aria-label="List"
                        onClick={() => setLayout('list')}
                      >
                        <ListIcon />
                      </button>
                    </div>
                    <select
                      className="rounded-xl border border-[#e6ece8] bg-white px-3 py-2 text-sm"
                      value={newestFirst ? 'newest' : 'oldest'}
                      onChange={(event) => setNewestFirst(event.target.value === 'newest')}
                    >
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                    </select>
                  </div>
                ) : null}
              </div>
              <div className={layout === 'grid' ? 'grid gap-3 lg:grid-cols-2' : 'grid gap-3'}>
                {group.items.map((item) => (
                  <ShotCard
                    key={item.event.id}
                    item={item}
                    layout={layout}
                    onOpen={(shotIndex) => setOpen({ eventIndex: item.eventIndex, shotIndex })}
                  />
                ))}
              </div>
            </section>
            )
          })}
          {hasMore ? (
            <div ref={sentinelRef} className="py-4 text-center text-sm text-[var(--sv-muted)]">
              {loadingMore ? 'Loading more screenshots…' : 'Scroll for more screenshots'}
            </div>
          ) : null}
        </div>
      </div>
      {open ? (
        <Viewer
          events={visible}
          start={open.eventIndex}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </section>
  )
}

function Stat({
  icon,
  value,
  label,
  delta,
}: {
  icon: ReactNode
  value: string
  label: string
  delta?: number | null
}) {
  return (
    <article className="rounded-2xl border border-[#e6ece8] bg-[#fbfefc] px-3 py-3">
      <div className="flex items-center justify-between text-[#1f8a5b]">
        {icon}
        {delta != null ? (
          <span
            className={`text-[11px] font-medium ${delta >= 0 ? 'text-[#1f8a5b]' : 'text-[var(--sv-danger)]'}`}
          >
            {delta >= 0 ? '+' : ''}
            {delta}%
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="text-xs text-[var(--sv-muted)]">{label}</p>
    </article>
  )
}

function ShotCard({
  item,
  layout,
  onOpen,
}: {
  item: { event: EventItem; eventIndex: number }
  layout: 'grid' | 'list'
  onOpen: (shotIndex: number) => void
}) {
  const shots = [...item.event.screenshots].sort(
    (left, right) => left.displayIndex - right.displayIndex,
  )
  return (
    <article
      className={`rounded-2xl border border-[#e6ece8] bg-white p-2.5 shadow-[0_8px_24px_-20px_rgba(22,56,47,0.6)] ${
        layout === 'list' ? 'flex gap-3' : ''
      }`}
    >
      <div
        className={`grid gap-1.5 ${
          layout === 'list' ? 'w-72 shrink-0' : ''
        } ${shots.length > 1 ? 'grid-cols-2' : ''}`}
      >
        {shots.map((shot, shotIndex) => (
          <button key={shot.id} className="relative text-left" onClick={() => onOpen(shotIndex)}>
            <Thumb
              path={shot.thumbnailPath}
              fallback={shot.contentPath}
              alt={`${item.event.user.name} at ${formatTime(item.event.capturedAt)}`}
            />
            <span className="absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-lg bg-black/45 text-white">
              <ExpandIcon />
            </span>
          </button>
        ))}
      </div>
      <div className="flex min-w-0 items-start justify-between gap-3 px-1 pt-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{formatTime(item.event.capturedAt)}</p>
          <p className="mt-2 flex items-center gap-2 truncate text-xs text-[var(--sv-muted)]">
            <AppMark name={programLabel(item.event)} />
            {programLabel(item.event)}
          </p>
          <p className="truncate text-xs text-[var(--sv-muted)]">
            {item.event.user.name} · {item.event.device.name}
            {item.event.idle ? ' · Idle' : ''}
          </p>
        </div>
        <ActiveTimeRing event={item.event} />
      </div>
    </article>
  )
}

function activeTimePercent(event: EventItem): number {
  const intervalMs = event.intervalMs && event.intervalMs > 0 ? event.intervalMs : null
  if (intervalMs != null && event.activeMs != null) {
    return Math.max(0, Math.min(100, Math.round((event.activeMs / intervalMs) * 100)))
  }
  return event.idle ? 0 : 100
}

function ActiveTimeRing({ event }: { event: EventItem }) {
  const percent = activeTimePercent(event)
  return (
    <Progress
      type="circle"
      percent={percent}
      size={22}
      strokeWidth={12}
      strokeColor="#1f8a5b"
      trailColor="#e6ece8"
      format={() => null}
      aria-label={`${percent}% active in capture interval`}
    />
  )
}

function groupEvents(items: { event: EventItem; eventIndex: number }[], newestFirst: boolean) {
  const sorted = [...items].sort((left, right) => {
    const delta = +new Date(left.event.capturedAt) - +new Date(right.event.capturedAt)
    return newestFirst ? -delta : delta
  })
  const groups: {
    key: string
    label: string
    items: typeof sorted
    shots: number
  }[] = []
  for (const item of sorted) {
    const date = new Date(item.event.capturedAt)
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`
    const current = groups.at(-1)
    if (!current || current.key !== key) groups.push({ key, label: '', items: [item], shots: 0 })
    else current.items.push(item)
  }
  return groups.map((group) => {
    const ordered = [...group.items].sort(
      (left, right) => +new Date(left.event.capturedAt) - +new Date(right.event.capturedAt),
    )
    const first = ordered[0]!
    const last = ordered[ordered.length - 1]!
    const itemsInOrder = newestFirst ? ordered.reverse() : ordered
    return {
      key: group.key,
      label: `${formatTime(first.event.capturedAt)} – ${formatTime(last.event.capturedAt)}`,
      items: itemsInOrder,
      shots: itemsInOrder.reduce((sum, item) => sum + item.event.screenshots.length, 0),
    }
  })
}

function shiftDay(day: string, amount: number): string {
  const date = parseLocalDate(day)
  date.setDate(date.getDate() + amount)
  return localDateInput(date)
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || 'SV'
}

function AppMark({ name }: { name: string }) {
  const colors = ['#1f8a5b', '#2563eb', '#7c3aed', '#d97706', '#0f766e']
  const color = colors[name.length % colors.length] ?? colors[0]
  return (
    <span
      className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-semibold text-white"
      style={{ background: color }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

function iconProps() {
  return {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }
}

function CameraIcon() {
  return (
    <svg {...iconProps()}>
      <path d="M4 8h3l2-2h6l2 2h3v11H4V8Z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg {...iconProps()}>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg {...iconProps()}>
      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg {...iconProps()}>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </svg>
  )
}

function PeopleIcon() {
  return (
    <svg {...iconProps()}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9" r="2" />
      <path d="M16 19a5 5 0 0 1 5-4" />
    </svg>
  )
}

function MonitorIcon() {
  return (
    <svg {...iconProps()}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  )
}

function GridIcon() {
  return (
    <svg {...iconProps()}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <rect x="14" y="14" width="6" height="6" rx="1" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg {...iconProps()}>
      <path d="M8 7h12M8 12h12M8 17h12" />
      <path d="M4 7h.01M4 12h.01M4 17h.01" />
    </svg>
  )
}

function ExpandIcon() {
  return (
    <svg {...iconProps()} width={14} height={14}>
      <path d="M9 5h6v6" />
      <path d="M15 5 9 11" />
      <path d="M15 13v6h-6" />
      <path d="m15 19-6-6" />
    </svg>
  )
}

function Filter({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (value: string) => void
  options: Option[]
}) {
  return (
    <label className="relative block min-w-44">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#7d8f86]">
        <PeopleIcon />
      </span>
      <select
        className="w-full rounded-xl border border-[#e6ece8] bg-white py-2 pr-3 pl-9 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Person"
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function spanLabel(hour: number, span: MinuteSpan): string {
  return `${clock(hour, span.start)} – ${clock(hour, span.end)}`
}

function clock(hour: number, minute: number): string {
  const at = minute >= 60 ? hour + 1 : hour
  const shown = minute >= 60 ? 0 : minute
  const wrapped = ((at % 24) + 24) % 24
  const suffix = wrapped < 12 ? 'AM' : 'PM'
  const face = wrapped % 12 === 0 ? 12 : wrapped % 12
  return `${face}:${String(shown).padStart(2, '0')} ${suffix}`
}

function HourPicker({
  hour,
  hourCounts,
  hourSpans,
  confirmedHours,
  onHour,
}: {
  hour: number | null
  hourCounts: number[]
  hourSpans: MinuteSpan[][]
  confirmedHours: Set<number>
  onHour: (hour: number) => void
}) {
  return (
    <div className="px-1 pb-4">
      <div className="grid w-full grid-cols-[repeat(25,minmax(0,1fr))] gap-1">
        {Array.from({ length: 25 }, (_, value) => {
          const count = value < 24 ? (hourCounts[value] ?? 0) : 0
          const spans = value < 24 ? (hourSpans[value] ?? []) : []
          const coverage =
            value < 24
              ? {
                  count,
                  label: spans.map((span) => spanLabel(value, span)).join(', '),
                  spans,
                }
              : { count: 0, label: '', spans: [] as MinuteSpan[] }
          const selected = hour === value
          const confirmed = confirmedHours.has(value)
          const label = `${value}:00`
          return (
            <button
              key={value}
              type="button"
              title={
                value === 24
                  ? '24:00'
                  : coverage.count > 0
                    ? `${coverage.label} · ${coverage.count} screenshot${coverage.count === 1 ? '' : 's'}${confirmed ? ' · confirmed' : ''}`
                    : `${value}:00 – ${value + 1}:00 · no screenshots`
              }
              aria-pressed={value < 24 ? selected : undefined}
              aria-label={value === 24 ? '24:00' : label}
              className={`flex h-16 flex-col items-center justify-between rounded-xl px-0.5 pt-1.5 pb-1 ${
                selected
                  ? confirmed
                    ? 'bg-[#e8f6ef] text-[#1f8a5b] ring-2 ring-[#1f8a5b]'
                    : 'bg-[#eef8f2] text-[#8fceb0] ring-2 ring-[#8fceb0]'
                  : value === 24
                    ? 'cursor-default text-[var(--sv-ink)]'
                    : 'text-[var(--sv-ink)] hover:bg-[#f3f6f4]'
              }`}
              onClick={() => {
                if (value < 24) onHour(value)
              }}
            >
              <span className="text-xs leading-none font-semibold whitespace-nowrap tabular-nums">
                {value}
              </span>
              <span className="relative h-7 w-full overflow-hidden rounded-md bg-[#e7eeea]">
                {coverage.spans.map((span) => (
                  <span
                    key={`${span.start}-${span.end}`}
                    className={`absolute top-0 h-full ${confirmed ? 'bg-[#1f8a5b]' : 'bg-[#8fceb0]'}`}
                    style={{
                      left: `${(span.start / 60) * 100}%`,
                      width: `${Math.max(((span.end - span.start) / 60) * 100, 2)}%`,
                    }}
                  />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function MonthStrip({
  month,
  day,
  today,
  hour,
  hourCounts,
  hourSpans,
  activity,
  confirmedHours,
  onMonth,
  onDay,
  onHour,
  onToday,
}: {
  month: Date
  day: string
  today: string
  hour: number | null
  hourCounts: number[]
  hourSpans: MinuteSpan[][]
  activity: Map<string, DayActivity>
  confirmedHours: Set<number>
  onMonth: (month: Date) => void
  onDay: (day: string) => void
  onHour: (hour: number) => void
  onToday: () => void
}) {
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const dates = Array.from(
    { length: count },
    (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1),
  )
  return (
    <div className="px-4 pt-4 md:px-6">
      <div className="flex items-center gap-2">
        <button
          className="grid h-8 w-8 place-items-center rounded-full text-lg text-[var(--sv-muted)] hover:bg-[var(--sv-paper)]"
          onClick={() => onMonth(addMonths(month, -1))}
          aria-label="Previous month"
        >
          ‹
        </button>
        <p className="min-w-36 text-sm font-semibold">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </p>
        <button
          className="grid h-8 w-8 place-items-center rounded-full text-lg text-[var(--sv-muted)] hover:bg-[var(--sv-paper)]"
          onClick={() => onMonth(addMonths(month, 1))}
          aria-label="Next month"
        >
          ›
        </button>
        <button
          className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-[#1f8a5b]"
          onClick={onToday}
        >
          Today
        </button>
      </div>
      <div className="mt-3 overflow-x-auto pb-3">
        <div className="grid min-w-[52rem] grid-flow-col auto-cols-fr">
          {dates.map((date) => {
            const key = localDateInput(date)
            const active = (activity.get(key)?.count ?? 0) > 0
            const selected = key === day
            const weekend = date.getDay() === 0 || date.getDay() === 6
            return (
              <button key={key} className="px-0.5 pb-2 text-center" onClick={() => onDay(key)}>
                <span className="block text-[10px] text-[var(--sv-muted)]">
                  {date.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <span
                  className={`mx-auto mt-1 grid h-7 w-7 place-items-center rounded-full text-sm ${
                    selected
                      ? 'bg-[#1f8a5b] font-semibold text-white'
                      : weekend
                        ? 'text-[var(--sv-danger)]'
                        : key === today
                          ? 'font-semibold text-[#1f8a5b]'
                          : ''
                  }`}
                >
                  {date.getDate()}
                </span>
                <span
                  className={`mx-auto mt-1 block h-1 w-4 rounded-full ${
                    active && !selected ? 'bg-[#3ddc97]' : 'bg-transparent'
                  }`}
                />
              </button>
            )
          })}
        </div>
      </div>
      <HourPicker
        hour={hour}
        hourCounts={hourCounts}
        hourSpans={hourSpans}
        confirmedHours={confirmedHours}
        onHour={onHour}
      />
    </div>
  )
}

function dayTotal(day: DayActivity): number {
  return day.totalMs ?? day.trackedMs
}

function dayActive(day: DayActivity): number {
  return day.activeMs ?? day.trackedMs
}

function Duration({ ms }: { ms: number }) {
  const minutes = Math.max(0, Math.round(ms / 60000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return (
    <p className="mt-2 text-6xl leading-none font-semibold tracking-tight text-[var(--sv-ink)]">
      {hours}
      <span className="ml-1 text-3xl font-medium text-[var(--sv-muted)]">h</span>{' '}
      {String(rest).padStart(2, '0')}
      <span className="ml-1 text-3xl font-medium text-[var(--sv-muted)]">m</span>
    </p>
  )
}

function HourBar({ events }: { events: EventItem[] }) {
  const blocks = trackedBlocks(events)
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[52rem]">
        <div className="relative h-2 rounded-full bg-[#e6eeea]">
          {blocks.map((block) => (
            <div
              key={`${block.start}-${block.end}`}
              title={`${formatClock(block.start)} – ${formatClock(block.end)}`}
              className={`absolute top-0 h-full rounded-full ${
                block.active ? 'bg-[#1f8a5b]' : 'bg-[#b7c9c0]'
              }`}
              style={{
                left: `${(block.start / 1440) * 100}%`,
                width: `${Math.max((block.end - block.start) / 1440, 0.004) * 100}%`,
              }}
            />
          ))}
        </div>
        <div className="mt-1 flex items-start gap-4">
          <div className="grid min-w-0 flex-1 grid-cols-[repeat(24,minmax(0,1fr))] text-[10px] text-[var(--sv-muted)]">
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className="text-center">
                {hourLabel(hour)}
              </span>
            ))}
          </div>
          <div className="flex shrink-0 gap-3 pt-0.5 text-[11px] text-[var(--sv-muted)]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#1f8a5b]" /> Active
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#d7e0db]" /> Inactive
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function topProgram(events: EventItem[]): string | null {
  const counts = new Map<string, number>()
  for (const event of events) {
    const name = event.activeApp || event.activeWindow
    if (!name) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [name, count] of counts) {
    if (count > bestCount) {
      best = name
      bestCount = count
    }
  }
  return best
}

function programLabel(event: EventItem): string {
  return event.activeApp || event.activeWindow || 'Active program was not recorded'
}

const CONFIRMED_HOURS_KEY = 'worksphere.screenshotConfirmedHours'

function hourConfirmKey(userId: string, day: string, hour: number): string {
  return `${userId}:${day}:${hour}`
}

function loadConfirmedHours(): Set<string> {
  try {
    const raw = localStorage.getItem(CONFIRMED_HOURS_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((value): value is string => typeof value === 'string'))
  } catch {
    return new Set()
  }
}

function saveConfirmedHours(hours: Set<string>): void {
  localStorage.setItem(CONFIRMED_HOURS_KEY, JSON.stringify([...hours]))
}

function localDateInput(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1)
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1)
}

function activityRange(month: Date): { from: Date; to: Date } {
  const first = startOfMonth(month)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const from = new Date(first)
  from.setDate(first.getDate() - ((first.getDay() + 6) % 7))
  from.setHours(0, 0, 0, 0)
  const to = new Date(last)
  to.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)))
  to.setHours(23, 59, 59, 999)
  return { from, to }
}

function weekBounds(day: string): { start: string; end: string } {
  const date = parseLocalDate(day)
  const start = new Date(date)
  start.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return { start: localDateInput(start), end: localDateInput(end) }
}

function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  return `${hours}h ${String(rest).padStart(2, '0')}m`
}

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

const TRACKED_GAP_MS = 15 * 60 * 1000

function trackedBlocks(events: EventItem[]): { start: number; end: number; active: boolean }[] {
  const sorted = [...events].sort(
    (left, right) => +new Date(left.capturedAt) - +new Date(right.capturedAt),
  )
  const blocks: { start: number; end: number; active: boolean }[] = []
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]!
    const current = sorted[index]!
    const gap = +new Date(current.capturedAt) - +new Date(previous.capturedAt)
    if (gap <= 0 || gap > TRACKED_GAP_MS) continue
    const start = minutesOfDay(previous.capturedAt)
    const end = minutesOfDay(current.capturedAt)
    const active = !current.idle
    const last = blocks.at(-1)
    if (last && last.active === active && start <= last.end + 1) last.end = Math.max(last.end, end)
    else blocks.push({ start, end, active })
  }
  return blocks
}

function minutesOfDay(value: string): number {
  const date = new Date(value)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

function formatClock(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24
  const minute = Math.floor(minutes % 60)
  const suffix = hour < 12 ? 'am' : 'pm'
  const clock = hour % 12 === 0 ? 12 : hour % 12
  return `${clock}:${String(minute).padStart(2, '0')}${suffix}`
}

function hourLabel(hour: number): string {
  const suffix = hour < 12 ? 'am' : 'pm'
  const clock = hour % 12 === 0 ? 12 : hour % 12
  return `${clock}${suffix}`
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

const SHOT_PAGE = 8

function dayRange(day: string, hour: number | null): { from: string; to: string } {
  if (hour == null) {
    return {
      from: new Date(`${day}T00:00:00`).toISOString(),
      to: new Date(`${day}T23:59:59.999`).toISOString(),
    }
  }
  const start = new Date(`${day}T00:00:00`)
  start.setHours(hour, 0, 0, 0)
  const end = new Date(start)
  end.setMinutes(59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

function screenshotCount(events: EventItem[]): number {
  return events.reduce((sum, event) => sum + event.screenshots.length, 0)
}

function takeShots(events: EventItem[], target: number): { taken: EventItem[]; rest: EventItem[] } {
  let count = 0
  const taken: EventItem[] = []
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]!
    if (count >= target) return { taken, rest: events.slice(index) }
    taken.push(event)
    count += event.screenshots.length
  }
  return { taken, rest: [] }
}

async function collectShots(input: {
  userId: string
  from: string
  to: string
  order: 'asc' | 'desc'
  cursor: string | null
  buffer: EventItem[]
  signal: AbortSignal
}): Promise<{ items: EventItem[]; buffer: EventItem[]; cursor: string | null; hasMore: boolean }> {
  const buffer = input.buffer.filter((event) => event.screenshots.length > 0)
  let cursor = input.cursor
  let fetched = false
  for (let attempt = 0; screenshotCount(buffer) < SHOT_PAGE && attempt < 8; attempt += 1) {
    if (fetched && !cursor) break
    const params = new URLSearchParams({
      limit: String(SHOT_PAGE),
      from: input.from,
      to: input.to,
      userId: input.userId,
      order: input.order,
    })
    if (cursor) params.set('cursor', cursor)
    const page = await api<{ items: EventItem[]; nextCursor: string | null }>(
      `/api/v1/capture-events?${params.toString()}`,
      { signal: input.signal },
    )
    fetched = true
    buffer.push(...page.items.filter((event) => event.screenshots.length > 0))
    cursor = page.nextCursor
    if (!page.nextCursor) break
  }
  const split = takeShots(buffer, SHOT_PAGE)
  return {
    items: split.taken,
    buffer: split.rest,
    cursor,
    hasMore: split.rest.length > 0 || Boolean(cursor),
  }
}

function Thumb({ path, fallback, alt }: { path: string; fallback?: string; alt: string }) {
  const [src, setSrc] = useState(path)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setSrc(path)
  }, [path])
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl = ''
    let active = true
    setFailed(false)
    setUrl(null)
    void authorizedBlob(src, controller.signal)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
        setFailed(false)
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted || isAbort(error)) return
        if (fallback && src !== fallback) {
          setSrc(fallback)
          return
        }
        setFailed(true)
      })
    return () => {
      active = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [src, fallback])
  if (failed) {
    return (
      <div className="grid aspect-video place-items-center rounded-xl bg-stone-200 text-xs text-[var(--sv-muted)]">
        Image unavailable
      </div>
    )
  }
  if (!url) return <div className="aspect-video animate-pulse rounded-xl bg-stone-200" />
  return (
    <img
      src={url}
      alt={alt}
      className="aspect-video w-full rounded-xl object-cover"
      onError={() => {
        if (fallback && src !== fallback) setSrc(fallback)
        else setFailed(true)
      }}
    />
  )
}

function clampPan(
  x: number,
  y: number,
  zoom: number,
  stage: HTMLElement | null,
  content: HTMLElement | null,
) {
  if (!stage || !content || zoom <= 1) return { x: 0, y: 0 }
  const maxX = Math.max(0, (content.offsetWidth * zoom - stage.clientWidth) / 2)
  const maxY = Math.max(0, (content.offsetHeight * zoom - stage.clientHeight) / 2)
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  }
}

function Viewer({
  events,
  start,
  onClose,
}: {
  events: EventItem[]
  start: number
  onClose: () => void
}) {
  const [index, setIndex] = useState(Math.max(0, start))
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const stageRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(
    null,
  )
  const current = events[index]
  const shots = current
    ? [...current.screenshots].sort((left, right) => left.displayIndex - right.displayIndex)
    : []
  const shotKey = shots.map((shot) => shot.id).join(',')
  useEffect(() => {
    if (!current || shots.length === 0) return
    const controller = new AbortController()
    let active = true
    const created: string[] = []
    setUrls({})
    void Promise.all(
      shots.map(async (shot) => {
        const blob = await authorizedBlob(
          `${shot.contentPath}${shot.contentPath.includes('?') ? '&' : '?'}download=0`,
          controller.signal,
        )
        const objectUrl = URL.createObjectURL(blob)
        created.push(objectUrl)
        return [shot.id, objectUrl] as const
      }),
    )
      .then((pairs) => {
        if (!active) {
          for (const objectUrl of created) URL.revokeObjectURL(objectUrl)
          return
        }
        setUrls(Object.fromEntries(pairs))
      })
      .catch(() => undefined)
    return () => {
      active = false
      controller.abort()
      for (const objectUrl of created) URL.revokeObjectURL(objectUrl)
    }
  }, [current, shotKey])
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    const node = stageRef.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const step = event.deltaY > 0 ? -0.15 : 0.15
      setZoom((value) => Math.min(3, Math.max(1, Math.round((value + step) * 100) / 100)))
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [])
  useEffect(() => {
    setPan((currentPan) => {
      const next = clampPan(currentPan.x, currentPan.y, zoom, stageRef.current, contentRef.current)
      return next.x === currentPan.x && next.y === currentPan.y ? currentPan : next
    })
  }, [zoom])
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (zoom <= 1 || event.button !== 0) return
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is unavailable for this event.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    }
    setDragging(true)
  }
  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setPan(
      clampPan(
        drag.panX + event.clientX - drag.x,
        drag.panY + event.clientY - drag.y,
        zoom,
        stageRef.current,
        contentRef.current,
      ),
    )
  }
  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
  }
  if (!current) return null
  const ready = shots.length > 0 && shots.every((shot) => urls[shot.id])
  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-stone-950/95 text-stone-100">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="font-semibold">{programLabel(current)}</p>
          <p className="text-sm text-stone-400">
            {current.user.name} · {formatTime(current.capturedAt)} · {current.device.name}
            {shots.length > 1 ? ` · ${shots.length} displays` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-full border border-white/20 px-3 py-1 text-xs"
            onClick={() => setZoom((value) => Math.max(1, value - 0.25))}
          >
            Zoom out
          </button>
          <button
            className="rounded-full border border-white/20 px-3 py-1 text-xs"
            onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
          >
            Zoom in
          </button>
          <button
            className="rounded-full border border-white/20 px-3 py-1 text-xs"
            disabled={index === 0}
            onClick={() => {
              setZoom(1)
              setIndex((value) => value - 1)
            }}
          >
            Previous
          </button>
          <button
            className="rounded-full border border-white/20 px-3 py-1 text-xs"
            disabled={index === events.length - 1}
            onClick={() => {
              setZoom(1)
              setIndex((value) => value + 1)
            }}
          >
            Next
          </button>
          <button
            className="rounded-full border border-white/20 px-3 py-1 text-xs"
            disabled={!ready}
            onClick={() => {
              shots.forEach((shot, shotIndex) => {
                const href = urls[shot.id]
                if (!href) return
                const link = document.createElement('a')
                link.href = href
                link.download = `${current.device.name}-${formatTime(current.capturedAt)}-${shotIndex + 1}.webp`
                link.click()
              })
            }}
          >
            Download
          </button>
          <button
            className="rounded-full bg-white px-3 py-1 text-xs text-stone-900"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </header>
      <div
        ref={stageRef}
        className={`grid flex-1 place-items-center overflow-hidden p-4 ${zoom > 1 ? 'touch-none' : ''} ${dragging ? 'cursor-grabbing' : zoom > 1 ? 'cursor-grab' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {ready ? (
          <div
            ref={contentRef}
            className="flex w-full max-w-[96vw] items-center justify-center gap-3"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {shots.map((shot) => (
              <figure key={shot.id} className="min-w-0 flex-1">
                <img
                  src={urls[shot.id]}
                  alt={shot.displayName || `Display ${shot.displayIndex + 1}`}
                  draggable={false}
                  className="max-h-[78vh] w-full object-contain select-none"
                />
                <figcaption className="mt-2 text-center text-xs text-stone-400">
                  {shot.displayName || `Display ${shot.displayIndex + 1}`}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <p>Loading full screenshot…</p>
        )}
      </div>
    </div>
  )
}
