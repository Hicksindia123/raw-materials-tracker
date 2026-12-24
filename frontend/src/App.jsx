import { HashRouter } from 'react-router'
import { AppRoutes } from './AppRoutes'
import { AuthProvider } from './auth/AuthProvider'
import { ToastProvider } from './components/ToastProvider'
import { configProblems } from './config'
import { ConfigScreen } from './pages/ConfigScreen'

// HashRouter (#/admin) because GitHub Pages can't rewrite deep links to index.html.
export default function App() {
  const problems = configProblems()
  if (problems.length) return <ConfigScreen problems={problems} />

  return (
    <AuthProvider>
      <ToastProvider>
        <HashRouter>
          <AppRoutes />
        </HashRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
