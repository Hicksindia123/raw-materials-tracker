import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { useToast } from '../../components/toast-context'
import { btn, card, input } from '../../components/ui'
import { VariantPicker } from '../../components/VariantPicker'
import { formatQty } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'
import { useVariantSelection } from '../../lib/useVariantSelection'

/** The Admin landing page: set a production target, see what's short, send it to Purchase. */
export function ShortagePage() {
  const products = useApiData('listProducts', {})
  const [chosen, setChosen] = useVariantSelection('rmt.variant.admin')

  const list = products.data ?? []
  const variant = list.some((p) => p.variant === chosen) ? chosen : (list[0]?.variant ?? null)

  if (products.loading && !products.data) return <LoadingBlock label="Loading products" />
  if (products.error && !products.data) return <ErrorBlock error={products.error} onRetry={products.reload} />
  if (!list.length) return <EmptyState title="No products yet">Add products and their materials in Products & BOM first.</EmptyState>

  return (
    <>
      <VariantPicker products={list} value={variant} onChange={setChosen} />
      <ShortagePanel key={variant} variant={variant} />
    </>
  )
}

function ShortagePanel({ variant }) {
  const { call } = useAuth()
  const toast = useToast()
  const shortage = useApiData('computeShortage', { variant })
  const [showAll, setShowAll] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const calculatedAt = shortage.receivedAt

  if (shortage.loading && !shortage.data) return <LoadingBlock label={`Calculating ${variant}`} />
  if (shortage.error && !shortage.data) return <ErrorBlock error={shortage.error} onRetry={shortage.reload} />

  const { target_units: target, rows = [] } = shortage.data
  const short = rows.filter((r) => r.order_qty > 0)
  const shown = showAll ? rows : short
  const recalculating = shortage.loading

  async function send() {
    setSending(true)
    try {
      const res = await call('generateOrders', { variant })
      const n = res.created.length
      toast.success(n ? `Sent ${n} ${n === 1 ? 'order' : 'orders'} to Purchase` : 'Nothing new to order: everything is already on order.')
      setConfirming(false)
      shortage.reload()
    } catch (err) {
      toast.error(err.message || 'Could not send to Purchase.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-4">
      <TargetCard variant={variant} target={target} onSaved={shortage.reload} />

      {!rows.length ? (
        <EmptyState title={`No materials set up for ${variant} yet`}>Add its material heads in Products & BOM.</EmptyState>
      ) : target === null ? (
        <EmptyState title="Set a target to see what to order">
          The target is how many finished {variant} units you want to be able to build.
        </EmptyState>
      ) : (
        <section className={card} aria-label="Shortage">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
            <div>
              <h2 className="font-semibold text-slate-900">
                {short.length ? `${short.length} ${short.length === 1 ? 'material' : 'materials'} short` : 'Fully stocked'}
              </h2>
              <p className="text-sm text-slate-500">
                For {formatQty(target)} × {variant}
                {calculatedAt && ` · calculated at ${calculatedAt.toTimeString().slice(0, 5)}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-h-11 items-center gap-2 px-2 text-sm text-slate-600">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="size-4" />
                Show all materials
              </label>
              <button type="button" onClick={shortage.reload} disabled={recalculating} className={btn.secondary}>
                {recalculating ? 'Recalculating…' : 'Recalculate'}
              </button>
            </div>
          </div>

          {shown.length ? (
            <ShortageTable rows={shown} />
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-lg font-medium text-slate-900">Nothing short right now: you're fully stocked.</p>
              <p className="mt-1 text-sm text-slate-500">
                Replacement and Production stock plus what's already on order covers {formatQty(target)} units.
              </p>
            </div>
          )}

          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Required = target × units per product · Available = Replacement + Production · To order = Required − Available − On order
            (never below 0).
          </p>

          {short.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50 p-5">
              {confirming ? (
                <div role="group" aria-label="Confirm send to purchase">
                  <p className="font-medium text-slate-900">
                    Send {short.length} {short.length === 1 ? 'order' : 'orders'} to Purchase?
                  </p>
                  <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
                    {short.map((r) => (
                      <li key={r.material_id}>
                        {r.material_name}: <strong className="tabular-nums">{formatQty(r.order_qty)}</strong>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={send} disabled={sending} className={btn.primary}>
                      {sending ? 'Sending…' : 'Yes, send to Purchase'}
                    </button>
                    <button type="button" onClick={() => setConfirming(false)} disabled={sending} className={btn.secondary}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">Creates one order per short material on the Purchase board.</p>
                  <button type="button" onClick={() => setConfirming(true)} className={btn.primary}>
                    Send to purchase
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

function TargetCard({ variant, target, onSaved }) {
  const { call } = useAuth()
  const toast = useToast()
  const saved = target === null ? '' : String(target)
  const [value, setValue] = useState(saved)
  const [from, setFrom] = useState(saved)
  const [busy, setBusy] = useState(false)
  if (from !== saved) {
    setFrom(saved)
    setValue(saved)
  }

  const text = value.trim()
  const valid = /^\d+$/.test(text) && Number(text) <= 10_000_000
  const changed = text !== saved

  async function save(e) {
    e.preventDefault()
    if (!valid || !changed) return
    setBusy(true)
    try {
      await call('setTarget', { variant, units: Number(text) })
      toast.success(`Target for ${variant} set to ${formatQty(Number(text))} units`)
      onSaved()
    } catch (err) {
      toast.error(err.message || 'Could not save the target.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} aria-label={`Target for ${variant}`} className={`${card} flex flex-wrap items-end gap-4 p-5`}>
      <div>
        <label htmlFor="target-input" className="mb-1 block text-sm font-medium text-slate-700">
          Production target
        </label>
        <div className="flex items-center gap-3">
          <input
            id="target-input"
            inputMode="numeric"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 400"
            aria-invalid={text && !valid ? true : undefined}
            aria-describedby="target-hint"
            className={`${input} w-36 text-right text-lg font-semibold tabular-nums`}
          />
          <span className="text-slate-600">units of {variant}</span>
        </div>
        <p id="target-hint" className={`mt-1 text-xs ${text && !valid ? 'text-red-700' : 'text-slate-500'}`}>
          {text && !valid ? 'Enter a whole number (0 or more).' : 'How many finished units you want to be able to build.'}
        </p>
      </div>
      <button type="submit" disabled={!valid || !changed || busy} className={btn.primary}>
        {busy ? 'Saving…' : target === null ? 'Set target' : 'Update target'}
      </button>
    </form>
  )
}

function ShortageTable({ rows }) {
  const head = 'px-3 py-2 text-right text-xs font-semibold tracking-wide text-slate-500 uppercase whitespace-nowrap'
  const cell = 'px-3 py-3 text-right tabular-nums whitespace-nowrap'
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th scope="col" className={`${head} sticky left-0 bg-white pl-5 text-left`}>Material</th>
            <th scope="col" className={head}>Per unit</th>
            <th scope="col" className={head}>Required</th>
            <th scope="col" className={head}>Replacement</th>
            <th scope="col" className={head}>Production</th>
            <th scope="col" className={head}>Available</th>
            <th scope="col" className={head}>On order</th>
            <th scope="col" className={`${head} pr-5`}>To order</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isShort = r.order_qty > 0
            return (
              <tr key={r.material_id} className={`border-b border-slate-100 last:border-b-0 ${isShort ? 'bg-amber-50/60' : ''}`}>
                <th scope="row" className={`sticky left-0 px-3 py-3 pl-5 text-left font-medium text-slate-900 ${isShort ? 'bg-amber-50' : 'bg-white'}`}>
                  {r.material_name}
                </th>
                <td className={`${cell} text-slate-500`}>{formatQty(r.unit_per_product)}</td>
                <td className={cell}>{formatQty(r.required)}</td>
                <td className={cell}>{formatQty(r.replacement)}</td>
                <td className={cell}>{formatQty(r.production)}</td>
                <td className={cell}>{formatQty(r.available)}</td>
                <td className={`${cell} text-slate-500`}>{formatQty(r.on_order)}</td>
                <td className={`${cell} pr-5`}>
                  {isShort ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
                      <span className="rounded-full bg-amber-200 px-1.5 text-[10px] font-bold uppercase">Short</span>
                      {formatQty(r.order_qty)}
                    </span>
                  ) : (
                    <span className="text-slate-500">0</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
