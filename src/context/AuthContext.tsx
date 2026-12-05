import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile,
  signInWithPopup,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
  updateDoc,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider } from '../lib/firebase';
import {
  ActiveScreen,
  UserActionPermissions,
  UserPermissions,
  UserRole,
} from '../types';
import {
  getDefaultPermissionsForRole,
  isTabAllowed,
  resolveUserPermissions,
} from '../utils/permissions';

export const MASTER_ADMIN_EMAIL = 'snreddy.it@gmail.com';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
}

export interface AppUserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  permissions?: UserPermissions;
  photoURL?: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  isApproved: boolean;
  createdAt?: string;
  lastLogin?: string;
  approvedAt?: string;
  approvedBy?: string;
}

export interface AuthResult {
  success: boolean;
  error?: string;
  isPendingApproval?: boolean;
  pendingEmail?: string;
  pendingName?: string;
  message?: string;
}

interface AuthContextType {
  currentUser: AuthUser | null;
  userProfile: AppUserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  permissions: UserPermissions;
  hasTabAccess: (screen: ActiveScreen) => boolean;
  hasActionAccess: (action: keyof UserActionPermissions) => boolean;
  loginWithEmail: (email: string, pass: string) => Promise<AuthResult>;
  registerWithEmail: (email: string, pass: string, name: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; message?: string }>;
  verifyResetCode: (codeOrLink: string) => Promise<{ success: boolean; email?: string; error?: string }>;
  confirmResetWithCode: (codeOrLink: string, newPass: string) => Promise<AuthResult>;
  resetPasswordWithSecurity: (
    email: string,
    method: 'pin' | 'question',
    verificationValue: string,
    newPass: string
  ) => Promise<AuthResult>;
  refreshUserProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SESSION_KEY = 'va_session_auth_profile';
const LEGACY_STORAGE_KEY = 'va_firebase_auth_session';

function cleanFirestoreObject<T extends Record<string, any>>(obj: T): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      result[key] = val;
    }
  }
  return result;
}

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password.trim() + '_vijaya_salt_2026');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [userProfile, setUserProfile] = useState<AppUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Sync profile from Firestore or create one
  const syncUserProfile = async (user: AuthUser): Promise<AuthResult> => {
    try {
      const cleanEmail = (user.email || '').trim().toLowerCase();
      const isMasterAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();

      const userDocRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userDocRef);
      let targetRef = userDocRef;
      let data: any = null;

      if (userSnap.exists()) {
        data = userSnap.data();
      } else if (cleanEmail) {
        const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
        const snap = await getDocs(q);
        if (!snap.empty) {
          targetRef = snap.docs[0].ref;
          data = snap.docs[0].data();
        }
      }

      if (data) {
        if (data.approvalStatus === 'rejected') {
          sessionStorage.removeItem(SESSION_KEY);
          try {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          } catch {
            // ignore
          }
          setCurrentUser(null);
          setUserProfile(null);
          return {
            success: false,
            error: `Your account registration was declined by the administrator (${MASTER_ADMIN_EMAIL}).`,
          };
        }

        const isApproved = isMasterAdmin ? true : data.isApproved !== false && data.approvalStatus !== 'pending';
        const approvalStatus = isMasterAdmin ? 'approved' : (data.approvalStatus || (isApproved ? 'approved' : 'pending'));

        if (!isApproved) {
          sessionStorage.removeItem(SESSION_KEY);
          try {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          } catch {
            // ignore
          }
          setCurrentUser(null);
          setUserProfile(null);
          return {
            success: false,
            isPendingApproval: true,
            pendingEmail: cleanEmail,
            pendingName: data.displayName || user.displayName || cleanEmail,
            error: `Your account is pending administrator approval. An email notification has been dispatched to ${MASTER_ADMIN_EMAIL}.`,
          };
        }

        const effectiveRole: UserRole = isMasterAdmin ? 'admin' : data.role || 'staff';
        const effectivePermissions = resolveUserPermissions(effectiveRole, data.permissions, isMasterAdmin);

        const profile: AppUserProfile = {
          uid: data.uid || user.uid,
          email: user.email || data.email,
          displayName: data.displayName || user.displayName || 'Authorized User',
          role: effectiveRole,
          permissions: effectivePermissions,
          photoURL: user.photoURL || data.photoURL || null,
          approvalStatus: 'approved',
          isApproved: true,
          createdAt: data.createdAt,
          lastLogin: new Date().toISOString(),
          approvedAt: data.approvedAt,
          approvedBy: data.approvedBy,
        };

        await updateDoc(
          targetRef,
          cleanFirestoreObject({
            lastLogin: new Date().toISOString(),
            photoURL: user.photoURL || data.photoURL || null,
            displayName: data.displayName || user.displayName || 'Authorized User',
          })
        );

        setCurrentUser({
          uid: profile.uid,
          email: profile.email,
          displayName: profile.displayName,
          photoURL: profile.photoURL,
        });
        setUserProfile(profile);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(profile));
        sessionStorage.setItem('va_last_activity_timestamp', String(Date.now()));
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore
        }
        return { success: true };
      } else {
        const uid = user.uid;
        const initialRole: UserRole = isMasterAdmin ? 'admin' : 'staff';
        const initialPermissions = getDefaultPermissionsForRole(initialRole);
        const newProfileData: Record<string, any> = {
          uid,
          email: cleanEmail,
          displayName: user.displayName || cleanEmail.split('@')[0] || 'Vijaya Staff',
          role: initialRole,
          permissions: initialPermissions,
          approvalStatus: isMasterAdmin ? 'approved' : 'pending',
          isApproved: isMasterAdmin,
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString(),
        };
        if (user.photoURL) {
          newProfileData.photoURL = user.photoURL;
        }

        await setDoc(userDocRef, cleanFirestoreObject(newProfileData));

        if (!isMasterAdmin) {
          try {
            await setDoc(
              doc(db, 'user_approvals', uid),
              cleanFirestoreObject({
                id: uid,
                uid,
                email: cleanEmail,
                displayName: newProfileData.displayName,
                role: 'staff',
                requestedAt: new Date().toISOString(),
                status: 'pending',
                photoURL: user.photoURL || null,
              })
            );
          } catch (appErr) {
            console.warn('Could not record approval document:', appErr);
          }

          sessionStorage.removeItem(SESSION_KEY);
          try {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          } catch {
            // ignore
          }
          setCurrentUser(null);
          setUserProfile(null);
          return {
            success: false,
            isPendingApproval: true,
            pendingEmail: cleanEmail,
            pendingName: newProfileData.displayName,
            error: `Your account is pending administrator approval. An email notification has been dispatched to ${MASTER_ADMIN_EMAIL}.`,
          };
        }

        const newProfile: AppUserProfile = {
          uid,
          email: cleanEmail,
          displayName: newProfileData.displayName,
          role: 'admin',
          permissions: initialPermissions,
          photoURL: user.photoURL || null,
          approvalStatus: 'approved',
          isApproved: true,
          createdAt: newProfileData.createdAt,
          lastLogin: newProfileData.lastLogin,
        };

        setCurrentUser({
          uid,
          email: cleanEmail,
          displayName: newProfile.displayName,
          photoURL: newProfile.photoURL,
        });
        setUserProfile(newProfile);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(newProfile));
        sessionStorage.setItem('va_last_activity_timestamp', String(Date.now()));
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore
        }
        return { success: true };
      }
    } catch (err: any) {
      console.warn('Could not sync user profile in Firestore:', err);
      return { success: false, error: err.message || 'Profile synchronization error.' };
    }
  };

  const refreshUserProfile = async () => {
    if (currentUser) {
      await syncUserProfile(currentUser);
    }
  };

  useEffect(() => {
    let isMounted = true;

    // Purge any legacy localStorage session from previous versions
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }

    // 1. Check tab/window sessionStorage (persists across page reloads, but destroyed on app/tab close)
    let hasValidSession = false;
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved) {
        const parsed: AppUserProfile = JSON.parse(saved);
        if (parsed && parsed.uid && parsed.email && parsed.isApproved !== false) {
          hasValidSession = true;
          setCurrentUser({
            uid: parsed.uid,
            email: parsed.email,
            displayName: parsed.displayName,
            photoURL: parsed.photoURL,
          });
          setUserProfile(parsed);
        } else {
          sessionStorage.removeItem(SESSION_KEY);
        }
      }
    } catch (e) {
      console.warn('Failed to parse cached auth session:', e);
    }

    // 2. Listen to Firebase native auth changes
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!isMounted) return;
      if (user) {
        // If the tab was opened fresh after the app was closed, sessionStorage is empty!
        // The user requirement specifies: "when ever i close the app, it automatically need to logout"
        const activeSession = sessionStorage.getItem(SESSION_KEY);
        if (!activeSession) {
          // Cold start without active session -> sign out of Firebase
          try {
            await signOut(auth);
          } catch {
            // ignore
          }
          if (isMounted) {
            setCurrentUser(null);
            setUserProfile(null);
            setLoading(false);
          }
          return;
        }

        const authUser: AuthUser = {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
        };
        await syncUserProfile(authUser);
      } else if (!hasValidSession) {
        setCurrentUser(null);
        setUserProfile(null);
      }
      setLoading(false);
    });

    const timer = setTimeout(() => {
      if (isMounted) setLoading(false);
    }, 800);

    return () => {
      isMounted = false;
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  // REGISTER USER WITH EMAIL APPROVAL WORKFLOW
  const registerWithEmail = async (email: string, pass: string, name: string): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please enter a valid email address.' };
    }
    if (pass.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }
    if (!cleanName) {
      return { success: false, error: 'Please enter your full name.' };
    }

    try {
      // 1. Check if email already registered in Firestore
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const existingData = snap.docs[0].data();
        if (existingData.approvalStatus === 'pending' || !existingData.isApproved) {
          return {
            success: false,
            isPendingApproval: true,
            pendingEmail: cleanEmail,
            error: `An account for ${cleanEmail} is already registered and waiting for approval from the administrator (${MASTER_ADMIN_EMAIL}).`,
          };
        }
        return { success: false, error: 'This email is already registered. Please sign in.' };
      }

      const isMasterAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();
      const initialRole: UserRole = isMasterAdmin ? 'admin' : 'staff';
      const initialPermissions = getDefaultPermissionsForRole(initialRole);
      const passwordHash = await hashPassword(pass);
      const uid = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);
      const userDocRef = doc(db, 'users', uid);

      const userDocData: Record<string, any> = {
        uid,
        email: cleanEmail,
        displayName: cleanName,
        role: initialRole,
        permissions: initialPermissions,
        approvalStatus: isMasterAdmin ? 'approved' : 'pending',
        isApproved: isMasterAdmin,
        createdAt: new Date().toISOString(),
        passwordHash,
      };

      if (isMasterAdmin) {
        userDocData.lastLogin = new Date().toISOString();
      }

      // Save user account in Firestore with no undefined fields
      await setDoc(userDocRef, cleanFirestoreObject(userDocData));

      const newProfile: AppUserProfile = {
        uid,
        email: cleanEmail,
        displayName: cleanName,
        role: initialRole,
        permissions: initialPermissions,
        approvalStatus: userDocData.approvalStatus,
        isApproved: isMasterAdmin,
        createdAt: userDocData.createdAt,
        lastLogin: userDocData.lastLogin || undefined,
      };

      // If master administrator, log them in directly
      if (isMasterAdmin) {
        const authUser: AuthUser = {
          uid,
          email: cleanEmail,
          displayName: cleanName,
        };
        setCurrentUser(authUser);
        setUserProfile(newProfile);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(newProfile));
        sessionStorage.setItem('va_last_activity_timestamp', String(Date.now()));
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore
        }
        return { success: true, isPendingApproval: false };
      }

      // Record approval request in user_approvals collection
      try {
        await setDoc(
          doc(db, 'user_approvals', uid),
          cleanFirestoreObject({
            id: uid,
            uid,
            email: cleanEmail,
            displayName: cleanName,
            status: 'pending',
            requestedAt: new Date().toISOString(),
            adminEmail: MASTER_ADMIN_EMAIL,
          })
        );
      } catch (appErr) {
        console.warn('Could not write user_approvals doc:', appErr);
      }

      // Notify administrator via backend API
      try {
        fetch('/api/auth/notify-new-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid,
            email: cleanEmail,
            displayName: cleanName,
            requestedAt: new Date().toISOString(),
          }),
        }).catch((e) => console.warn('Email notification fetch error:', e));
      } catch (err) {
        // non-blocking
      }

      // Clean session to ensure user cannot access without approval
      setCurrentUser(null);
      setUserProfile(null);
      sessionStorage.removeItem(SESSION_KEY);
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // ignore
      }

      return {
        success: true,
        isPendingApproval: true,
        pendingEmail: cleanEmail,
        pendingName: cleanName,
        message: `Your registration was submitted successfully. An approval request has been sent to the administrator (${MASTER_ADMIN_EMAIL}). You will be able to log in once approved.`,
      };
    } catch (firestoreErr: any) {
      console.error('Registration error:', firestoreErr);
      return {
        success: false,
        error: 'Registration error: ' + (firestoreErr.message || 'Please try again.'),
      };
    }
  };

  // LOGIN USER WITH APPROVAL VERIFICATION
  const loginWithEmail = async (email: string, pass: string): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !pass) {
      return { success: false, error: 'Please enter both email and password.' };
    }

    try {
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);

      if (!snap.empty) {
        const userDoc = snap.docs[0];
        const data = userDoc.data();
        const inputHash = await hashPassword(pass);
        const isMasterAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();

        // 1. Check Firestore stored passwordHash
        let passwordMatches = !!data.passwordHash && data.passwordHash === inputHash;

        // 2. If passwordHash was missing or didn't match, also test against Firebase Auth
        if (!passwordMatches) {
          try {
            await signInWithEmailAndPassword(auth, cleanEmail, pass);
            // Native Firebase Auth succeeded: sync this passwordHash to Firestore
            await updateDoc(userDoc.ref, { passwordHash: inputHash });
            passwordMatches = true;
          } catch (fbAuthErr) {
            // Check default master admin setup fallback
            if (isMasterAdmin && !data.passwordHash && (pass === 'admin123' || pass === 'Admin123')) {
              await updateDoc(userDoc.ref, { passwordHash: inputHash });
              passwordMatches = true;
            }
          }
        }

        if (!passwordMatches) {
          return {
            success: false,
            error: 'Invalid email or password. If you need to set or reset your password, click "Forgot Password" below.',
          };
        }

        // Check if account is rejected
        if (data.approvalStatus === 'rejected') {
          return {
            success: false,
            error: `Your account registration was declined by the administrator (${MASTER_ADMIN_EMAIL}).`,
          };
        }

        // Check if account is pending approval
        if (!isMasterAdmin && (data.approvalStatus === 'pending' || data.isApproved === false)) {
          return {
            success: false,
            isPendingApproval: true,
            pendingEmail: cleanEmail,
            pendingName: data.displayName || cleanEmail,
            error: `Your account is pending administrator approval. An email notification has been dispatched to ${MASTER_ADMIN_EMAIL}.`,
          };
        }

        // Account is approved!
        const effectiveRole: UserRole = isMasterAdmin ? 'admin' : data.role || 'staff';
        const effectivePermissions = resolveUserPermissions(effectiveRole, data.permissions, isMasterAdmin);

        const authUser: AuthUser = {
          uid: data.uid || userDoc.id,
          email: data.email,
          displayName: data.displayName || cleanEmail.split('@')[0],
          photoURL: data.photoURL,
        };
        const profile: AppUserProfile = {
          uid: authUser.uid,
          email: data.email,
          displayName: data.displayName || authUser.displayName,
          role: effectiveRole,
          permissions: effectivePermissions,
          photoURL: data.photoURL,
          approvalStatus: 'approved',
          isApproved: true,
          createdAt: data.createdAt,
          lastLogin: new Date().toISOString(),
          approvedAt: data.approvedAt,
          approvedBy: data.approvedBy,
        };

        await updateDoc(userDoc.ref, { lastLogin: new Date().toISOString() });
        setCurrentUser(authUser);
        setUserProfile(profile);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(profile));
        sessionStorage.setItem('va_last_activity_timestamp', String(Date.now()));
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore
        }
        return { success: true };
      }

      return {
        success: false,
        error: 'No account registered with this email. Please click "Create Account" to register.',
      };
    } catch (fsErr: any) {
      console.error('Firestore login error:', fsErr);
      return { success: false, error: fsErr.message || 'Login error occurred. Please try again.' };
    }
  };

  // SIGN IN WITH GOOGLE
  const signInWithGoogle = async (): Promise<AuthResult> => {
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const user = result.user;
      const authUser: AuthUser = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      };
      return await syncUserProfile(authUser);
    } catch (err: any) {
      console.warn('Google sign-in error:', err);
      let errorMsg = err.message || 'Google sign in failed.';
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/cancelled-popup-request') {
        errorMsg = 'Popup was blocked by the browser. Please allow popups or open the app in a new tab.';
      } else if (err.code === 'auth/popup-closed-by-user') {
        errorMsg = 'Sign in was cancelled.';
      } else if (err.code === 'auth/unauthorized-domain') {
        errorMsg = 'Domain not authorized in Firebase. Please ensure the domain is listed under Firebase Authentication Authorized Domains.';
      }
      return { success: false, error: errorMsg };
    }
  };

  // LOGOUT (clears session-only persistence so user is completely logged out)
  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (e) {
      // ignore
    }
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem('va_last_activity_timestamp');
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setUserProfile(null);
  }, []);

  // REAL-TIME FIRESTORE PERMISSION & ACCOUNT STATUS LISTENER
  // Ensures admin changes to staff tab visibility, edit/delete access, or account revocation take effect immediately.
  useEffect(() => {
    const cleanEmail = (currentUser?.email || '').trim().toLowerCase();
    if (!currentUser?.uid && !cleanEmail) return;

    const isMasterAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();
    const targetQuery = cleanEmail
      ? query(collection(db, 'users'), where('email', '==', cleanEmail))
      : query(collection(db, 'users'), where('uid', '==', currentUser.uid));

    let hadDoc = false;
    const unsubscribe = onSnapshot(
      targetQuery,
      (snapshot) => {
        if (snapshot.empty) {
          const wasRemoved = snapshot.docChanges().some((c) => c.type === 'removed');
          if ((hadDoc || wasRemoved) && !isMasterAdmin) {
            logout();
          }
          return;
        }

        hadDoc = true;
        const docSnap = snapshot.docs[0];
        const data = docSnap.data();

        if (!isMasterAdmin && (data.approvalStatus === 'rejected' || data.approvalStatus === 'pending' || data.isApproved === false)) {
          logout();
          return;
        }

        const effectiveRole: UserRole = isMasterAdmin ? 'admin' : data.role || 'staff';
        const effectivePermissions = resolveUserPermissions(effectiveRole, data.permissions, isMasterAdmin);

        setUserProfile((prev) => {
          const nextProfile: AppUserProfile = {
            uid: data.uid || prev?.uid || currentUser.uid,
            email: data.email || prev?.email || currentUser.email,
            displayName: data.displayName || prev?.displayName || currentUser.displayName,
            role: effectiveRole,
            permissions: effectivePermissions,
            photoURL: data.photoURL ?? prev?.photoURL ?? currentUser.photoURL ?? null,
            approvalStatus: 'approved',
            isApproved: true,
            createdAt: data.createdAt || prev?.createdAt,
            lastLogin: data.lastLogin || prev?.lastLogin,
            approvedAt: data.approvedAt || prev?.approvedAt,
            approvedBy: data.approvedBy || prev?.approvedBy,
          };

          try {
            sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextProfile));
          } catch {
            // ignore
          }
          return nextProfile;
        });
      },
      (err) => {
        console.warn('Live user permissions listener notice:', err);
      }
    );

    return () => unsubscribe();
  }, [currentUser?.uid, currentUser?.email, logout]);

  // EXTRACT OOB CODE HELPER
  const extractOobCode = (codeOrLink: string): string => {
    const trimmed = (codeOrLink || '').trim();
    // Check if user pasted a full URL
    const urlMatch = trimmed.match(/[?&]oobCode=([^&#\s]+)/);
    if (urlMatch && urlMatch[1]) {
      try {
        return decodeURIComponent(urlMatch[1]);
      } catch {
        return urlMatch[1];
      }
    }
    return trimmed;
  };

  // VERIFY RESET CODE
  const verifyResetCode = async (codeOrLink: string): Promise<{ success: boolean; email?: string; error?: string }> => {
    const oobCode = extractOobCode(codeOrLink);
    if (!oobCode) {
      return { success: false, error: 'Please enter a valid reset code or paste the link from your email.' };
    }
    try {
      const userEmail = await verifyPasswordResetCode(auth, oobCode);
      return { success: true, email: userEmail };
    } catch (err: any) {
      let msg = 'The reset code is invalid or has expired.';
      if (err.code === 'auth/expired-action-code') {
        msg = 'This reset link has expired or timed out. Password reset links are valid for 1 hour. Please request a fresh reset link.';
      } else if (err.code === 'auth/invalid-action-code') {
        msg = 'This reset link is invalid or has already been used. If you requested multiple emails, please make sure you are using the most recent email received.';
      }
      return { success: false, error: msg };
    }
  };

  // CONFIRM RESET PASSWORD WITH CODE (AND SYNC TO FIRESTORE)
  const confirmResetWithCode = async (codeOrLink: string, newPass: string): Promise<AuthResult> => {
    const oobCode = extractOobCode(codeOrLink);
    if (!oobCode) {
      return { success: false, error: 'Please enter a valid reset code or link.' };
    }
    if (!newPass || newPass.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }

    try {
      // 1. Verify code and obtain the associated email
      const userEmail = await verifyPasswordResetCode(auth, oobCode);

      // 2. Confirm password reset in Firebase Auth
      await confirmPasswordReset(auth, oobCode, newPass);

      // 3. Synchronize passwordHash in Firestore users collection
      const cleanEmail = userEmail.trim().toLowerCase();
      const newHash = await hashPassword(newPass);

      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);
      let docsToUpdate = snap.docs;
      if (snap.empty) {
        const allUsersSnap = await getDocs(collection(db, 'users'));
        docsToUpdate = allUsersSnap.docs.filter((d) => {
          const data = d.data();
          return (data.email || '').trim().toLowerCase() === cleanEmail;
        });
      }

      if (docsToUpdate.length > 0) {
        for (const d of docsToUpdate) {
          await updateDoc(
            d.ref,
            cleanFirestoreObject({
              passwordHash: newHash,
              updatedAt: new Date().toISOString(),
            })
          );
        }
      } else {
        const isMaster = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();
        const uid = 'usr_' + Date.now().toString(36);
        await setDoc(
          doc(db, 'users', uid),
          cleanFirestoreObject({
            uid,
            email: cleanEmail,
            displayName: cleanEmail.split('@')[0],
            role: isMaster ? 'admin' : 'staff',
            approvalStatus: 'approved',
            isApproved: true,
            createdAt: new Date().toISOString(),
            passwordHash: newHash,
          })
        );
      }

      return {
        success: true,
        message: `Password reset successfully for ${cleanEmail}! You can now sign in with your new password.`,
      };
    } catch (err: any) {
      let msg = err.message || 'Failed to reset password.';
      if (err.code === 'auth/expired-action-code') {
        msg = 'This reset link has expired or timed out (Firebase links expire after 1 hour). Please request a fresh reset link.';
      } else if (err.code === 'auth/invalid-action-code') {
        msg = 'This reset link is invalid or already used. If you requested multiple emails, only the newest one is active.';
      }
      return { success: false, error: msg };
    }
  };

  // DIRECT ADMIN RECOVERY PIN / SECURITY QUESTION RESET
  const resetPasswordWithSecurity = async (
    email: string,
    method: 'pin' | 'question',
    verificationValue: string,
    newPass: string
  ): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const isMaster = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();

    if (!cleanEmail) {
      return { success: false, error: 'Please enter your email address.' };
    }
    if (!newPass || newPass.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }

    const cleanVal = (verificationValue || '').trim();
    let verified = false;

    if (method === 'pin') {
      if (cleanVal === '123456') {
        verified = true;
      }
    } else if (method === 'question') {
      if (cleanVal.toUpperCase() === 'VIJAYA AGENCIES') {
        verified = true;
      }
    }

    if (!verified) {
      return {
        success: false,
        error:
          method === 'pin'
            ? 'Invalid 6-digit Master Recovery PIN.'
            : 'Incorrect agency name. Please enter "VIJAYA AGENCIES".',
      };
    }

    try {
      const newHash = await hashPassword(newPass);

      // Update in Firestore
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);

      let docsToUpdate = snap.docs;
      if (snap.empty) {
        // Fallback: check all docs in users collection case-insensitively
        const allUsersSnap = await getDocs(collection(db, 'users'));
        docsToUpdate = allUsersSnap.docs.filter((d) => {
          const data = d.data();
          return (data.email || '').trim().toLowerCase() === cleanEmail;
        });
      }

      if (docsToUpdate.length > 0) {
        for (const d of docsToUpdate) {
          const updatePayload: Record<string, any> = {
            passwordHash: newHash,
            updatedAt: new Date().toISOString(),
          };
          if (isMaster) {
            updatePayload.isApproved = true;
            updatePayload.approvalStatus = 'approved';
          }
          await updateDoc(d.ref, cleanFirestoreObject(updatePayload));
        }
      } else if (isMaster) {
        const uid = 'usr_' + Date.now().toString(36);
        await setDoc(
          doc(db, 'users', uid),
          cleanFirestoreObject({
            uid,
            email: cleanEmail,
            displayName: 'Master Administrator',
            role: 'admin',
            approvalStatus: 'approved',
            isApproved: true,
            createdAt: new Date().toISOString(),
            passwordHash: newHash,
          })
        );
      } else {
        return { success: false, error: 'No user account found with this email.' };
      }

      // Sync with server DB if available
      try {
        fetch('/api/auth/reset-password/verify-and-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: cleanEmail,
            method: method === 'pin' ? 'recovery_pin' : 'security_question',
            recoveryPin: cleanVal,
            securityAnswer: cleanVal,
            newPassword: newPass,
          }),
        }).catch((e) => console.warn('Server password sync:', e));
      } catch {
        // non-blocking
      }

      return {
        success: true,
        message: `Password updated successfully for ${cleanEmail}! You can now sign in with your new password.`,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Error updating password.' };
    }
  };

  // SEND PASSWORD RESET EMAIL WITH IN-APP REDIRECT URL
  const sendPasswordReset = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      // Build actionCodeSettings to direct back to our app
      const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      const actionCodeSettings = appOrigin
        ? {
            url: `${appOrigin}/?mode=resetPassword`,
            handleCodeInApp: true,
          }
        : undefined;

      if (actionCodeSettings) {
        await sendPasswordResetEmail(auth, cleanEmail, actionCodeSettings);
      } else {
        await sendPasswordResetEmail(auth, cleanEmail);
      }

      return {
        success: true,
        message:
          'Password reset email sent! Click the link in the email to open the reset page, or copy the link/code and paste it in the "Enter Reset Code" tab below if your browser times out.',
      };
    } catch (err: any) {
      // Try fallback without actionCodeSettings
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        return {
          success: true,
          message:
            'Password reset link sent to your email. Check your inbox and spam folder. If clicking the link times out, copy and paste the code/link in the tab below.',
        };
      } catch (fallbackErr: any) {
        try {
          const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
          const snap = await getDocs(q);
          if (!snap.empty) {
            return {
              success: true,
              message: `Account is registered. If the email link is timing out, use the "Admin Security Recovery" tab below to reset your password instantly with your PIN or agency security answer.`,
            };
          }
        } catch {
          // ignore
        }
        return {
          success: false,
          message: fallbackErr.message || 'Could not send reset email. Please verify the address.',
        };
      }
    }
  };

  const cleanEmail = (currentUser?.email || userProfile?.email || '').trim().toLowerCase();
  const isMasterAdmin = cleanEmail === MASTER_ADMIN_EMAIL.toLowerCase();
  const isAdmin = isMasterAdmin || userProfile?.role === 'admin';
  const effectivePermissions = resolveUserPermissions(
    userProfile?.role || (isAdmin ? 'admin' : 'staff'),
    userProfile?.permissions,
    isAdmin
  );

  const hasTabAccess = useCallback(
    (screen: ActiveScreen) => isTabAllowed(screen, effectivePermissions, isAdmin),
    [effectivePermissions, isAdmin]
  );

  const hasActionAccess = useCallback(
    (action: keyof UserActionPermissions) => (isAdmin ? true : Boolean(effectivePermissions.actions[action])),
    [effectivePermissions, isAdmin]
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        isAdmin,
        permissions: effectivePermissions,
        hasTabAccess,
        hasActionAccess,
        loginWithEmail,
        registerWithEmail,
        signInWithGoogle,
        logout,
        sendPasswordReset,
        verifyResetCode,
        confirmResetWithCode,
        resetPasswordWithSecurity,
        refreshUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
