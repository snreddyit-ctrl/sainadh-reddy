import React, { useState, useEffect, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { HomeScreen } from './components/HomeScreen';
import { AddInvoiceScreen } from './components/AddInvoiceScreen';
import { AddPaymentScreen } from './components/AddPaymentScreen';
import { AllBillsScreen } from './components/AllBillsScreen';
import { PendingBillsScreen } from './components/PendingBillsScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { RootPendingScreen } from './components/RootPendingScreen';
import { InvoiceDetailsModal } from './components/InvoiceDetailsModal';
import { DeleteConfirmDialog } from './components/DeleteConfirmDialog';
import { ManageRootsModal, DeleteRootOptions } from './components/ManageRootsModal';
import { DownloadPendingBillsModal } from './components/DownloadPendingBillsModal';
import { ExportCenterModal } from './components/ExportCenterModal';
import { FirebaseStatusModal } from './components/FirebaseStatusModal';
import { UserApprovalsModal } from './components/UserApprovalsModal';
import { AuthScreen } from './components/AuthScreen';
import { InactivityHandler } from './components/InactivityHandler';
import { AppManagementScreen } from './components/AppManagementScreen';
import { DayWiseSummaryScreen } from './components/DayWiseSummaryScreen';
import { DeleteAllInvoicesModal } from './components/DeleteAllInvoicesModal';
import { BulkDeletePaidModal } from './components/BulkDeletePaidModal';
import dashboardForestBg from './assets/images/dashboard_forest_bg.jpg';
import { AuthProvider, useAuth, MASTER_ADMIN_EMAIL } from './context/AuthContext';
import { firestoreService, DEFAULT_ROOTS } from './services/firestoreService';
import { api } from './services/api';
import { getFirstAllowedScreen } from './utils/permissions';
import {
  ActiveScreen,
  DashboardSummary,
  Invoice,
  PaymentRecord,
  RootPendingSummary,
} from './types';

function MainApp() {
  const {
    currentUser,
    loading: authLoading,
    isAdmin,
    permissions,
    hasTabAccess,
    hasActionAccess,
    logout,
  } = useAuth();

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [roots, setRoots] = useState<string[]>(DEFAULT_ROOTS);

  // Loading & Sync States
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Modals & Sub-states
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paymentInitialBillNo, setPaymentInitialBillNo] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState(false);
  const [isRootsModalOpen, setIsRootsModalOpen] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [downloadModalRoot, setDownloadModalRoot] = useState<string>('All');
  const [isExportCenterOpen, setIsExportCenterOpen] = useState(false);
  const [isApprovalsModalOpen, setIsApprovalsModalOpen] = useState(false);
  const [isDeleteAllInvoicesModalOpen, setIsDeleteAllInvoicesModalOpen] = useState(false);
  const [isBulkDeletePaidModalOpen, setIsBulkDeletePaidModalOpen] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [actionErrorBanner, setActionErrorBanner] = useState<string | null>(null);

  const firstAllowedTab = getFirstAllowedScreen(permissions, isAdmin);

  useEffect(() => {
    if (!currentUser) return;
    if (!hasTabAccess(activeScreen) && firstAllowedTab && firstAllowedTab !== activeScreen) {
      setActiveScreen(firstAllowedTab);
    }
  }, [currentUser, activeScreen, hasTabAccess, firstAllowedTab]);

  // Close restricted modals immediately if admin revokes a permission live
  useEffect(() => {
    if (!isAdmin && isApprovalsModalOpen) setIsApprovalsModalOpen(false);
    if (!hasActionAccess('canManageRoots') && isRootsModalOpen) setIsRootsModalOpen(false);
    if (!hasActionAccess('canExportReports')) {
      if (isExportCenterOpen) setIsExportCenterOpen(false);
      if (isDownloadModalOpen) setIsDownloadModalOpen(false);
    }
    if (!hasActionAccess('canDeleteAllInvoices') && isDeleteAllInvoicesModalOpen) {
      setIsDeleteAllInvoicesModalOpen(false);
    }
    if (!hasActionAccess('canBulkDeletePaid') && isBulkDeletePaidModalOpen) {
      setIsBulkDeletePaidModalOpen(false);
    }
    if (!hasActionAccess('canDeleteInvoice') && deleteTarget) {
      setDeleteTarget(null);
    }
  }, [
    isAdmin,
    hasActionAccess,
    isApprovalsModalOpen,
    isRootsModalOpen,
    isExportCenterOpen,
    isDownloadModalOpen,
    isDeleteAllInvoicesModalOpen,
    isBulkDeletePaidModalOpen,
    deleteTarget,
  ]);

  // Fetch / Sync data from Firebase Firestore
  const fetchFirestoreData = async (showLoadingSpinner = false) => {
    if (showLoadingSpinner) setIsLoading(true);
    try {
      // 1. Fetch current invoices, payments, and roots from Firestore
      const [firestoreInvoices, firestorePayments, firestoreRoots] = await Promise.all([
        firestoreService.getInvoices(),
        firestoreService.getPayments(),
        firestoreService.getRoots(),
      ]);

      setInvoices(firestoreInvoices);
      setPayments(firestorePayments);
      // Ensure all roots from invoices are registered into Firestore roots collection
      const syncedRoots = await firestoreService.syncInvoiceRootsToCollection(firestoreInvoices);
      setRoots(syncedRoots.length > 0 ? syncedRoots : (firestoreRoots.length > 0 ? firestoreRoots : DEFAULT_ROOTS));
    } catch (err) {
      console.error('Error fetching Firestore data:', err);
    } finally {
      if (showLoadingSpinner) setIsLoading(false);
    }
  };

  // Setup Real-time Firestore Subscription & Initial Fetch
  useEffect(() => {
    if (!currentUser) return;

    fetchFirestoreData(true);

    // Subscribe to live invoice updates in Firestore
    const unsubscribe = firestoreService.subscribeInvoices((liveInvoices) => {
      setInvoices(liveInvoices);
    });

    // Subscribe to live payments updates in Firestore
    const unsubscribePayments = firestoreService.subscribePayments((livePayments) => {
      setPayments(livePayments);
    });

    // Subscribe to live roots updates in Firestore
    const unsubscribeRoots = firestoreService.subscribeRoots((liveRoots) => {
      setRoots(liveRoots);
    });

    // Subscribe to pending approvals count for admin
    let unsubscribeUsers = () => {};
    if (isAdmin) {
      unsubscribeUsers = firestoreService.subscribeUsers((usersList) => {
        const pending = usersList.filter((u) => {
          const isMaster = (u.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();
          return !isMaster && (u.approvalStatus === 'pending' || u.isApproved === false);
        });
        setPendingApprovalsCount(pending.length);
      });
    }

    return () => {
      unsubscribe();
      unsubscribePayments();
      unsubscribeRoots();
      unsubscribeUsers();
    };
  }, [currentUser, isAdmin]);

  // Automated background catch-up check for Daily Email Report
  useEffect(() => {
    if (!currentUser) return;

    const checkReportJob = () => {
      fetch('/api/reports/check-and-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false, source: 'client_active_ping' }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data && data.ran) {
            console.log('📬 [AUTOMATED EMAIL DISPATCH TRIGGERED]:', data.message);
          }
        })
        .catch((e) => console.warn('Background report check notice:', e));
    };

    // Run after initial 4 seconds so data is ready, and then every 15 minutes
    const timer = setTimeout(checkReportJob, 4000);
    const interval = setInterval(checkReportJob, 15 * 60 * 1000);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [currentUser]);

  // Refresh Firestore
  const handleForceSync = async () => {
    setIsSyncing(true);
    await fetchFirestoreData(false);
    setIsSyncing(false);
  };

  // Add / Create Invoice in Firestore
  const handleSaveInvoice = async (invoiceData: {
    billNo: string;
    root: string;
    billDate: string;
    billAmount: number;
    amountPaid: number;
  }): Promise<{ success: boolean; message?: string }> => {
    if (!hasActionAccess('canAddInvoice')) {
      return { success: false, message: 'Permission denied: You are not authorized to add invoices.' };
    }
    try {
      const res = await firestoreService.addInvoice({
        ...invoiceData,
        userId: currentUser?.uid,
      });

      if (res.success) {
        await fetchFirestoreData(false);
        if (hasTabAccess('all_bills')) {
          setActiveScreen('all_bills');
        }
        return { success: true };
      }
      return { success: false, message: res.message || 'Failed to save invoice to Firebase' };
    } catch (err: any) {
      console.error('Failed to save invoice:', err);
      return { success: false, message: err.message || 'Error occurred while saving invoice' };
    }
  };

  // Record Payment in Firestore
  const handleRecordPayment = async (
    billNo: string,
    currentPayment: number,
    paymentDate?: string
  ): Promise<{ success: boolean; message?: string }> => {
    if (!hasActionAccess('canRecordPayment')) {
      return { success: false, message: 'Permission denied: You are not authorized to record payments.' };
    }
    try {
      const res = await firestoreService.addPayment(
        billNo,
        currentPayment,
        currentUser?.uid,
        paymentDate
      );
      if (res.success) {
        await fetchFirestoreData(false);
        return { success: true };
      }
      return { success: false, message: res.message || 'Failed to record payment' };
    } catch (err: any) {
      console.error('Failed to record payment:', err);
      return { success: false, message: err.message || 'Error occurred while recording payment' };
    }
  };

  // Update existing invoice in Firestore
  const handleUpdateInvoice = async (billNo: string, data: Partial<Invoice>): Promise<boolean> => {
    if (!hasActionAccess('canEditInvoice')) {
      setActionErrorBanner('Permission denied: You are not authorized to edit invoices.');
      return false;
    }
    try {
      const res = await firestoreService.updateInvoice(billNo, data);
      if (res.success && res.data) {
        const updated = res.data;
        setInvoices((prev) => prev.map((inv) => (inv.billNo === updated.billNo ? updated : inv)));
        setSelectedInvoice(updated);
        await fetchFirestoreData(false);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to update invoice:', err);
      return false;
    }
  };

  // Delete invoice in Firestore
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (!hasActionAccess('canDeleteInvoice')) {
      setDeleteTarget(null);
      setActionErrorBanner('Permission denied: You are not authorized to delete invoices.');
      return;
    }
    setIsDeleting(true);
    try {
      const [res] = await Promise.all([
        firestoreService.deleteInvoice(deleteTarget.billNo),
        api.deleteInvoice(deleteTarget.billNo).catch((e) => console.warn('Server deleteInvoice sync:', e)),
      ]);
      if (res.success) {
        setInvoices((prev) => prev.filter((inv) => inv.billNo !== deleteTarget.billNo));
        setSelectedInvoice(null);
        setDeleteTarget(null);
      } else {
        setActionErrorBanner(res.message || 'Failed to delete invoice from Firebase');
        setDeleteTarget(null);
      }
    } catch (err) {
      console.error('Failed to delete invoice:', err);
      setActionErrorBanner('Failed to delete invoice. Please try again.');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Bulk delete paid bills in Firestore
  const handleBulkDeleteInvoices = async (
    billNumbers: string[]
  ): Promise<{ success: boolean; count: number; message?: string }> => {
    if (!hasActionAccess('canBulkDeletePaid')) {
      return { success: false, count: 0, message: 'Permission denied: You are not authorized to bulk delete invoices.' };
    }
    if (!billNumbers.length) return { success: true, count: 0 };
    try {
      const [res] = await Promise.all([
        firestoreService.bulkDeleteInvoices(billNumbers),
        api.bulkDeleteInvoices(billNumbers).catch((e) => console.warn('Server bulkDeleteInvoices sync:', e)),
      ]);
      if (res.success) {
        setInvoices((prev) => prev.filter((inv) => !billNumbers.includes(inv.billNo)));
        if (selectedInvoice && billNumbers.includes(selectedInvoice.billNo)) {
          setSelectedInvoice(null);
        }
        return { success: true, count: res.count };
      }
      return { success: false, count: 0, message: res.message || 'Failed to delete paid bills' };
    } catch (err: any) {
      console.error('Failed to bulk delete invoices:', err);
      return { success: false, count: 0, message: err.message || 'Failed to bulk delete invoices' };
    }
  };

  // Delete all invoices from database
  const handleDeleteAllInvoices = async (options: {
    deletePayments: boolean;
  }): Promise<{ success: boolean; count: number; paymentsCount?: number; message?: string }> => {
    if (!hasActionAccess('canDeleteAllInvoices')) {
      return { success: false, count: 0, message: 'Permission denied: Admin authorization required to purge database.' };
    }
    try {
      const [firestoreRes] = await Promise.all([
        firestoreService.deleteAllInvoices(options),
        api.deleteAllInvoices(options).catch((e) => console.warn('Server deleteAllInvoices sync:', e)),
      ]);

      if (firestoreRes.success) {
        setInvoices([]);
        if (options.deletePayments) {
          setPayments([]);
        }
        setSelectedInvoice(null);
        return firestoreRes;
      }
      return { success: false, count: 0, message: firestoreRes.message || 'Failed to delete all invoices' };
    } catch (err: any) {
      console.error('Failed to delete all invoices:', err);
      return { success: false, count: 0, message: err.message || 'Error occurred while purging database' };
    }
  };

  // Root management in Firestore
  const handleAddNewRoot = async (newRoot: string): Promise<boolean> => {
    if (!hasActionAccess('canManageRoots')) return false;
    try {
      const res = await firestoreService.addRoot(newRoot);
      if (res.success && res.data) {
        setRoots(res.data);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to add new root:', err);
      return false;
    }
  };

  const handleUpdateRoot = async (oldName: string, newName: string): Promise<boolean> => {
    if (!hasActionAccess('canManageRoots')) return false;
    try {
      const res = await firestoreService.updateRoot(oldName, newName);
      if (res.success && res.data) {
        setRoots(res.data.roots);
        await fetchFirestoreData(false);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to rename root:', err);
      return false;
    }
  };

  const handleDeleteRoot = async (
    rootName: string,
    options?: DeleteRootOptions
  ): Promise<boolean> => {
    if (!hasActionAccess('canManageRoots')) return false;
    try {
      const res = await firestoreService.deleteRoot(rootName, options);
      if (res.success && res.data) {
        setRoots(res.data);
        api.deleteRoot(rootName, options).catch((e) => console.warn('Server deleteRoot sync:', e));
        await fetchFirestoreData(false);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to delete root:', err);
      return false;
    }
  };

  const handleDeleteUnusedRoots = async (): Promise<boolean> => {
    if (!hasActionAccess('canManageRoots')) return false;
    try {
      const res = await firestoreService.deleteUnusedRoots(invoices);
      if (res.success && res.data) {
        setRoots(res.data);
        await fetchFirestoreData(false);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to delete unused roots:', err);
      return false;
    }
  };

  // Calculations for Dashboard
  const dashboardSummary: DashboardSummary = useMemo(() => {
    let totalBills = invoices.length;
    let totalBillAmount = 0;
    let totalAmountPaid = 0;
    let totalPendingAmount = 0;
    let paidBillsCount = 0;
    let partPaidBillsCount = 0;
    let pendingBillsCount = 0;

    const rootMap: {
      [root: string]: {
        totalAmount: number;
        paidAmount: number;
        pendingAmount: number;
        billCount: number;
        pendingCount: number;
      };
    } = {};

    roots.forEach((r) => {
      rootMap[r] = {
        totalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        billCount: 0,
        pendingCount: 0,
      };
    });

    invoices.forEach((inv) => {
      totalBillAmount += inv.billAmount || 0;
      totalAmountPaid += inv.amountPaid || 0;
      totalPendingAmount += inv.amountPending || 0;

      if (inv.status === 'Paid') {
        paidBillsCount++;
      } else if (inv.status === 'Part Paid') {
        partPaidBillsCount++;
      } else {
        pendingBillsCount++;
      }

      const r = inv.root || 'Unassigned';
      if (!rootMap[r]) {
        rootMap[r] = {
          totalAmount: 0,
          paidAmount: 0,
          pendingAmount: 0,
          billCount: 0,
          pendingCount: 0,
        };
      }
      rootMap[r].totalAmount += inv.billAmount || 0;
      rootMap[r].paidAmount += inv.amountPaid || 0;
      rootMap[r].pendingAmount += inv.amountPending || 0;
      rootMap[r].billCount += 1;
      if (inv.status !== 'Paid' && (inv.amountPending || 0) > 0) {
        rootMap[r].pendingCount += 1;
      }
    });

    const collectionRate = totalBillAmount > 0 ? (totalAmountPaid / totalBillAmount) * 100 : 0;

    const rootPending: RootPendingSummary[] = Object.keys(rootMap).map((root) => ({
      root,
      totalAmount: rootMap[root].totalAmount,
      paidAmount: rootMap[root].paidAmount,
      pendingAmount: rootMap[root].pendingAmount,
      billCount: rootMap[root].billCount,
      pendingCount: rootMap[root].pendingCount,
    }));

    return {
      totalBills,
      totalBillAmount,
      totalAmountPaid,
      totalPendingAmount,
      paidBillsCount,
      partPaidBillsCount,
      pendingBillsCount,
      collectionRate,
      rootPending,
    };
  }, [invoices, roots]);

  // Quick Pay from cards
  const handleQuickPayment = (billNo: string) => {
    if (!hasActionAccess('canRecordPayment')) return;
    setPaymentInitialBillNo(billNo);
    if (hasTabAccess('add_payment')) {
      setActiveScreen('add_payment');
    }
  };

  const handleProtectedNavigate = (screen: ActiveScreen) => {
    if (!hasTabAccess(screen)) return;
    if (screen === 'add_payment') {
      setPaymentInitialBillNo('');
    }
    setActiveScreen(screen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pendingCount = dashboardSummary.pendingBillsCount + dashboardSummary.partPaidBillsCount;

  // 1. Auth Loading state
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-300">Initializing Firebase Authentication...</p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated state -> Show Firebase Login & Registration Screen
  if (!currentUser) {
    return <AuthScreen />;
  }

  return (
    <div className="relative min-h-screen bg-stone-100/70 text-slate-900 font-sans flex antialiased overflow-x-hidden">
      {/* 5-Minute Inactivity Auto Sign-Out Manager */}
      <InactivityHandler />

      {/* Background Forest & Deers Wallpaper for the Web Dashboard */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src={dashboardForestBg}
          alt="Vintage Forest Wallpaper"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center scale-100"
        />
        {/* Soft, warm subtle overlay preserving the aesthetic forest trees and deer while ensuring great readability */}
        <div className="absolute inset-0 bg-stone-100/70 backdrop-blur-[0.5px]" />
      </div>

      {/* Desktop Navigation Sidebar */}
      <div className="relative z-10 hidden lg:block">
        <Sidebar
          activeScreen={activeScreen}
          onNavigate={handleProtectedNavigate}
          isSyncing={isSyncing}
          onSync={handleForceSync}
          onOpenFirebaseModal={() => setIsFirebaseModalOpen(true)}
          onOpenManageRoots={hasActionAccess('canManageRoots') ? () => setIsRootsModalOpen(true) : undefined}
          onOpenDownloadModal={
            hasActionAccess('canExportReports')
              ? () => {
                  setDownloadModalRoot('All');
                  setIsDownloadModalOpen(true);
                }
              : undefined
          }
          onOpenExportCenter={hasActionAccess('canExportReports') ? () => setIsExportCenterOpen(true) : undefined}
          onOpenApprovalsModal={isAdmin ? () => setIsApprovalsModalOpen(true) : undefined}
          pendingApprovalsCount={pendingApprovalsCount}
          pendingCount={pendingCount}
        />
      </div>

      {/* Main Container */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Mobile Header */}
        <Navbar
          isSyncing={isSyncing}
          onSync={handleForceSync}
          onOpenFirebaseModal={() => setIsFirebaseModalOpen(true)}
          onOpenExportCenter={() => hasActionAccess('canExportReports') && setIsExportCenterOpen(true)}
          onOpenApprovalsModal={() => isAdmin && setIsApprovalsModalOpen(true)}
          pendingApprovalsCount={pendingApprovalsCount}
        />

        {/* Dynamic Screen View */}
        <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8">
          {actionErrorBanner && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between">
              <span>{actionErrorBanner}</span>
              <button
                type="button"
                onClick={() => setActionErrorBanner(null)}
                className="underline text-red-700 hover:text-red-900 ml-3"
              >
                Dismiss
              </button>
            </div>
          )}

          {firstAllowedTab === null ? (
            <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200 shadow-sm p-8 text-center max-w-md mx-auto mt-12 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto font-bold text-lg">
                !
              </div>
              <h2 className="text-lg font-bold text-slate-900">No App Tabs Assigned</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your account (<strong>{currentUser.email}</strong>) currently has no enabled tabs. Please ask the administrator ({MASTER_ADMIN_EMAIL}) to grant tab access for your account.
              </p>
              <button
                type="button"
                onClick={logout}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
              >
                Sign Out
              </button>
            </div>
          ) : isLoading && invoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-sm font-semibold text-slate-500">Connecting to Firebase Cloud Firestore...</p>
            </div>
          ) : (
            <>
              {activeScreen === 'home' && hasTabAccess('home') && (
                <HomeScreen
                  summary={dashboardSummary}
                  recentInvoices={invoices}
                  onNavigate={handleProtectedNavigate}
                  onSelectInvoice={(inv) => setSelectedInvoice(inv)}
                  onQuickPayment={handleQuickPayment}
                  onOpenDownloadModal={(r) => {
                    if (!hasActionAccess('canExportReports')) return;
                    setDownloadModalRoot(r || 'All');
                    setIsDownloadModalOpen(true);
                  }}
                  onOpenExportCenter={() => hasActionAccess('canExportReports') && setIsExportCenterOpen(true)}
                  onOpenManageRoots={() => hasActionAccess('canManageRoots') && setIsRootsModalOpen(true)}
                />
              )}

              {activeScreen === 'all_bills' && hasTabAccess('all_bills') && (
                <AllBillsScreen
                  invoices={invoices}
                  roots={roots}
                  onSelectInvoice={(inv) => setSelectedInvoice(inv)}
                  onQuickPayment={handleQuickPayment}
                  onNavigateToAddInvoice={() => handleProtectedNavigate('add_invoice')}
                  onBulkDeletePaid={handleBulkDeleteInvoices}
                  onOpenDownloadModal={(r) => {
                    if (!hasActionAccess('canExportReports')) return;
                    setDownloadModalRoot(r || 'All');
                    setIsDownloadModalOpen(true);
                  }}
                />
              )}

              {activeScreen === 'pending_bills' && hasTabAccess('pending_bills') && (
                <PendingBillsScreen
                  invoices={invoices}
                  roots={roots}
                  onSelectInvoice={(inv) => setSelectedInvoice(inv)}
                  onQuickPayment={handleQuickPayment}
                  onOpenDownloadModal={(r) => {
                    if (!hasActionAccess('canExportReports')) return;
                    setDownloadModalRoot(r || 'All');
                    setIsDownloadModalOpen(true);
                  }}
                />
              )}

              {activeScreen === 'day_wise' && hasTabAccess('day_wise') && (
                <DayWiseSummaryScreen
                  invoices={invoices}
                  payments={payments}
                  roots={roots}
                  onSelectInvoice={(inv) => setSelectedInvoice(inv)}
                />
              )}

              {activeScreen === 'add_invoice' && hasTabAccess('add_invoice') && (
                <AddInvoiceScreen
                  roots={roots}
                  existingInvoices={invoices}
                  onSaveInvoice={handleSaveInvoice}
                  onAddNewRoot={handleAddNewRoot}
                  onNavigateToBills={() => handleProtectedNavigate('all_bills')}
                  onOpenManageRoots={() => hasActionAccess('canManageRoots') && setIsRootsModalOpen(true)}
                />
              )}

              {activeScreen === 'add_payment' && hasTabAccess('add_payment') && (
                <AddPaymentScreen
                  invoices={invoices}
                  initialBillNo={paymentInitialBillNo}
                  onRecordPayment={handleRecordPayment}
                  onNavigateToBills={() => handleProtectedNavigate('all_bills')}
                />
              )}

              {activeScreen === 'dashboard' && hasTabAccess('dashboard') && (
                <DashboardScreen summary={dashboardSummary} />
              )}

              {activeScreen === 'root_pending' && hasTabAccess('root_pending') && (
                <RootPendingScreen
                  rootPendingList={dashboardSummary.rootPending}
                  invoices={invoices}
                  onBack={() => handleProtectedNavigate(firstAllowedTab || 'home')}
                  onSelectInvoice={(inv) => setSelectedInvoice(inv)}
                  onQuickPayment={handleQuickPayment}
                  onOpenManageRoots={() => hasActionAccess('canManageRoots') && setIsRootsModalOpen(true)}
                  onOpenDownloadModal={(r) => {
                    if (!hasActionAccess('canExportReports')) return;
                    setDownloadModalRoot(r || 'All');
                    setIsDownloadModalOpen(true);
                  }}
                />
              )}

              {activeScreen === 'app_management' && hasTabAccess('app_management') && (
                <AppManagementScreen
                  invoices={invoices}
                  roots={roots}
                  pendingApprovalsCount={pendingApprovalsCount}
                  isSyncing={isSyncing}
                  onSync={handleForceSync}
                  onOpenFirebaseModal={() => setIsFirebaseModalOpen(true)}
                  onOpenExportCenter={() => hasActionAccess('canExportReports') && setIsExportCenterOpen(true)}
                  onOpenManageRoots={() => hasActionAccess('canManageRoots') && setIsRootsModalOpen(true)}
                  onOpenApprovalsModal={() => isAdmin && setIsApprovalsModalOpen(true)}
                  onOpenDownloadModal={(r) => {
                    if (!hasActionAccess('canExportReports')) return;
                    setDownloadModalRoot(r || 'All');
                    setIsDownloadModalOpen(true);
                  }}
                  onOpenBulkDeletePaid={
                    hasActionAccess('canBulkDeletePaid')
                      ? () => setIsBulkDeletePaidModalOpen(true)
                      : undefined
                  }
                  onOpenDeleteAllInvoices={
                    hasActionAccess('canDeleteAllInvoices')
                      ? () => setIsDeleteAllInvoicesModalOpen(true)
                      : undefined
                  }
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <BottomNav
        activeScreen={activeScreen}
        onNavigate={handleProtectedNavigate}
        pendingCount={pendingCount}
        pendingApprovalsCount={pendingApprovalsCount}
      />

      {/* Invoice Details Modal */}
      <InvoiceDetailsModal
        invoice={selectedInvoice}
        roots={roots}
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        onOpenPaymentForInvoice={(billNo) => {
          setSelectedInvoice(null);
          handleQuickPayment(billNo);
        }}
        onUpdateInvoice={handleUpdateInvoice}
        onDeleteRequest={(inv) => {
          if (hasActionAccess('canDeleteInvoice')) {
            setDeleteTarget(inv);
          }
        }}
      />

      {/* Delete Confirmation Popup */}
      {hasActionAccess('canDeleteInvoice') && (
        <DeleteConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title="Delete Invoice Confirmation"
          message="Are you sure you want to delete this invoice from Firebase?"
          billNo={deleteTarget?.billNo}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
          isDeleting={isDeleting}
        />
      )}

      {/* Manage Roots Modal */}
      {hasActionAccess('canManageRoots') && (
        <ManageRootsModal
          isOpen={isRootsModalOpen}
          onClose={() => setIsRootsModalOpen(false)}
          roots={roots}
          invoices={invoices}
          onAddNewRoot={handleAddNewRoot}
          onUpdateRoot={handleUpdateRoot}
          onDeleteRoot={handleDeleteRoot}
          onDeleteUnusedRoots={handleDeleteUnusedRoots}
        />
      )}

      {/* Download Root-Wise Pending Bills Modal */}
      {hasActionAccess('canExportReports') && (
        <DownloadPendingBillsModal
          isOpen={isDownloadModalOpen}
          onClose={() => setIsDownloadModalOpen(false)}
          roots={roots}
          invoices={invoices}
          defaultRoot={downloadModalRoot}
        />
      )}

      {/* Export & Download Center Modal */}
      {hasActionAccess('canExportReports') && (
        <ExportCenterModal
          isOpen={isExportCenterOpen}
          onClose={() => setIsExportCenterOpen(false)}
          invoices={invoices}
          roots={roots}
        />
      )}

      {/* Firebase Cloud Database Status Modal */}
      <FirebaseStatusModal
        isOpen={isFirebaseModalOpen}
        onClose={() => setIsFirebaseModalOpen(false)}
        totalInvoices={invoices.length}
        totalRoots={roots.length}
        onRefresh={handleForceSync}
      />

      {/* Admin User Approvals & Access Control Modal */}
      {isAdmin && (
        <UserApprovalsModal
          isOpen={isApprovalsModalOpen}
          onClose={() => setIsApprovalsModalOpen(false)}
          pendingCount={pendingApprovalsCount}
          onRefreshPendingCount={async () => {
            const list = await firestoreService.getPendingApprovals();
            setPendingApprovalsCount(list.length);
          }}
        />
      )}

      {/* Delete All Invoices From Database Confirmation Modal */}
      {hasActionAccess('canDeleteAllInvoices') && (
        <DeleteAllInvoicesModal
          isOpen={isDeleteAllInvoicesModalOpen}
          onClose={() => setIsDeleteAllInvoicesModalOpen(false)}
          invoices={invoices}
          onConfirmDeleteAll={handleDeleteAllInvoices}
        />
      )}

      {/* Bulk Delete Settled Paid Bills Modal */}
      {hasActionAccess('canBulkDeletePaid') && (
        <BulkDeletePaidModal
          isOpen={isBulkDeletePaidModalOpen}
          onClose={() => setIsBulkDeletePaidModalOpen(false)}
          invoices={invoices}
          roots={roots}
          onConfirmBulkDelete={handleBulkDeleteInvoices}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
