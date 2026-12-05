export type InvoiceStatus = 'Pending' | 'Part Paid' | 'Paid';

export interface Invoice {
  billNo: string;
  root: string;
  billDate: string; // YYYY-MM-DD
  billAmount: number;
  amountPaid: number;
  amountPending: number;
  status: InvoiceStatus;
  updatedAt?: string;
  notes?: string;
}

export interface RootItem {
  id?: string;
  name: string;
}

export interface PaymentTransaction {
  id: string;
  billNo: string;
  amount: number;
  date: string;
  previousPaid: number;
  newPaid: number;
  notes?: string;
}

export interface PaymentRecord {
  id: string;
  billNo: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMode?: string;
  root?: string;
  notes?: string;
  createdAt?: string;
}

export interface RootPendingSummary {
  root: string;
  pendingAmount: number;
  totalAmount: number;
  paidAmount: number;
  billCount: number;
  pendingCount: number;
}

export interface DashboardSummary {
  totalBills: number;
  totalBillAmount: number;
  totalAmountPaid: number;
  totalPendingAmount: number;
  pendingBillsCount: number;
  partPaidBillsCount: number;
  paidBillsCount: number;
  collectionRate: number;
  rootPending: RootPendingSummary[];
}

export interface SheetsConfig {
  appsScriptUrl: string;
  isConnected: boolean;
  lastSynced: string | null;
  mode: 'connected' | 'local_fallback';
}

export interface UserProfile {
  username: string;
  name: string;
  email: string;
  securityQuestion?: string;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: UserProfile | null;
  token: string | null;
}

export type UserRole = 'admin' | 'manager' | 'staff';

export interface UserTabPermissions {
  home: boolean;
  all_bills: boolean;
  pending_bills: boolean;
  day_wise: boolean;
  add_invoice: boolean;
  add_payment: boolean;
  root_pending: boolean;
  dashboard: boolean;
  app_management: boolean;
}

export interface UserActionPermissions {
  canEditInvoice: boolean;
  canDeleteInvoice: boolean;
  canBulkDeletePaid: boolean;
  canDeleteAllInvoices: boolean;
  canAddInvoice: boolean;
  canRecordPayment: boolean;
  canManageRoots: boolean;
  canExportReports: boolean;
}

export interface UserPermissions {
  tabs: UserTabPermissions;
  actions: UserActionPermissions;
}

export type ActiveScreen = 
  | 'home'
  | 'all_bills'
  | 'pending_bills'
  | 'day_wise'
  | 'add_invoice'
  | 'add_payment'
  | 'dashboard'
  | 'root_pending'
  | 'sheets_settings'
  | 'app_management';
