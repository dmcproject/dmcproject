import { deleteApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import type { UserRole } from '../types/domain';

const firebaseConfig = {
  apiKey: 'AIzaSyCgt6vg9B-XryWMDKHxDbebhHOck8GGqOM',
  authDomain: 'dmc-project-5af2b.firebaseapp.com',
  projectId: 'dmc-project-5af2b',
  storageBucket: 'dmc-project-5af2b.firebasestorage.app',
  messagingSenderId: '229681936478',
  appId: '1:229681936478:web:0a63fb6ddb3a58732a9ccf',
  measurementId: 'G-LMV6XWG9GZ',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

const INTERNAL_STAFF_EMAIL_DOMAIN = 'manthaiwest.dithwa.lk';

function normalizeUsernameToInternalEmailLocal(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const safeUser = trimmed.replace(/[^a-z0-9._-]/g, '');
  if (!safeUser) return '';
  return `${safeUser}@${INTERNAL_STAFF_EMAIL_DOMAIN}`;
}

function validateFinancialTxLocally(params: {
  kind: 'DEPOSIT' | 'PAYMENT';
  amount: number;
  date: string;
  referenceNumber: string;
  currentDeposited: number;
  currentPaid: number;
  role: UserRole;
  adminOverrideApproved: boolean;
}) {
  const amount = Number(params.amount);
  const dateStr = (params.date || '').trim();
  const referenceNumber = (params.referenceNumber || '').trim();
  const currentDeposited = Number(params.currentDeposited ?? 0);
  const currentPaid = Number(params.currentPaid ?? 0);

  if (params.kind !== 'DEPOSIT' && params.kind !== 'PAYMENT') {
    throw new Error('Unsupported financial operation kind');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    throw new Error('Invalid transaction amount');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Invalid date format (expected YYYY-MM-DD)');
  }
  if (params.kind === 'PAYMENT' && referenceNumber.length === 0) {
    throw new Error('Payment reference number is required');
  }
  if (params.kind === 'PAYMENT') {
    const projectedRemaining = currentDeposited - (currentPaid + amount);
    if (projectedRemaining < -0.005) {
      if (params.role !== 'ADMIN' || !params.adminOverrideApproved) {
        throw new Error(
          'Payment exceeds available deposited balance and requires Admin authorization',
        );
      }
    }
  }
}

export async function resolveStaffLoginEmail(usernameOrEmail: string): Promise<string> {
  let resp: Response | null = null;
  try {
    resp = await fetch('/api/auth/resolve-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: usernameOrEmail }),
    });
  } catch {
    resp = null;
  }

  if (resp) {
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => ({}))) as {
        loginEmail?: string;
        error?: string;
      };
      if (!resp.ok || !data.loginEmail) {
        throw new Error(data.error || 'Invalid username');
      }
      return data.loginEmail;
    }
  }

  // Static hosting fallback (e.g. Netlify) when Express /api/* is absent
  const localEmail = normalizeUsernameToInternalEmailLocal(usernameOrEmail);
  if (!localEmail || localEmail.length > 160) {
    throw new Error('Invalid username format');
  }
  return localEmail;
}

export async function verifyTrustedBootstrapAdmin(): Promise<{
  isTrustedInitialAdmin: boolean;
  verified: boolean;
}> {
  const user = auth.currentUser;
  if (!user) return { isTrustedInitialAdmin: false, verified: false };
  try {
    const token = await user.getIdToken();
    const resp = await fetch('/api/auth/bootstrap-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || !contentType.includes('application/json')) {
      return { isTrustedInitialAdmin: false, verified: false };
    }
    return (await resp.json()) as { isTrustedInitialAdmin: boolean; verified: boolean };
  } catch {
    return { isTrustedInitialAdmin: false, verified: false };
  }
}

export async function validateFinancialTxOnServer(params: {
  kind: 'DEPOSIT' | 'PAYMENT';
  amount: number;
  date: string;
  referenceNumber: string;
  currentDeposited: number;
  currentPaid: number;
  role: UserRole;
  adminOverrideApproved: boolean;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  let resp: Response | null = null;
  try {
    const token = await user.getIdToken();
    resp = await fetch('/api/financial/validate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
  } catch {
    resp = null;
  }

  if (resp) {
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => ({}))) as {
        valid?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.valid) {
        throw new Error(data.error || 'Server financial validation failed');
      }
      return;
    }
  }

  // Static hosting fallback (e.g. Netlify): run identical pre-commit validation locally;
  // Firestore Security Rules continue to enforce all balance & role guards on Google servers.
  validateFinancialTxLocally(params);
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInStaffWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function triggerPasswordResetEmail(email: string) {
  return sendPasswordResetEmail(auth, email);
}

export async function changeOwnPassword(newPassword: string) {
  if (!auth.currentUser) throw new Error('Not signed in');
  return updatePassword(auth.currentUser, newPassword);
}

export async function signOutStaff() {
  return signOut(auth);
}

/**
 * Provisions a Firebase Email/Password account using a secondary FirebaseApp
 * so the currently signed-in Administrator stays authenticated.
 */
export async function createSecondaryStaffAuthAccount(
  email: string,
  password: string,
  displayName: string,
): Promise<{ uid: string }> {
  const secondaryName = `StaffProvision_${Date.now()}`;
  const existing = getApps().find((a) => a.name === secondaryName);
  const secondaryApp: FirebaseApp = existing || initializeApp(firebaseConfig, secondaryName);
  try {
    const secondaryAuth = getAuth(secondaryApp);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await updateProfile(cred.user, { displayName });
    await signOut(secondaryAuth);
    return { uid: cred.user.uid };
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}
