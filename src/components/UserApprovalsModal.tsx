import React, { useState, useEffect } from 'react';
import {
  Users,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Clock,
  Mail,
  AlertCircle,
  X,
  Trash2,
  UserCheck,
  Search,
  RefreshCw,
  Shield,
  Sliders,
  Lock,
  Check,
  LayoutGrid,
  Edit3,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { firestoreService } from '../services/firestoreService';
import { useAuth, MASTER_ADMIN_EMAIL } from '../context/AuthContext';
import { UserActionPermissions, UserPermissions, UserRole, UserTabPermissions } from '../types';
import {
  APP_ACTION_DEFINITIONS,
  APP_TAB_DEFINITIONS,
  countEnabledTabs,
  FULL_USER_PERMISSIONS,
  getDefaultPermissionsForRole,
  getPresetPermissions,
  resolveUserPermissions,
} from '../utils/permissions';

interface UserApprovalsModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingCount: number;
  onRefreshPendingCount?: () => void;
}

interface UserTarget {
  id: string;
  uid?: string;
  email: string;
  displayName?: string;
  role?: string;
}

export const UserApprovalsModal: React.FC<UserApprovalsModalProps> = ({
  isOpen,
  onClose,
  pendingCount: _pendingCount,
  onRefreshPendingCount,
}) => {
  const { currentUser } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pending' | 'approved'>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);
  const [notificationMsg, setNotificationMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // In-modal confirmation dialog states (avoids browser dialogs in iframes)
  const [userToDelete, setUserToDelete] = useState<UserTarget | null>(null);
  const [userToDecline, setUserToDecline] = useState<UserTarget | null>(null);

  // Granular permissions editor state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<UserRole>('staff');
  const [draftPermissions, setDraftPermissions] = useState<UserPermissions>(
    getDefaultPermissionsForRole('staff')
  );

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const all = await firestoreService.getAllUsers();
      setUsers(all);
    } catch (err) {
      console.error('Error loading users for approval modal:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadUsers();
      setNotificationMsg(null);
      setUserToDelete(null);
      setUserToDecline(null);
      setEditingUserId(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const pendingUsers = users.filter((u) => {
    const isMaster = (u.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();
    if (isMaster) return false;
    return u.approvalStatus === 'pending' || u.isApproved === false;
  });

  const approvedUsers = users.filter((u) => {
    const isMaster = (u.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();
    return isMaster || (u.approvalStatus === 'approved' && u.isApproved !== false);
  });

  const displayedList = (activeTab === 'pending' ? pendingUsers : approvedUsers).filter((u) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      (u.displayName || '').toLowerCase().includes(term) ||
      (u.email || '').toLowerCase().includes(term) ||
      (u.role || '').toLowerCase().includes(term)
    );
  });

  const openAccessEditor = (user: any, targetDocId: string) => {
    if (editingUserId === targetDocId) {
      setEditingUserId(null);
      return;
    }
    const role: UserRole = (user.role as UserRole) || 'staff';
    const resolved = resolveUserPermissions(role, user.permissions, false);
    setEditingUserId(targetDocId);
    setDraftRole(role);
    setDraftPermissions(resolved);
    setNotificationMsg(null);
  };

  const handleDraftRoleChange = (newRole: UserRole) => {
    setDraftRole(newRole);
    setDraftPermissions(getDefaultPermissionsForRole(newRole));
  };

  const toggleTabPermission = (tabKey: keyof UserTabPermissions) => {
    setDraftPermissions((prev) => ({
      ...prev,
      tabs: {
        ...prev.tabs,
        [tabKey]: !prev.tabs[tabKey],
      },
    }));
  };

  const toggleActionPermission = (actionKey: keyof UserActionPermissions) => {
    setDraftPermissions((prev) => ({
      ...prev,
      actions: {
        ...prev.actions,
        [actionKey]: !prev.actions[actionKey],
      },
    }));
  };

  const setAllTabs = (enabled: boolean) => {
    setDraftPermissions((prev) => {
      const updatedTabs = { ...prev.tabs };
      for (const def of APP_TAB_DEFINITIONS) {
        updatedTabs[def.key] = enabled;
      }
      return {
        ...prev,
        tabs: updatedTabs,
      };
    });
  };

  const handleApprove = async (
    targetId: string,
    userEmail: string,
    userName: string,
    role: UserRole,
    customPermissions?: UserPermissions
  ) => {
    setActionInProgressId(targetId);
    setNotificationMsg(null);
    try {
      const permissionsToSave = customPermissions
        ? resolveUserPermissions(role, customPermissions, role === 'admin')
        : getDefaultPermissionsForRole(role);

      const res = await firestoreService.approveUser(
        targetId,
        role,
        currentUser?.email || MASTER_ADMIN_EMAIL,
        permissionsToSave
      );
      if (res.success) {
        setNotificationMsg({
          type: 'success',
          text: `Account for ${userName} (${userEmail}) approved as ${role.toUpperCase()} with configured access!`,
        });
        setEditingUserId(null);
        await loadUsers();
        if (onRefreshPendingCount) onRefreshPendingCount();
      } else {
        setNotificationMsg({ type: 'error', text: res.message || 'Approval failed.' });
      }
    } catch (e: any) {
      setNotificationMsg({ type: 'error', text: e.message || 'Failed to approve.' });
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleSaveUserAccess = async (
    targetId: string,
    userEmail: string,
    userName: string
  ) => {
    setActionInProgressId(targetId);
    setNotificationMsg(null);
    try {
      const res = await firestoreService.updateUserAccess(
        targetId,
        draftRole,
        draftPermissions,
        currentUser?.email || MASTER_ADMIN_EMAIL,
        userEmail
      );
      if (res.success) {
        setNotificationMsg({
          type: 'success',
          text: `Updated access permissions for ${userName} (${userEmail}). Changes apply immediately.`,
        });
        setEditingUserId(null);
        await loadUsers();
      } else {
        setNotificationMsg({ type: 'error', text: res.message || 'Failed to update access.' });
      }
    } catch (e: any) {
      setNotificationMsg({ type: 'error', text: e.message || 'Failed to save access permissions.' });
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleQuickRoleChange = async (
    targetId: string,
    userEmail: string,
    userName: string,
    newRole: UserRole
  ) => {
    setActionInProgressId(targetId);
    setNotificationMsg(null);
    try {
      const defaultPerms = getDefaultPermissionsForRole(newRole);
      const res = await firestoreService.updateUserAccess(
        targetId,
        newRole,
        defaultPerms,
        currentUser?.email || MASTER_ADMIN_EMAIL,
        userEmail
      );
      if (res.success) {
        setNotificationMsg({
          type: 'success',
          text: `Updated ${userName} role to ${newRole.toUpperCase()} with ${newRole} default permissions.`,
        });
        if (editingUserId === targetId) {
          setDraftRole(newRole);
          setDraftPermissions(defaultPerms);
        }
        await loadUsers();
      } else {
        setNotificationMsg({ type: 'error', text: res.message || 'Failed to update role.' });
      }
    } catch (e: any) {
      setNotificationMsg({ type: 'error', text: e.message || 'Failed to update role.' });
    } finally {
      setActionInProgressId(null);
    }
  };

  const confirmDeclineUser = async () => {
    if (!userToDecline) return;
    const { id, uid, email, displayName } = userToDecline;
    const targetId = id || uid || email;

    setActionInProgressId(targetId);
    setNotificationMsg(null);
    setUserToDecline(null);

    try {
      const res = await firestoreService.rejectUser(targetId, 'Declined by administrator');
      if (res.success) {
        setNotificationMsg({
          type: 'success',
          text: `Registration for ${displayName || email} (${email}) has been declined.`,
        });
        await loadUsers();
        if (onRefreshPendingCount) onRefreshPendingCount();
      } else {
        setNotificationMsg({ type: 'error', text: res.message || 'Decline failed.' });
      }
    } catch (e: any) {
      setNotificationMsg({ type: 'error', text: e.message || 'Failed to decline user.' });
    } finally {
      setActionInProgressId(null);
    }
  };

  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    const { id, uid, email, displayName } = userToDelete;

    if (email.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()) {
      setNotificationMsg({
        type: 'error',
        text: 'Master administrator account cannot be deleted.',
      });
      setUserToDelete(null);
      return;
    }

    const targetId = id || uid || email;
    setActionInProgressId(targetId);
    setNotificationMsg(null);
    setUserToDelete(null);

    try {
      const res = await firestoreService.deleteUserAccount(targetId, email);
      if (res.success) {
        setNotificationMsg({
          type: 'success',
          text: `Account for ${displayName || email} (${email}) was permanently deleted.`,
        });
        if (editingUserId === targetId) setEditingUserId(null);
        await loadUsers();
        if (onRefreshPendingCount) onRefreshPendingCount();
      } else {
        setNotificationMsg({
          type: 'error',
          text: res.message || 'Failed to delete user account.',
        });
      }
    } catch (e: any) {
      console.error('Delete user error:', e);
      setNotificationMsg({
        type: 'error',
        text: e.message || 'An error occurred while deleting the user.',
      });
    } finally {
      setActionInProgressId(null);
    }
  };

  const openEmailToUser = (userEmail: string, userName: string) => {
    const subject = encodeURIComponent('Your Vijaya Agencies Distribution Account is Approved');
    const body = encodeURIComponent(
      `Hello ${userName},\n\nYour account on Vijaya Agencies Distribution Portal has been approved by administrator.\n\nYou can now log in at any time with your registered credentials.\n\nBest regards,\nVijaya Agencies Administration`
    );
    window.open(`mailto:${userEmail}?subject=${subject}&body=${body}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <span>User Access & Permissions</span>
                {pendingUsers.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                    {pendingUsers.length} Pending
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500">
                Approve accounts & assign per-user app tab visibility, edit, and delete permissions
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Notification Banner */}
        {notificationMsg && (
          <div
            className={`mx-6 mt-4 p-3 rounded-xl text-xs flex items-center justify-between animate-in fade-in ${
              notificationMsg.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {notificationMsg.type === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span className="font-medium">{notificationMsg.text}</span>
            </div>
            <button
              onClick={() => setNotificationMsg(null)}
              className="text-xs opacity-70 hover:opacity-100 underline ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* IN-MODAL CONFIRMATION DIALOG: DELETE ACCOUNT */}
        {userToDelete && (
          <div className="mx-6 mt-4 p-4 rounded-xl bg-red-50 border border-red-200 text-slate-800 space-y-3 animate-in fade-in">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-red-900">Permanently Delete Account?</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Are you sure you want to remove the account for{' '}
                  <strong className="text-slate-900">{userToDelete.displayName || userToDelete.email}</strong> (
                  <span className="font-mono text-red-700">{userToDelete.email}</span>)?
                  This will revoke their access to Vijaya Agencies immediately.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteUser}
                disabled={!!actionInProgressId}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                {actionInProgressId ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Yes, Delete Account</span>
              </button>
            </div>
          </div>
        )}

        {/* IN-MODAL CONFIRMATION DIALOG: DECLINE REGISTRATION */}
        {userToDecline && (
          <div className="mx-6 mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-slate-800 space-y-3 animate-in fade-in">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <XCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-amber-900">Decline User Registration?</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Decline registration request for{' '}
                  <strong className="text-slate-900">{userToDecline.displayName || userToDecline.email}</strong> (
                  <span className="font-mono text-amber-800">{userToDecline.email}</span>)?
                  Their status will be set to rejected.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUserToDecline(null)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeclineUser}
                disabled={!!actionInProgressId}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                {actionInProgressId ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                <span>Decline Registration</span>
              </button>
            </div>
          </div>
        )}

        {/* Tabs & Search */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => {
                setActiveTab('pending');
                setEditingUserId(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'pending'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Pending Approvals</span>
              {pendingUsers.length > 0 && (
                <span className="px-1.5 py-0.2 bg-amber-500 text-white rounded-full text-[10px]">
                  {pendingUsers.length}
                </span>
              )}
            </button>
            <button
              onClick={() => {
                setActiveTab('approved');
                setEditingUserId(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'approved'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Approved Users & Access</span>
              <span className="px-1.5 py-0.2 bg-slate-200 text-slate-700 rounded-full text-[10px]">
                {approvedUsers.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search users..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={loadUsers}
              disabled={isLoading}
              title="Refresh users"
              className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {isLoading ? (
            <div className="py-12 text-center">
              <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs text-slate-500">Loading user accounts...</p>
            </div>
          ) : displayedList.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                <Users className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {activeTab === 'pending'
                  ? 'No pending registration requests'
                  : 'No approved users matching search'}
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                {activeTab === 'pending'
                  ? 'When a new employee or staff registers an account, their approval request will appear here.'
                  : 'Try searching with a different name or email.'}
              </p>
            </div>
          ) : (
            displayedList.map((user) => {
              const isMaster = (user.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();
              const isPending = user.approvalStatus === 'pending' || !user.isApproved;
              const targetDocId = user.id || user.uid;
              const isBusy = actionInProgressId === targetDocId || actionInProgressId === user.email;
              const isEditingThis = editingUserId === targetDocId;
              const userRole: UserRole = isMaster ? 'admin' : ((user.role as UserRole) || 'staff');
              const resolvedPerms = isMaster
                ? FULL_USER_PERMISSIONS
                : resolveUserPermissions(userRole, user.permissions, false);
              const enabledTabCount = countEnabledTabs(resolvedPerms);

              return (
                <div
                  key={targetDocId || user.email}
                  className={`p-4 rounded-xl border transition-all ${
                    isPending
                      ? 'border-amber-200 bg-amber-50/40'
                      : isEditingThis
                      ? 'border-blue-300 bg-blue-50/20 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300 shadow-2xs'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start space-x-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                          isMaster
                            ? 'bg-purple-600 text-white shadow-xs'
                            : isPending
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        {(user.displayName || user.email || 'U')[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold text-slate-800">
                            {user.displayName || 'Unnamed User'}
                          </h4>
                          {isMaster && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              Master Admin
                            </span>
                          )}
                          {!isMaster && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                userRole === 'admin'
                                  ? 'bg-purple-100 text-purple-800'
                                  : userRole === 'manager'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {userRole.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 font-mono mt-0.5">{user.email}</p>

                        {/* Compact Permission Summary Chips for Approved Users */}
                        {!isPending && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                              Tabs: {enabledTabCount}/{APP_TAB_DEFINITIONS.length}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                resolvedPerms.actions.canEditInvoice
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              Edit: {resolvedPerms.actions.canEditInvoice ? 'Yes' : 'No'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                resolvedPerms.actions.canDeleteInvoice || resolvedPerms.actions.canBulkDeletePaid
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              Delete:{' '}
                              {resolvedPerms.actions.canDeleteInvoice || resolvedPerms.actions.canBulkDeletePaid
                                ? 'Yes'
                                : 'No'}
                            </span>
                          </div>
                        )}

                        {isPending && (
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                            <Clock className="w-3 h-3" />
                            <span>
                              {user.createdAt
                                ? new Date(user.createdAt).toLocaleString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Registered'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      {isPending ? (
                        <>
                          {/* Quick Approve Staff */}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprove(
                                targetDocId,
                                user.email,
                                user.displayName || user.email,
                                'staff'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 shadow-xs disabled:opacity-50"
                            title="Approve as Staff with default access"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Staff</span>
                          </button>

                          {/* Quick Approve Manager */}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprove(
                                targetDocId,
                                user.email,
                                user.displayName || user.email,
                                'manager'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 shadow-xs disabled:opacity-50"
                            title="Approve as Manager with default access"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>Manager</span>
                          </button>

                          {/* Customize Access Before Approving */}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openAccessEditor(user, targetDocId)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1 disabled:opacity-50 ${
                              isEditingThis
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white border-blue-200 text-blue-700 hover:bg-blue-50'
                            }`}
                            title="Customize tab visibility and edit/delete access before approving"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>Custom Access</span>
                          </button>

                          {/* Decline button */}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setUserToDecline({
                                id: user.id || targetDocId,
                                uid: user.uid,
                                email: user.email,
                                displayName: user.displayName,
                              })
                            }
                            className="px-2 py-1.5 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-100 text-xs font-semibold transition-colors flex items-center gap-1 disabled:opacity-50"
                            title="Decline registration"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>

                          {/* Delete option for pending user */}
                          {!isMaster && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setUserToDelete({
                                  id: user.id || targetDocId,
                                  uid: user.uid,
                                  email: user.email,
                                  displayName: user.displayName,
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors border border-transparent hover:border-red-200"
                              title="Permanently delete user record"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          {/* Configure Tab & Edit/Delete Access */}
                          {!isMaster ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openAccessEditor(user, targetDocId)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border ${
                                isEditingThis
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                  : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                              }`}
                              title="Configure app tabs, edit, and delete permissions"
                            >
                              <Sliders className="w-3.5 h-3.5" />
                              <span>Access Control</span>
                              {isEditingThis ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              <span>Full Permanent Access</span>
                            </span>
                          )}

                          {/* Notify Email */}
                          <button
                            type="button"
                            onClick={() =>
                              openEmailToUser(user.email, user.displayName || user.email)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors flex items-center gap-1"
                            title="Send confirmation email"
                          >
                            <Mail className="w-3.5 h-3.5 text-blue-600" />
                            <span>Email</span>
                          </button>

                          {/* Quick Role Switch for approved user */}
                          {!isMaster && (
                            <select
                              disabled={isBusy}
                              value={userRole}
                              onChange={(e) =>
                                handleQuickRoleChange(
                                  targetDocId,
                                  user.email,
                                  user.displayName || user.email,
                                  e.target.value as UserRole
                                )
                              }
                              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                              title="Switch role preset"
                            >
                              <option value="staff">Staff</option>
                              <option value="manager">Manager</option>
                              <option value="admin">Admin</option>
                            </select>
                          )}

                          {/* Delete option for approved user */}
                          {!isMaster && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setUserToDelete({
                                  id: user.id || targetDocId,
                                  uid: user.uid,
                                  email: user.email,
                                  displayName: user.displayName,
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors border border-transparent hover:border-red-200"
                              title="Delete user account"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* EXPANDED GRANULAR PERMISSION EDITOR */}
                  {isEditingThis && !isMaster && (
                    <div className="mt-4 pt-4 border-t border-slate-200 space-y-4 animate-fadeIn">
                      {/* Role & Quick Presets Row */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-500 uppercase">Role:</span>
                          {(['staff', 'manager', 'admin'] as UserRole[]).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => handleDraftRoleChange(r)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase transition-all ${
                                draftRole === r
                                  ? r === 'admin'
                                    ? 'bg-purple-600 text-white shadow-xs'
                                    : r === 'manager'
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'bg-slate-800 text-white shadow-xs'
                                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>

                        {draftRole !== 'admin' && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Presets:</span>
                            <button
                              type="button"
                              onClick={() => setDraftPermissions(getPresetPermissions('view_only'))}
                              className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                              View Only
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftPermissions(getPresetPermissions('billing_collection'))}
                              className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                              Billing & Pay
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftPermissions(getPresetPermissions('editor'))}
                              className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                              Edit & Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftPermissions(getPresetPermissions('full_access'))}
                              className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                              Full Tabs
                            </button>
                          </div>
                        )}
                      </div>

                      {draftRole === 'admin' ? (
                        <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 flex items-start gap-2.5">
                          <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">Administrator Role Selected</p>
                            <p className="text-purple-700 mt-0.5">
                              Administrators automatically have access to all app tabs, editing, deleting, database management, and user approvals. Switch to Staff or Manager above to restrict specific tabs or edit/delete actions.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* App Tabs Visibility */}
                          <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                              <div className="flex items-center gap-1.5">
                                <LayoutGrid className="w-4 h-4 text-blue-600" />
                                <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                  App Tabs Access
                                </h5>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] font-semibold">
                                <button
                                  type="button"
                                  onClick={() => setAllTabs(true)}
                                  className="text-blue-600 hover:underline"
                                >
                                  All
                                </button>
                                <span className="text-slate-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setAllTabs(false)}
                                  className="text-slate-500 hover:underline"
                                >
                                  None
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {APP_TAB_DEFINITIONS.map((tab) => {
                                const checked = Boolean(draftPermissions.tabs[tab.key]);
                                return (
                                  <label
                                    key={tab.key}
                                    className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                                      checked
                                        ? 'bg-blue-50/60 border-blue-200'
                                        : 'bg-slate-50/50 border-slate-100 hover:bg-slate-50'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleTabPermission(tab.key)}
                                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <div className="min-w-0">
                                      <span className="block text-xs font-bold text-slate-800">
                                        {tab.label}
                                      </span>
                                      <span className="block text-[10px] text-slate-500 leading-tight">
                                        {tab.description}
                                      </span>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          {/* Edit, Delete & Operations Permissions */}
                          <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                              <div className="flex items-center gap-1.5">
                                <Edit3 className="w-4 h-4 text-rose-600" />
                                <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                  Edit, Delete & Actions
                                </h5>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {APP_ACTION_DEFINITIONS.map((action) => {
                                const checked = Boolean(draftPermissions.actions[action.key]);
                                const isDestructive = action.category === 'edit_delete';
                                return (
                                  <label
                                    key={action.key}
                                    className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                                      checked
                                        ? isDestructive
                                          ? 'bg-rose-50/60 border-rose-200'
                                          : 'bg-emerald-50/60 border-emerald-200'
                                        : 'bg-slate-50/50 border-slate-100 hover:bg-slate-50'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleActionPermission(action.key)}
                                      className={`mt-0.5 rounded border-slate-300 ${
                                        isDestructive
                                          ? 'text-rose-600 focus:ring-rose-500'
                                          : 'text-emerald-600 focus:ring-emerald-500'
                                      }`}
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-slate-800">
                                          {action.label}
                                        </span>
                                        {isDestructive && (
                                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-rose-100 text-rose-700">
                                            Edit/Delete
                                          </span>
                                        )}
                                      </div>
                                      <span className="block text-[10px] text-slate-500 leading-tight">
                                        {action.description}
                                      </span>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Save / Approve Footer */}
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setEditingUserId(null)}
                          disabled={isBusy}
                          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
                        >
                          Cancel
                        </button>
                        {isPending ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprove(
                                targetDocId,
                                user.email,
                                user.displayName || user.email,
                                draftRole,
                                draftPermissions
                              )
                            }
                            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Approve With Selected Access</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleSaveUserAccess(
                                targetDocId,
                                user.email,
                                user.displayName || user.email
                              )
                            }
                            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Save Access Permissions</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Master Admin: <strong className="text-slate-700">{MASTER_ADMIN_EMAIL}</strong>
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
