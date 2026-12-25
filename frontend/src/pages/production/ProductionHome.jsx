import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { PageHeader } from '../../components/AppShell'
import { EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { useToast } from '../../components/toast-context'
import { card, input } from '../../components/ui'
import { VariantPicker } from '../../components/VariantPicker'
import { formatQty, formatWhen, isToday } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'
import { useVariantSelection } from '../../lib/useVariantSelection'

/** A count is a number ≥ 0 with at most 3 decimals; returns null when invalid or blank. */
function parseCount(value) {
  const text = String(value).trim()
  if (text === '' || !/^\d+(\.\d{1,3})?$/.test(text)) return null
  const n = Number(text)
  return n <= 10_000_000 ? n : null
}

export function ProductionHome() {
  const products = useApiData('listProducts', {})
  const [chosen, setChosen] = useVariantSelection('rmt.variant.production')
  const dirty = useRef(false)
  const setDirty = useCallback((d) => {
    dirty.current = d
  }, [])

  const list = products.data ?? []
  const variant = list.some((p) => p.variant === chosen) ? chosen : (list[0]?.variant ?? null)

  function changeVariant(next) {
    if (next === variant) return
    if (dirty.current && !window.confirm('You have counts that are not submitted. Switch variant and discard them?')) return
    dirty.current = false
    setChosen(next)
  }

  return (
    <>
      <PageHeader title="Production" description="Count what is actually on hand and submit once at the end of the day." />
      {products.loading && !products.data ? (
        <LoadingBlock label="Loading products" />
      ) : products.error && !products.data ? (
        <ErrorBlock error={products.error} onRetry={products.reload} />
      ) : !list.length ? (
        <EmptyState title="No products yet">Ask an Admin to add products in Products & BOM.</EmptyState>
      ) : (
        <>
          <VariantPicker products={list} value={variant} onChange={changeVariant} />
          <CountForm key={variant} variant={variant} onDirtyChange={setDirty} />
        </>
      )}
    </>
  )
}

function CountForm({ variant, onDirtyChange }) {
  const { call } = useAuth()
  const toast = useToast()
  const stock = useApiData('getProductionStock', { variant })
  const [values, setValues] = useState(null) // material_id → text typed
  const [loadedFrom, setLoadedFrom] = useState(null)
  const [busy, setBusy] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const inputs = useRef([])

  // Pre-fill from the latest counts whenever fresh data arrives (first load or after submitting).
  if (stock.data && stock.data !== loadedFrom) {
    setLoadedFrom(stock.data)
    setValues(Object.fromEntries(stock.data.materials.map((m) => [m.material_id, m.on_hand_qty === null ? '' : String(m.on_hand_qty)])))
  }

  const materials = stock.data?.materials ?? []
  const isDirty = Boolean(values) && materials.some((m) => (values[m.material_id] ?? '') !== (m.on_hand_qty === null ? '' : String(m.on_hand_qty)))

  useEffect(() => {
    onDirtyChange(isDirty)
    if (!isDirty) return undefined
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty, onDirtyChange])

  if (stock.loading && !stock.data) return <LoadingBlock label={`Loading ${variant}`} />
  if (stock.error && !stock.data) return <ErrorBlock error={stock.error} onRetry={stock.reload} />
  if (!materials.length) {
    return (
      <EmptyState title={`No materials set up for ${variant} yet`}>
        Ask an Admin to add its material heads in Products & BOM.
      </EmptyState>
    )
  }

  const lastAt = stock.data.last_submitted_at
  const isOpening = materials.every((m) => m.on_hand_qty === null)
  const parsed = materials.map((m) => ({ material: m, value: parseCount(values?.[m.material_id] ?? '') }))
  const invalid = parsed.filter((p) => p.value === null)

  async function submit(e) {
    e.preventDefault()
    if (invalid.length) {
      setShowErrors(true)
      inputs.current[materials.indexOf(invalid[0].material)]?.focus()
      return
    }
    setBusy(true)
    try {
      const fresh = await call('submitProductionCount', {
        variant,
        counts: parsed.map((p) => ({ material_id: p.material.material_id, on_hand_qty: p.value })),
      })
      stock.setData(fresh) // re-fills the form from what the backend saved
      setShowErrors(false)
      toast.success(isOpening ? `Opening stock saved for ${variant}` : `Today's count saved for ${variant}`)
    } catch (err) {
      toast.error(err.message || 'Could not save the count.')
    } finally {
      setBusy(false)
    }
  }

  function onKeyDown(e, index) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (index < materials.length - 1) inputs.current[index + 1]?.focus()
    else e.currentTarget.form.requestSubmit()
  }

  return (
    <form onSubmit={submit} noValidate aria-label={`Count for ${variant}`}>
      <SubmissionStatus lastAt={lastAt} isOpening={isOpening} />

      <section className={`${card} mt-4`}>
        <ul>
          {materials.map((m, i) => {
            const text = values?.[m.material_id] ?? ''
            const value = parseCount(text)
            const error = showErrors && value === null
            const changed = m.on_hand_qty !== null && value !== null && value !== m.on_hand_qty
            const diff = changed ? value - m.on_hand_qty : 0
            const id = `count-${m.material_id}`
            return (
              <li key={m.material_id} className="grid grid-cols-[1fr_8.5rem] items-center gap-x-4 gap-y-1 border-t border-slate-100 px-5 py-4 first:border-t-0">
                <div className="min-w-0">
                  <label htmlFor={id} className="font-medium text-slate-900">{m.material_name}</label>
                  <p className="text-xs text-slate-500">
                    {m.on_hand_qty === null
                      ? 'Not counted yet: this will be its opening stock'
                      : `Last: ${formatQty(m.on_hand_qty)} · ${formatWhen(m.counted_at)}`}
                  </p>
                </div>
                <div>
                  <input
                    id={id}
                    ref={(el) => (inputs.current[i] = el)}
                    inputMode="decimal"
                    enterKeyHint={i < materials.length - 1 ? 'next' : 'done'}
                    autoComplete="off"
                    value={text}
                    placeholder="0"
                    onChange={(e) => setValues((v) => ({ ...v, [m.material_id]: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => onKeyDown(e, i)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : changed ? `${id}-diff` : undefined}
                    className={`${input} min-h-13 text-right text-xl font-semibold tabular-nums`}
                  />
                </div>
                {error && (
                  <p id={`${id}-error`} className="col-span-2 text-right text-sm text-red-700">
                    Enter the count on hand (0 or more)
                  </p>
                )}
                {changed && !error && (
                  <p id={`${id}-diff`} className={`col-span-2 text-right text-xs font-medium ${diff > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {diff > 0 ? '+' : '−'}{formatQty(Math.abs(diff))} since last count
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <div className="sticky bottom-0 -mx-4 mt-4 border-t border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {showErrors && invalid.length > 0 && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            {invalid.length === 1 ? '1 material still needs a count.' : `${invalid.length} materials still need a count.`}
          </p>
        )}
        <button type="submit" disabled={busy} className="inline-flex min-h-13 w-full items-center justify-center rounded-full bg-brand-700 px-6 text-lg font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
          {busy ? 'Saving…' : isOpening ? 'Submit opening count' : "Submit today's count"}
        </button>
      </div>
    </form>
  )
}

function SubmissionStatus({ lastAt, isOpening }) {
  if (isOpening) {
    return (
      <p className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800">
        <strong>First count for this variant.</strong> What you submit becomes the opening stock.
      </p>
    )
  }
  if (isToday(lastAt)) {
    return (
      <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <span aria-hidden="true">✓ </span>Submitted {formatWhen(lastAt)}. You can submit again if something changed.
      </p>
    )
  }
  return (
    <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span aria-hidden="true">! </span>Not submitted today yet. Last submitted {formatWhen(lastAt)}.
    </p>
  )
}
