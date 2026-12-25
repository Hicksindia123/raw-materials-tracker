import { Spinner } from './FullPage'
import { btn, card } from './ui'

/** On/off switch that always shows its state in words, never colour alone. */
export function ActiveToggle({ active, onChange, disabled = false, label, title }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!active)}
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`relative inline-block h-6 w-10 rounded-full transition-colors ${active ? 'bg-emerald-600' : 'bg-slate-300'}`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform ${active ? 'translate-x-4.5' : 'translate-x-0.5'}`}
        />
      </span>
      <span className={active ? 'text-emerald-800' : 'text-slate-500'}>{active ? 'Active' : 'Inactive'}</span>
    </button>
  )
}

export function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    brand: 'bg-brand-50 text-brand-800',
    amber: 'bg-amber-50 text-amber-800',
    emerald: 'bg-emerald-50 text-emerald-800',
  }
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}

export function LoadingBlock({ label = 'Loading' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-slate-500">
      <Spinner label={label} />
      <span>{label}…</span>
    </div>
  )
}

export function ErrorBlock({ error, onRetry }) {
  return (
    <div role="alert" className={`${card} border-red-200 bg-red-50 p-5 text-red-900`}>
      <p className="font-medium">Couldn't load this.</p>
      <p className="mt-1 text-sm">{error?.message || 'Something went wrong.'}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className={`${btn.secondary} mt-3`}>
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="font-medium text-slate-900">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  )
}
