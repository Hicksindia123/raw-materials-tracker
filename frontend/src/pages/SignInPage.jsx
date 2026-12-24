import { useEffect, useRef } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { renderGoogleButton } from '../auth/google'
import { homeFor } from '../auth/roles'
import { Spinner } from '../components/FullPage'
import { btn, card } from '../components/ui'

/** What an admin should check for each kind of sign-in failure. */
const ERROR_HINTS = {
  CONFIG: 'Backend setup problem. In Apps Script → Project Settings → Script properties, check that CLIENT_ID exactly matches the app\'s Client ID. No redeploy is needed after changing it.',
  INTERNAL: 'The backend hit an unexpected error. Details are in Apps Script → Executions.',
  NETWORK: 'Check your internet connection. If it keeps happening, check the Web App deployment is set to "Anyone".',
  BUSY: 'The server is busy. Wait a moment and try again.',
}

export function SignInPage() {
  const { status, user, notice, error, errorCode, gisReady, gisError, retry, signOut } = useAuth()
  const buttonRef = useRef(null)

  useEffect(() => {
    if (gisReady && buttonRef.current) renderGoogleButton(buttonRef.current)
  }, [gisReady, status])

  if (status === 'signedIn') return <Navigate to={homeFor(user)} replace />

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className={`${card} w-full max-w-md p-8 text-center`}>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mx-auto size-12" />
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">Raw Materials Tracker</h1>
        <p className="mt-2 text-slate-600">Sign in with your work Google account.</p>

        {notice && (
          <p role="alert" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {notice}
          </p>
        )}

        {status === 'error' && (
          <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-900">
            <p className="font-semibold">Sign-in failed{errorCode ? ` (${errorCode})` : ''}</p>
            <p className="mt-1">{error}</p>
            {ERROR_HINTS[errorCode] && <p className="mt-2 text-red-800">{ERROR_HINTS[errorCode]}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={retry} className={btn.primary}>Try again</button>
              <button type="button" onClick={signOut} className={btn.secondary}>Use another account</button>
            </div>
          </div>
        )}

        <div className="mt-8 flex min-h-11 flex-col items-center justify-center gap-3">
          {status === 'verifying' ? (
            <Spinner label="Signing you in" />
          ) : gisError ? (
            <p role="alert" className="text-sm text-red-700">{gisError}</p>
          ) : (
            <>
              <div ref={buttonRef} />
              {!gisReady && <Spinner label="Loading Google sign-in" />}
            </>
          )}
        </div>

        <p className="mt-8 text-xs text-slate-500">
          Only people added by an Admin can use this app.
        </p>
      </div>
    </main>
  )
}
