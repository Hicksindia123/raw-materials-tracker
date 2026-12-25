import { card, input, label } from './ui'

const byText = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

/** Category dropdown (only if there's more than one) plus big variant buttons. */
export function VariantPicker({ products, value, onChange }) {
  const sorted = [...products].sort((a, b) => byText(a.category, b.category) || byText(a.variant, b.variant))
  const categories = [...new Set(sorted.map((p) => p.category))]
  const current = sorted.find((p) => p.variant === value)
  const category = current?.category ?? categories[0]
  const variants = sorted.filter((p) => p.category === category)

  return (
    <section className={`${card} mb-6 flex flex-wrap items-end gap-4 p-4`}>
      {categories.length > 1 && (
        <div className="w-full sm:w-64">
          <label htmlFor="category-picker" className={label}>Category</label>
          <select
            id="category-picker"
            value={category}
            onChange={(e) => onChange(sorted.find((p) => p.category === e.target.value).variant)}
            className={input}
          >
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p id="variant-picker-label" className={label}>
          {categories.length > 1 ? 'Variant' : `${category} · variant`}
        </p>
        <div role="radiogroup" aria-labelledby="variant-picker-label" className="flex flex-wrap gap-2">
          {variants.map((p) => {
            const selected = p.variant === value
            return (
              <button
                key={p.product_id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange(p.variant)}
                className={`min-h-11 min-w-16 rounded-full border px-4 font-semibold ${
                  selected ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                }`}
              >
                {p.variant}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
