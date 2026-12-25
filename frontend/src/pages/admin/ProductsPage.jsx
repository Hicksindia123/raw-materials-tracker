import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import { ActiveToggle, Badge, EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { btn, card, input, label } from '../../components/ui'
import { useApiData } from '../../lib/useApiData'
import { useSaver } from '../../lib/useSaver'

const byText = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

/** A positive number with at most 3 decimals, or null. */
function parseUnits(value) {
  const n = Number(String(value).trim())
  return Number.isFinite(n) && n > 0 && n <= 10_000_000 ? Math.round(n * 1000) / 1000 : null
}

export function ProductsPage() {
  const products = useApiData('listProducts', { includeInactive: true })
  const [params, setParams] = useSearchParams()
  const [showInactive, setShowInactive] = useState(false)

  if (products.loading && !products.data) return <LoadingBlock label="Loading products" />
  if (products.error && !products.data) return <ErrorBlock error={products.error} onRetry={products.reload} />

  const list = products.data ?? []
  const visible = list.filter((p) => showInactive || p.active)
  const selectedVariant = params.get('variant') || visible[0]?.variant || null
  const selected = list.find((p) => p.variant === selectedVariant) || null
  const select = (variant) => setParams({ variant }, { replace: true })
  const categories = [...new Set(list.map((p) => p.category))].sort(byText)
  const inactiveCount = list.filter((p) => !p.active).length

  const replaceProduct = (updated) =>
    products.setData((rows) => rows.map((p) => (p.product_id === updated.product_id ? updated : p)))

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <aside className="space-y-4">
        <section className={`${card} p-4`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Products</h2>
            <span className="text-sm text-slate-500">{visible.length}</span>
          </div>
          {inactiveCount > 0 && (
            <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="size-4" />
              Show inactive ({inactiveCount})
            </label>
          )}
          <ProductList products={visible} selectedVariant={selectedVariant} onSelect={select} />
        </section>
        <AddProductForm
          categories={categories}
          existing={list}
          onAdded={(product) => {
            products.setData((rows) => [...rows, product])
            select(product.variant)
          }}
        />
      </aside>

      <div className="min-w-0">
        {selected ? (
          <>
            <ProductHeader key={selected.product_id} product={selected} categories={categories} onChange={replaceProduct} />
            <BomPanel key={selected.variant} product={selected} />
          </>
        ) : (
          <EmptyState title="No products yet">Add your first product, e.g. Digital Thermometer → 401R.</EmptyState>
        )}
      </div>
    </div>
  )
}

function ProductList({ products, selectedVariant, onSelect }) {
  if (!products.length) return <p className="mt-3 text-sm text-slate-500">Nothing here yet.</p>
  const groups = {}
  products.forEach((p) => (groups[p.category] = groups[p.category] || []).push(p))

  return (
    <nav aria-label="Products" className="mt-3 space-y-4">
      {Object.keys(groups)
        .sort(byText)
        .map((category) => (
          <div key={category}>
            <p className="px-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{category}</p>
            <ul className="mt-1 space-y-0.5">
              {groups[category]
                .sort((a, b) => byText(a.variant, b.variant))
                .map((p) => {
                  const isSelected = p.variant === selectedVariant
                  return (
                    <li key={p.product_id}>
                      <button
                        type="button"
                        onClick={() => onSelect(p.variant)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left ${
                          isSelected ? 'bg-brand-50 font-semibold text-brand-800' : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>{p.variant}</span>
                        {!p.active && <Badge tone="amber">Inactive</Badge>}
                      </button>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
    </nav>
  )
}

function AddProductForm({ categories, existing, onAdded }) {
  const { call } = useAuth()
  const save = useSaver()
  const [category, setCategory] = useState('')
  const [variant, setVariant] = useState('')
  const [busy, setBusy] = useState(false)

  const duplicate = existing.find((p) => p.variant.toLowerCase() === variant.trim().toLowerCase())
  const canSubmit = category.trim() && variant.trim() && !duplicate && !busy

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    const res = await save({
      request: () => call('upsertProduct', { category: category.trim(), variant: variant.trim(), active: true }),
      success: (p) => `Added ${p.variant}`,
    })
    setBusy(false)
    if (res.ok) {
      setVariant('')
      onAdded(res.data)
    }
  }

  return (
    <form onSubmit={submit} className={`${card} space-y-3 p-4`} aria-label="Add product">
      <h2 className="font-semibold text-slate-900">Add product</h2>
      <div>
        <label htmlFor="new-category" className={label}>Category</label>
        <input id="new-category" list="category-options" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Digital Thermometer" className={input} maxLength={100} />
        <datalist id="category-options">
          {categories.map((c) => <option key={c} value={c} />)}
        </datalist>
      </div>
      <div>
        <label htmlFor="new-variant" className={label}>Variant</label>
        <input id="new-variant" value={variant} onChange={(e) => setVariant(e.target.value)} placeholder="401R" className={input} maxLength={100} aria-invalid={duplicate ? true : undefined} aria-describedby="new-variant-hint" />
        <p id="new-variant-hint" className={`mt-1 text-xs ${duplicate ? 'text-red-700' : 'text-slate-500'}`}>
          {duplicate ? `${duplicate.variant} already exists.` : "Can't be renamed later, since stock history refers to it."}
        </p>
      </div>
      <button type="submit" disabled={!canSubmit} className={`${btn.primary} w-full`}>
        {busy ? 'Adding…' : 'Add product'}
      </button>
    </form>
  )
}

function ProductHeader({ product, categories, onChange }) {
  const { call } = useAuth()
  const save = useSaver()
  const [category, setCategory] = useState(product.category)

  function update(changes, success) {
    const next = { ...product, ...changes }
    save({
      apply: () => onChange(next),
      request: () => call('upsertProduct', next),
      rollback: () => {
        onChange(product)
        setCategory(product.category)
      },
      success,
    })
  }

  function commitCategory() {
    const value = category.trim()
    if (!value) return setCategory(product.category)
    if (value !== product.category) update({ category: value }, `Moved ${product.variant} to ${value}`)
  }

  return (
    <section className={`${card} mb-4 flex flex-wrap items-end justify-between gap-4 p-5`}>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-semibold text-slate-900">{product.variant}</h2>
        <label htmlFor="edit-category" className="mt-2 mb-1 block text-xs font-medium text-slate-500">Category</label>
        <input
          id="edit-category"
          list="category-options-edit"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          onBlur={commitCategory}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={`${input} max-w-xs`}
          maxLength={100}
        />
        <datalist id="category-options-edit">
          {categories.map((c) => <option key={c} value={c} />)}
        </datalist>
      </div>
      <ActiveToggle
        active={product.active}
        label={`${product.variant} active`}
        onChange={(active) => update({ active }, `${product.variant} is now ${active ? 'active' : 'inactive'}`)}
      />
    </section>
  )
}

function BomPanel({ product }) {
  const { call } = useAuth()
  const save = useSaver()
  const materials = useApiData('listMaterials', { variant: product.variant, includeInactive: true })

  if (materials.loading && !materials.data) return <LoadingBlock label="Loading materials" />
  if (materials.error && !materials.data) return <ErrorBlock error={materials.error} onRetry={materials.reload} />

  const rows = materials.data ?? []

  function saveMaterial(previous, next, success) {
    const swap = (row) => materials.setData((list) => list.map((m) => (m.material_id === row.material_id ? row : m)))
    save({
      apply: () => swap(next),
      request: () => call('upsertMaterial', next),
      rollback: () => swap(previous),
      success,
    }).then((res) => res.ok && swap(res.data))
  }

  return (
    <section className={card}>
      <div className="border-b border-slate-200 p-5">
        <h3 className="font-semibold text-slate-900">Bill of materials</h3>
        <p className="mt-1 text-sm text-slate-600">
          <strong>Units per product</strong> is how many of each material one finished {product.variant} needs. The
          shortage calculation multiplies it by the production target.
        </p>
      </div>

      {rows.length ? (
        <div role="table" aria-label={`Materials of ${product.variant}`}>
          <div role="row" className="hidden grid-cols-[1fr_9rem_9rem] gap-4 px-5 py-2 text-xs font-semibold tracking-wide text-slate-500 uppercase sm:grid">
            <span role="columnheader">Material</span>
            <span role="columnheader">Units per product</span>
            <span role="columnheader">Status</span>
          </div>
          {rows.map((m) => (
            <MaterialRow key={m.material_id} material={m} onSave={saveMaterial} />
          ))}
        </div>
      ) : (
        <div className="p-5">
          <EmptyState title="No materials yet">Add the first material head below, e.g. Body, Tip, PCB with Sensor.</EmptyState>
        </div>
      )}

      <AddMaterialForm
        product={product}
        existing={rows}
        onAdded={(m) => materials.setData((list) => [...(list ?? []), m])}
      />
    </section>
  )
}

function MaterialRow({ material, onSave }) {
  const [name, setName] = useState(material.material_name)
  const [units, setUnits] = useState(String(material.unit_per_product))
  const [editedFrom, setEditedFrom] = useState(material)

  // Server or rollback changed this row: show the new values in the inputs.
  if (editedFrom !== material) {
    setEditedFrom(material)
    setName(material.material_name)
    setUnits(String(material.unit_per_product))
  }

  const unitsValue = parseUnits(units)
  const unitsInvalid = unitsValue === null

  function commit() {
    const trimmed = name.trim()
    if (!trimmed) return setName(material.material_name)
    if (unitsInvalid) return
    if (trimmed === material.material_name && unitsValue === material.unit_per_product) return
    onSave(material, { ...material, material_name: trimmed, unit_per_product: unitsValue }, `Saved ${trimmed}`)
  }

  const onKey = (e) => {
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'Escape') {
      setName(material.material_name)
      setUnits(String(material.unit_per_product))
    }
  }

  return (
    <div role="row" className={`grid grid-cols-[1fr_7rem] items-start gap-x-4 gap-y-2 border-t border-slate-100 px-5 py-3 sm:grid-cols-[1fr_9rem_9rem] ${material.active ? '' : 'bg-slate-50'}`}>
      <div role="cell" className="col-span-2 sm:col-span-1">
        <input
          aria-label="Material name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={onKey}
          maxLength={100}
          className={`${input} ${material.active ? '' : 'text-slate-500'}`}
        />
      </div>
      <div role="cell">
        <input
          aria-label={`Units per product for ${material.material_name}`}
          inputMode="decimal"
          value={units}
          onChange={(e) => setUnits(e.target.value)}
          onBlur={commit}
          onKeyDown={onKey}
          aria-invalid={unitsInvalid ? true : undefined}
          className={`${input} text-right tabular-nums`}
        />
        {unitsInvalid && <p className="mt-1 text-xs text-red-700">Must be more than 0</p>}
      </div>
      <div role="cell">
        <ActiveToggle
          active={material.active}
          label={`${material.material_name} active`}
          onChange={(active) =>
            onSave(material, { ...material, active }, `${material.material_name} is now ${active ? 'active' : 'inactive'}`)
          }
        />
      </div>
    </div>
  )
}

function AddMaterialForm({ product, existing, onAdded }) {
  const { call } = useAuth()
  const save = useSaver()
  const [name, setName] = useState('')
  const [units, setUnits] = useState('1')
  const [busy, setBusy] = useState(false)

  const unitsValue = parseUnits(units)
  const duplicate = existing.find((m) => m.active && m.material_name.toLowerCase() === name.trim().toLowerCase())
  const canSubmit = name.trim() && unitsValue !== null && !duplicate && !busy

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    const res = await save({
      request: () =>
        call('upsertMaterial', { variant: product.variant, material_name: name.trim(), unit_per_product: unitsValue, active: true }),
      success: (m) => `Added ${m.material_name}`,
    })
    setBusy(false)
    if (res.ok) {
      setName('')
      setUnits('1')
      onAdded(res.data)
    }
  }

  return (
    <form onSubmit={submit} aria-label="Add material" className="grid grid-cols-[1fr_7rem] items-end gap-x-4 gap-y-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:grid-cols-[1fr_9rem_9rem]">
      <div className="col-span-2 sm:col-span-1">
        <label htmlFor="new-material" className={label}>New material</label>
        <input id="new-material" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Body-Cap" maxLength={100} className={input} aria-invalid={duplicate ? true : undefined} />
        {duplicate && <p className="mt-1 text-xs text-red-700">{duplicate.material_name} already exists.</p>}
      </div>
      <div>
        <label htmlFor="new-units" className={label}>Units</label>
        <input id="new-units" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} className={`${input} text-right tabular-nums`} aria-invalid={unitsValue === null ? true : undefined} />
      </div>
      <button type="submit" disabled={!canSubmit} className={btn.primary}>
        {busy ? 'Adding…' : 'Add'}
      </button>
    </form>
  )
}
