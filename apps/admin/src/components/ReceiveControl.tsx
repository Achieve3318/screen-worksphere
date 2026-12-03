export type ReceivePhase = 'pending' | 'uploading' | 'complete' | 'declined' | 'failed'

export function ReceiveControl({
  phase,
  uploaded,
  total,
  busy,
  onReceive,
  updatedAt = null,
  align = 'end',
}: {
  phase: ReceivePhase | null
  uploaded: number
  total: number
  busy: boolean
  onReceive: () => void
  updatedAt?: string | null
  align?: 'start' | 'end'
}) {
  const percent = total > 0 ? Math.min(100, Math.round((uploaded / total) * 100)) : 35
  return (
    <div
      className={`flex min-w-44 flex-col gap-2 ${align === 'end' ? 'items-end' : 'items-start'}`}
    >
      {phase === 'uploading' ? (
        <div className="w-full">
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#1f8a5b]">
            <span>Uploading</span>
            <span>{total > 0 ? `${uploaded} / ${total}` : 'Starting'}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#e7f6ee]">
            <div
              className={`h-full rounded-full bg-[#1f8a5b] ${total === 0 ? 'animate-pulse' : ''}`}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : null}
      {phase === 'complete' ? (
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#1f8a5b]">
          {total === 0 ? 'Nothing to upload' : `Uploaded ${uploaded}`}
        </span>
      ) : null}
      {phase === 'declined' ? (
        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[var(--sv-danger)]">
          Declined
        </span>
      ) : null}
      {phase === 'failed' ? (
        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[var(--sv-danger)]">
          Device offline or upload failed
        </span>
      ) : null}
      <button
        type="button"
        className="rounded-xl bg-[#1f8a5b] px-3 py-1.5 text-xs font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
        disabled={busy || (phase === 'uploading' && total > 0)}
        onClick={onReceive}
      >
        {busy ? 'Sending…' : 'Receive screenshots'}
      </button>
      {updatedAt ? (
        <p className="text-[11px] text-[var(--sv-muted)]">{formatUpdatedAt(updatedAt)}</p>
      ) : null}
    </div>
  )
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `Updated at ${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
