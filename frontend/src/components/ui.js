// Shared class strings so every screen looks the same. Tap targets are at least 44px tall.

export const btn = {
  primary:
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand-700 px-5 font-medium text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50',
  secondary:
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-5 font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50',
  ghost:
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-medium text-slate-700 hover:bg-slate-100',
}

export const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm'

export const input =
  'block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100 aria-invalid:border-red-500'

export const label = 'mb-1 block text-sm font-medium text-slate-700'
