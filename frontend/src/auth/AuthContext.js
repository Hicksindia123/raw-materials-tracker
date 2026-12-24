import { createContext, useContext } from 'react'

/**
 * Shape of the value (see AuthProvider):
 *   status:   'verifying' | 'signedOut' | 'signedIn' | 'error'
 *   user:     { email, name, picture, roles[], role } | null   (role null = not in the Users tab)
 *   notice:   message for the sign-in page (e.g. "session expired") | null
 *   error:    message when the backend couldn't be reached | null
 *   gisReady, gisError
 *   call(action, payload) → Promise<data>   (adds the token; signs out on UNAUTHENTICATED)
 *   signOut(), retry()
 */
export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
