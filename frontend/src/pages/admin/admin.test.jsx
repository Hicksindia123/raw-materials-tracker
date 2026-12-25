import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { AuthContext } from '../../auth/AuthContext'
import { ToastProvider } from '../../components/ToastProvider'
import { ApiError } from '../../lib/api'

/** In-memory stand-in for the Apps Script backend, enforcing the same rules. */
function fakeBackend() {
  const db = {
    products: [
      { product_id: 'P-1', category: 'Digital Thermometer', variant: '401R', active: true },
      { product_id: 'P-2', category: 'Digital Thermometer', variant: '300', active: false },
    ],
    materials: [
      { material_id: 'M-1', variant: '401R', material_name: 'Body', unit_per_product: 1, active: true },
      { material_id: 'M-2', variant: '401R', material_name: 'Tip', unit_per_product: 2, active: true },
    ],
    users: [
      { email: 'me@example.com', name: 'Owner', role: 'Admin', active: true },
      { email: 'nitin@example.com', name: 'Nitin', role: 'Purchase', active: true },
    ],
  }
  let n = 10
  const failNext = {}
  const call = vi.fn(async (action, p = {}) => {
    if (failNext[action]) {
      const err = failNext[action]
      delete failNext[action]
      throw err
    }
    switch (action) {
      case 'listProducts':
        return db.products.filter((x) => p.includeInactive || x.active).map((x) => ({ ...x }))
      case 'listMaterials':
        return db.materials.filter((m) => m.variant === p.variant).map((m) => ({ ...m }))
      case 'upsertProduct': {
        if (p.product_id) {
          const row = db.products.find((x) => x.product_id === p.product_id)
          Object.assign(row, { category: p.category, active: p.active })
          return { ...row }
        }
        const row = { product_id: `P-${n++}`, category: p.category, variant: p.variant, active: true }
        db.products.push(row)
        return { ...row }
      }
      case 'upsertMaterial': {
        if (p.material_id) {
          const row = db.materials.find((m) => m.material_id === p.material_id)
          Object.assign(row, { material_name: p.material_name, unit_per_product: p.unit_per_product, active: p.active })
          return { ...row }
        }
        const row = { material_id: `M-${n++}`, variant: p.variant, material_name: p.material_name, unit_per_product: p.unit_per_product, active: true }
        db.materials.push(row)
        return { ...row }
      }
      case 'listUsers':
        return db.users.map((u) => ({ ...u }))
      case 'upsertUser': {
        const row = db.users.find((u) => u.email === p.email && u.role === p.role)
        if (row) Object.assign(row, { name: p.name || row.name, active: p.active })
        else db.users.push({ email: p.email, name: p.name, role: p.role, active: p.active })
        return db.users.map((u) => ({ ...u }))
      }
      default:
        throw new ApiError('BAD_REQUEST', `unexpected ${action}`)
    }
  })
  return { db, call, failNext }
}

let backend
function renderAdmin(path) {
  const value = {
    status: 'signedIn',
    user: { email: 'me@example.com', name: 'Owner', picture: '', roles: ['Admin'], role: 'Admin' },
    notice: null, error: null, errorCode: null, gisReady: false, gisError: null,
    call: backend.call, signOut: vi.fn(), retry: vi.fn(),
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
}

beforeEach(() => {
  backend = fakeBackend()
})

describe('Admin overview', () => {
  it('links to Products & BOM and Users', async () => {
    renderAdmin('/admin')
    expect(screen.getByRole('link', { name: /Products & BOM.*variants/i })).toHaveAttribute('href', '/admin/products')
    expect(screen.getByRole('navigation', { name: 'Admin sections' })).toBeInTheDocument()
  })
})

describe('Products & BOM', () => {
  it('lists active products and opens the first one with its materials', async () => {
    renderAdmin('/admin/products')
    const nav = await screen.findByRole('navigation', { name: 'Products' })
    expect(within(nav).getByRole('button', { name: '401R' })).toHaveAttribute('aria-current', 'true')
    expect(within(nav).queryByRole('button', { name: /300/ })).not.toBeInTheDocument()
    expect(await screen.findByDisplayValue('Tip')).toBeInTheDocument()
    expect(screen.getByLabelText('Units per product for Tip')).toHaveValue('2')
  })

  it('shows inactive products on request', async () => {
    renderAdmin('/admin/products')
    await userEvent.click(await screen.findByLabelText(/show inactive/i))
    const nav = screen.getByRole('navigation', { name: 'Products' })
    expect(within(nav).getByRole('button', { name: /300.*Inactive/ })).toBeInTheDocument()
  })

  it('adds a product, selects it, and blocks duplicates', async () => {
    renderAdmin('/admin/products')
    await screen.findByRole('navigation', { name: 'Products' })
    const form = screen.getByRole('form', { name: 'Add product' })
    await userEvent.type(within(form).getByLabelText('Category'), 'Digital Thermometer')
    await userEvent.type(within(form).getByLabelText('Variant'), '401r')
    expect(within(form).getByText('401R already exists.')).toBeInTheDocument()
    expect(within(form).getByRole('button', { name: 'Add product' })).toBeDisabled()

    await userEvent.clear(within(form).getByLabelText('Variant'))
    await userEvent.type(within(form).getByLabelText('Variant'), '402R')
    await userEvent.click(within(form).getByRole('button', { name: 'Add product' }))

    expect(await screen.findByText('Added 402R')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '402R' })).toBeInTheDocument()
    expect(backend.db.products.some((p) => p.variant === '402R')).toBe(true)
    expect(await screen.findByText('No materials yet')).toBeInTheDocument()
  })

  it('saves an edited units-per-product on Enter', async () => {
    renderAdmin('/admin/products')
    const units = await screen.findByLabelText('Units per product for Body')
    await userEvent.clear(units)
    await userEvent.type(units, '3{Enter}')
    expect(await screen.findByText('Saved Body')).toBeInTheDocument()
    expect(backend.db.materials.find((m) => m.material_id === 'M-1').unit_per_product).toBe(3)
    expect(backend.call).toHaveBeenCalledWith('upsertMaterial', expect.objectContaining({ material_id: 'M-1', unit_per_product: 3 }))
  })

  it('refuses zero units without calling the backend', async () => {
    renderAdmin('/admin/products')
    const units = await screen.findByLabelText('Units per product for Body')
    await userEvent.clear(units)
    await userEvent.type(units, '0{Enter}')
    expect(screen.getByText('Must be more than 0')).toBeInTheDocument()
    expect(backend.call).not.toHaveBeenCalledWith('upsertMaterial', expect.anything())
  })

  it('rolls an optimistic toggle back when the backend refuses', async () => {
    renderAdmin('/admin/products')
    const toggle = await screen.findByRole('switch', { name: 'Tip active' })
    backend.failNext.upsertMaterial = new ApiError('CONFLICT', '"Tip" already exists for 401R.')
    await userEvent.click(toggle)
    expect(await screen.findByText('"Tip" already exists for 401R.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Tip active' })).toHaveAttribute('aria-checked', 'true'))
  })

  it('adds a material to the BOM', async () => {
    renderAdmin('/admin/products')
    const form = await screen.findByRole('form', { name: 'Add material' })
    await userEvent.type(within(form).getByLabelText('New material'), 'Body-Cap')
    await userEvent.click(within(form).getByRole('button', { name: 'Add' }))
    expect(await screen.findByDisplayValue('Body-Cap')).toBeInTheDocument()
    expect(backend.db.materials.find((m) => m.material_name === 'Body-Cap')).toMatchObject({ variant: '401R', unit_per_product: 1 })
  })

  it('deactivates a product', async () => {
    renderAdmin('/admin/products?variant=401R')
    await userEvent.click(await screen.findByRole('switch', { name: '401R active' }))
    expect(await screen.findByText('401R is now inactive')).toBeInTheDocument()
    expect(backend.db.products.find((p) => p.variant === '401R').active).toBe(false)
  })
})

describe('Users', () => {
  it('lists users and marks the current one', async () => {
    renderAdmin('/admin/users')
    const list = await screen.findByRole('list', { name: 'Users list' })
    expect(within(list).getByText('nitin@example.com')).toBeInTheDocument()
    expect(within(list).getByText('(you)')).toBeInTheDocument()
  })

  it("won't let you switch off your own Admin access", async () => {
    renderAdmin('/admin/users')
    expect(await screen.findByRole('switch', { name: 'me@example.com Admin access' })).toBeDisabled()
  })

  it('adds a user with a role', async () => {
    renderAdmin('/admin/users')
    const form = await screen.findByRole('form', { name: 'Add user' })
    await userEvent.type(within(form).getByLabelText('Google account email'), 'Pooja@Example.com')
    await userEvent.click(within(form).getByRole('radio', { name: /Replacement/ }))
    await userEvent.click(within(form).getByRole('button', { name: 'Add user' }))
    expect(await screen.findByText('Added pooja@example.com as Replacement')).toBeInTheDocument()
    expect(backend.db.users).toContainEqual(expect.objectContaining({ email: 'pooja@example.com', role: 'Replacement', active: true }))
  })

  it('says so instead of re-adding an existing active role', async () => {
    renderAdmin('/admin/users')
    const form = await screen.findByRole('form', { name: 'Add user' })
    await userEvent.type(within(form).getByLabelText('Google account email'), 'nitin@example.com')
    await userEvent.click(within(form).getByRole('radio', { name: /Purchase/ }))
    await userEvent.click(within(form).getByRole('button', { name: 'Add user' }))
    expect(await screen.findByText('nitin@example.com already has Purchase access.')).toBeInTheDocument()
    expect(backend.call).not.toHaveBeenCalledWith('upsertUser', expect.anything())
  })

  it('turns access off', async () => {
    renderAdmin('/admin/users')
    await userEvent.click(await screen.findByRole('switch', { name: 'nitin@example.com Purchase access' }))
    expect(await screen.findByText('nitin@example.com: Purchase access turned off')).toBeInTheDocument()
    expect(backend.db.users.find((u) => u.email === 'nitin@example.com').active).toBe(false)
  })

  it('filters by role and search', async () => {
    renderAdmin('/admin/users')
    const list = await screen.findByRole('list', { name: 'Users list' })
    await userEvent.click(screen.getByRole('button', { name: 'Purchase' }))
    expect(within(list).queryByText(/me@example.com/)).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Search users'), 'zzz')
    expect(await screen.findByText('No one matches')).toBeInTheDocument()
  })
})
