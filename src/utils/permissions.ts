import {
  ActiveScreen,
  UserActionPermissions,
  UserPermissions,
  UserRole,
  UserTabPermissions,
} from '../types';

export interface TabDefinition {
  key: keyof UserTabPermissions;
  label: string;
  description: string;
}

export interface ActionDefinition {
  key: keyof UserActionPermissions;
  label: string;
  description: string;
  category: 'edit_delete' | 'operations';
}

export const APP_TAB_DEFINITIONS: TabDefinition[] = [
  {
    key: 'home',
    label: 'Dashboard',
    description: 'Overview metrics, recent invoices & quick summary',
  },
  {
    key: 'all_bills',
    label: 'All Bills',
    description: 'Search, filter and view all customer invoices',
  },
  {
    key: 'pending_bills',
    label: 'Pending Bills',
    description: 'View unpaid & part-paid bills and outstanding balances',
  },
  {
    key: 'day_wise',
    label: 'Day-wise Summary',
    description: 'View day-wise invoice amounts and daily collections',
  },
  {
    key: 'add_invoice',
    label: 'Add Invoice',
    description: 'Open the Add Invoice tab to create new bills',
  },
  {
    key: 'add_payment',
    label: 'Add Payment',
    description: 'Open the Add Payment tab to record collections',
  },
  {
    key: 'root_pending',
    label: 'Root-wise Pending',
    description: 'Route-wise outstanding breakdown and pending tables',
  },
  {
    key: 'dashboard',
    label: 'Analytics & Charts',
    description: 'Visual charts, collection rates & route analytics',
  },
  {
    key: 'app_management',
    label: 'App Management',
    description: 'Cloud status, routes, exports & maintenance tools',
  },
];

export const APP_ACTION_DEFINITIONS: ActionDefinition[] = [
  {
    key: 'canEditInvoice',
    label: 'Edit Invoices',
    description: 'Modify root, bill date, or bill amount on existing invoices',
    category: 'edit_delete',
  },
  {
    key: 'canDeleteInvoice',
    label: 'Delete Individual Invoice',
    description: 'Delete a single invoice record from details view',
    category: 'edit_delete',
  },
  {
    key: 'canBulkDeletePaid',
    label: 'Bulk Delete Paid Bills',
    description: 'Bulk purge settled paid invoices by date range',
    category: 'edit_delete',
  },
  {
    key: 'canDeleteAllInvoices',
    label: 'Delete All Database Invoices',
    description: 'Wipe all invoices from database in App Management',
    category: 'edit_delete',
  },
  {
    key: 'canAddInvoice',
    label: 'Create / Save New Invoices',
    description: 'Submit and save new invoices to the database',
    category: 'operations',
  },
  {
    key: 'canRecordPayment',
    label: 'Record Customer Payments',
    description: 'Submit payments and use quick Pay buttons',
    category: 'operations',
  },
  {
    key: 'canManageRoots',
    label: 'Manage Delivery Roots',
    description: 'Add, rename, or delete distribution routes',
    category: 'operations',
  },
  {
    key: 'canExportReports',
    label: 'Print & Export Reports',
    description: 'Print pending statements, download CSVs & ZIP backups',
    category: 'operations',
  },
];

export const FULL_TAB_PERMISSIONS: UserTabPermissions = {
  home: true,
  all_bills: true,
  pending_bills: true,
  day_wise: true,
  add_invoice: true,
  add_payment: true,
  root_pending: true,
  dashboard: true,
  app_management: true,
};

export const FULL_ACTION_PERMISSIONS: UserActionPermissions = {
  canEditInvoice: true,
  canDeleteInvoice: true,
  canBulkDeletePaid: true,
  canDeleteAllInvoices: true,
  canAddInvoice: true,
  canRecordPayment: true,
  canManageRoots: true,
  canExportReports: true,
};

export const FULL_USER_PERMISSIONS: UserPermissions = {
  tabs: { ...FULL_TAB_PERMISSIONS },
  actions: { ...FULL_ACTION_PERMISSIONS },
};

export function getDefaultPermissionsForRole(role: UserRole = 'staff'): UserPermissions {
  if (role === 'admin') {
    return {
      tabs: { ...FULL_TAB_PERMISSIONS },
      actions: { ...FULL_ACTION_PERMISSIONS },
    };
  }

  if (role === 'manager') {
    return {
      tabs: {
        home: true,
        all_bills: true,
        pending_bills: true,
        day_wise: true,
        add_invoice: true,
        add_payment: true,
        root_pending: true,
        dashboard: true,
        app_management: true,
      },
      actions: {
        canEditInvoice: true,
        canDeleteInvoice: false,
        canBulkDeletePaid: false,
        canDeleteAllInvoices: false,
        canAddInvoice: true,
        canRecordPayment: true,
        canManageRoots: true,
        canExportReports: true,
      },
    };
  }

  // Default for 'staff'
  return {
    tabs: {
      home: true,
      all_bills: true,
      pending_bills: true,
      day_wise: true,
      add_invoice: true,
      add_payment: true,
      root_pending: true,
      dashboard: false,
      app_management: false,
    },
    actions: {
      canEditInvoice: false,
      canDeleteInvoice: false,
      canBulkDeletePaid: false,
      canDeleteAllInvoices: false,
      canAddInvoice: true,
      canRecordPayment: true,
      canManageRoots: false,
      canExportReports: true,
    },
  };
}

export function getPresetPermissions(
  preset: 'view_only' | 'billing_collection' | 'editor' | 'full_access'
): UserPermissions {
  if (preset === 'full_access') {
    return {
      tabs: { ...FULL_TAB_PERMISSIONS },
      actions: {
        ...FULL_ACTION_PERMISSIONS,
        canDeleteAllInvoices: false, // Keep catastrophic DB wipe opt-in unless explicitly toggled
      },
    };
  }

  if (preset === 'editor') {
    return {
      tabs: {
        home: true,
        all_bills: true,
        pending_bills: true,
        day_wise: true,
        add_invoice: true,
        add_payment: true,
        root_pending: true,
        dashboard: true,
        app_management: false,
      },
      actions: {
        canEditInvoice: true,
        canDeleteInvoice: true,
        canBulkDeletePaid: false,
        canDeleteAllInvoices: false,
        canAddInvoice: true,
        canRecordPayment: true,
        canManageRoots: true,
        canExportReports: true,
      },
    };
  }

  if (preset === 'billing_collection') {
    return {
      tabs: {
        home: true,
        all_bills: true,
        pending_bills: true,
        day_wise: true,
        add_invoice: true,
        add_payment: true,
        root_pending: true,
        dashboard: false,
        app_management: false,
      },
      actions: {
        canEditInvoice: false,
        canDeleteInvoice: false,
        canBulkDeletePaid: false,
        canDeleteAllInvoices: false,
        canAddInvoice: true,
        canRecordPayment: true,
        canManageRoots: false,
        canExportReports: true,
      },
    };
  }

  // view_only
  return {
    tabs: {
      home: true,
      all_bills: true,
      pending_bills: true,
      day_wise: true,
      add_invoice: false,
      add_payment: false,
      root_pending: true,
      dashboard: false,
      app_management: false,
    },
    actions: {
      canEditInvoice: false,
      canDeleteInvoice: false,
      canBulkDeletePaid: false,
      canDeleteAllInvoices: false,
      canAddInvoice: false,
      canRecordPayment: false,
      canManageRoots: false,
      canExportReports: true,
    },
  };
}

/**
 * Resolves effective permissions for a user, ensuring:
 * - Admin role / Master Admin always has full permissions
 * - Missing/partial fields safely fall back to the user's role defaults
 */
export function resolveUserPermissions(
  role: UserRole = 'staff',
  storedPermissions?: Partial<UserPermissions> | null,
  isMasterAdmin = false
): UserPermissions {
  if (isMasterAdmin || role === 'admin') {
    return {
      tabs: { ...FULL_TAB_PERMISSIONS },
      actions: { ...FULL_ACTION_PERMISSIONS },
    };
  }

  const defaults = getDefaultPermissionsForRole(role);
  return {
    tabs: {
      ...defaults.tabs,
      ...(storedPermissions?.tabs || {}),
    },
    actions: {
      ...defaults.actions,
      ...(storedPermissions?.actions || {}),
    },
  };
}

export function isTabAllowed(
  screen: ActiveScreen,
  permissions: UserPermissions,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  if (screen === 'sheets_settings') return permissions.tabs.app_management;
  const key = screen as keyof UserTabPermissions;
  if (key in permissions.tabs) {
    return Boolean(permissions.tabs[key]);
  }
  return false;
}

export function getFirstAllowedScreen(
  permissions: UserPermissions,
  isAdmin = false
): ActiveScreen | null {
  if (isAdmin) return 'home';
  for (const def of APP_TAB_DEFINITIONS) {
    if (permissions.tabs[def.key]) {
      return def.key;
    }
  }
  return null;
}

export function countEnabledTabs(permissions: UserPermissions): number {
  return APP_TAB_DEFINITIONS.filter((d) => Boolean(permissions.tabs[d.key])).length;
}
