import { Navigate, Route, Routes } from 'react-router'
import { RequireAuth, RequireRole, RoleRedirect } from './auth/guards'
import { AppShell } from './components/AppShell'
import { AdminLayout } from './pages/admin/AdminLayout'
import { AdminOverview } from './pages/admin/AdminOverview'
import { ProductsPage } from './pages/admin/ProductsPage'
import { UsersPage } from './pages/admin/UsersPage'
import { NoAccessPage } from './pages/NoAccessPage'
import { ProductionHome } from './pages/production/ProductionHome'
import { PurchaseHome } from './pages/RoleHomes'
import { ReplacementHome } from './pages/replacement/ReplacementHome'
import { SignInPage } from './pages/SignInPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInPage />} />

      <Route element={<RequireAuth allowNoRole />}>
        <Route path="/no-access" element={<NoAccessPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<RoleRedirect />} />
          <Route path="/admin" element={<RequireRole role="Admin"><AdminLayout /></RequireRole>}>
            <Route index element={<AdminOverview />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="users" element={<UsersPage />} />
          </Route>
          <Route path="/replacement" element={<RequireRole role="Replacement"><ReplacementHome /></RequireRole>} />
          <Route path="/production" element={<RequireRole role="Production"><ProductionHome /></RequireRole>} />
          <Route path="/purchase" element={<RequireRole role="Purchase"><PurchaseHome /></RequireRole>} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
