import { useEffect, useState } from 'react'
import type { DesktopState } from '../../core/desktopState'

function readableError(caught: unknown): string {
  const raw = caught instanceof Error ? caught.message : 'Something went wrong.'
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
}

export function App() {
  const [state, setState] = useState<DesktopState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void window.screenvault.getState().then(setState)
    const stopState = window.screenvault.onState(setState)
    const stopError = window.screenvault.onError((message) => setError(readableError(message)))
    return () => {
      stopState()
      stopError()
    }
  }, [])

  if (!state) {
    return (
      <main className="grid min-h-screen place-items-center text-sm text-slate-400">
        Opening…
      </main>
    )
  }

  const serverOnline = state.activity !== 'offline'
  return (
    <main className="relative grid min-h-screen place-items-center px-6 text-center">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">
          {state.userName || state.deviceName || 'This computer'}
        </h1>
        <p className="mt-8 text-[12px] font-medium uppercase tracking-[0.16em] text-[#8ea0b5]">
          Screenshots
        </p>
        <p className="mt-3 flex items-center justify-center gap-2 text-[20px] font-medium text-[#d5deea]">
          <span
            className={`h-2.5 w-2.5 rounded-full ${state.monitoring ? 'bg-[var(--green)]' : 'bg-amber-400'}`}
          />
          {state.monitoring ? 'On' : 'Off'}
        </p>
        <p className="mt-6 text-sm text-[#8ea0b5]">
          {serverOnline
            ? 'Server connected.'
            : 'Server offline. Screenshots stay on this computer.'}
        </p>
        {serverOnline && state.checkingRegistration ? (
          <p className="mt-4 text-sm text-[#8ea0b5]">Checking this computer…</p>
        ) : null}
        {state.revoked && state.message ? (
          <p className="mt-4 text-sm text-rose-200">{state.message}</p>
        ) : null}
        {serverOnline && !state.registered && !state.checkingRegistration && !state.revoked ? (
          <form
            className="mx-auto mt-8 grid w-full max-w-xs gap-3 text-left"
            onSubmit={(event) => {
              event.preventDefault()
              const trimmed = name.trim()
              if (!trimmed) return
              setSaving(true)
              setError(null)
              void window.screenvault
                .join(trimmed)
                .then(setState)
                .catch((caught: unknown) => setError(readableError(caught)))
                .finally(() => setSaving(false))
            }}
          >
            <label className="text-sm text-[#d5deea]">
              Your name
              <input
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name"
                autoComplete="name"
                required
              />
            </label>
            <button
              className="rounded-xl bg-[#1f8a5b] py-2.5 text-sm font-semibold text-white disabled:opacity-45"
              disabled={saving || !name.trim()}
            >
              {saving ? 'Saving…' : 'Save name'}
            </button>
          </form>
        ) : null}
        {error ? <p className="mt-4 text-sm text-rose-200">{error}</p> : null}
      </div>
    </main>
  )
}
