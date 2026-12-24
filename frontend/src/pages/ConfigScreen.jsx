import { FullPageMessage } from '../components/FullPage'

/** Shown instead of the app when .env.local is missing or wrong, so setup mistakes are obvious. */
export function ConfigScreen({ problems }) {
  return (
    <FullPageMessage title="App not configured yet" tone="error">
      <ul className="space-y-1 text-left text-sm">
        {problems.map((p) => (
          <li key={p}>• {p}</li>
        ))}
      </ul>
      <div className="mt-6 rounded-lg bg-slate-50 p-4 text-left text-sm">
        <p className="font-medium text-slate-900">To fix:</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>
            Copy <code>frontend/.env.example</code> to <code>frontend/.env.local</code>.
          </li>
          <li>Fill in your OAuth Client ID and Apps Script /exec URL.</li>
          <li>
            Stop and restart <code>npm run dev</code>.
          </li>
        </ol>
      </div>
    </FullPageMessage>
  )
}
