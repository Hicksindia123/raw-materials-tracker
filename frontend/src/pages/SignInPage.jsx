import { useEffect, useRef } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { renderGoogleButton } from '../auth/google'
import { homeFor } from '../auth/roles'
import { Spinner } from '../components/FullPage'
import { card } from '../components/ui'

export function SignInPage() {
  const { status, user, notice, gisReady, gisError } = useAuth()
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
