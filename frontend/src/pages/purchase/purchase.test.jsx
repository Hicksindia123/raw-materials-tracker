import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'
import { ALL_STATUSES, MANUAL_STATUSES, STATUS } from './pipeline'

const ME = 'nitin@example.com'
const order = (id, material_name, status, extra = {}) => ({
  order_id: id, created_at: '2026-12-24T10:00:00+05:30', material_id: `M-${id}`, order_qty: 100, status,
  supplier: '', pi_no: '', pi_url: '', dispatch_date: '', expected_shipment: '', note: '',
  updated_by: 'me@example.com', updated_at: '2026-12-24T10:00:00+05:30',
  material_name, variant: '401R', received_qty: 0, handed_qty: 0, outstanding_qty: 100, ...extra,
})

/** In-memory backend enforcing the same pipeline rules as Code.gs. */
function fakeBackend() {
  const orders = [
    order('O-1', 'Tip', STATUS.NEW, { order_qty: 150 }),
    order('O-2', 'Body', STATUS.PLACED, { supplier: 'Acme' }),
    order('O-3', 'PCB with Sensor', STATUS.UNABLE, { note: 'out of stock' }),
    order('O-4', 'Cuff', STATUS.RECEIVED, { variant: 'BP1', received_qty: 60, outstanding_qty: 40 }),
    order('O-5', 'Body-Cap', STATUS.EXPECTED, { order_qty: 80, outstanding_qty: 80, supplier: 'Acme' }),
  ]
  const failNext = {}
  const call = vi.fn(async (action, p = {}) => {
    if (failNext[action]) {
      const err = failNext[action]
      delete failNext[action]
      throw err
    }
    switch (action) {
      case 'listOrders':
        return { statuses: ALL_STATUSES, manual_statuses: MANUAL_STATUSES, orders: orders.map((o) => ({ ...o })) }
      case 'updateOrderStatus': {
        const o = orders.find((x) => x.order_id === p.order_id)
        if (p.fields.status && !MANUAL_STATUSES.includes(p.fields.status)) throw new ApiError('BAD_REQUEST', 'set automatically')
        if (p.fields.status && o.status === STATUS.RECEIVED) throw new ApiError('CONFLICT', 'cannot move back')
        if (p.fields.pi_url && !/^https:\/\//.test(p.fields.pi_url)) throw new ApiError('BAD_REQUEST', 'pi_url must be https')
        Object.assign(o, p.fields, { updated_by: ME, updated_at: '2026-12-25T12:00:00+05:30' })
        return { ...o }
      }
      case 'receiveGoods': {
        const o = orders.find((x) => x.order_id === p.order_id)
        if (p.qty > o.outstanding_qty) throw new ApiError('CONFLICT', `Only ${o.outstanding_qty} is still outstanding on this order.`)
        Object.assign(o, { status: STATUS.RECEIVED, received_qty: o.received_qty + p.qty, outstanding_qty: o.outstanding_qty - p.qty })
        return { ...o }
      }
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { call, orders, failNext }
}

let backend
function renderBoard() {
  render(
    <AuthContext.Provider
      value={{
        status: 'signedIn',
        user: { email: ME, name: 'Nitin', picture: '', roles: ['Purchase'], role: 'Purchase' },
        notice: null, error: null, errorCode: null, gisReady: false, gisError: null,
        call: backend.call, signOut: vi.fn(), retry: vi.fn(),
      }}
    >
      <ToastProvider>
        <MemoryRouter initialEntries={['/purchase']}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
}

const column = (status) => screen.getByRole('listitem', { name: new RegExp(`^${status}: \\d+$`) })

beforeEach(() => {
  backend = fakeBackend()
})

describe('Purchase board', () => {
  it('shows a column per status with each order in its column', async () => {
    renderBoard()
    expect(await screen.findByRole('list', { name: 'Order board' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent.replace(/\d+$/, ''))).toEqual(ALL_STATUSES)
    expect(within(column(STATUS.NEW)).getByText('Tip')).toBeInTheDocument()
    expect(within(column(STATUS.PLACED)).getByText('Acme')).toBeInTheDocument()
    expect(screen.getByText('5 open orders')).toBeInTheDocument()
  })

  it('advances a card one step through the details dialog, focusing the relevant field', async () => {
    renderBoard()
    await userEvent.click(await within(await screen.findByRole('listitem', { name: /^Tip, / })).findByRole('button', { name: 'Mark order placed' }))
    const dialog = screen.getByRole('dialog', { name: 'Tip · 150' })
    expect(within(dialog).getByLabelText('Status')).toHaveValue(STATUS.PLACED)
    expect(within(dialog).getByLabelText('Supplier')).toHaveFocus()

    await userEvent.type(within(dialog).getByLabelText('Supplier'), 'Shenzhen Parts')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Saved Tip')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(column(STATUS.PLACED)).getByText('Shenzhen Parts')).toBeInTheDocument()
    expect(backend.call).toHaveBeenCalledWith('updateOrderStatus', {
      order_id: 'O-1',
      fields: { status: STATUS.PLACED, supplier: 'Shenzhen Parts' }, // only what changed
    })
  })

  it('records the PI number and link', async () => {
    renderBoard()
    await userEvent.click(await within(await screen.findByRole('listitem', { name: /^Body, / })).findByRole('button', { name: 'PI received' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('PI number')).toHaveFocus()
    await userEvent.type(within(dialog).getByLabelText('PI number'), 'PI-77')
    await userEvent.type(within(dialog).getByLabelText('PI file link'), 'drive.google.com/x')
    expect(within(dialog).getByText('Must be an https:// link.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()

    await userEvent.clear(within(dialog).getByLabelText('PI file link'))
    await userEvent.type(within(dialog).getByLabelText('PI file link'), 'https://drive.google.com/x')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    const link = await within(column(STATUS.PI)).findByRole('link', { name: 'PI-77' })
    expect(link).toHaveAttribute('href', 'https://drive.google.com/x')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('moves a card with the Move to… menu, which offers only manual statuses', async () => {
    renderBoard()
    const menu = await screen.findByRole('combobox', { name: 'Move Tip to' })
    const options = within(menu).getAllByRole('option').map((o) => o.textContent)
    expect(options).not.toContain(STATUS.RECEIVED)
    expect(options).not.toContain(STATUS.HANDED)
    await userEvent.selectOptions(menu, STATUS.UNABLE)
    expect(await screen.findByText(`Tip moved to ${STATUS.UNABLE}`)).toBeInTheDocument()
    expect(within(column(STATUS.UNABLE)).getByText('Tip')).toBeInTheDocument()
  })

  it('retries a stalled order', async () => {
    renderBoard()
    const stalled = await screen.findByRole('listitem', { name: /^PCB with Sensor, / })
    expect(within(stalled).getByText(/Stalled/)).toBeInTheDocument()
    await userEvent.click(within(stalled).getByRole('button', { name: 'Retry: order placed' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Supplier'), 'Second Source')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(column(STATUS.PLACED)).findByText('Second Source')).toBeInTheDocument()
  })

  it('locks received orders: no drag, no move menu, status explained in details', async () => {
    renderBoard()
    const received = await screen.findByRole('listitem', { name: /^Cuff, / })
    expect(received).toHaveAttribute('draggable', 'false')
    expect(within(received).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(received).getByRole('progressbar', { name: 'Received' })).toHaveAttribute('aria-valuenow', '60')
    await userEvent.click(within(received).getByRole('button', { name: 'Details' }))
    expect(within(screen.getByRole('dialog')).getByText(/can no longer move back/)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).queryByLabelText('Status')).not.toBeInTheDocument()
  })

  it('drags a card to another column', async () => {
    renderBoard()
    const tip = await screen.findByRole('listitem', { name: /^Tip, / })
    const data = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(tip, { dataTransfer: data })
    fireEvent.dragOver(column(STATUS.PI), { dataTransfer: data })
    fireEvent.drop(column(STATUS.PI), { dataTransfer: data })
    expect(await screen.findByText(`Tip moved to ${STATUS.PI}`)).toBeInTheDocument()
  })

  it('ignores drops on automatic columns', async () => {
    renderBoard()
    const tip = await screen.findByRole('listitem', { name: /^Tip, / })
    const data = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(tip, { dataTransfer: data })
    fireEvent.drop(column(STATUS.RECEIVED), { dataTransfer: data })
    expect(backend.call).not.toHaveBeenCalledWith('updateOrderStatus', expect.anything())
  })

  it('rolls back a move the backend refuses', async () => {
    renderBoard()
    backend.failNext.updateOrderStatus = new ApiError('NETWORK', 'Could not reach the server.')
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Move Tip to' }), STATUS.DISPATCHED)
    expect(await screen.findByText('Could not reach the server.')).toBeInTheDocument()
    await waitFor(() => expect(within(column(STATUS.NEW)).getByText('Tip')).toBeInTheDocument())
  })

  it('filters by variant', async () => {
    renderBoard()
    await userEvent.selectOptions(await screen.findByLabelText('Filter by variant'), 'BP1')
    expect(screen.getByText('1 open order')).toBeInTheDocument()
    expect(screen.queryByRole('listitem', { name: /^Tip, / })).not.toBeInTheDocument()
  })

  it('Esc closes the details dialog without saving', async () => {
    renderBoard()
    await userEvent.click(await within(await screen.findByRole('listitem', { name: /^Tip, / })).findByRole('button', { name: 'Details' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('receives a partial delivery, keeping the order open for the rest', async () => {
    renderBoard()
    const cap = await screen.findByRole('listitem', { name: /^Body-Cap, / })
    await userEvent.click(within(cap).getByRole('button', { name: 'Receive goods' }))
    const pad = screen.getByRole('dialog', { name: 'Receive Body-Cap' })
    expect(within(pad).getByText('Ordered 80 · received 0 · 80 to come')).toBeInTheDocument()
    expect(within(pad).queryByLabelText('Note (optional)')).not.toBeInTheDocument()

    for (const d of ['5', '0']) await userEvent.click(within(pad).getByRole('button', { name: d }))
    await userEvent.click(within(pad).getByRole('button', { name: 'Receive 50' }))

    expect(await screen.findByText('Received 50 Body-Cap · 30 still to come')).toBeInTheDocument()
    const moved = within(column(STATUS.RECEIVED)).getByRole('listitem', { name: /^Body-Cap, / })
    expect(within(moved).getByText('30 still to come')).toBeInTheDocument()
    expect(within(moved).getByRole('progressbar', { name: 'Received' })).toHaveAttribute('aria-valuenow', '63')
    expect(backend.call).toHaveBeenCalledWith('receiveGoods', { order_id: 'O-5', qty: 50 })
  })

  it('receives the rest with the All button and says the order is complete', async () => {
    renderBoard()
    const cuff = await screen.findByRole('listitem', { name: /^Cuff, / })
    await userEvent.click(within(cuff).getByRole('button', { name: 'Receive goods' }))
    const pad = screen.getByRole('dialog')
    await userEvent.click(within(pad).getByRole('button', { name: 'All 40' }))
    await userEvent.click(within(pad).getByRole('button', { name: 'Receive 40' }))
    expect(await screen.findByText('Received 40 Cuff · order complete')).toBeInTheDocument()
    const done = screen.getByRole('listitem', { name: /^Cuff, / })
    expect(within(done).getByText(/Fully received: waiting for Admin/)).toBeInTheDocument()
    expect(within(done).queryByRole('button', { name: 'Receive goods' })).not.toBeInTheDocument()
  })

  it("won't receive more than is outstanding", async () => {
    renderBoard()
    const cap = await screen.findByRole('listitem', { name: /^Body-Cap, / })
    await userEvent.click(within(cap).getByRole('button', { name: 'Receive goods' }))
    const pad = screen.getByRole('dialog')
    for (const d of ['9', '0']) await userEvent.click(within(pad).getByRole('button', { name: d }))
    expect(within(pad).getByText('Only 80 still to come')).toBeInTheDocument()
    expect(within(pad).getByRole('button', { name: 'Receive 90' })).toBeDisabled()
  })

  it('offers Receive only once an order is placed', async () => {
    renderBoard()
    const tip = await screen.findByRole('listitem', { name: /^Tip, / })
    expect(within(tip).queryByRole('button', { name: 'Receive goods' })).not.toBeInTheDocument()
    const stalled = screen.getByRole('listitem', { name: /^PCB with Sensor, / })
    expect(within(stalled).queryByRole('button', { name: 'Receive goods' })).not.toBeInTheDocument()
    const placed = screen.getByRole('listitem', { name: /^Body, / })
    expect(within(placed).getByRole('button', { name: 'Receive goods' })).toBeInTheDocument()
  })

  it('shows an empty board message when there are no orders', async () => {
    backend.orders.length = 0
    renderBoard()
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
  })
})

