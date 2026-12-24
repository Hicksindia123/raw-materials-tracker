import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { useAuth } from './AuthContext'
import { AuthProvider } from './AuthProvider'

// --- mocks: the backend and Google Identity Services ---
const apiMock = vi.fn()
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal()),
  api: (...args) => apiMock(...args),
}))

let issueCredential = null
const disableAutoSelect = vi.fn()
vi.mock('./google', () => ({
  loadGoogleIdentity: () => Promise.resolve({}),
  initGoogleIdentity: (_g, _id, onCredential) => {
    issueCredential = onCredential
  },
  promptGoogle: vi.fn(),
  disableGoogleAutoSelect: () => disableAutoSelect(),
}))

/** A structurally valid (unsigned) JWT, which is all the client decodes. */
function fakeToken({ email = 'a@example.com', name = 'Asha', expInSec = 3600 } = {}) {
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${b64({ alg: 'RS256' })}.${b64({ email, name, exp: Math.floor(Date.now() / 1000) + expInSec })}.sig`
}

function Probe() {
  const auth = useAuth()
  return (
    <div>
      <p data-testid="status">{auth.status}</p>
      <p data-testid="role">{auth.user?.role ?? 'none'}</p>
      <p data-testid="name">{auth.user?.name ?? ''}</p>
      <p data-testid="notice">{auth.notice ?? ''}</p>
      <button onClick={() => auth.call('listOrders').catch(() => {})}>call</button>
      <button onClick={auth.signOut}>sign out</button>
    </div>
  )
}

const renderProvider = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )

beforeEach(() => {
  apiMock.mockReset()
  disableAutoSelect.mockReset()
  issueCredential = null
})

describe('AuthProvider', () => {
  it('starts signed out when there is no stored session', () => {
    renderProvider()
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')
  })

  it('signs in when Google issues a credential and the backend knows the email', async () => {
    apiMock.mockResolvedValue({ email: 'a@example.com', name: '', roles: ['Purchase'], role: 'Purchase' })
    renderProvider()
    await waitFor(() => expect(issueCredential).toBeTypeOf('function'))

    const token = fakeToken()
    await act(async () => issueCredential(token))

    expect(apiMock).toHaveBeenCalledWith('whoami', {}, token)
    expect(screen.getByTestId('status')).toHaveTextContent('signedIn')
    expect(screen.getByTestId('role')).toHaveTextContent('Purchase')
    expect(screen.getByTestId('name')).toHaveTextContent('Asha') // falls back to the Google name
    expect(sessionStorage.getItem('rmt.idToken')).toBe(token)
  })

  it('restores a stored session after a page refresh', async () => {
    const token = fakeToken()
    sessionStorage.setItem('rmt.idToken', token)
    apiMock.mockResolvedValue({ email: 'a@example.com', name: 'Asha', roles: ['Admin'], role: 'Admin' })

    renderProvider()
    expect(screen.getByTestId('status')).toHaveTextContent('verifying')
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedIn'))
    expect(apiMock).toHaveBeenCalledTimes(1)
  })

  it('ignores a stored token that is about to expire', () => {
    sessionStorage.setItem('rmt.idToken', fakeToken({ expInSec: 30 }))
    renderProvider()
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')
    expect(apiMock).not.toHaveBeenCalled()
  })

  it('shows an error state (not signed out) when the backend is unreachable', async () => {
    sessionStorage.setItem('rmt.idToken', fakeToken())
    apiMock.mockRejectedValue(new ApiError('NETWORK', 'Could not reach the server.'))
    renderProvider()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
  })

  it('signs out with a notice when a call comes back UNAUTHENTICATED', async () => {
    sessionStorage.setItem('rmt.idToken', fakeToken())
    apiMock.mockResolvedValueOnce({ email: 'a@example.com', name: 'Asha', roles: ['Purchase'], role: 'Purchase' })
    renderProvider()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedIn'))

    apiMock.mockRejectedValueOnce(new ApiError('UNAUTHENTICATED', 'expired'))
    await userEvent.click(screen.getByRole('button', { name: 'call' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedOut'))
    expect(screen.getByTestId('notice')).toHaveTextContent(/session expired/i)
    expect(sessionStorage.getItem('rmt.idToken')).toBeNull()
  })

  it('sign out clears the session and stops Google auto-select', async () => {
    sessionStorage.setItem('rmt.idToken', fakeToken())
    apiMock.mockResolvedValue({ email: 'a@example.com', name: 'Asha', roles: ['Admin'], role: 'Admin' })
    renderProvider()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedIn'))

    await userEvent.click(screen.getByRole('button', { name: 'sign out' }))
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')
    expect(disableAutoSelect).toHaveBeenCalled()
    expect(sessionStorage.getItem('rmt.idToken')).toBeNull()
  })
})
