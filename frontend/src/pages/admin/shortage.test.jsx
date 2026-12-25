import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'

/**
 * In-memory backend with the Build Plan's 401R worked example and the same formula as Code.gs:
 * order = max(0, target × units − (replacement + production) − on_order).
 */
function fakeBackend({ target = 400 } = {}) {
  const products = [
    { product_id: 'P-1', category: 'Digital Thermometer', variant: '401R', active: true },
    { product_id: 'P-2', category: 'Digital Thermometer', variant: '402R', active: true },
  ]
  const materials = [
    { material_id: 'M-PCBS', variant: '401R', material_name: 'PCB with Sensor', unit_per_product: 1, repl: 150, prod: 200 },
    { material_id: 'M-PCB', variant: '401R', material_name: 'PCB without Sensor', unit_per_product: 1, repl: 220, prod: 210 },
    { material_id: 'M-BODY', variant: '401R', material_name: 'Body', unit_per_product: 1, repl: 100, prod: 180 },
    { material_id: 'M-CAP', variant: '401R', material_name: 'Body-Cap', unit_per_product: 1, repl: 300, prod: 160 },
    { material_id: 'M-TIP', variant: '401R', material_name: 'Tip', unit_per_product: 2, repl: 300, prod: 350 },
  ]
  const targets = target === null ? {} : { '401R': target }
  const orders = []
  const failNext = {}

  const compute = (variant) => {
    const t = targets[variant] ?? null
    const rows = materials
      .filter((m) => m.variant === variant)
      .map((m) => {
        const required = (t ?? 0) * m.unit_per_product
        const available = m.repl + m.prod
        const on_order = orders.filter((o) => o.material_id === m.material_id).reduce((s, o) => s + o.order_qty, 0)
        return {
          material_id: m.material_id, material_name: m.material_name, unit_per_product: m.unit_per_product,
          required, replacement: m.repl, production: m.prod, available, on_order,
          order_qty: Math.max(0, required - available - on_order),
        }
      })
    return { variant, target_units: t, rows, shortage_count: rows.filter((r) => r.order_qty > 0).length }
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
      case 'computeShortage':
        return compute(p.variant)
      case 'setTarget':
        targets[p.variant] = p.units
        return { variant: p.variant, target_units: p.units, active: true }
      case 'generateOrders': {
        const created = compute(p.variant).rows.filter((r) => r.order_qty > 0)
          .map((r) => ({ order_id: `O-${r.material_id}`, material_id: r.material_id, order_qty: r.order_qty, status: 'New' }))
        orders.push(...created)
        return { variant: p.variant, created }
      }
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { call, orders, targets, failNext }
}

let backend
function renderAdmin() {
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
        <MemoryRouter initialEntries={['/admin']}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
}

const tableRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
const orderCell = (name) => within(screen.getByRole('row', { name: new RegExp(`^${name}`) })).getAllByRole('cell').at(-1)

beforeEach(() => {
  backend = fakeBackend()
  localStorage.clear()
})

describe('Shortage dashboard', () => {
  it('is the Admin landing tab and shows only the short materials from the worked example', async () => {
    renderAdmin()
    expect(screen.getByRole('link', { name: 'Shortage' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('heading', { name: '3 materials short' })).toBeInTheDocument()
    expect(tableRows()).toHaveLength(3)
    expect(orderCell('PCB with Sensor')).toHaveTextContent('Short50')
    expect(orderCell('Body')).toHaveTextContent('Short120')
    expect(orderCell('Tip')).toHaveTextContent('Short150')
    expect(screen.getByRole('row', { name: /^Tip/ })).toHaveTextContent('800') // 400 × 2 required
    expect(screen.getByLabelText('Production target')).toHaveValue('400')
  })

  it('shows all materials on request', async () => {
    renderAdmin()
    await screen.findByRole('heading', { name: '3 materials short' })
    await userEvent.click(screen.getByLabelText('Show all materials'))
    expect(tableRows()).toHaveLength(5)
    expect(orderCell('PCB without Sensor')).toHaveTextContent('0')
  })

  it('updates the target and recalculates', async () => {
    renderAdmin()
    const target = await screen.findByLabelText('Production target')
    await userEvent.clear(target)
    await userEvent.type(target, '500')
    await userEvent.click(screen.getByRole('button', { name: 'Update target' }))
    expect(await screen.findByText('Target for 401R set to 500 units')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '5 materials short' })).toBeInTheDocument()
    expect(orderCell('Tip')).toHaveTextContent('350') // 1000 − 650
    expect(backend.call).toHaveBeenCalledWith('setTarget', { variant: '401R', units: 500 })
  })

  it('refuses a non-whole-number target', async () => {
    renderAdmin()
    const target = await screen.findByLabelText('Production target')
    await userEvent.clear(target)
    await userEvent.type(target, '12.5')
    expect(screen.getByText('Enter a whole number (0 or more).')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update target' })).toBeDisabled()
  })

  it('sends the shortage to Purchase after confirming, then shows fully stocked', async () => {
    renderAdmin()
    await userEvent.click(await screen.findByRole('button', { name: 'Send to purchase' }))
    const confirm = screen.getByRole('group', { name: 'Confirm send to purchase' })
    expect(within(confirm).getByText('Send 3 orders to Purchase?')).toBeInTheDocument()
    expect(within(confirm).getByText('Tip:')).toHaveTextContent('Tip: 150')

    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, send to Purchase' }))
    expect(await screen.findByText('Sent 3 orders to Purchase')).toBeInTheDocument()
    expect(backend.orders).toHaveLength(3)
    expect(await screen.findByText(/Nothing short right now/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send to purchase' })).not.toBeInTheDocument()
  })

  it('cancel does not send anything', async () => {
    renderAdmin()
    await userEvent.click(await screen.findByRole('button', { name: 'Send to purchase' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(backend.call).not.toHaveBeenCalledWith('generateOrders', expect.anything())
  })

  it('asks for a target when none is set', async () => {
    backend = fakeBackend({ target: null })
    renderAdmin()
    expect(await screen.findByText('Set a target to see what to order')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Production target'), '400')
    await userEvent.click(screen.getByRole('button', { name: 'Set target' }))
    expect(await screen.findByRole('heading', { name: '3 materials short' })).toBeInTheDocument()
  })

  it('shows the backend error when sending fails', async () => {
    renderAdmin()
    await userEvent.click(await screen.findByRole('button', { name: 'Send to purchase' }))
    backend.failNext.generateOrders = new ApiError('BUSY', 'The server is busy. Please try again.')
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send to Purchase' }))
    expect(await screen.findByText('The server is busy. Please try again.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Confirm send to purchase' })).toBeInTheDocument()
  })

  it('shows an empty state for a variant without materials', async () => {
    renderAdmin()
    await userEvent.click(await screen.findByRole('radio', { name: '402R' }))
    expect(await screen.findByText('No materials set up for 402R yet')).toBeInTheDocument()
  })
})
