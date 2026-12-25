import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'
import { formatWhen, todayIso } from '../../lib/format'

const TODAY = todayIso()

/** In-memory backend: latest snapshot per material wins; first count is the opening. */
function fakeBackend({ counted = true } = {}) {
  const products = [
    { product_id: 'P-1', category: 'Digital Thermometer', variant: '401R', active: true },
    { product_id: 'P-2', category: 'Digital Thermometer', variant: '402R', active: true },
  ]
  const materials = [
    { material_id: 'M-BODY', variant: '401R', material_name: 'Body', unit_per_product: 1, active: true },
    { material_id: 'M-TIP', variant: '401R', material_name: 'Tip', unit_per_product: 2, active: true },
    { material_id: 'M-CAP', variant: '402R', material_name: 'Cap', unit_per_product: 1, active: true },
  ]
  const counts = counted
    ? [
        { variant: '401R', material_id: 'M-BODY', on_hand_qty: 180, timestamp: '2026-12-24T18:05:00+05:30', is_opening: true },
        { variant: '401R', material_id: 'M-TIP', on_hand_qty: 350, timestamp: '2026-12-24T18:05:00+05:30', is_opening: true },
      ]
    : []
  const failNext = {}
  const stockOf = (variant) => {
    let last = ''
    const rows = materials
      .filter((m) => m.variant === variant)
      .map((m) => {
        const c = counts.filter((x) => x.variant === variant && x.material_id === m.material_id).at(-1)
        if (c && c.timestamp > last) last = c.timestamp
        return { ...m, on_hand_qty: c ? c.on_hand_qty : null, counted_at: c ? c.timestamp : '' }
      })
    return { variant, materials: rows, last_submitted_at: last }
  }
  const call = vi.fn(async (action, p = {}) => {
    if (failNext[action]) {
      const err = failNext[action]
      delete failNext[action]
      throw err
    }
    switch (action) {
      case 'listProducts':
        return products
      case 'getProductionStock':
        return stockOf(p.variant)
      case 'submitProductionCount':
        p.counts.forEach((c) =>
          counts.push({
            variant: p.variant,
            material_id: c.material_id,
            on_hand_qty: c.on_hand_qty,
            timestamp: `${TODAY}T18:30:00+05:30`,
            is_opening: !counts.some((x) => x.variant === p.variant && x.material_id === c.material_id),
          }),
        )
        return stockOf(p.variant)
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { call, counts, failNext }
}

let backend
function renderProduction() {
  render(
    <AuthContext.Provider
      value={{
        status: 'signedIn',
        user: { email: 'prod@example.com', name: 'Pooja', picture: '', roles: ['Production'], role: 'Production' },
        notice: null, error: null, errorCode: null, gisReady: false, gisError: null,
        call: backend.call, signOut: vi.fn(), retry: vi.fn(),
      }}
    >
      <ToastProvider>
        <MemoryRouter initialEntries={['/production']}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
}

beforeEach(() => {
  backend = fakeBackend()
  localStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

describe('formatWhen', () => {
  it('shows today as "today at HH:mm" and other days as "D Mon, HH:mm"', () => {
    expect(formatWhen('2026-12-25T18:05:00+05:30', '2026-12-25')).toBe('today at 18:05')
    expect(formatWhen('2026-12-24T09:30:00+05:30', '2026-12-25')).toBe('24 Dec, 09:30')
    expect(formatWhen('2025-03-01T07:00:00+05:30', '2026-12-25')).toBe('1 Mar 2025, 07:00')
    expect(formatWhen('', '2026-12-25')).toBe('')
  })
})

describe('Production home', () => {
  it('pre-fills each material with its last count', async () => {
    renderProduction()
    expect(await screen.findByLabelText('Body')).toHaveValue('180')
    expect(screen.getByLabelText('Tip')).toHaveValue('350')
    expect(screen.getByText('Last: 180 · 24 Dec, 18:05')).toBeInTheDocument()
    expect(screen.getByText(/Not submitted today yet/)).toBeInTheDocument()
  })

  it('submits all counts and shows the green "submitted" status', async () => {
    renderProduction()
    const body = await screen.findByLabelText('Body')
    await userEvent.clear(body)
    await userEvent.type(body, '175')
    expect(screen.getByText('−5 since last count')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: "Submit today's count" }))
    expect(await screen.findByText("Today's count saved for 401R")).toBeInTheDocument()
    expect(backend.call).toHaveBeenCalledWith('submitProductionCount', {
      variant: '401R',
      counts: [
        { material_id: 'M-BODY', on_hand_qty: 175 },
        { material_id: 'M-TIP', on_hand_qty: 350 },
      ],
    })
    expect(screen.getByText(/Submitted today at 18:30/)).toBeInTheDocument()
    expect(screen.getByLabelText('Body')).toHaveValue('175')
    expect(screen.queryByText('−5 since last count')).not.toBeInTheDocument()
  })

  it('blocks blank or invalid counts and focuses the first one', async () => {
    renderProduction()
    const body = await screen.findByLabelText('Body')
    await userEvent.clear(body)
    await userEvent.clear(screen.getByLabelText('Tip'))
    await userEvent.type(screen.getByLabelText('Tip'), '-3')
    await userEvent.click(screen.getByRole('button', { name: "Submit today's count" }))

    expect(screen.getByRole('alert')).toHaveTextContent('2 materials still need a count.')
    expect(screen.getAllByText('Enter the count on hand (0 or more)')).toHaveLength(2)
    expect(body).toHaveFocus()
    expect(backend.call).not.toHaveBeenCalledWith('submitProductionCount', expect.anything())
  })

  it('accepts zero', async () => {
    renderProduction()
    const tip = await screen.findByLabelText('Tip')
    await userEvent.clear(tip)
    await userEvent.type(tip, '0')
    await userEvent.click(screen.getByRole('button', { name: "Submit today's count" }))
    expect(await screen.findByText("Today's count saved for 401R")).toBeInTheDocument()
  })

  it('Enter moves to the next field, and submits from the last one', async () => {
    renderProduction()
    const body = await screen.findByLabelText('Body')
    await userEvent.click(body)
    await userEvent.keyboard('{Enter}')
    expect(screen.getByLabelText('Tip')).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText("Today's count saved for 401R")).toBeInTheDocument()
  })

  it('keeps typed values when saving fails', async () => {
    renderProduction()
    const body = await screen.findByLabelText('Body')
    await userEvent.clear(body)
    await userEvent.type(body, '99')
    backend.failNext.submitProductionCount = new ApiError('NETWORK', 'Could not reach the server.')
    await userEvent.click(screen.getByRole('button', { name: "Submit today's count" }))
    expect(await screen.findByText('Could not reach the server.')).toBeInTheDocument()
    expect(body).toHaveValue('99')
  })

  it('treats the very first submission as the opening stock', async () => {
    backend = fakeBackend({ counted: false })
    renderProduction()
    expect(await screen.findByText(/First count for this variant/)).toBeInTheDocument()
    expect(screen.getAllByText('Not counted yet: this will be its opening stock')).toHaveLength(2)
    await userEvent.type(screen.getByLabelText('Body'), '200')
    await userEvent.type(screen.getByLabelText('Tip'), '400')
    await userEvent.click(screen.getByRole('button', { name: 'Submit opening count' }))
    expect(await screen.findByText('Opening stock saved for 401R')).toBeInTheDocument()
    expect(backend.counts.every((c) => c.is_opening)).toBe(true)
  })

  it('asks before switching variant with unsaved counts', async () => {
    renderProduction()
    const body = await screen.findByLabelText('Body')
    await userEvent.clear(body)
    await userEvent.type(body, '1')

    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    await userEvent.click(screen.getByRole('radio', { name: '402R' }))
    expect(confirm).toHaveBeenCalled()
    expect(screen.getByLabelText('Body')).toHaveValue('1')

    confirm.mockReturnValueOnce(true)
    await userEvent.click(screen.getByRole('radio', { name: '402R' }))
    expect(await screen.findByLabelText('Cap')).toBeInTheDocument()
  })

  it('switches variant without asking when nothing changed', async () => {
    renderProduction()
    await screen.findByLabelText('Body')
    const confirm = vi.spyOn(window, 'confirm')
    await userEvent.click(screen.getByRole('radio', { name: '402R' }))
    await waitFor(() => expect(screen.getByLabelText('Cap')).toBeInTheDocument())
    expect(confirm).not.toHaveBeenCalled()
    expect(within(screen.getByRole('form')).getByText(/First count/)).toBeInTheDocument()
  })
})
