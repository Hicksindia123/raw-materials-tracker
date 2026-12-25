import { Link } from 'react-router'
import { Badge } from '../../components/controls'
import { card } from '../../components/ui'

const SECTIONS = [
  { title: 'Products & BOM', to: '/admin/products', text: 'Variants and their material heads, with units per finished product.' },
  { title: 'Users', to: '/admin/users', text: 'Add people by email and give them a role.' },
  { title: 'Shortage dashboard', phase: 6, text: 'Set a target per variant and see exactly which materials to order.' },
  { title: 'Hand over to production', phase: 8, text: 'Release received goods into production stock.' },
]

export function AdminOverview() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {SECTIONS.map(({ title, to, text, phase }) => {
        const body = (
          <>
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-semibold text-slate-900">{title}</h2>
              {phase ? <Badge>Phase {phase}</Badge> : <span aria-hidden="true" className="text-brand-700">→</span>}
            </div>
            <p className="mt-2 text-sm text-slate-600">{text}</p>
          </>
        )
        return to ? (
          <Link key={title} to={to} className={`${card} block p-5 transition hover:border-brand-600 hover:shadow`}>
            {body}
          </Link>
        ) : (
          <section key={title} className={`${card} p-5 opacity-80`}>
            {body}
          </section>
        )
      })}
    </div>
  )
}
