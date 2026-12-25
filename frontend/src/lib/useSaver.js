import { useCallback } from 'react'
import { useToast } from '../components/toast-context'

/**
 * Runs a write with optimistic UI:
 *   apply()    → update the screen immediately
 *   request()  → call the backend
 *   rollback() → undo the screen change if the backend refuses (its message is shown as a toast)
 * Resolves to { ok: true, data } or { ok: false, error }, never throws.
 */
export function useSaver() {
  const toast = useToast()
  return useCallback(
    async ({ apply, request, rollback, success }) => {
      apply?.()
      try {
        const data = await request()
        if (success) toast.success(typeof success === 'function' ? success(data) : success)
        return { ok: true, data }
      } catch (error) {
        rollback?.()
        toast.error(error.message || 'Could not save.')
        return { ok: false, error }
      }
    },
    [toast],
  )
}
