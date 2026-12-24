import { card } from './ui'

export function Spinner({ label = 'Loading' }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-slate-500">
      <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-700" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

/** A centred card used for sign-in, errors and other whole-screen states. */
export function FullPageMessage({ title, tone = 'default', children }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className={`${card} w-full max-w-md p-8 text-center`}>
        <h1 className={`text-xl font-semibold ${tone === 'error' ? 'text-red-700' : 'text-slate-900'}`}>{title}</h1>
        <div className="mt-4 text-slate-600">{children}</div>
      </div>
    </main>
  )
}
