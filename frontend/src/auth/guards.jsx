import { Navigate, Outlet, useLocation } from 'react-router'
import { FullPageMessage, Spinner } from '../components/FullPage'
import { btn } from '../components/ui'
import { useAuth } from './AuthContext'
import { canAccess, homeFor } from './roles'

/**
 * Lets signed-in users through. While the token is being checked it shows a spinner;
 * signed-out users go to /sign-in; users not listed in the Users tab go to /no-access
 * (unless `allowNoRole`, used by the no-access page itself).
 */
export function RequireAuth({ allowNoRole = false }) {
  const { status, user, error, retry, signOut } = useAuth()
  const location = useLocation()

  if (status === 'verifying') {
    return (
      <FullPageMessage title="Signing you in…">
        <Spinner />
      </FullPageMessage>
    )
  }
  if (status === 'error') {
    return (
      <FullPageMessage title="Can't reach the server" tone="error">
        <p>{error}</p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={retry} className={btn.primary}>
            Try again
          </button>
          <button type="button" onClick={signOut} className={btn.secondary}>
            Sign out
          </button>
        </div>
      </FullPageMessage>
    )
  }
  if (status !== 'signedIn') {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  }
  if (!user.role && !allowNoRole) return <Navigate to="/no-access" replace />
  return <Outlet />
}

/** Shows children only if the user's roles include `role` (Admin sees everything). */
export function RequireRole({ role, children }) {
  const { user } = useAuth()
  if (!canAccess(user, role)) return <Navigate to={homeFor(user)} replace />
  return children
}

/** "/" sends each user to their own home. */
export function RoleRedirect() {
  const { user } = useAuth()
  return <Navigate to={homeFor(user)} replace />
}
