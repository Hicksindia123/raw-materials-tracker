import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './AppRoutes'
import { AuthContext } from './auth/AuthContext'
import { ToastProvider } from './components/ToastProvider'
import { configProblems } from './config'

function renderAt(path, auth) {
  const value = {
    status: 'signedIn',
    user: null,
    notice: null,
    error: null,
    gisReady: false,
    gisError: null,
    call: vi.fn(),
    signOut: vi.fn(),
    retry: vi.fn(),
    ...auth,
  }
  render(
    <AuthContext.Provider value={value}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
  return value
}

const asUser = (roles) => ({
  user: { email: 'x@example.com', name: 'Test User', picture: '', roles, role: roles[0] || null },
})

describe('routing', () => {
  it('sends signed-out users to the sign-in page', () => {
    renderAt('/admin', { status: 'signedOut' })
    expect(screen.getByRole('heading', { name: 'Raw Materials Tracker' })).toBeInTheDocument()
    expect(screen.getByText(/sign in with your work google account/i)).toBeInTheDocument()
  })

  it('shows the session-expired notice on the sign-in page', () => {
    renderAt('/', { status: 'signedOut', notice: 'Your session expired. Please sign in again.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Your session expired')
  })

  it('shows a backend sign-in failure on the sign-in page instead of silently re-showing the button', async () => {
    const auth = renderAt('/sign-in', {
      status: 'error',
      error: 'Backend is not configured: add the CLIENT_ID script property.',
      errorCode: 'CONFIG',
    })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Sign-in failed (CONFIG)')
    expect(alert).toHaveTextContent('CLIENT_ID script property')
    expect(alert).toHaveTextContent(/Script properties/)
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(auth.retry).toHaveBeenCalled()
  })

  it('shows a spinner while the token is being checked', () => {
    renderAt('/production', { status: 'verifying' })
    expect(screen.getByRole('heading', { name: /signing you in/i })).toBeInTheDocument()
  })

  it.each([
    ['Admin', 'Admin'],
    ['Replacement', 'Replacement'],
    ['Production', 'Production'],
    ['Purchase', 'Purchase'],
  ])('lands a %s user on their own home', (role, heading) => {
    renderAt('/', asUser([role]))
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })

  it("redirects a user away from another role's page", () => {
    renderAt('/admin', asUser(['Production']))
    expect(screen.getByRole('heading', { level: 1, name: 'Production' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Admin' })).not.toBeInTheDocument()
  })

  it('lets Admin open any area and shows area links', () => {
    renderAt('/purchase', asUser(['Admin']))
    expect(screen.getByRole('heading', { level: 1, name: 'Purchase' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Replacement' }).length).toBeGreaterThan(0)
  })

  it('shows no area links to a single-role user', () => {
    renderAt('/', asUser(['Purchase']))
    expect(screen.queryByRole('navigation', { name: 'Areas' })).not.toBeInTheDocument()
  })

  it('gives a two-role user both areas', () => {
    renderAt('/production', asUser(['Replacement', 'Production']))
    expect(screen.getByRole('heading', { level: 1, name: 'Production' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Replacement' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('shows "no access" to a signed-in email that is not in the Users tab', () => {
    renderAt('/admin', asUser([]))
    expect(screen.getByRole('heading', { name: /no access/i })).toBeInTheDocument()
    expect(screen.getByText('x@example.com')).toBeInTheDocument()
  })

  it('shows the backend error with a retry button', async () => {
    const auth = renderAt('/', { status: 'error', error: 'Could not reach the server.' })
    expect(screen.getByText('Could not reach the server.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(auth.retry).toHaveBeenCalled()
  })

  it('signs out from the top bar', async () => {
    const auth = renderAt('/', asUser(['Admin']))
    expect(screen.getByText('Test User')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(auth.signOut).toHaveBeenCalled()
  })
})

describe('configProblems', () => {
  it('accepts personal and Workspace /exec URLs', () => {
    const clientId = '123-abc.apps.googleusercontent.com'
    expect(configProblems({ clientId, apiUrl: 'https://script.google.com/macros/s/AKfy/exec' })).toEqual([])
    expect(configProblems({ clientId, apiUrl: 'https://script.google.com/a/macros/example.com/s/AKfy/exec' })).toEqual([])
  })

  it('flags missing or malformed values', () => {
    expect(configProblems({ clientId: '', apiUrl: '' })).toHaveLength(2)
    expect(configProblems({ clientId: 'not-a-client-id', apiUrl: 'https://example.com/exec' })).toHaveLength(2)
  })
})
