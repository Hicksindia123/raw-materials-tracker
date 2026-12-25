import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { useToast } from '../../components/toast-context'
import { btn, card, input } from '../../components/ui'
import { formatQty } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'

const byText = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

/** Admin: release received goods to Production, and see stock by material across both departments. */
export function StockPage() {
  const report = useApiData('getStockReport', {})
  const [filter, setFilter] = useState('All')

  if (report.loading && !report.data) return <LoadingBlock label="Loading stock" />
  if (report.error && !report.data) return <ErrorBlock error={report.error} onRetry={report.reload} />

  const variants = [...(report.data?.variants ?? [])].sort((a, b) => byText(a.category, b.category) || byText(a.variant, b.variant))
  const waiting = variants
    .map((v) => ({ ...v, items: v.materials.filter((m) => m.awaiting_handover > 0) }))
    .filter((v) => v.items.length)
  const shown = variants.filter((v) => filter === 'All' || v.variant === filter)

  return (
    <div className="space-y-6">
      <HandoverSection waiting={waiting} onDone={report.reload} />

      <section aria-label="Stock by material">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Stock by material</h2>
            <p className="text-sm text-slate-500">
              Replacement and Production together{report.receivedAt && ` · updated ${report.receivedAt.toTimeString().slice(0, 5)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {variants.length > 1 && (
              <select aria-label="Show variant" value={filter} onChange={(e) => setFilter(e.target.value)} className={`${input} w-auto`}>
                <option value="All">All variants</option>
                {variants.map((v) => <option key={v.variant} value={v.variant}>{v.variant}</option>)}
              </select>
            )}
            <button type="button" onClick={report.reload} disabled={report.loading} className={btn.secondary}>
              {report.loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {!variants.length ? (
          <EmptyState title="No products yet">Add products and their materials in Products & BOM.</EmptyState>
        ) : (
          <div className="space-y-4">
            {shown.map((v) => <VariantStock key={v.variant} variant={v} />)}
          </div>
        )}
      </section>
    </div>
  )
}

function HandoverSection({ waiting, onDone }) {
  return (
    <section aria-label="Waiting for hand-over" className={card}>
      <div className="border-b border-slate-200 p-5">
        <h2 className="text-lg font-semibold text-slate-900">Waiting for hand-over</h2>
        <p className="mt-1 text-sm text-slate-600">
          Goods Purchase has received. Check them, then hand them over: they're added to Production's stock and fully
          received orders close.
        </p>
      </div>
      {waiting.length ? (
        <ul>
          {waiting.map((v) => <HandoverRow key={v.variant} variant={v} onDone={onDone} />)}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-slate-500">
          Nothing waiting. Goods appear here as soon as Purchase records them as received.
        </p>
      )}
    </section>
  )
}

function HandoverRow({ variant, onDone }) {
  const { call } = useAuth()
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handOver() {
    setBusy(true)
    try {
      const res = await call('handoverToProduction', { variant: variant.variant })
      const items = res.handed.map((h) => `${formatQty(h.qty)} ${h.material_name}`).join(', ')
      const closed = res.closed_orders.length
      toast.success(
        res.handed.length
          ? `Handed over to production: ${items}${closed ? ` · ${closed} ${closed === 1 ? 'order' : 'orders'} closed` : ''}`
          : 'Nothing was waiting: it may already have been handed over.',
      )
      setConfirming(false)
      onDone()
    } catch (err) {
      toast.error(err.message || 'Could not hand over.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 first:border-t-0">
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{variant.variant}</p>
        <p className="text-sm text-slate-600">
          {variant.items.map((m) => (
            <span key={m.material_id} className="mr-3 inline-block">
              {m.material_name} <strong className="tabular-nums">{formatQty(m.awaiting_handover)}</strong>
            </span>
          ))}
        </p>
      </div>
      {confirming ? (
        <div role="group" aria-label={`Confirm hand-over of ${variant.variant}`} className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-700">Add these to Production stock?</span>
          <button type="button" onClick={handOver} disabled={busy} className={btn.primary}>
            {busy ? 'Handing over…' : 'Yes, hand over'}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={btn.secondary}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={btn.primary}>
          Hand over to production
        </button>
      )}
    </li>
  )
}

function VariantStock({ variant }) {
  const head = 'px-3 py-2 text-right text-xs font-semibold tracking-wide text-slate-500 uppercase whitespace-nowrap'
  const cell = 'px-3 py-3 text-right tabular-nums whitespace-nowrap'

  return (
    <section aria-label={`Stock of ${variant.variant}`} className={card}>
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <h3 className="font-semibold text-slate-900">
          {variant.variant} <span className="font-normal text-slate-500">· {variant.category}</span>
        </h3>
        <span className="text-sm text-slate-500">{variant.materials.length} materials</span>
      </div>
      {variant.materials.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className={`${head} sticky left-0 bg-white pl-5 text-left`}>Material</th>
                <th scope="col" className={head}>Replacement</th>
                <th scope="col" className={head}>Production</th>
                <th scope="col" className={head}>Available</th>
                <th scope="col" className={head}>On order</th>
                <th scope="col" className={`${head} pr-5`}>Awaiting hand-over</th>
              </tr>
            </thead>
            <tbody>
              {variant.materials.map((m) => (
                <tr key={m.material_id} className="border-b border-slate-100 last:border-b-0">
                  <th scope="row" className="sticky left-0 bg-white px-3 py-3 pl-5 text-left font-medium text-slate-900">{m.material_name}</th>
                  <td className={cell}>{formatQty(m.replacement)}</td>
                  <td className={cell}>{formatQty(m.production)}</td>
                  <td className={`${cell} font-semibold text-slate-900`}>{formatQty(m.available)}</td>
                  <td className={`${cell} text-slate-500`}>{formatQty(m.on_order)}</td>
                  <td className={`${cell} pr-5 ${m.awaiting_handover > 0 ? 'font-semibold text-emerald-800' : 'text-slate-500'}`}>
                    {formatQty(m.awaiting_handover)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 py-6 text-sm text-slate-500">No materials set up yet.</p>
      )}
    </section>
  )
}
