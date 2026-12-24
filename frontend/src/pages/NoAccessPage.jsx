import { Navigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { homeFor } from '../auth/roles'
import { FullPageMessage } from '../components/FullPage'
import { btn } from '../components/ui'

export function NoAccessPage() {
  const { user, signOut } = useAuth()
  if (user?.role) return <Navigate to={homeFor(user)} replace />

  return (
    <FullPageMessage title="No access yet">
      <p>
        You're signed in as <strong className="text-slate-900">{user?.email}</strong>, but this account hasn't been
        added to the app.
      </p>
      <p className="mt-3">Ask an Admin to add your email with a role, then sign in again.</p>
      <div className="mt-6 flex justify-center">
        <button type="button" onClick={signOut} className={btn.secondary}>
          Sign out and use another account
        </button>
      </div>
    </FullPageMessage>
  )
}
