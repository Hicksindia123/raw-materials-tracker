import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { ROLES } from '../../auth/roles'
import { ActiveToggle, Badge, EmptyState, ErrorBlock, LoadingBlock } from '../../components/controls'
import { useToast } from '../../components/toast-context'
import { btn, card, input, label } from '../../components/ui'
import { useApiData } from '../../lib/useApiData'
import { useSaver } from '../../lib/useSaver'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const ROLE_INFO = {
  Admin: 'Everything: products, BOM, users, shortage, hand-over',
  Replacement: 'Recovered and issued material (their stock ledger)',
  Production: 'End-of-day on-hand counts',
  Purchase: 'The order pipeline and receiving goods',
}

const ROLE_TONE = { Admin: 'brand', Replacement: 'amber', Production: 'emerald', Purchase: 'slate' }

export function UsersPage() {
  const users = useApiData('listUsers', {})
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All')

  if (users.loading && !users.data) return <LoadingBlock label="Loading users" />
  if (users.error && !users.data) return <ErrorBlock error={users.error} onRetry={users.reload} />

  const list = users.data ?? []
  const q = query.trim().toLowerCase()
  const shown = list
    .filter((u) => roleFilter === 'All' || u.role === roleFilter)
    .filter((u) => !q || u.email.includes(q) || u.name.toLowerCase().includes(q))
    .sort((a, b) => a.email.localeCompare(b.email) || ROLES.indexOf(a.role) - ROLES.indexOf(b.role))

  const people = new Set(list.filter((u) => u.active).map((u) => u.email)).size

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section className={`${card} min-w-0`}>
        <div className="space-y-3 border-b border-slate-200 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Users</h2>
            <span className="text-sm text-slate-500">{people} active {people === 1 ? 'person' : 'people'}</span>
          </div>
          <input type="search" aria-label="Search users" placeholder="Search by email or name" value={query} onChange={(e) => setQuery(e.target.value)} className={input} />
          <div role="group" aria-label="Filter by role" className="flex flex-wrap gap-1">
            {['All', ...ROLES].map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={roleFilter === r}
                onClick={() => setRoleFilter(r)}
                className={`min-h-11 rounded-full px-4 text-sm font-medium ${roleFilter === r ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {shown.length ? (
          <ul aria-label="Users list">
            {shown.map((u) => (
              <UserRow key={`${u.email}|${u.role}`} user={u} onList={users.setData} />
            ))}
          </ul>
        ) : (
          <div className="p-5">
            <EmptyState title={list.length ? 'No one matches' : 'No users yet'}>
              {list.length ? 'Try another search or role.' : 'Add the first person on the right.'}
            </EmptyState>
          </div>
        )}
      </section>

      <aside className="space-y-4">
        <AddUserForm existing={list} onList={users.setData} />
        <section className={`${card} p-4 text-sm text-slate-600`}>
          <h3 className="font-semibold text-slate-900">Good to know</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>Adding someone sends them nothing. Share the app link and they sign in with that Google account.</li>
            <li>
              If the Google consent screen is set to <em>External / Testing</em>, also add their email as a test user in
              Google Cloud, or Google won't let them sign in.
            </li>
            <li>One person can hold two roles: add the same email again with the other role.</li>
            <li>Rows are never deleted. Switching a role off removes access and keeps the history.</li>
          </ul>
        </section>
      </aside>
    </div>
  )
}

function UserRow({ user, onList }) {
  const { call, user: me } = useAuth()
  const save = useSaver()
  const [name, setName] = useState(user.name)
  const [editedFrom, setEditedFrom] = useState(user)
  if (editedFrom !== user) {
    setEditedFrom(user)
    setName(user.name)
  }

  const isMe = user.email === me?.email
  const lockSelf = isMe && user.role === 'Admin'
  const swap = (row) =>
    onList((list) => list.map((u) => (u.email === row.email && u.role === row.role ? row : u)))

  function update(changes, success) {
    const next = { ...user, ...changes }
    save({
      apply: () => swap(next),
      request: () => call('upsertUser', next),
      rollback: () => swap(user),
      success,
    }).then((res) => res.ok && Array.isArray(res.data) && onList(res.data))
  }

  function commitName() {
    const value = name.trim()
    if (value !== user.name) update({ name: value }, `Saved name for ${user.email}`)
  }

  return (
    <li className={`grid grid-cols-1 gap-2 border-t border-slate-100 px-5 py-3 first:border-t-0 sm:grid-cols-[1fr_11rem_7rem_9rem] sm:items-center sm:gap-4 ${user.active ? '' : 'bg-slate-50'}`}>
      <div className="min-w-0">
        <p className={`truncate font-medium ${user.active ? 'text-slate-900' : 'text-slate-500'}`}>
          {user.email} {isMe && <span className="text-xs font-normal text-slate-500">(you)</span>}
        </p>
      </div>
      <input
        aria-label={`Name for ${user.email} (${user.role})`}
        placeholder="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        maxLength={100}
        className={input}
      />
      <div>
        <Badge tone={ROLE_TONE[user.role]}>{user.role}</Badge>
      </div>
      <ActiveToggle
        active={user.active}
        disabled={lockSelf}
        title={lockSelf ? "You can't remove your own Admin access" : undefined}
        label={`${user.email} ${user.role} access`}
        onChange={(active) =>
          update({ active }, `${user.email}: ${user.role} access ${active ? 'turned on' : 'turned off'}`)
        }
      />
    </li>
  )
}

function AddUserForm({ existing, onList }) {
  const { call } = useAuth()
  const save = useSaver()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('Production')
  const [busy, setBusy] = useState(false)

  const cleanEmail = email.trim().toLowerCase()
  const emailInvalid = cleanEmail !== '' && !EMAIL.test(cleanEmail)
  const match = existing.find((u) => u.email === cleanEmail && u.role === role)
  const canSubmit = EMAIL.test(cleanEmail) && !busy

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit) return
    if (match?.active) {
      toast.info(`${cleanEmail} already has ${role} access.`)
      return
    }
    setBusy(true)
    const res = await save({
      request: () => call('upsertUser', { email: cleanEmail, name: name.trim(), role, active: true }),
      success: match ? `${role} access turned back on for ${cleanEmail}` : `Added ${cleanEmail} as ${role}`,
    })
    setBusy(false)
    if (res.ok) {
      onList(res.data)
      setEmail('')
      setName('')
    }
  }

  return (
    <form onSubmit={submit} aria-label="Add user" className={`${card} space-y-3 p-4`}>
      <h2 className="font-semibold text-slate-900">Add user</h2>
      <div>
        <label htmlFor="new-email" className={label}>Google account email</label>
        <input id="new-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@hicksindia.com" className={input} aria-invalid={emailInvalid ? true : undefined} />
        {emailInvalid && <p className="mt-1 text-xs text-red-700">Enter a valid email address.</p>}
      </div>
      <div>
        <label htmlFor="new-name" className={label}>Name <span className="font-normal text-slate-400">(optional)</span></label>
        <input id="new-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nitin" maxLength={100} className={input} />
      </div>
      <fieldset>
        <legend className={label}>Role</legend>
        <div className="space-y-1">
          {ROLES.map((r) => (
            <label key={r} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 ${role === r ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
              <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-1" />
              <span>
                <span className="block text-sm font-medium text-slate-900">{r}</span>
                <span className="block text-xs text-slate-500">{ROLE_INFO[r]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={!canSubmit} className={`${btn.primary} w-full`}>
        {busy ? 'Adding…' : match && !match.active ? 'Turn access back on' : 'Add user'}
      </button>
    </form>
  )
}
