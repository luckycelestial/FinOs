export const PERMISSIONS = {
  TRANSACTIONS_READ: 'transactions:read',
  TRANSACTIONS_CREATE: 'transactions:create',
  BUDGETS_MANAGE: 'budgets:manage',
  GOALS_MANAGE: 'goals:manage',
  FAMILY_MANAGE_MEMBERS: 'family:manage_members',
  FAMILY_VIEW_SHARED: 'family:view_shared_expenses',
  ALLOWANCES_MANAGE: 'allowances:manage',
  APPROVALS_REQUEST: 'approvals:request',
  APPROVALS_DECIDE: 'approvals:decide',
  BUSINESS_READ_FINANCIALS: 'business:read_financials',
  BUSINESS_MANAGE_INVOICES: 'business:manage_invoices',
  BUSINESS_MANAGE_INVENTORY: 'business:manage_inventory',
  REPORTS_EXPORT: 'reports:export',
  CONSOLE_ACCESS: 'console:access'
};

export const ROLE_PERMISSIONS = {
  individual_owner: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.BUDGETS_MANAGE,
    PERMISSIONS.GOALS_MANAGE,
    PERMISSIONS.REPORTS_EXPORT
  ],
  family_admin: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.BUDGETS_MANAGE,
    PERMISSIONS.GOALS_MANAGE,
    PERMISSIONS.FAMILY_MANAGE_MEMBERS,
    PERMISSIONS.FAMILY_VIEW_SHARED,
    PERMISSIONS.ALLOWANCES_MANAGE,
    PERMISSIONS.APPROVALS_DECIDE,
    PERMISSIONS.REPORTS_EXPORT
  ],
  parent_guardian: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.BUDGETS_MANAGE,
    PERMISSIONS.FAMILY_VIEW_SHARED,
    PERMISSIONS.ALLOWANCES_MANAGE,
    PERMISSIONS.APPROVALS_DECIDE,
    PERMISSIONS.REPORTS_EXPORT
  ],
  dependent: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.GOALS_MANAGE,
    PERMISSIONS.APPROVALS_REQUEST
  ],
  business_owner: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.BUDGETS_MANAGE,
    PERMISSIONS.GOALS_MANAGE,
    PERMISSIONS.FAMILY_MANAGE_MEMBERS,
    PERMISSIONS.FAMILY_VIEW_SHARED,
    PERMISSIONS.ALLOWANCES_MANAGE,
    PERMISSIONS.APPROVALS_DECIDE,
    PERMISSIONS.BUSINESS_READ_FINANCIALS,
    PERMISSIONS.BUSINESS_MANAGE_INVOICES,
    PERMISSIONS.BUSINESS_MANAGE_INVENTORY,
    PERMISSIONS.REPORTS_EXPORT
  ],
  business_admin: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.BUSINESS_READ_FINANCIALS,
    PERMISSIONS.BUSINESS_MANAGE_INVOICES,
    PERMISSIONS.BUSINESS_MANAGE_INVENTORY,
    PERMISSIONS.REPORTS_EXPORT
  ],
  business_accountant: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.BUSINESS_READ_FINANCIALS,
    PERMISSIONS.BUSINESS_MANAGE_INVOICES,
    PERMISSIONS.REPORTS_EXPORT
  ],
  business_employee: [
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE
  ],
  infra_admin: [
    PERMISSIONS.CONSOLE_ACCESS
  ]
};

export function getPermissionsForRoles(roles = [], extraPermissions = []) {
  const set = new Set();
  for (const r of roles) {
    for (const p of ROLE_PERMISSIONS[r] || []) {
      set.add(p);
    }
  }
  for (const p of extraPermissions || []) {
    set.add(p);
  }
  return [...set];
}

export function hasPermission(authContext, permission, workspaceId = null) {
  if (!authContext) return false;
  if (authContext.isInfraAdmin && permission === PERMISSIONS.CONSOLE_ACCESS) {
    return true;
  }
  if (workspaceId) {
    const m = (authContext.memberships || []).find(
      (x) => x.workspaceId === workspaceId && x.status === 'active'
    );
    if (!m) return false;
    const perms = getPermissionsForRoles([m.role], m.permissions);
    return perms.includes(permission);
  }
  return Array.isArray(authContext.permissions) && authContext.permissions.includes(permission);
}
