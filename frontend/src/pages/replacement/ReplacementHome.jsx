import { useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { PageHeader } from '../../components/AppShell'
import { EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { NumberPadDialog } from '../../components/NumberPadDialog'
import { card } from '../../components/ui'
import { VariantPicker } from '../../components/VariantPicker'
import { formatQty } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'
import { useSaver } from '../../lib/useSaver'
import { useVariantSelection } from '../../lib/useVariantSelection'

const round = (n) => Math.round(n * 1000) / 1000

export function ReplacementHome() {
  const products = useApiData('listProducts', {})
  const [chosen, setChosen] = useVariantSelection('rmt.variant.replacement')

  const list = products.data ?? []
  const variant = list.some((p) => p.variant === chosen) ? chosen : (list[0]?.variant ?? null)

  return (
    <>
      <PageHeader title="Replacement" description="Material recovered from dismantling, and material issued to production." />
      {products.loading && !products.data ? (
        <LoadingBlock label="Loading products" />
      ) : products.error && !products.data ? (
        <ErrorBlock error={products.error} onRetry={products.reload} />
      ) : !list.length ? (
        <EmptyState title="No products yet">Ask an Admin to add products in Products & BOM.</EmptyState>
      ) : (
        <>
          <VariantPicker products={list} value={variant} onChange={setChosen} />
          <ReplacementStock key={variant} variant={variant} />
        </>
      )}
    </>
  )
}

function ReplacementStock({ variant }) {
  const { call, user } = useAuth()
  const save = useSaver()
  const stock = useApiData('getReplacementStock', { variant })
  const [pad, setPad] = useState(null) // { material, direction }
  const pending = useRef({}) // material_id → writes in flight

  if (stock.loading && !stock.data) return <LoadingBlock label={`Loading ${variant}`} />
  if (stock.error && !stock.data) return <ErrorBlock error={stock.error} onRetry={stock.reload} />

  const { materials = [], todayEntries = [] } = stock.data ?? {}

  /** Optimistically shift one material's totals. */
  const adjust = (id, dRecovered, dIssued) =>
    stock.setData((d) => ({
      ...d,
      materials: d.materials.map((m) =>
        m.material_id === id
          ? { ...m, recovered: round(m.recovered + dRecovered), issued: round(m.issued + dIssued), net: round(m.net + dRecovered - dIssued) }
          : m,
      ),
    }))

  /** After the server answers: trust its totals once no other write for this material is in flight. */
  const settle = (id, serverStock, entryChanges) => {
    pending.current[id] -= 1
    stock.setData((d) => ({
      ...d,
      materials: pending.current[id] > 0 ? d.materials : d.materials.map((m) => (m.material_id === id ? { ...m, ...serverStock } : m)),
      todayEntries: entryChanges(d.todayEntries),
    }))
  }

  const toListEntry = (entry, material) => ({
    ...entry,
    material_name: material.material_name,
    undone_by: '',
    can_undo: !entry.reverses,
  })

  async function record(material, direction, qty, note) {
    setPad(null)
    const id = material.material_id
    const [dIn, dOut] = direction === 'IN' ? [qty, 0] : [0, qty]
    pending.current[id] = (pending.current[id] || 0) + 1
    const res = await save({
      apply: () => adjust(id, dIn, dOut),
      request: () => call('addReplacementEntry', { variant, material_id: id, direction, qty, note }),
      rollback: () => {
        pending.current[id] -= 1
        adjust(id, -dIn, -dOut)
      },
      success: `${direction === 'IN' ? '+' : '−'}${formatQty(qty)} ${material.material_name} ${direction === 'IN' ? 'recovered' : 'issued to production'}`,
    })
    if (res.ok) {
      const { entry, stock: serverStock } = res.data
      settle(id, serverStock, (entries) => [toListEntry(entry, material), ...entries])
    }
  }

  async function undo(entry) {
    const material = materials.find((m) => m.material_id === entry.material_id) ?? { material_name: entry.material_name }
    const id = entry.material_id
    // Undo writes the opposite direction.
    const [dIn, dOut] = entry.direction === 'OUT' ? [entry.qty, 0] : [0, entry.qty]
    const mark = (changes) =>
      stock.setData((d) => ({
        ...d,
        todayEntries: d.todayEntries.map((e) => (e.entry_id === entry.entry_id ? { ...e, ...changes } : e)),
      }))
    pending.current[id] = (pending.current[id] || 0) + 1
    const res = await save({
      apply: () => {
        adjust(id, dIn, dOut)
        mark({ can_undo: false, undone_by: 'pending' })
      },
      request: () => call('reverseReplacementEntry', { entry_id: entry.entry_id }),
      rollback: () => {
        pending.current[id] -= 1
        adjust(id, -dIn, -dOut)
        mark({ can_undo: entry.can_undo, undone_by: entry.undone_by })
      },
      success: `Undone: ${entry.direction === 'IN' ? '+' : '−'}${formatQty(entry.qty)} ${entry.material_name}`,
    })
    if (res.ok) {
      const { entry: reversal, stock: serverStock } = res.data
      settle(id, serverStock, (entries) => [
        toListEntry(reversal, material),
        ...entries.map((e) => (e.entry_id === entry.entry_id ? { ...e, can_undo: false, undone_by: reversal.entry_id } : e)),
      ])
    }
  }

  return (
    <>
      {materials.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {materials.map((m) => (
            <MaterialCard
              key={m.material_id}
              material={m}
              onRecover={() => setPad({ material: m, direction: 'IN' })}
              onIssue={() => setPad({ material: m, direction: 'OUT' })}
            />
          ))}
        </div>
      ) : (
        <EmptyState title={`No materials set up for ${variant} yet`}>
          Ask an Admin to add its material heads in Products & BOM.
        </EmptyState>
      )}

      <TodayEntries entries={todayEntries} me={user?.email} onUndo={undo} />

      {pad && (
        <NumberPadDialog
          title={pad.direction === 'IN' ? `Recovered ${pad.material.material_name}` : `Issue ${pad.material.material_name} to production`}
          subtitle={`${variant} · in stock now: ${formatQty(pad.material.net)}`}
          tone={pad.direction === 'IN' ? 'in' : 'out'}
          max={pad.direction === 'OUT' ? Math.max(0, pad.material.net) : undefined}
          confirmLabel={(q) => (pad.direction === 'IN' ? `Add ${formatQty(q)} recovered` : `Issue ${formatQty(q)}`)}
          onConfirm={(q, note) => record(pad.material, pad.direction, q, note)}
          onClose={() => setPad(null)}
        />
      )}
    </>
  )
}

/** The big number nudges up (green) or down (amber) whenever it changes. */
function StockCount({ value }) {
  const [shown, setShown] = useState(value)
  const [direction, setDirection] = useState(null)
  if (value !== shown) {
    setDirection(value > shown ? 'up' : 'down')
    setShown(value)
  }
  const animation = direction === 'up' ? 'motion-safe:animate-count-up' : direction === 'down' ? 'motion-safe:animate-count-down' : ''
  return (
    <span key={value} className={`inline-block ${animation}`}>
      {formatQty(value)}
    </span>
  )
}

function MaterialCard({ material, onRecover, onIssue }) {
  const empty = material.net <= 0
  return (
    <article aria-label={material.material_name} className={`${card} flex flex-col p-5`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold text-slate-900">{material.material_name}</h2>
        {material.unit_per_product !== 1 && (
          <span className="text-xs text-slate-500">{formatQty(material.unit_per_product)} per unit</span>
        )}
      </div>
      <p className="mt-3 text-5xl font-semibold text-slate-900 tabular-nums" aria-label={`${material.material_name} in stock`}>
        <StockCount value={material.net} />
      </p>
      <p className="mt-1 text-sm text-slate-500">
        in stock · recovered {formatQty(material.recovered)} · issued {formatQty(material.issued)}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onRecover}
          aria-label={`Recovered ${material.material_name}`}
          className="min-h-13 rounded-2xl bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-800"
        >
          + Recovered
        </button>
        <button
          type="button"
          onClick={onIssue}
          disabled={empty}
          title={empty ? 'Nothing in stock to issue' : undefined}
          aria-label={`Issue ${material.material_name} to production`}
          className="min-h-13 rounded-2xl border-2 border-amber-600 px-3 font-semibold text-amber-800 hover:bg-amber-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-transparent"
        >
          − Issue
        </button>
      </div>
    </article>
  )
}

function TodayEntries({ entries, me, onUndo }) {
  const [open, setOpen] = useState(false)
  return (
    <section className={`${card} mt-6`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="today-entries"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-13 w-full items-center justify-between gap-3 px-5 text-left"
      >
        <span className="font-semibold text-slate-900">Today's entries ({entries.length})</span>
        <span aria-hidden="true" className={`text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {open && (
        <div id="today-entries" className="border-t border-slate-200">
          {entries.length ? (
            <ul>
              {entries.map((e) => (
                <EntryRow key={e.entry_id} entry={e} isMine={e.email === me} onUndo={onUndo} />
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-center text-sm text-slate-500">Nothing recorded today yet.</p>
          )}
        </div>
      )}
    </section>
  )
}

function EntryRow({ entry, isMine, onUndo }) {
  const isIn = entry.direction === 'IN'
  const undone = Boolean(entry.undone_by)
  return (
    <li className={`flex items-center gap-3 border-t border-slate-100 px-5 py-3 first:border-t-0 ${undone ? 'opacity-60' : ''}`}>
      <span className="w-12 shrink-0 text-sm text-slate-500 tabular-nums">{String(entry.timestamp).slice(11, 16)}</span>
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${undone ? 'line-through' : ''}`}>
          <span className={isIn ? 'text-emerald-800' : 'text-amber-800'}>
            {isIn ? '+' : '−'}{formatQty(entry.qty)} {isIn ? 'Recovered' : 'Issued'}
          </span>{' '}
          <span className="text-slate-900">· {entry.material_name}</span>
        </p>
        <p className="truncate text-xs text-slate-500">
          {isMine ? 'You' : entry.email}
          {entry.reverses ? ' · undo' : ''}
          {entry.note && !entry.reverses ? ` · ${entry.note}` : ''}
          {undone ? ' · undone' : ''}
        </p>
      </div>
      {entry.can_undo && (
        <button type="button" onClick={() => onUndo(entry)} className="min-h-11 shrink-0 rounded-full px-4 text-sm font-medium text-brand-700 hover:bg-brand-50">
          Undo
        </button>
      )}
    </li>
  )
}
