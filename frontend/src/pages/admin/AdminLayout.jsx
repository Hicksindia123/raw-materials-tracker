import { NavLink, Outlet } from 'react-router'
import { PageHeader } from '../../components/AppShell'

const TABS = [
  { to: '/admin', label: 'Shortage', end: true },
  { to: '/admin/stock', label: 'Stock & hand-over' },
  { to: '/admin/products', label: 'Products & BOM' },
  { to: '/admin/users', label: 'Users' },
]

export function AdminLayout() {
  return (
    <>
      <PageHeader title="Admin" description="Products, BOM, users, and what needs ordering." />
      <nav aria-label="Admin sections" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium ${
                isActive ? 'border-brand-700 text-brand-800' : 'border-transparent text-slate-600 hover:text-slate-900'
              }`
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  )
}
