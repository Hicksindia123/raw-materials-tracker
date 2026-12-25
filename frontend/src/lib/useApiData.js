import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'

/**
 * Loads one backend action and keeps the result. Re-fetches when `payload` changes.
 *   const { data, error, loading, setData, reload } = useApiData('listUsers', {})
 * `data` is null while a *different* payload is loading, so stale rows never show under a new
 * selection; `reload()` keeps the current rows on screen while refreshing. `setData` is for
 * optimistic edits.
 */
export function useApiData(action, payload = {}, { enabled = true } = {}) {
  const { call } = useAuth()
  const payloadKey = JSON.stringify(payload)
  const dataKey = `${action}|${payloadKey}`
  const [nonce, setNonce] = useState(0)
  const requestKey = `${dataKey}|${nonce}`
  const [result, setResult] = useState({ requestKey: null, dataKey: null, data: null, error: null })

  useEffect(() => {
    if (!enabled) return undefined
    let ignore = false
    Promise.resolve()
      .then(() => call(action, JSON.parse(payloadKey)))
      .then(
      (data) => {
        if (!ignore) setResult({ requestKey, dataKey, data, error: null })
      },
      (error) => {
        if (!ignore) setResult((r) => ({ requestKey, dataKey, data: r.dataKey === dataKey ? r.data : null, error }))
      },
    )
    return () => {
      ignore = true
    }
  }, [call, action, payloadKey, dataKey, requestKey, enabled])

  const setData = useCallback(
    (updater) => setResult((r) => ({ ...r, data: typeof updater === 'function' ? updater(r.data) : updater })),
    [],
  )
  const reload = useCallback(() => setNonce((n) => n + 1), [])

  const current = result.dataKey === dataKey
  return {
    data: current ? result.data : null,
    error: result.requestKey === requestKey ? result.error : null,
    loading: enabled && result.requestKey !== requestKey,
    setData,
    reload,
  }
}
