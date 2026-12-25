import { useEffect, useId, useRef } from 'react'

/**
 * Modal dialog: bottom sheet on phones, centred card on larger screens.
 * Focuses itself on open (or `initialFocusRef`), returns focus on close, Esc closes.
 */
export function Dialog({ title, subtitle, onClose, initialFocusRef, children, footer }) {
  const panelRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement
    ;(initialFocusRef?.current ?? panelRef.current)?.focus()
    return () => opener?.focus?.()
  }, [initialFocusRef])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-2xl text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-slate-200 p-4">{footer}</div>}
      </div>
    </div>
  )
}
