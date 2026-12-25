import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'

const line = (material_id, material_name, replacement, production, on_order = 0, awaiting_handover = 0) => ({
  material_id, material_name, variant: '', unit_per_product: 1, active: true,
  replacement, production, available: replacement + production, on_order, awaiting_handover,
})

/** In-memory backend: hand-over moves awaiting quantities into production, like Code.gs. */
function fakeBackend({ waiting = true } = {}) {
  const variants = [
    {
      variant: '401R', category: 'Digital Thermometer',
      materials: [
        line('M-BODY', 'Body', 100, 180, 20, waiting ? 100 : 0),
        line('M-TIP', 'Tip', 300, 350, 50, waiting ? 150 : 0),
        line('M-CAP', 'Body-Cap', 300, 160),
      ],
    },
    { variant: 'BP1', category: 'BP Monitor', materials: [line('M-CUFF', 'Cuff', 5, 10)] },
  ]
  const failNext = {}
  const call = vi.fn(async (action, p = {}) => {
    if (failNext[action]) {
      const err = failNext[action]
      delete failNext[action]
      throw err
    }
    switch (action) {
      case 'getStockReport':
        return structuredClone({ variants })
      case 'handoverToProduction': {
        const v = variants.find((x) => x.variant === p.variant)
        const handed = v.materials
          .filter((m) => m.awaiting_handover > 0)
          .map((m) => {
            const qty = m.awaiting_handover
            m.production += qty
            m.available += qty
            m.awaiting_handover = 0
            return { material_id: m.material_id, material_name: m.material_name, qty }
          })
        return { variant: p.variant, handed, closed_orders: ['O-1'] }
      }
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { call, variants, failNext }
}

let backend
function renderStock() {
  render(
    <AuthContext.Provider
      value={{
        status: 'signedIn',
        user: { email: 'me@example.com', name: 'Owner', picture: '', roles: ['Admin'], role: 'Admin' },
        notice: null, error: null, errorCode: null, gisReady: false, gisError: null,
        call: backend.call, signOut: vi.fn(), retry: vi.fn(),
      }}
    >
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin/stock']}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
}

const stockRow = (variant, material) =>
  within(screen.getByRole('region', { name: `Stock of ${variant}` })).getByRole('row', { name: new RegExp(`^${material}`) })

beforeEach(() => {
  backend = fakeBackend()
})

describe('Stock & hand-over', () => {
  it('lists what is waiting for hand-over, per variant', async () => {
    renderStock()
    const section = await screen.findByRole('region', { name: 'Waiting for hand-over' })
    expect(within(section).getByText('401R')).toBeInTheDocument()
    expect(within(section).getByText('Body')).toHaveTextContent('Body 100')
    expect(within(section).getByText('Tip')).toHaveTextContent('Tip 150')
    expect(within(section).queryByText('BP1')).not.toBeInTheDocument()
  })

  it('shows stock by material across both departments', async () => {
    renderStock()
    await screen.findByRole('region', { name: 'Stock of 401R' })
    const cells = within(stockRow('401R', 'Tip')).getAllByRole('cell').map((c) => c.textContent)
    expect(cells).toEqual(['300', '350', '650', '50', '150'])
    expect(screen.getByRole('link', { name: 'Stock & hand-over' })).toHaveAttribute('aria-current', 'page')
  })

  it('hands over after confirming, then shows the new production stock', async () => {
    renderStock()
    const section = await screen.findByRole('region', { name: 'Waiting for hand-over' })
    await userEvent.click(within(section).getByRole('button', { name: 'Hand over to production' }))
    const confirm = within(section).getByRole('group', { name: 'Confirm hand-over of 401R' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, hand over' }))

    expect(await screen.findByText('Handed over to production: 100 Body, 150 Tip · 1 order closed')).toBeInTheDocument()
    expect(await within(section).findByText(/Nothing waiting/)).toBeInTheDocument()
    expect(within(stockRow('401R', 'Tip')).getAllByRole('cell')[1]).toHaveTextContent('500')
    expect(backend.call).toHaveBeenCalledWith('handoverToProduction', { variant: '401R' })
  })

  it('cancel does not hand over', async () => {
    renderStock()
    const section = await screen.findByRole('region', { name: 'Waiting for hand-over' })
    await userEvent.click(within(section).getByRole('button', { name: 'Hand over to production' }))
    await userEvent.click(within(section).getByRole('button', { name: 'Cancel' }))
    expect(backend.call).not.toHaveBeenCalledWith('handoverToProduction', expect.anything())
  })

  it('keeps the confirmation open and explains when hand-over fails', async () => {
    renderStock()
    const section = await screen.findByRole('region', { name: 'Waiting for hand-over' })
    await userEvent.click(within(section).getByRole('button', { name: 'Hand over to production' }))
    backend.failNext.handoverToProduction = new ApiError('BUSY', 'The server is busy. Please try again.')
    await userEvent.click(within(section).getByRole('button', { name: 'Yes, hand over' }))
    expect(await screen.findByText('The server is busy. Please try again.')).toBeInTheDocument()
    expect(within(section).getByRole('group', { name: 'Confirm hand-over of 401R' })).toBeInTheDocument()
  })

  it('says when nothing is waiting', async () => {
    backend = fakeBackend({ waiting: false })
    renderStock()
    expect(await screen.findByText(/Nothing waiting/)).toBeInTheDocument()
  })

  it('filters the stock tables by variant', async () => {
    renderStock()
    await userEvent.selectOptions(await screen.findByLabelText('Show variant'), 'BP1')
    expect(screen.getByRole('region', { name: 'Stock of BP1' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Stock of 401R' })).not.toBeInTheDocument()
  })
})
