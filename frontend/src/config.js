// Public configuration, read from .env.local at build time. Neither value is a secret.

export const config = {
  clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim(),
  apiUrl: (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim(),
}

// Personal accounts get script.google.com/macros/s/…/exec;
// Google Workspace accounts get script.google.com/a/macros/<domain>/s/…/exec.
const EXEC_URL = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[^/]+\/exec$/

/** Returns a list of human-readable setup problems; empty when the app can start. */
export function configProblems({ clientId, apiUrl } = config) {
  const problems = []
  if (!clientId) {
    problems.push('VITE_GOOGLE_CLIENT_ID is not set.')
  } else if (!clientId.endsWith('.apps.googleusercontent.com')) {
    problems.push('VITE_GOOGLE_CLIENT_ID does not look like a Google OAuth Client ID (it should end in .apps.googleusercontent.com).')
  }
  if (!apiUrl) {
    problems.push('VITE_APPS_SCRIPT_URL is not set.')
  } else if (!EXEC_URL.test(apiUrl)) {
    problems.push('VITE_APPS_SCRIPT_URL should look like https://script.google.com/macros/s/…/exec')
  }
  return problems
}
