import { PageHeader } from '../components/AppShell'
import { card } from '../components/ui'

/** Placeholder card listing what a later phase will build on this screen. */
function ComingSoon({ items }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map(({ title, text, phase }) => (
        <section key={title} className={`${card} p-5`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-semibold text-slate-900">{title}</h2>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              Phase {phase}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-600">{text}</p>
        </section>
      ))}
    </div>
  )
}

export function AdminHome() {
  return (
    <>
      <PageHeader title="Admin" description="Products, BOM, users, and what needs ordering." />
      <ComingSoon
        items={[
          { title: 'Shortage dashboard', phase: 6, text: 'Set a target per variant and see exactly which materials to order.' },
          { title: 'Products & BOM', phase: 3, text: 'Variants and their material heads, with units per finished product.' },
          { title: 'Users', phase: 3, text: 'Add people by email and give them a role.' },
          { title: 'Hand over to production', phase: 8, text: 'Release received goods into production stock.' },
        ]}
      />
    </>
  )
}

export function ReplacementHome() {
  return (
    <>
      <PageHeader title="Replacement" description="Material recovered from dismantling, and material issued to production." />
      <ComingSoon
        items={[
          { title: 'Stock by material', phase: 4, text: 'Pick a variant and see the current net count of each material head.' },
          { title: 'Recovered / Issue', phase: 4, text: 'One tap to add recovered material or issue it to production, with undo for today.' },
        ]}
      />
    </>
  )
}

export function ProductionHome() {
  return (
    <>
      <PageHeader title="Production" description="Declare what is on hand at the end of the day." />
      <ComingSoon
        items={[
          { title: "Today's count", phase: 5, text: 'One row per material, pre-filled with the last count. Submit once at end of day.' },
        ]}
      />
    </>
  )
}

export function PurchaseHome() {
  return (
    <>
      <PageHeader title="Purchase" description="Orders from the shortage list, from placing to hand-over." />
      <ComingSoon
        items={[
          { title: 'Order board', phase: 7, text: 'Cards move through each status: placed, PI received, dispatched, expected.' },
          { title: 'Receive goods', phase: 8, text: 'Log received quantity against ordered, including partial deliveries.' },
        ]}
      />
    </>
  )
}
