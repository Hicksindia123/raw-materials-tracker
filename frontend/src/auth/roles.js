// Which screens each role sees. This is tidiness only: the backend re-checks the role on every request.

export const ROLES = ['Admin', 'Replacement', 'Production', 'Purchase']

export const ROLE_HOME = {
  Admin: '/admin',
  Replacement: '/replacement',
  Production: '/production',
  Purchase: '/purchase',
}

/** Admin may open every area; everyone else only the areas of the roles they hold. */
export function canAccess(user, role) {
  return Boolean(user?.roles?.includes('Admin') || user?.roles?.includes(role))
}

export function accessibleRoles(user) {
  return ROLES.filter((role) => canAccess(user, role))
}

export function homeFor(user) {
  return user?.role ? ROLE_HOME[user.role] : '/no-access'
}
