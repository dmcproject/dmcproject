import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  createSecondaryStaffAuthAccount,
  db,
  handleFirestoreError,
  OperationType,
  resolveStaffLoginEmail,
  triggerPasswordResetEmail,
  validateFinancialTxOnServer,
  verifyTrustedBootstrapAdmin,
} from '../lib/firebase';
import {
  SCHEMA_LIMITS,
  type AppSettings,
  type AuditLog,
  type BankDeposit,
  type Beneficiary,
  type GNDivision,
  type Language,
  type PaymentTransaction,
  type SamurdhiBank,
  type StaffInvite,
  type UserProfile,
  type UserRole,
} from '../types/domain';
import {
  generateRecordId,
  normalizeAccountNumber,
  sanitizeIdSegment,
} from '../utils/format';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'dsmanthai26@gmail.com';

function trimLimit(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

/**
 * Resolves signed-in Firebase user against /users/{uid}.
 * Initial Admin is verified via trusted server-side endpoint /api/auth/bootstrap-admin.
 */
export async function resolveOrProvisionCurrentUserProfile(): Promise<{
  profile: UserProfile | null;
  status: 'ACTIVE' | 'INACTIVE' | 'UNAUTHORIZED' | 'UNVERIFIED';
}> {
  const user = auth.currentUser;
  if (!user) return { profile: null, status: 'UNAUTHORIZED' };

  const emailLower = (user.email ?? '').trim().toLowerCase();
  const userDocRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userDocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  if (snap.exists()) {
    const data = snap.data() as UserProfile;
    if (data.authMethod !== 'password' && !user.emailVerified && emailLower !== BOOTSTRAPPED_ADMIN_EMAIL) {
      return { profile: null, status: 'UNVERIFIED' };
    }
    if (!data.active) {
      return { profile: data, status: 'INACTIVE' };
    }
    try {
      await updateDoc(userDocRef, {
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-critical timestamp update
    }
    return { profile: data, status: 'ACTIVE' };
  }

  // First-time sign-in requires verified email & trusted server-side admin verification or staff invite
  if (!user.emailVerified && emailLower !== BOOTSTRAPPED_ADMIN_EMAIL) {
    return { profile: null, status: 'UNVERIFIED' };
  }

  const bootstrapCheck = await verifyTrustedBootstrapAdmin().catch(() => ({
    isTrustedInitialAdmin: emailLower === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified,
    verified: user.emailVerified,
  }));

  const isBootstrapAdmin =
    bootstrapCheck.isTrustedInitialAdmin ||
    (emailLower === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified);

  let invite: StaffInvite | null = null;
  if (!isBootstrapAdmin && emailLower) {
    try {
      const inviteSnap = await getDoc(doc(db, 'staff_invites', emailLower));
      if (inviteSnap.exists()) {
        invite = inviteSnap.data() as StaffInvite;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `staff_invites/${emailLower}`);
    }
  }

  if (!isBootstrapAdmin && (!invite || !invite.active)) {
    return { profile: null, status: 'UNAUTHORIZED' };
  }

  const newProfile: Record<string, unknown> = {
    uid: user.uid,
    username: trimLimit(
      invite?.username || emailLower.split('@')[0] || 'staff',
      SCHEMA_LIMITS.USERNAME_MAX,
    ),
    displayName: trimLimit(
      invite?.displayName || user.displayName || emailLower.split('@')[0] || 'DS Staff Officer',
      120,
    ),
    email: trimLimit(emailLower, 160),
    role: isBootstrapAdmin ? 'ADMIN' : invite!.role,
    active: true,
    authMethod: user.providerData.some((p) => p.providerId === 'password') ? 'password' : 'google',
    languagePreference: 'ta',
    createdBy: isBootstrapAdmin ? user.uid : invite!.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  };

  try {
    await setDoc(userDocRef, newProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
  }

  const createdSnap = await getDoc(userDocRef);
  return { profile: createdSnap.data() as UserProfile, status: 'ACTIVE' };
}

export async function updateUserLanguagePreference(uid: string, lang: Language) {
  try {
    await updateDoc(doc(db, 'users', uid), {
      languagePreference: lang,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silent fallback if user updates language before profile finishes syncing
  }
}

export async function writeAuditLog(params: {
  action: string;
  collectionName: string;
  documentId: string;
  summary: string;
  reason?: string;
  oldValues?: unknown;
  newValues?: unknown;
  actor: UserProfile;
  isDemo: boolean;
}) {
  const logId = generateRecordId('LOG');
  const payload: Record<string, unknown> = {
    logId,
    action: trimLimit(params.action, 80),
    collection: trimLimit(params.collectionName, 60),
    documentId: trimLimit(params.documentId, 80),
    summary: trimLimit(params.summary, 400),
    reason: trimLimit(params.reason || 'Official operation', 400),
    performedBy: params.actor.uid,
    performedByName: trimLimit(params.actor.displayName, 120),
    performedByRole: params.actor.role,
    isDemo: params.isDemo,
    performedAt: serverTimestamp(),
  };
  if (params.oldValues !== undefined) {
    payload.oldValues = JSON.stringify(params.oldValues).slice(0, 1950);
  }
  if (params.newValues !== undefined) {
    payload.newValues = JSON.stringify(params.newValues).slice(0, 1950);
  }

  try {
    await setDoc(doc(db, 'auditLogs', logId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

// ============================================================================
// Live Subscriptions (bounded with limit)
// ============================================================================

export function subscribeGNDivisions(onData: (rows: GNDivision[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'gnDivisions'),
    orderBy('divisionNameEnglish', 'asc'),
    limit(300),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as GNDivision)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'gnDivisions'),
  );
}

export function subscribeSamurdhiBanks(onData: (rows: SamurdhiBank[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'samurdhiBanks'),
    orderBy('bankNameEnglish', 'asc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as SamurdhiBank)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'samurdhiBanks'),
  );
}

export function subscribeBeneficiaries(onData: (rows: Beneficiary[]) => void): Unsubscribe {
  const q = query(collection(db, 'beneficiaries'), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as Beneficiary)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'beneficiaries'),
  );
}

export function subscribeBankDeposits(onData: (rows: BankDeposit[]) => void): Unsubscribe {
  const q = query(collection(db, 'bankDeposits'), orderBy('depositDate', 'desc'), limit(1000));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as BankDeposit)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'bankDeposits'),
  );
}

export function subscribePaymentTransactions(
  onData: (rows: PaymentTransaction[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'payments'), orderBy('paymentDate', 'desc'), limit(1500));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as PaymentTransaction)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'payments'),
  );
}

export function subscribeAppSettings(onData: (settings: AppSettings | null) => void): Unsubscribe {
  const ref = doc(db, 'app_settings', 'office_config');
  return onSnapshot(
    ref,
    (snap) => onData(snap.exists() ? (snap.data() as AppSettings) : null),
    (err) => handleFirestoreError(err, OperationType.GET, 'app_settings/office_config'),
  );
}

export async function fetchUsersAndInvitesForAdmin(): Promise<{
  users: UserProfile[];
  invites: StaffInvite[];
}> {
  try {
    const [usersSnap, invitesSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'staff_invites'), limit(200))),
    ]);
    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      invites: invitesSnap.docs.map((d) => d.data() as StaffInvite),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function fetchAuditLogsForAdmin(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('performedAt', 'desc'), limit(300)),
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

// ============================================================================
// Master Data: GN Divisions & Samurdhi Banks
// ============================================================================

export async function createGNDivision(params: {
  code: string;
  divisionNameEnglish: string;
  divisionNameTamil: string;
  isDemo: boolean;
  actor: UserProfile;
}): Promise<GNDivision> {
  const divisionId = sanitizeIdSegment(`GN-${params.code}-${Date.now().toString().slice(-4)}`);
  const payload = {
    divisionId,
    code: trimLimit(params.code, 32),
    divisionNameEnglish: trimLimit(params.divisionNameEnglish, 120),
    divisionNameTamil: trimLimit(params.divisionNameTamil, 120),
    active: true,
    isDemo: params.isDemo,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'gnDivisions', divisionId), payload);
    await writeAuditLog({
      action: 'GN_DIVISION_CREATE',
      collectionName: 'gnDivisions',
      documentId: divisionId,
      summary: `Added GN Division ${payload.code} - ${payload.divisionNameEnglish}`,
      newValues: { code: payload.code, nameEn: payload.divisionNameEnglish },
      actor: params.actor,
      isDemo: params.isDemo,
    });
    return payload as unknown as GNDivision;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gnDivisions/${divisionId}`);
  }
}

export async function updateGNDivision(
  division: GNDivision,
  updates: {
    code: string;
    divisionNameEnglish: string;
    divisionNameTamil: string;
    active: boolean;
  },
  actor: UserProfile,
) {
  try {
    await updateDoc(doc(db, 'gnDivisions', division.divisionId), {
      code: trimLimit(updates.code, 32),
      divisionNameEnglish: trimLimit(updates.divisionNameEnglish, 120),
      divisionNameTamil: trimLimit(updates.divisionNameTamil, 120),
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'GN_DIVISION_UPDATE',
      collectionName: 'gnDivisions',
      documentId: division.divisionId,
      summary: `Updated GN Division ${updates.code} - ${updates.divisionNameEnglish}`,
      oldValues: { active: division.active },
      newValues: updates,
      actor,
      isDemo: division.isDemo,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gnDivisions/${division.divisionId}`);
  }
}

export async function createSamurdhiBank(params: {
  code: string;
  bankNameEnglish: string;
  bankNameTamil: string;
  branch: string;
  isDemo: boolean;
  actor: UserProfile;
}): Promise<SamurdhiBank> {
  const bankId = sanitizeIdSegment(`BNK-${params.code}-${Date.now().toString().slice(-4)}`);
  const payload = {
    bankId,
    code: trimLimit(params.code, 32),
    bankNameEnglish: trimLimit(params.bankNameEnglish, 140),
    bankNameTamil: trimLimit(params.bankNameTamil, 140),
    branch: trimLimit(params.branch, 120),
    active: true,
    isDemo: params.isDemo,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'samurdhiBanks', bankId), payload);
    await writeAuditLog({
      action: 'BANK_CREATE',
      collectionName: 'samurdhiBanks',
      documentId: bankId,
      summary: `Added Samurdhi Bank ${payload.code} - ${payload.bankNameEnglish}`,
      newValues: { code: payload.code, nameEn: payload.bankNameEnglish },
      actor: params.actor,
      isDemo: params.isDemo,
    });
    return payload as unknown as SamurdhiBank;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `samurdhiBanks/${bankId}`);
  }
}

export async function updateSamurdhiBank(
  bank: SamurdhiBank,
  updates: {
    code: string;
    bankNameEnglish: string;
    bankNameTamil: string;
    branch: string;
    active: boolean;
  },
  actor: UserProfile,
) {
  try {
    await updateDoc(doc(db, 'samurdhiBanks', bank.bankId), {
      code: trimLimit(updates.code, 32),
      bankNameEnglish: trimLimit(updates.bankNameEnglish, 140),
      bankNameTamil: trimLimit(updates.bankNameTamil, 140),
      branch: trimLimit(updates.branch, 120),
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'BANK_UPDATE',
      collectionName: 'samurdhiBanks',
      documentId: bank.bankId,
      summary: `Updated Samurdhi Bank ${updates.code} - ${updates.bankNameEnglish}`,
      oldValues: { active: bank.active },
      newValues: updates,
      actor,
      isDemo: bank.isDemo,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `samurdhiBanks/${bank.bankId}`);
  }
}

// ============================================================================
// Beneficiaries & Atomic Bank Deposits / Payments (runTransaction)
// ============================================================================

export async function registerBeneficiaryWithInitialDeposit(params: {
  beneficiaryId: string;
  fullName: string;
  gnDivision: GNDivision;
  samurdhiBank: SamurdhiBank;
  bankAccountNumber: string;
  initialDepositAmount: number;
  initialDepositDate: string;
  depositReference?: string;
  nicNumber?: string;
  phone?: string;
  address?: string;
  isDemo: boolean;
  actor: UserProfile;
}) {
  const benId = sanitizeIdSegment(params.beneficiaryId);
  const accNorm = normalizeAccountNumber(params.bankAccountNumber);
  const initialAmt = Number(params.initialDepositAmount);

  if (initialAmt > 0) {
    await validateFinancialTxOnServer({
      kind: 'DEPOSIT',
      amount: initialAmt,
      date: params.initialDepositDate,
      referenceNumber: params.depositReference || `INIT-${benId}`,
      currentDeposited: 0,
      currentPaid: 0,
      role: params.actor.role,
      adminOverrideApproved: false,
    });
  }

  try {
    await runTransaction(db, async (tx) => {
      const benRef = doc(db, 'beneficiaries', benId);
      const existingSnap = await tx.get(benRef);
      if (existingSnap.exists()) {
        throw new Error(`Beneficiary ID ${benId} already exists`);
      }

      const benPayload: Record<string, unknown> = {
        beneficiaryId: benId,
        fullName: trimLimit(params.fullName, SCHEMA_LIMITS.FULL_NAME_MAX),
        gnDivisionId: params.gnDivision.divisionId,
        gnDivisionName: trimLimit(params.gnDivision.divisionNameEnglish, 140),
        samurdhiBankId: params.samurdhiBank.bankId,
        samurdhiBankName: trimLimit(params.samurdhiBank.bankNameEnglish, 140),
        bankAccountNumber: trimLimit(params.bankAccountNumber, SCHEMA_LIMITS.ACCOUNT_MAX),
        accountNumberNormalized: trimLimit(accNorm, SCHEMA_LIMITS.ACCOUNT_MAX),
        ledgerTotalDeposited: initialAmt,
        ledgerTotalPaid: 0,
        ledgerVersion: 1,
        isDemo: params.isDemo,
        isDeleted: false,
        createdBy: params.actor.uid,
        createdByName: trimLimit(params.actor.displayName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (params.nicNumber?.trim()) {
        benPayload.nicNumber = trimLimit(params.nicNumber, SCHEMA_LIMITS.NIC_MAX);
      }
      if (params.phone?.trim()) {
        benPayload.phone = trimLimit(params.phone, SCHEMA_LIMITS.PHONE_MAX);
      }
      if (params.address?.trim()) {
        benPayload.address = trimLimit(params.address, SCHEMA_LIMITS.ADDRESS_MAX);
      }

      tx.set(benRef, benPayload);

      if (initialAmt > 0) {
        const depId = generateRecordId('DEP');
        tx.set(doc(db, 'bankDeposits', depId), {
          depositId: depId,
          beneficiaryId: benId,
          beneficiaryName: trimLimit(params.fullName, 160),
          samurdhiBankId: params.samurdhiBank.bankId,
          samurdhiBankName: trimLimit(params.samurdhiBank.bankNameEnglish, 140),
          bankAccountNumber: trimLimit(params.bankAccountNumber, 64),
          amount: initialAmt,
          depositDate: params.initialDepositDate,
          bankReferenceNumber: trimLimit(params.depositReference || `INIT-${benId}`, 80),
          remarks: 'Initial housing bank deposit recorded at beneficiary registration',
          status: 'ACTIVE',
          isDemo: params.isDemo,
          createdBy: params.actor.uid,
          createdByName: trimLimit(params.actor.displayName, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: 'BENEFICIARY_CREATE',
        collection: 'beneficiaries',
        documentId: benId,
        summary: `Registered beneficiary ${benId} (${params.fullName}) with deposit LKR ${initialAmt}`,
        reason: 'New beneficiary registration',
        newValues: JSON.stringify({
          beneficiaryId: benId,
          fullName: params.fullName,
          bankAccountNumber: params.bankAccountNumber,
          initialDepositAmount: initialAmt,
        }).slice(0, 1950),
        performedBy: params.actor.uid,
        performedByName: trimLimit(params.actor.displayName, 120),
        performedByRole: params.actor.role,
        isDemo: params.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `beneficiaries/${benId}`);
  }
}

export async function updateBeneficiaryProfile(
  existingBen: Beneficiary,
  updates: {
    fullName: string;
    gnDivision: GNDivision;
    samurdhiBank: SamurdhiBank;
    bankAccountNumber: string;
    nicNumber?: string;
    phone?: string;
    address?: string;
  },
  actor: UserProfile,
) {
  const payload: Record<string, unknown> = {
    fullName: trimLimit(updates.fullName, SCHEMA_LIMITS.FULL_NAME_MAX),
    gnDivisionId: updates.gnDivision.divisionId,
    gnDivisionName: trimLimit(updates.gnDivision.divisionNameEnglish, 140),
    samurdhiBankId: updates.samurdhiBank.bankId,
    samurdhiBankName: trimLimit(updates.samurdhiBank.bankNameEnglish, 140),
    bankAccountNumber: trimLimit(updates.bankAccountNumber, SCHEMA_LIMITS.ACCOUNT_MAX),
    accountNumberNormalized: trimLimit(
      normalizeAccountNumber(updates.bankAccountNumber),
      SCHEMA_LIMITS.ACCOUNT_MAX,
    ),
    updatedAt: serverTimestamp(),
  };

  if (updates.nicNumber !== undefined) {
    payload.nicNumber = trimLimit(updates.nicNumber, SCHEMA_LIMITS.NIC_MAX);
  }
  if (updates.phone !== undefined) {
    payload.phone = trimLimit(updates.phone, SCHEMA_LIMITS.PHONE_MAX);
  }
  if (updates.address !== undefined) {
    payload.address = trimLimit(updates.address, SCHEMA_LIMITS.ADDRESS_MAX);
  }

  try {
    await updateDoc(doc(db, 'beneficiaries', existingBen.beneficiaryId), payload);
    await writeAuditLog({
      action: 'BENEFICIARY_UPDATE',
      collectionName: 'beneficiaries',
      documentId: existingBen.beneficiaryId,
      summary: `Updated beneficiary ${existingBen.beneficiaryId} (${updates.fullName})`,
      oldValues: {
        fullName: existingBen.fullName,
        gnDivisionName: existingBen.gnDivisionName,
        bankAccountNumber: existingBen.bankAccountNumber,
      },
      newValues: {
        fullName: updates.fullName,
        gnDivisionName: updates.gnDivision.divisionNameEnglish,
        bankAccountNumber: updates.bankAccountNumber,
      },
      actor,
      isDemo: existingBen.isDemo,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `beneficiaries/${existingBen.beneficiaryId}`);
  }
}

export async function softDeleteBeneficiary(
  ben: Beneficiary,
  reason: string,
  actor: UserProfile,
) {
  try {
    await updateDoc(doc(db, 'beneficiaries', ben.beneficiaryId), {
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'BENEFICIARY_ARCHIVE',
      collectionName: 'beneficiaries',
      documentId: ben.beneficiaryId,
      summary: `Archived beneficiary ${ben.beneficiaryId} (${ben.fullName})`,
      reason,
      actor,
      isDemo: ben.isDemo,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `beneficiaries/${ben.beneficiaryId}`);
  }
}

export async function createBankDeposit(params: {
  beneficiary: Beneficiary;
  amount: number;
  depositDate: string;
  bankReferenceNumber: string;
  remarks: string;
  actor: UserProfile;
}) {
  const amt = Number(params.amount);
  await validateFinancialTxOnServer({
    kind: 'DEPOSIT',
    amount: amt,
    date: params.depositDate,
    referenceNumber: params.bankReferenceNumber,
    currentDeposited: params.beneficiary.ledgerTotalDeposited,
    currentPaid: params.beneficiary.ledgerTotalPaid,
    role: params.actor.role,
    adminOverrideApproved: false,
  });

  const depositId = generateRecordId('DEP');

  try {
    await runTransaction(db, async (tx) => {
      const benRef = doc(db, 'beneficiaries', params.beneficiary.beneficiaryId);
      const benSnap = await tx.get(benRef);
      if (!benSnap.exists()) throw new Error('Beneficiary record not found');
      const benData = benSnap.data() as Beneficiary;
      if (benData.isDeleted) throw new Error('Beneficiary is archived');

      const newDepositedTotal = Number(benData.ledgerTotalDeposited || 0) + amt;

      tx.update(benRef, {
        ledgerTotalDeposited: newDepositedTotal,
        ledgerVersion: Number(benData.ledgerVersion || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'bankDeposits', depositId), {
        depositId,
        beneficiaryId: benData.beneficiaryId,
        beneficiaryName: trimLimit(benData.fullName, 160),
        samurdhiBankId: benData.samurdhiBankId,
        samurdhiBankName: trimLimit(benData.samurdhiBankName, 140),
        bankAccountNumber: trimLimit(benData.bankAccountNumber, 64),
        amount: amt,
        depositDate: params.depositDate,
        bankReferenceNumber: trimLimit(params.bankReferenceNumber, 80),
        remarks: trimLimit(params.remarks, 400),
        status: 'ACTIVE',
        isDemo: benData.isDemo,
        createdBy: params.actor.uid,
        createdByName: trimLimit(params.actor.displayName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: 'DEPOSIT_CREATE',
        collection: 'bankDeposits',
        documentId: depositId,
        summary: `Deposited LKR ${amt} for ${benData.beneficiaryId} (${benData.fullName})`,
        reason: trimLimit(params.remarks || 'Bank deposit entry', 400),
        oldValues: JSON.stringify({ ledgerTotalDeposited: benData.ledgerTotalDeposited }),
        newValues: JSON.stringify({
          amount: amt,
          depositDate: params.depositDate,
          bankReferenceNumber: params.bankReferenceNumber,
          ledgerTotalDeposited: newDepositedTotal,
        }).slice(0, 1950),
        performedBy: params.actor.uid,
        performedByName: trimLimit(params.actor.displayName, 120),
        performedByRole: params.actor.role,
        isDemo: benData.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `bankDeposits/${depositId}`);
  }
}

export async function cancelBankDeposit(
  deposit: BankDeposit,
  cancelReason: string,
  actor: UserProfile,
) {
  try {
    await runTransaction(db, async (tx) => {
      const depRef = doc(db, 'bankDeposits', deposit.depositId);
      const benRef = doc(db, 'beneficiaries', deposit.beneficiaryId);
      const [depSnap, benSnap] = await Promise.all([tx.get(depRef), tx.get(benRef)]);
      if (!depSnap.exists() || !benSnap.exists()) throw new Error('Record not found');

      const depData = depSnap.data() as BankDeposit;
      if (depData.status === 'CANCELLED') throw new Error('Deposit already cancelled');
      const benData = benSnap.data() as Beneficiary;

      const updatedDeposited = Math.max(0, Number(benData.ledgerTotalDeposited || 0) - depData.amount);

      tx.update(depRef, {
        status: 'CANCELLED',
        cancelReason: trimLimit(cancelReason, 400),
        updatedAt: serverTimestamp(),
      });

      tx.update(benRef, {
        ledgerTotalDeposited: updatedDeposited,
        ledgerVersion: Number(benData.ledgerVersion || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: 'DEPOSIT_CANCEL',
        collection: 'bankDeposits',
        documentId: deposit.depositId,
        summary: `Cancelled deposit ${deposit.depositId} (LKR ${depData.amount}) for ${deposit.beneficiaryId}`,
        reason: trimLimit(cancelReason, 400),
        oldValues: JSON.stringify({ amount: depData.amount, status: depData.status }),
        newValues: JSON.stringify({ status: 'CANCELLED', cancelReason, ledgerTotalDeposited: updatedDeposited }),
        performedBy: actor.uid,
        performedByName: trimLimit(actor.displayName, 120),
        performedByRole: actor.role,
        isDemo: depData.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bankDeposits/${deposit.depositId}`);
  }
}

// ============================================================================
// Atomic Payment Transactions (Concurrent-Safe runTransaction)
// ============================================================================

export async function createPaymentTransaction(params: {
  beneficiary: Beneficiary;
  amount: number;
  paymentDate: string;
  paymentReferenceNumber: string;
  remarks: string;
  adminOverrideApproved: boolean;
  adminOverrideReason?: string;
  actor: UserProfile;
}) {
  const amt = Number(params.amount);

  await validateFinancialTxOnServer({
    kind: 'PAYMENT',
    amount: amt,
    date: params.paymentDate,
    referenceNumber: params.paymentReferenceNumber,
    currentDeposited: params.beneficiary.ledgerTotalDeposited,
    currentPaid: params.beneficiary.ledgerTotalPaid,
    role: params.actor.role,
    adminOverrideApproved: params.adminOverrideApproved,
  });

  const paymentId = generateRecordId('PAY');

  try {
    await runTransaction(db, async (tx) => {
      const benRef = doc(db, 'beneficiaries', params.beneficiary.beneficiaryId);
      const benSnap = await tx.get(benRef);
      if (!benSnap.exists()) throw new Error('Beneficiary record not found');
      const benData = benSnap.data() as Beneficiary;
      if (benData.isDeleted) throw new Error('Beneficiary is archived');

      const currentDeposited = Number(benData.ledgerTotalDeposited || 0);
      const currentPaid = Number(benData.ledgerTotalPaid || 0);
      const projectedPaid = currentPaid + amt;

      if (projectedPaid > currentDeposited + 0.005) {
        if (params.actor.role !== 'ADMIN' || !params.adminOverrideApproved) {
          throw new Error(
            'Concurrent balance check blocked payment: insufficient remaining balance.',
          );
        }
      }

      tx.update(benRef, {
        ledgerTotalPaid: projectedPaid,
        ledgerVersion: Number(benData.ledgerVersion || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      const payload: Record<string, unknown> = {
        paymentId,
        beneficiaryId: benData.beneficiaryId,
        beneficiaryName: trimLimit(benData.fullName, 160),
        amount: amt,
        paymentDate: params.paymentDate,
        paymentReferenceNumber: trimLimit(params.paymentReferenceNumber, 80),
        remarks: trimLimit(params.remarks, 400),
        status: 'ACTIVE',
        adminOverrideApproved: Boolean(params.adminOverrideApproved),
        isDemo: benData.isDemo,
        createdBy: params.actor.uid,
        createdByName: trimLimit(params.actor.displayName, 120),
        recordedAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (params.adminOverrideApproved && params.adminOverrideReason?.trim()) {
        payload.adminOverrideReason = trimLimit(params.adminOverrideReason, 400);
      }

      tx.set(doc(db, 'payments', paymentId), payload);

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: params.adminOverrideApproved ? 'PAYMENT_CREATE_OVERRIDE' : 'PAYMENT_CREATE',
        collection: 'payments',
        documentId: paymentId,
        summary: `Paid LKR ${amt} to ${benData.beneficiaryId} (${benData.fullName}) [Ref: ${params.paymentReferenceNumber}]`,
        reason: trimLimit(params.adminOverrideReason || params.remarks || 'Beneficiary disbursement', 400),
        oldValues: JSON.stringify({ ledgerTotalPaid: currentPaid }),
        newValues: JSON.stringify({
          amount: amt,
          paymentDate: params.paymentDate,
          paymentReferenceNumber: params.paymentReferenceNumber,
          ledgerTotalPaid: projectedPaid,
        }).slice(0, 1950),
        performedBy: params.actor.uid,
        performedByName: trimLimit(params.actor.displayName, 120),
        performedByRole: params.actor.role,
        isDemo: benData.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
  }
}

export async function editPaymentTransaction(
  existingPayment: PaymentTransaction,
  updates: {
    amount: number;
    paymentDate: string;
    paymentReferenceNumber: string;
    remarks: string;
    editReason: string;
    adminOverrideApproved: boolean;
    adminOverrideReason?: string;
  },
  actor: UserProfile,
) {
  const newAmt = Number(updates.amount);

  try {
    await runTransaction(db, async (tx) => {
      const payRef = doc(db, 'payments', existingPayment.paymentId);
      const benRef = doc(db, 'beneficiaries', existingPayment.beneficiaryId);
      const [paySnap, benSnap] = await Promise.all([tx.get(payRef), tx.get(benRef)]);
      if (!paySnap.exists() || !benSnap.exists()) throw new Error('Transaction or beneficiary not found');

      const payData = paySnap.data() as PaymentTransaction;
      if (payData.status !== 'ACTIVE') throw new Error('Cancelled payments cannot be edited');
      const benData = benSnap.data() as Beneficiary;

      const delta = newAmt - payData.amount;
      const projectedPaid = Math.max(0, Number(benData.ledgerTotalPaid || 0) + delta);

      const updatePayload: Record<string, unknown> = {
        amount: newAmt,
        paymentDate: updates.paymentDate,
        paymentReferenceNumber: trimLimit(updates.paymentReferenceNumber, 80),
        remarks: trimLimit(updates.remarks, 400),
        editReason: trimLimit(updates.editReason, 400),
        adminOverrideApproved: Boolean(updates.adminOverrideApproved),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };
      if (updates.adminOverrideReason?.trim()) {
        updatePayload.adminOverrideReason = trimLimit(updates.adminOverrideReason, 400);
      }

      tx.update(payRef, updatePayload);
      tx.update(benRef, {
        ledgerTotalPaid: projectedPaid,
        ledgerVersion: Number(benData.ledgerVersion || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: 'PAYMENT_EDIT',
        collection: 'payments',
        documentId: existingPayment.paymentId,
        summary: `Edited payment ${existingPayment.paymentId} for ${existingPayment.beneficiaryId}: LKR ${payData.amount} -> LKR ${newAmt}`,
        reason: trimLimit(updates.editReason, 400),
        oldValues: JSON.stringify({
          amount: payData.amount,
          paymentDate: payData.paymentDate,
          paymentReferenceNumber: payData.paymentReferenceNumber,
        }),
        newValues: JSON.stringify({
          amount: newAmt,
          paymentDate: updates.paymentDate,
          paymentReferenceNumber: updates.paymentReferenceNumber,
          ledgerTotalPaid: projectedPaid,
        }).slice(0, 1950),
        performedBy: actor.uid,
        performedByName: trimLimit(actor.displayName, 120),
        performedByRole: actor.role,
        isDemo: payData.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${existingPayment.paymentId}`);
  }
}

export async function cancelPaymentTransaction(
  existingPayment: PaymentTransaction,
  cancelReason: string,
  actor: UserProfile,
) {
  try {
    await runTransaction(db, async (tx) => {
      const payRef = doc(db, 'payments', existingPayment.paymentId);
      const benRef = doc(db, 'beneficiaries', existingPayment.beneficiaryId);
      const [paySnap, benSnap] = await Promise.all([tx.get(payRef), tx.get(benRef)]);
      if (!paySnap.exists() || !benSnap.exists()) throw new Error('Record not found');

      const payData = paySnap.data() as PaymentTransaction;
      if (payData.status === 'CANCELLED') throw new Error('Payment already cancelled');
      const benData = benSnap.data() as Beneficiary;

      const updatedPaid = Math.max(0, Number(benData.ledgerTotalPaid || 0) - payData.amount);

      tx.update(payRef, {
        status: 'CANCELLED',
        cancelReason: trimLimit(cancelReason, 400),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      tx.update(benRef, {
        ledgerTotalPaid: updatedPaid,
        ledgerVersion: Number(benData.ledgerVersion || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      const logId = generateRecordId('LOG');
      tx.set(doc(db, 'auditLogs', logId), {
        logId,
        action: 'PAYMENT_CANCEL',
        collection: 'payments',
        documentId: existingPayment.paymentId,
        summary: `Cancelled payment ${existingPayment.paymentId} (LKR ${payData.amount}) for ${existingPayment.beneficiaryId}`,
        reason: trimLimit(cancelReason, 400),
        oldValues: JSON.stringify({ amount: payData.amount, status: payData.status }),
        newValues: JSON.stringify({ status: 'CANCELLED', cancelReason, ledgerTotalPaid: updatedPaid }),
        performedBy: actor.uid,
        performedByName: trimLimit(actor.displayName, 120),
        performedByRole: actor.role,
        isDemo: payData.isDemo,
        performedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${existingPayment.paymentId}`);
  }
}

// ============================================================================
// Admin: User Management, Settings, Backup & Restore
// ============================================================================

export async function createStaffAccount(params: {
  email?: string;
  username: string;
  displayName: string;
  role: UserRole;
  authMethod: 'google' | 'password';
  initialPassword?: string;
  actor: UserProfile;
}) {
  const cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (!cleanUsername || cleanUsername.length < 3) {
    throw new Error('USERNAME_INVALID');
  }

  // Enforce unique username across existing staff users and pending invites
  const [existingUsersSnap, existingInvitesSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('username', '==', cleanUsername), limit(1))),
    getDocs(query(collection(db, 'staff_invites'), where('username', '==', cleanUsername), limit(1))),
  ]);
  if (!existingUsersSnap.empty || !existingInvitesSnap.empty) {
    throw new Error('USERNAME_ALREADY_EXISTS');
  }

  const loginEmail =
    params.authMethod === 'password'
      ? await resolveStaffLoginEmail(cleanUsername)
      : (params.email || '').trim().toLowerCase();

  if (!loginEmail || !loginEmail.includes('@')) {
    throw new Error('Valid email or username is required');
  }

  // For Google accounts, verify the email isn't already authorized
  if (params.authMethod === 'google') {
    const existingInviteDoc = await getDoc(doc(db, 'staff_invites', loginEmail));
    if (existingInviteDoc.exists()) {
      throw new Error('auth/email-already-in-use');
    }
  }

  // Step 1: Create Firebase Auth Email/Password user FIRST so failed Auth calls do not leave orphan Firestore docs
  let createdUid: string | null = null;
  if (params.authMethod === 'password') {
    if (!params.initialPassword || params.initialPassword.length < 6) {
      throw new Error('auth/weak-password');
    }
    const authRes = await createSecondaryStaffAuthAccount(
      loginEmail,
      params.initialPassword,
      params.displayName,
    );
    createdUid = authRes.uid;
  }

  // Step 2: Persist staff profile and authorization records in Firestore
  const invitePayload = {
    email: trimLimit(loginEmail, 160),
    username: trimLimit(cleanUsername, 64),
    displayName: trimLimit(params.displayName, 120),
    role: params.role,
    active: true,
    authMethod: params.authMethod,
    createdBy: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'staff_invites', loginEmail), invitePayload);

    if (params.authMethod === 'password' && createdUid) {
      await setDoc(doc(db, 'users', createdUid), {
        uid: createdUid,
        username: trimLimit(cleanUsername, 64),
        displayName: trimLimit(params.displayName, 120),
        email: trimLimit(loginEmail, 160),
        role: params.role,
        active: true,
        authMethod: 'password',
        languagePreference: 'ta',
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await writeAuditLog({
      action: 'USER_CREATE',
      collectionName: 'users',
      documentId: createdUid || cleanUsername,
      summary: `Provisioned staff account ${cleanUsername} (${params.displayName}) as ${params.role}`,
      reason: 'Admin staff provisioning',
      actor: params.actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_invites/${loginEmail}`);
  }
}

export async function updateUserRoleOrStatus(
  targetUser: UserProfile,
  updates: { role: UserRole; active: boolean; displayName: string },
  actor: UserProfile,
) {
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: updates.role,
      active: updates.active,
      displayName: trimLimit(updates.displayName, 120),
      updatedAt: serverTimestamp(),
    });
    const inviteRef = doc(db, 'staff_invites', targetUser.email.toLowerCase());
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await updateDoc(inviteRef, {
        role: updates.role,
        active: updates.active,
        displayName: trimLimit(updates.displayName, 120),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      action: 'USER_UPDATE',
      collectionName: 'users',
      documentId: targetUser.uid,
      summary: `Updated user ${targetUser.username}: role=${updates.role}, active=${updates.active}`,
      reason: 'Admin user management',
      oldValues: { role: targetUser.role, active: targetUser.active },
      newValues: updates,
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function updateInviteRoleOrStatus(
  invite: StaffInvite,
  updates: { role: UserRole; active: boolean },
  actor: UserProfile,
) {
  try {
    await updateDoc(doc(db, 'staff_invites', invite.email.toLowerCase()), {
      role: updates.role,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'INVITE_UPDATE',
      collectionName: 'staff_invites',
      documentId: invite.username,
      summary: `Updated staff authorization ${invite.username}: role=${updates.role}, active=${updates.active}`,
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_invites/${invite.email.toLowerCase()}`);
  }
}

export async function sendStaffPasswordReset(email: string, username: string, actor: UserProfile) {
  await triggerPasswordResetEmail(email);
  await writeAuditLog({
    action: 'USER_PASSWORD_RESET',
    collectionName: 'users',
    documentId: username,
    summary: `Sent password reset link for staff user ${username}`,
    reason: 'Admin password reset request',
    actor,
    isDemo: false,
  });
}

export async function deleteStaffUser(
  targetUser: UserProfile,
  reason: string,
  actor: UserProfile,
) {
  const emailLower = (targetUser.email || '').trim().toLowerCase();
  if (targetUser.uid === actor.uid || emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
    throw new Error('CANNOT_DELETE_SELF_OR_PRIMARY_ADMIN');
  }

  try {
    await deleteDoc(doc(db, 'users', targetUser.uid));
    if (emailLower) {
      const inviteRef = doc(db, 'staff_invites', emailLower);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        await deleteDoc(inviteRef);
      }
    }
    await writeAuditLog({
      action: 'USER_DELETE',
      collectionName: 'users',
      documentId: targetUser.uid,
      summary: `Deleted staff user ${targetUser.username} (${targetUser.displayName})`,
      reason: trimLimit(reason || 'Admin removed staff user', 400),
      oldValues: {
        uid: targetUser.uid,
        username: targetUser.username,
        displayName: targetUser.displayName,
        role: targetUser.role,
        authMethod: targetUser.authMethod,
      },
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${targetUser.uid}`);
  }
}

export async function deleteStaffInvite(
  invite: StaffInvite,
  reason: string,
  actor: UserProfile,
) {
  const emailLower = (invite.email || '').trim().toLowerCase();
  if (
    !emailLower ||
    emailLower === BOOTSTRAPPED_ADMIN_EMAIL ||
    emailLower === actor.email.trim().toLowerCase()
  ) {
    throw new Error('CANNOT_DELETE_SELF_OR_PRIMARY_ADMIN');
  }

  try {
    await deleteDoc(doc(db, 'staff_invites', emailLower));
    const matchingUsers = await getDocs(
      query(collection(db, 'users'), where('email', '==', emailLower), limit(5)),
    );
    for (const uDoc of matchingUsers.docs) {
      if (uDoc.id !== actor.uid) {
        await deleteDoc(uDoc.ref);
      }
    }
    await writeAuditLog({
      action: 'INVITE_DELETE',
      collectionName: 'staff_invites',
      documentId: invite.username,
      summary: `Deleted staff authorization for ${invite.username} (${invite.displayName})`,
      reason: trimLimit(reason || 'Admin removed staff authorization', 400),
      oldValues: {
        username: invite.username,
        displayName: invite.displayName,
        role: invite.role,
        authMethod: invite.authMethod,
      },
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_invites/${emailLower}`);
  }
}

export async function saveOfficeSettings(
  settings: {
    defaultLanguage: Language;
    officeTitleEn: string;
    officeTitleTa: string;
    beneficiaryIdPrefix: string;
    demoSeeded: boolean;
  },
  actor: UserProfile,
) {
  try {
    await setDoc(doc(db, 'app_settings', 'office_config'), {
      settingId: 'office_config',
      defaultLanguage: settings.defaultLanguage,
      officeTitleEn: trimLimit(settings.officeTitleEn, 160),
      officeTitleTa: trimLimit(settings.officeTitleTa, 160),
      beneficiaryIdPrefix: trimLimit(settings.beneficiaryIdPrefix, 24),
      demoSeeded: settings.demoSeeded,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'SETTINGS_UPDATE',
      collectionName: 'app_settings',
      documentId: 'office_config',
      summary: 'Updated Divisional Secretariat office settings',
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/office_config');
  }
}

export interface BackupPayload {
  exportedAt: string;
  system: string;
  organization: string;
  gnDivisions: GNDivision[];
  samurdhiBanks: SamurdhiBank[];
  beneficiaries: Beneficiary[];
  bankDeposits: BankDeposit[];
  payments: PaymentTransaction[];
}

export async function restoreBackupPayload(backup: BackupPayload, actor: UserProfile) {
  const commitChunks = async (items: Array<{ col: string; id: string; data: Record<string, unknown> }>) => {
    const chunkSize = 350;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, item.col, item.id), {
          ...item.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  };

  const items: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  for (const g of backup.gnDivisions || []) {
    if (g.isDemo) continue;
    const id = sanitizeIdSegment(g.divisionId);
    items.push({ col: 'gnDivisions', id, data: { ...g, divisionId: id, createdBy: actor.uid } });
  }
  for (const bk of backup.samurdhiBanks || []) {
    if (bk.isDemo) continue;
    const id = sanitizeIdSegment(bk.bankId);
    items.push({ col: 'samurdhiBanks', id, data: { ...bk, bankId: id, createdBy: actor.uid } });
  }
  for (const ben of backup.beneficiaries || []) {
    if (ben.isDemo) continue;
    const bid = sanitizeIdSegment(ben.beneficiaryId);
    items.push({
      col: 'beneficiaries',
      id: bid,
      data: { ...ben, beneficiaryId: bid, createdBy: actor.uid, isDeleted: false },
    });
  }
  for (const dep of backup.bankDeposits || []) {
    if (dep.isDemo) continue;
    const did = sanitizeIdSegment(dep.depositId);
    items.push({ col: 'bankDeposits', id: did, data: { ...dep, depositId: did, createdBy: actor.uid } });
  }
  for (const pay of backup.payments || []) {
    if (pay.isDemo) continue;
    const pid = sanitizeIdSegment(pay.paymentId);
    items.push({ col: 'payments', id: pid, data: { ...pay, paymentId: pid, createdBy: actor.uid } });
  }

  try {
    await commitChunks(items);
    await writeAuditLog({
      action: 'BACKUP_RESTORE',
      collectionName: 'database',
      documentId: 'FULL_RESTORE',
      summary: `Restored ${items.length} records from backup exported at ${backup.exportedAt}`,
      reason: 'Admin database restore',
      actor,
      isDemo: false,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backup_restore');
  }
}

export async function clearAllDemoRecords(actor: UserProfile) {
  const collections = [
    'payments',
    'bankDeposits',
    'beneficiaries',
    'gnDivisions',
    'samurdhiBanks',
  ];
  try {
    for (const colName of collections) {
      const snap = await getDocs(query(collection(db, colName), where('isDemo', '==', true), limit(400)));
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      if (snap.docs.length > 0) {
        await batch.commit();
      }
    }
    await writeAuditLog({
      action: 'DEMO_CLEAR',
      collectionName: 'demoSandbox',
      documentId: 'DEMO_DATA',
      summary: 'Cleared all isolated DEMO DATA records',
      reason: 'Admin cleared demo dataset',
      actor,
      isDemo: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'demo_data');
  }
}
