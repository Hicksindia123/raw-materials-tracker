import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { config } from '../config'
import { api, ApiError } from '../lib/api'
import { AuthContext } from './AuthContext'
import { disableGoogleAutoSelect, initGoogleIdentity, loadGoogleIdentity, promptGoogle } from './google'
import { clearSession, decodeJwt, loadSession, saveSession, tokenExpiresAt } from './session'

// Ask Google for a fresh token this long before the current one (≈1 h) expires.
const REFRESH_LEAD_MS = 5 * 60_000

const SIGNED_OUT = { status: 'signedOut', token: null, user: null, error: null, notice: null }

function initialState() {
  const token = loadSession()
  return token ? { ...SIGNED_OUT, status: 'verifying', token } : SIGNED_OUT
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(initialState)
  const [gisReady, setGisReady] = useState(false)
  const [gisError, setGisError] = useState(null)

  // Refs let stable callbacks see the latest values without re-creating them.
  const tokenRef = useRef(state.token)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  const endSession = useCallback((notice) => {
    clearSession()
    tokenRef.current = null
    setState({ ...SIGNED_OUT, notice })
  }, [])

  /**
   * Asks the backend who this token belongs to.
   * `silent` keeps the current screen while refreshing; `pending` = show the "Signing you in" state first.
   */
  const verify = useCallback(
    async (token, { silent = false, pending = !silent } = {}) => {
      if (pending) setState((s) => ({ ...s, status: 'verifying', token, error: null }))
      try {
        // Yield first so callers inside effects never trigger a synchronous re-render.
        await Promise.resolve()
        const me = await api('whoami', {}, token)
        const claims = decodeJwt(token) || {}
        const user = { ...me, name: me.name || claims.name || me.email, picture: claims.picture || '' }
        saveSession(token)
        tokenRef.current = token
        setState({ status: 'signedIn', token, user, error: null, notice: null })
      } catch (err) {
        console.error('[auth] whoami failed:', err?.code, err?.message)
        if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') {
          endSession(err.message)
        } else if (!silent) {
          setState((s) => ({
            ...s,
            status: 'error',
            error: err.message || 'Something went wrong.',
            errorCode: err.code || 'INTERNAL',
          }))
        }
        // A failed silent refresh keeps the old token; the next call will surface any problem.
      }
    },
    [endSession],
  )

  // Load Google Identity Services and route every credential it issues through verify().
  useEffect(() => {
    let cancelled = false
    loadGoogleIdentity()
      .then((google) => {
        if (cancelled) return
        initGoogleIdentity(google, config.clientId, (credential) => {
          verify(credential, { silent: stateRef.current.status === 'signedIn' })
        })
        setGisReady(true)
      })
      .catch((err) => {
        if (!cancelled) setGisError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [verify])

  // A token restored from sessionStorage still has to be confirmed by the backend.
  // initialState() already set status 'verifying', so no pending update is needed here.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    const { status, token } = stateRef.current
    if (status === 'verifying' && token) verify(token, { pending: false })
  }, [verify])

  // Silent refresh shortly before the ID token expires.
  useEffect(() => {
    if (state.status !== 'signedIn' || !gisReady) return undefined
    const wait = Math.max(tokenExpiresAt(state.token) - Date.now() - REFRESH_LEAD_MS, 10_000)
    const timer = setTimeout(promptGoogle, wait)
    return () => clearTimeout(timer)
  }, [state.status, state.token, gisReady])

  const signOut = useCallback(() => {
    disableGoogleAutoSelect()
    endSession(null)
  }, [endSession])

  const retry = useCallback(() => {
    const { token } = stateRef.current
    if (token) verify(token)
    else endSession(null)
  }, [verify, endSession])

  /** Calls a backend action as the signed-in user. */
  const call = useCallback(
    async (action, payload = {}) => {
      try {
        return await api(action, payload, tokenRef.current)
      } catch (err) {
        if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') {
          endSession('Your session expired. Please sign in again.')
        }
        throw err
      }
    },
    [endSession],
  )

  const value = useMemo(
    () => ({
      status: state.status,
      user: state.user,
      notice: state.notice,
      error: state.error,
      errorCode: state.errorCode ?? null,
      gisReady,
      gisError,
      call,
      signOut,
      retry,
    }),
    [state, gisReady, gisError, call, signOut, retry],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
