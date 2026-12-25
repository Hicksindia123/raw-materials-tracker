import { useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { PageHeader } from '../../components/AppShell'
import { ErrorBlock, LoadingBlock } from '../../components/controls'
import { Dialog } from '../../components/Dialog'
import { NumberPadDialog } from '../../components/NumberPadDialog'
import { btn, input, label } from '../../components/ui'
import { formatQty, formatWhen } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'
import { useSaver } from '../../lib/useSaver'
import { ALL_STATUSES, EDITABLE_FIELDS, MANUAL_STATUSES, NEXT_STEP, STATUS, STATUS_STYLE, canReceive, isLocked } from './pipeline'

const CLOSED_SHOWN = 10
const byNewest = (a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at))

export function PurchaseHome() {
  const { call } = useAuth()
  const save = useSaver()
  const board = useApiData('listOrders', {})
  const [variant, setVariant] = useState('All')
  const [editing, setEditing] = useState(null) // { order, status, focus }
  const [receiving, setReceiving] = useState(null) // order

  const statuses = board.data?.statuses ?? ALL_STATUSES
  const manual = board.data?.manual_statuses ?? MANUAL_STATUSES
  const orders = board.data?.orders ?? []
  const variants = [...new Set(orders.map((o) => o.variant).filter(Boolean))].sort()
  const shown = orders.filter((o) => variant === 'All' || o.variant === variant)
  const open = shown.filter((o) => o.status !== STATUS.HANDED).length
  const editingOrder = editing && (orders.find((o) => o.order_id === editing.order.order_id) ?? editing.order)

  const swap = (order) =>
    board.setData((d) => ({ ...d, orders: d.orders.map((o) => (o.order_id === order.order_id ? order : o)) }))

  /** Optimistic update of one order; only changed fields are sent. */
  function update(order, fields, success) {
    const changes = Object.fromEntries(Object.entries(fields).filter(([k, v]) => (order[k] ?? '') !== v))
    if (!Object.keys(changes).length) return Promise.resolve({ ok: true })
    return save({
      apply: () => swap({ ...order, ...changes }),
      request: () => call('updateOrderStatus', { order_id: order.order_id, fields: changes }),
      rollback: () => swap(order),
      success,
    }).then((res) => {
      if (res.ok && res.data) swap(res.data)
      return res
    })
  }

  const move = (order, status) =>
    update(order, { status }, `${order.material_name} moved to ${status}`)

  /** Records a (possibly partial) delivery. The order sits in Goods received until Admin hands it over. */
  function receive(order, qty) {
    setReceiving(null)
    const left = Math.max(0, Math.round((order.outstanding_qty - qty) * 1000) / 1000)
    save({
      apply: () =>
        swap({ ...order, status: STATUS.RECEIVED, received_qty: order.received_qty + qty, outstanding_qty: left }),
      request: () => call('receiveGoods', { order_id: order.order_id, qty }),
      rollback: () => swap(order),
      success: `Received ${formatQty(qty)} ${order.material_name}${left > 0 ? ` · ${formatQty(left)} still to come` : ' · order complete'}`,
    }).then((res) => res.ok && res.data && swap(res.data))
  }

  return (
    <>
      <PageHeader title="Purchase" description="Orders from the shortage list, from placing to hand-over.">
        {board.data && (
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {board.receivedAt && <span>Updated {board.receivedAt.toTimeString().slice(0, 5)}</span>}
            <button type="button" onClick={board.reload} disabled={board.loading} className={btn.secondary}>
              {board.loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        )}
      </PageHeader>

      {board.loading && !board.data ? (
        <LoadingBlock label="Loading orders" />
      ) : board.error && !board.data ? (
        <ErrorBlock error={board.error} onRetry={board.reload} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <p className="font-medium text-slate-900">
              {open} open {open === 1 ? 'order' : 'orders'}
            </p>
            {variants.length > 1 && (
              <select aria-label="Filter by variant" value={variant} onChange={(e) => setVariant(e.target.value)} className={`${input} w-auto`}>
                <option value="All">All variants</option>
                {variants.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            )}
          </div>

          {!orders.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center">
              <p className="font-medium text-slate-900">No orders yet</p>
              <p className="mt-1 text-sm text-slate-600">When Admin sends the shortage list to Purchase, each order appears here as a card.</p>
            </div>
          ) : (
            <Board
              statuses={statuses}
              manual={manual}
              orders={shown}
              onMove={move}
              onOpen={(order, step) => setEditing({ order, status: step?.to ?? order.status, focus: step?.focus })}
              onReceive={setReceiving}
            />
          )}
        </>
      )}

      {receiving && (
        <NumberPadDialog
          title={`Receive ${receiving.material_name}`}
          subtitle={`Ordered ${formatQty(receiving.order_qty)} · received ${formatQty(receiving.received_qty)} · ${formatQty(receiving.outstanding_qty)} to come`}
          tone="in"
          max={receiving.outstanding_qty}
          showNote={false}
          maxNoun="still to come"
          quickFill={{ label: `All ${formatQty(receiving.outstanding_qty)}`, value: receiving.outstanding_qty }}
          confirmLabel={(q) => `Receive ${formatQty(q)}`}
          onConfirm={(q) => receive(receiving, q)}
          onClose={() => setReceiving(null)}
        />
      )}

      {editing && (
        <OrderDialog
          key={editing.order.order_id}
          order={editingOrder}
          initialStatus={editing.status}
          focus={editing.focus}
          manual={manual}
          onClose={() => setEditing(null)}
          onSave={async (fields) => {
            const res = await update(editingOrder, fields, `Saved ${editingOrder.material_name}`)
            if (res.ok) setEditing(null)
          }}
        />
      )}
    </>
  )
}

function Board({ statuses, manual, orders, onMove, onOpen, onReceive }) {
  const [dragOver, setDragOver] = useState(null)
  const dragged = useRef(null)

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4">
      <div className="flex snap-x snap-mandatory gap-4" role="list" aria-label="Order board">
        {statuses.map((status) => {
          const all = orders.filter((o) => o.status === status).sort(byNewest)
          const cards = status === STATUS.HANDED ? all.slice(0, CLOSED_SHOWN) : all
          const droppable = manual.includes(status)
          const style = STATUS_STYLE[status] ?? STATUS_STYLE[STATUS.NEW]
          return (
            <section
              key={status}
              role="listitem"
              aria-label={`${status}: ${all.length}`}
              onDragOver={(e) => {
                if (!droppable || !dragged.current) return
                e.preventDefault()
                setDragOver(status)
              }}
              onDragLeave={() => setDragOver((s) => (s === status ? null : s))}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(null)
                const order = dragged.current
                dragged.current = null
                if (order && droppable && order.status !== status) onMove(order, status)
              }}
              className={`flex w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-2xl border p-3 sm:w-72 ${
                dragOver === status ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-slate-100/70'
              }`}
            >
              <h2 className="flex items-center gap-2 px-1 pb-3 text-sm font-semibold text-slate-800">
                <span aria-hidden="true" className={`size-2.5 rounded-full ${style.dot}`} />
                {status}
                <span className="ml-auto rounded-full bg-white px-2 text-xs font-medium text-slate-600">{all.length}</span>
              </h2>
              <ul className="flex flex-col gap-3">
                {cards.map((o) => (
                  <OrderCard
                    key={o.order_id}
                    order={o}
                    manual={manual}
                    onMove={onMove}
                    onOpen={onOpen}
                    onReceive={onReceive}
                    onDragStart={() => (dragged.current = o)}
                    onDragEnd={() => {
                      dragged.current = null
                      setDragOver(null)
                    }}
                  />
                ))}
                {!all.length && <li className="px-1 py-4 text-center text-xs text-slate-500">No orders</li>}
                {all.length > cards.length && (
                  <li className="px-1 text-center text-xs text-slate-500">+{all.length - cards.length} older orders</li>
                )}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function OrderCard({ order, manual, onMove, onOpen, onReceive, onDragStart, onDragEnd }) {
  const locked = isLocked(order)
  const step = NEXT_STEP[order.status]
  const unable = order.status === STATUS.UNABLE
  const received = order.received_qty > 0
  const pct = Math.min(100, Math.round((order.received_qty / (order.order_qty || 1)) * 100))
  const receivable = canReceive(order)

  return (
    <li
      draggable={!locked}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', order.order_id)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      aria-label={`${order.material_name}, ${formatQty(order.order_qty)}, ${order.status}`}
      className={`rounded-xl border bg-white p-3 shadow-sm ${unable ? 'border-amber-400' : 'border-slate-200'} ${locked ? '' : 'cursor-grab active:cursor-grabbing'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{order.material_name || order.material_id}</p>
          <p className="text-xs text-slate-500">{order.variant} · ordered {formatWhen(order.created_at)}</p>
        </div>
        <p className="text-right text-xl font-semibold text-slate-900 tabular-nums">{formatQty(order.order_qty)}</p>
      </div>

      <dl className="mt-2 space-y-0.5 text-xs text-slate-600">
        {order.supplier && <Detail term="Supplier">{order.supplier}</Detail>}
        {order.pi_no && (
          <Detail term="PI">
            {order.pi_url ? (
              <a href={order.pi_url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
                {order.pi_no}
              </a>
            ) : (
              order.pi_no
            )}
          </Detail>
        )}
        {!order.pi_no && order.pi_url && (
          <Detail term="PI">
            <a href={order.pi_url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">file</a>
          </Detail>
        )}
        {order.dispatch_date && <Detail term="Dispatched">{order.dispatch_date}</Detail>}
        {order.expected_shipment && <Detail term="Expected">{order.expected_shipment}</Detail>}
        {order.note && <Detail term="Note">{order.note}</Detail>}
      </dl>

      {received && (
        <div className="mt-2">
          <div className="flex justify-between text-xs text-slate-600">
            <span>Received</span>
            <span className="tabular-nums">{formatQty(order.received_qty)} / {formatQty(order.order_qty)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100" role="progressbar" aria-label="Received" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {unable && <p className="mt-2 text-xs font-medium text-amber-800">Stalled: retry with this or another supplier.</p>}
      {order.status === STATUS.RECEIVED && (
        <p className="mt-2 text-xs font-medium text-emerald-800">
          {order.outstanding_qty > 0
            ? `${formatQty(order.outstanding_qty)} still to come`
            : 'Fully received: waiting for Admin to hand over to production.'}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {step && (
          <button
            type="button"
            onClick={() => onOpen(order, step)}
            className="min-h-11 flex-1 rounded-full bg-brand-700 px-3 text-sm font-medium text-white hover:bg-brand-800"
          >
            {step.label}
          </button>
        )}
        {receivable && (
          <button
            type="button"
            onClick={() => onReceive(order)}
            className={
              step
                ? 'min-h-11 rounded-full border border-emerald-700 px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-50'
                : 'min-h-11 flex-1 rounded-full bg-emerald-700 px-3 text-sm font-medium text-white hover:bg-emerald-800'
            }
          >
            Receive goods
          </button>
        )}
        <button type="button" onClick={() => onOpen(order)} className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Details
        </button>
      </div>

      {!locked && (
        <select
          aria-label={`Move ${order.material_name} to`}
          value=""
          onChange={(e) => e.target.value && onMove(order, e.target.value)}
          className="mt-2 min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm text-slate-700"
        >
          <option value="">Move to…</option>
          {manual.filter((s) => s !== order.status).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      )}
    </li>
  )
}

function Detail({ term, children }) {
  return (
    <div className="flex gap-1.5">
      <dt className="shrink-0 text-slate-500">{term}:</dt>
      <dd className="min-w-0 truncate font-medium text-slate-800">{children}</dd>
    </div>
  )
}

function OrderDialog({ order, initialStatus, focus, manual, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, order[f] ?? ''])),
    status: initialStatus,
  }))
  const [busy, setBusy] = useState(false)
  const refs = { supplier: useRef(null), pi_no: useRef(null), dispatch_date: useRef(null), expected_shipment: useRef(null), note: useRef(null) }

  const closed = order.status === STATUS.HANDED
  const locked = isLocked(order)
  const urlInvalid = form.pi_url.trim() !== '' && !/^https:\/\/\S+$/i.test(form.pi_url.trim())
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))
  const editable = closed ? ['note'] : locked ? EDITABLE_FIELDS.filter((f) => f !== 'status') : EDITABLE_FIELDS
  const changed = editable.some((f) => String(order[f] ?? '') !== String(form[f]).trim())

  async function submit(e) {
    e.preventDefault()
    if (urlInvalid || busy) return
    setBusy(true)
    const fields = Object.fromEntries(editable.map((f) => [f, String(form[f]).trim()]))
    await onSave(fields)
    setBusy(false)
  }

  const field = (name, text, props = {}) => (
    <div>
      <label htmlFor={`order-${name}`} className={label}>{text}</label>
      <input
        id={`order-${name}`}
        ref={refs[name]}
        value={form[name]}
        onChange={set(name)}
        disabled={closed}
        className={input}
        {...props}
      />
    </div>
  )

  return (
    <Dialog
      title={`${order.material_name} · ${formatQty(order.order_qty)}`}
      subtitle={`${order.variant} · ${order.order_id}`}
      onClose={onClose}
      initialFocusRef={focus ? refs[focus] : undefined}
      footer={
        <div className="flex gap-2">
          <button type="submit" form="order-form" disabled={busy || urlInvalid || !changed} className={`${btn.primary} flex-1`}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={onClose} className={btn.secondary}>Cancel</button>
        </div>
      }
    >
      <form id="order-form" onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="order-status" className={label}>Status</label>
          {locked ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
              <strong>{order.status}</strong>
              {closed ? ': this order is closed; only the note can change.' : ': set by receiving goods, so it can no longer move back.'}
            </p>
          ) : (
            <select id="order-status" value={form.status} onChange={set('status')} className={input}>
              {manual.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
        </div>
        {field('supplier', 'Supplier', { maxLength: 100, placeholder: 'Supplier name' })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field('pi_no', 'PI number', { maxLength: 60, placeholder: 'e.g. PI-2026-117' })}
          <div>
            <label htmlFor="order-pi_url" className={label}>PI file link</label>
            <input
              id="order-pi_url"
              type="url"
              value={form.pi_url}
              onChange={set('pi_url')}
              disabled={closed}
              placeholder="https://drive.google.com/…"
              maxLength={500}
              aria-invalid={urlInvalid ? true : undefined}
              aria-describedby="pi-url-hint"
              className={input}
            />
            <p id="pi-url-hint" className={`mt-1 text-xs ${urlInvalid ? 'text-red-700' : 'text-slate-500'}`}>
              {urlInvalid ? 'Must be an https:// link.' : 'Put the PDF in the shared Drive folder and paste its link.'}
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('dispatch_date', 'Dispatch date', { type: 'date' })}
          {field('expected_shipment', 'Expected shipment', { type: 'date' })}
        </div>
        <div>
          <label htmlFor="order-note" className={label}>Note</label>
          <textarea id="order-note" ref={refs.note} value={form.note} onChange={set('note')} rows={2} maxLength={300} className={`${input} py-2`} />
        </div>
        {order.updated_by && (
          <p className="text-xs text-slate-500">Last changed by {order.updated_by} · {formatWhen(order.updated_at)}</p>
        )}
      </form>
    </Dialog>
  )
}
