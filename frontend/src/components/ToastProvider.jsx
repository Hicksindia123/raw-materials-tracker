import { useCallback, useMemo, useRef, useState } from 'react'
import { ToastContext } from './toast-context'

const STYLES = {
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: '✓', label: 'Done' },
  error: { box: 'border-red-200 bg-red-50 text-red-900', icon: '!', label: 'Error' },
  info: { box: 'border-slate-200 bg-white text-slate-900', icon: 'i', label: 'Info' },
}

/** Small toasts at the bottom of the screen, so staff can see each tap was saved. Status = icon + text, never colour alone. */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(1)

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const show = useCallback(
    (message, { type = 'success', duration = 3500 } = {}) => {
      const id = nextId.current++
      setToasts((list) => [...list.slice(-3), { id, message, type }])
      setTimeout(() => dismiss(id), duration)
      return id
    },
    [dismiss],
  )

  const value = useMemo(
    () => ({
      show,
      dismiss,
      success: (message) => show(message, { type: 'success' }),
      error: (message) => show(message, { type: 'error', duration: 6000 }),
      info: (message) => show(message, { type: 'info' }),
    }),
    [show, dismiss],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => {
          const s = STYLES[t.type] || STYLES.info
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${s.box}`}
            >
              <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-current/10 text-xs font-bold">
                {s.icon}
              </span>
              <p className="flex-1 text-sm">
                <span className="sr-only">{s.label}: </span>
                {t.message}
              </p>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="-m-1 p-1 text-lg leading-none opacity-60 hover:opacity-100">
                ×
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
