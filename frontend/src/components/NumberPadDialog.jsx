import { useEffect, useId, useRef, useState } from 'react'
import { formatQty } from '../lib/format'
import { input } from './ui'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫']
const MAX_DIGITS = 8

/**
 * A bottom-sheet number pad for quick quantity entry on phones (big keys, no typing needed).
 * A physical keyboard also works: digits, ".", Backspace, Enter to confirm, Esc to close.
 */
export function NumberPadDialog({ title, subtitle, tone = 'in', max, confirmLabel, onConfirm, onClose, showNote = true, quickFill, maxNoun = 'in stock' }) {
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const panelRef = useRef(null)
  const titleId = useId()

  const qty = value === '' || value === '.' ? 0 : Number(value)
  const overMax = max !== undefined && qty > max
  const valid = qty > 0 && !overMax

  // Focus the panel on open; give focus back to whatever opened it on close.
  useEffect(() => {
    const opener = document.activeElement
    panelRef.current?.focus()
    return () => opener?.focus?.()
  }, [])

  function press(key) {
    setValue((v) => {
      if (key === '⌫') return v.slice(0, -1)
      if (key === '.') return v.includes('.') ? v : (v || '0') + '.'
      if (v.replace('.', '').length >= MAX_DIGITS) return v
      if (v === '0') return key
      const [, decimals] = v.split('.')
      if (decimals !== undefined && decimals.length >= 3) return v
      return v + key
    })
  }

  function confirm() {
    if (valid) onConfirm(Math.round(qty * 1000) / 1000, note.trim())
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault()
      return onClose()
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      return confirm()
    }
    if (e.target.tagName === 'INPUT') return // typing a note
    if (/^[0-9.]$/.test(e.key)) press(e.key)
    else if (e.key === 'Backspace') press('⌫')
  }

  const accent = tone === 'in' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-amber-600 hover:bg-amber-700'

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 grid size-11 place-items-center rounded-full text-2xl text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        <output aria-live="polite" aria-label="Quantity" className={`mt-4 block rounded-2xl bg-slate-50 px-4 py-3 text-right text-4xl font-semibold tabular-nums ${overMax ? 'text-red-700' : 'text-slate-900'}`}>
          {value || '0'}
        </output>
        <p className={`mt-1 h-5 text-right text-sm ${overMax ? 'text-red-700' : 'text-slate-500'}`}>
          {max !== undefined && (overMax ? `Only ${formatQty(max)} ${maxNoun}` : `Max ${formatQty(max)}`)}
        </p>

        <div className="mt-2 grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              aria-label={k === '⌫' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              className="min-h-14 rounded-2xl bg-slate-100 text-2xl font-medium text-slate-900 hover:bg-slate-200 active:bg-slate-300"
            >
              {k}
            </button>
          ))}
        </div>

        {quickFill && (
          <button
            type="button"
            onClick={() => setValue(String(quickFill.value))}
            className="mt-2 min-h-11 w-full rounded-2xl border border-slate-300 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            {quickFill.label}
          </button>
        )}

        {showNote && (
          <input
            aria-label="Note (optional)"
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            className={`${input} mt-3`}
          />
        )}

        <button
          type="button"
          onClick={confirm}
          disabled={!valid}
          className={`mt-3 inline-flex min-h-13 w-full items-center justify-center rounded-full text-lg font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${accent}`}
        >
          {confirmLabel(qty)}
        </button>
      </div>
    </div>
  )
}
