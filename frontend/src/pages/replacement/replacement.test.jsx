import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'

const ME = 'rep@example.com'

/** In-memory backend with the same ledger rules as Code.gs. */
function fakeBackend() {
  const products = [
    { product_id: 'P-1', category: 'Digital Thermometer', variant: '401R', active: true },
    { product_id: 'P-2', category: 'Digital Thermometer', variant: '402R', active: true },
    { product_id: 'P-3', category: 'BP Monitor', variant: 'BP1', active: true },
  ]
  const materials = [
    { material_id: 'M-BODY', variant: '401R', material_name: 'Body', unit_per_product: 1, active: true },
    { material_id: 'M-TIP', variant: '401R', material_name: 'Tip', unit_per_product: 2, active: true },
    { material_id: 'M-CUFF', variant: 'BP1', material_name: 'Cuff', unit_per_product: 1, active: true },
  ]
  const ledger = [
    { entry_id: 'R-1', timestamp: '2026-12-25T09:05:00+05:30', email: 'other@example.com', variant: '401R', material_id: 'M-BODY', direction: 'IN', qty: 100, note: 'opening', reverses: '' },
    { entry_id: 'R-2', timestamp: '2026-12-25T09:10:00+05:30', email: ME, variant: '401R', material_id: 'M-TIP', direction: 'IN', qty: 30, note: '', reverses: '' },
  ]
  let n = 100
  const failNext = {}
  const totals = (variant, id) => {
    const rows = ledger.filter((r) => r.variant === variant && r.material_id === id)
    const recovered = rows.filter((r) => r.direction === 'IN').reduce((s, r) => s + r.qty, 0)
    const issued = rows.filter((r) => r.direction === 'OUT').reduce((s, r) => s + r.qty, 0)
    return { recovered, issued, net: recovered - issued }
  }
  const append = (row) => {
    const entry = { entry_id: `R-${n++}`, timestamp: '2026-12-25T11:30:00+05:30', email: ME, ...row }
    ledger.push(entry)
    return { entry, stock: { material_id: row.material_id, ...totals(row.variant, row.material_id) } }
  }

  const call = vi.fn(async (action, p = {}) => {
    if (failNext[action]) {
      const err = failNext[action]
      delete failNext[action]
      throw err
    }
    switch (action) {
      case 'listProducts':
        return products.map((x) => ({ ...x }))
      case 'getReplacementStock': {
        const undoneBy = Object.fromEntries(ledger.filter((r) => r.reverses).map((r) => [r.reverses, r.entry_id]))
        return {
          variant: p.variant,
          materials: materials.filter((m) => m.variant === p.variant).map((m) => ({ ...m, ...totals(p.variant, m.material_id) })),
          todayEntries: ledger
            .filter((r) => r.variant === p.variant)
            .map((r) => ({
              ...r,
              material_name: materials.find((m) => m.material_id === r.material_id).material_name,
              undone_by: undoneBy[r.entry_id] || '',
              can_undo: !r.reverses && !undoneBy[r.entry_id] && r.email === ME,
            }))
            .reverse(),
        }
      }
      case 'addReplacementEntry': {
        if (p.direction === 'OUT' && p.qty > totals(p.variant, p.material_id).net) throw new ApiError('CONFLICT', 'Not enough stock.')
        return append({ variant: p.variant, material_id: p.material_id, direction: p.direction, qty: p.qty, note: p.note, reverses: '' })
      }
      case 'reverseReplacementEntry': {
        const orig = ledger.find((r) => r.entry_id === p.entry_id)
        return append({ variant: orig.variant, material_id: orig.material_id, direction: orig.direction === 'IN' ? 'OUT' : 'IN', qty: orig.qty, note: `Undo of ${orig.entry_id}`, reverses: orig.entry_id })
      }
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { call, ledger, failNext }
}

let backend
function renderReplacement(path = '/replacement') {
  render(
    <AuthContext.Provider
      value={{
        status: 'signedIn',
        user: { email: ME, name: 'Ravi', picture: '', roles: ['Replacement'], role: 'Replacement' },
        notice: null, error: null, errorCode: null, gisReady: false, gisError: null,
        call: backend.call, signOut: vi.fn(), retry: vi.fn(),
      }}
    >
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  )
}

const count = (name) => screen.getByLabelText(`${name} in stock`)
const pad = () => screen.getByRole('dialog')
async function typeOnPad(digits) {
  for (const d of digits) await userEvent.click(within(pad()).getByRole('button', { name: d }))
}

beforeEach(() => {
  backend = fakeBackend()
  localStorage.clear()
})

describe('Replacement home', () => {
  it('shows the first variant with a card per material and its net stock', async () => {
    renderReplacement()
    expect(await screen.findByRole('article', { name: 'Body' })).toBeInTheDocument()
    expect(count('Body')).toHaveTextContent('100')
    expect(count('Tip')).toHaveTextContent('30')
    expect(screen.getByText('2 per unit')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '401R' })).toHaveAttribute('aria-checked', 'true')
  })

  it('switches variant, remembers it, and shows an empty state for a variant with no materials', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('radio', { name: '402R' }))
    expect(await screen.findByText('No materials set up for 402R yet')).toBeInTheDocument()
    expect(localStorage.getItem('rmt.variant.replacement')).toBe('402R')
  })

  it('switches category', async () => {
    renderReplacement()
    await userEvent.selectOptions(await screen.findByLabelText('Category'), 'BP Monitor')
    expect(await screen.findByRole('article', { name: 'Cuff' })).toBeInTheDocument()
  })

  it('records recovered material from the number pad', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Recovered Body' }))
    expect(pad()).toHaveAccessibleName('Recovered Body')
    await typeOnPad(['2', '5'])
    await userEvent.type(within(pad()).getByLabelText('Note (optional)'), 'batch 7')
    await userEvent.click(within(pad()).getByRole('button', { name: 'Add 25 recovered' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(count('Body')).toHaveTextContent('125') // optimistic, before the server answers
    expect(await screen.findByText('+25 Body recovered')).toBeInTheDocument()
    expect(backend.call).toHaveBeenCalledWith('addReplacementEntry', { variant: '401R', material_id: 'M-BODY', direction: 'IN', qty: 25, note: 'batch 7' })
  })

  it('issues to production but never more than is in stock', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Issue Tip to production' }))
    await typeOnPad(['4', '0'])
    expect(within(pad()).getByText('Only 30 in stock')).toBeInTheDocument()
    expect(within(pad()).getByRole('button', { name: 'Issue 40' })).toBeDisabled()

    await userEvent.click(within(pad()).getByRole('button', { name: 'Delete' }))
    await userEvent.click(within(pad()).getByRole('button', { name: 'Delete' }))
    await typeOnPad(['1', '2'])
    await userEvent.click(within(pad()).getByRole('button', { name: 'Issue 12' }))
    expect(await screen.findByText('−12 Tip issued to production')).toBeInTheDocument()
    expect(count('Tip')).toHaveTextContent('18')
  })

  it('works from a physical keyboard', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Recovered Tip' }))
    await userEvent.keyboard('7{Enter}')
    expect(await screen.findByText('+7 Tip recovered')).toBeInTheDocument()
  })

  it('closes the pad with Esc without saving', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Recovered Tip' }))
    await userEvent.keyboard('9{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(backend.call).not.toHaveBeenCalledWith('addReplacementEntry', expect.anything())
  })

  it('rolls the count back and explains when the backend refuses', async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: 'Recovered Body' }))
    backend.failNext.addReplacementEntry = new ApiError('NETWORK', 'Could not reach the server.')
    await typeOnPad(['5'])
    await userEvent.click(within(pad()).getByRole('button', { name: 'Add 5 recovered' }))
    expect(await screen.findByText('Could not reach the server.')).toBeInTheDocument()
    await waitFor(() => expect(count('Body')).toHaveTextContent('100'))
  })

  it("lists today's entries and undoes the user's own entry", async () => {
    renderReplacement()
    await userEvent.click(await screen.findByRole('button', { name: /Today's entries \(2\)/ }))
    const list = document.getElementById('today-entries')
    expect(within(list).getAllByRole('button', { name: 'Undo' })).toHaveLength(1) // only my entry, not other@'s
    expect(within(list).getByText('other@example.com · opening')).toBeInTheDocument()

    await userEvent.click(within(list).getByRole('button', { name: 'Undo' }))
    expect(count('Tip')).toHaveTextContent('0')
    expect(await screen.findByText('Undone: +30 Tip')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Today's entries \(3\)/ })).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(backend.ledger.at(-1)).toMatchObject({ direction: 'OUT', qty: 30, reverses: 'R-2' })
  })

  it('disables Issue when nothing is in stock', async () => {
    backend.ledger.splice(1, 1) // drop the Tip IN
    renderReplacement()
    expect(await screen.findByRole('button', { name: 'Issue Tip to production' })).toBeDisabled()
  })
})
