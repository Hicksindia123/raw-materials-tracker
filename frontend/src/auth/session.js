// The Google ID token is kept in sessionStorage so a page refresh doesn't force a new sign-in.
// It is cleared when the tab closes and expires after ~1 hour. The backend verifies it on every call.

const KEY = 'rmt.idToken'
const MIN_REMAINING_MS = 60_000

/**
 * Reads the token's claims for display and expiry timing only. This is NOT verification:
 * the backend checks the signature, audience and expiry with Google on every request.
 */
export function decodeJwt(token) {
  try {
    const part = token.split('.')[1]
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

export function tokenExpiresAt(token) {
  const exp = decodeJwt(token)?.exp
  return typeof exp === 'number' ? exp * 1000 : 0
}

export function loadSession() {
  try {
    const token = sessionStorage.getItem(KEY)
    if (!token) return null
    if (tokenExpiresAt(token) - Date.now() < MIN_REMAINING_MS) {
      sessionStorage.removeItem(KEY)
      return null
    }
    return token
  } catch {
    return null
  }
}

export function saveSession(token) {
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    // Storage unavailable (private mode): the user simply signs in again after a refresh.
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
