import { Link, NavLink } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { ROLE_HOME, accessibleRoles } from '../auth/roles'
import { btn } from './ui'

function Avatar({ user }) {
  if (user.picture) {
    return <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full" />
  }
  return (
    <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-brand-100 font-semibold text-brand-800">
      {(user.name || user.email).charAt(0).toUpperCase()}
    </span>
  )
}

/** Area links appear only for people who can open more than one area (Admin, or multi-role users). */
function AreaNav({ roles, className = '' }) {
  return (
    <nav aria-label="Areas" className={className}>
      {roles.map((role) => (
        <NavLink
          key={role}
          to={ROLE_HOME[role]}
          className={({ isActive }) =>
            `inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium ${
              isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100'
            }`
          }
        >
          {role}
        </NavLink>
      ))}
    </nav>
  )
}

export function TopBar() {
  const { user, signOut } = useAuth()
  const areas = accessibleRoles(user)
  const showNav = areas.length > 1

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold text-slate-900">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
          <span className="hidden sm:inline">Raw Materials Tracker</span>
          <span className="sm:hidden">RMT</span>
        </Link>

        {showNav && <AreaNav roles={areas} className="ml-4 hidden items-center gap-1 md:flex" />}

        {/* Later phases put the category/variant picker here. */}

        <div className="ml-auto flex items-center gap-3">
          <div className="hidden text-right leading-tight sm:block">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">{user.roles.join(' · ')}</p>
          </div>
          <Avatar user={user} />
          <button type="button" onClick={signOut} className={btn.ghost}>
            Sign out
          </button>
        </div>
      </div>

      {showNav && (
        <AreaNav roles={areas} className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1 md:hidden" />
      )}
    </header>
  )
}
