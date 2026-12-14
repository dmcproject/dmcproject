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
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserRole } from '../types/domain';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

export async function resolveStaffLoginEmail(usernameOrEmail: string): Promise<string> {
  const resp = await fetch('/api/auth/resolve-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: usernameOrEmail }),
  });
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new Error(data.error || 'Invalid username');
  }
  const data = (await resp.json()) as { loginEmail: string };
  return data.loginEmail;
}

export async function verifyTrustedBootstrapAdmin(): Promise<{
  isTrustedInitialAdmin: boolean;
  verified: boolean;
}> {
  const user = auth.currentUser;
  if (!user) return { isTrustedInitialAdmin: false, verified: false };
  const token = await user.getIdToken();
  const resp = await fetch('/api/auth/bootstrap-admin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  if (!resp.ok) {
    return { isTrustedInitialAdmin: false, verified: false };
  }
  return (await resp.json()) as { isTrustedInitialAdmin: boolean; verified: boolean };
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
  const token = await user.getIdToken();
  const resp = await fetch('/api/financial/validate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    valid?: boolean;
    error?: string;
  };
  if (!resp.ok || !data.valid) {
    throw new Error(data.error || 'Server financial validation failed');
  }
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
