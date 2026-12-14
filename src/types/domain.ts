import type { Timestamp } from 'firebase/firestore';

export type Language = 'ta' | 'en';
export type UserRole = 'ADMIN' | 'DATA_ENTRY';
export type RecordStatus = 'ACTIVE' | 'CANCELLED';
export type PaymentStatus =
  | 'FULLY_PAID'
  | 'PARTIALLY_PAID'
  | 'NOT_YET_PAID'
  | 'EXCEEDS_DEPOSIT';

export type NavSection =
  | 'dashboard'
  | 'beneficiary_register'
  | 'beneficiary_list'
  | 'deposits'
  | 'payment_entry'
  | 'payment_history'
  | 'reports'
  | 'gn_divisions'
  | 'samurdhi_banks'
  | 'users'
  | 'audit_logs'
  | 'settings';

export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  USERNAME_MAX: 64,
  FULL_NAME_MAX: 160,
  GN_NAME_MAX: 120,
  BANK_NAME_MAX: 140,
  ACCOUNT_MAX: 64,
  REF_MAX: 80,
  REMARKS_MAX: 400,
  NIC_MAX: 32,
  PHONE_MAX: 32,
  ADDRESS_MAX: 240,
} as const;

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  active: boolean;
  authMethod: 'google' | 'password';
  languagePreference: Language;
  createdBy: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
  lastLoginAt?: Timestamp | Date | string;
}

export interface StaffInvite {
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  authMethod: 'google' | 'password';
  createdBy: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface GNDivision {
  divisionId: string;
  code: string;
  divisionNameEnglish: string;
  divisionNameTamil: string;
  active: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface SamurdhiBank {
  bankId: string;
  code: string;
  bankNameEnglish: string;
  bankNameTamil: string;
  branch: string;
  active: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface Beneficiary {
  beneficiaryId: string;
  fullName: string;
  gnDivisionId: string;
  gnDivisionName: string;
  samurdhiBankId: string;
  samurdhiBankName: string;
  bankAccountNumber: string;
  accountNumberNormalized: string;
  ledgerTotalDeposited: number;
  ledgerTotalPaid: number;
  ledgerVersion: number;
  nicNumber?: string;
  phone?: string;
  address?: string;
  isDemo: boolean;
  isDeleted: boolean;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface BankDeposit {
  depositId: string;
  beneficiaryId: string;
  beneficiaryName: string;
  samurdhiBankId: string;
  samurdhiBankName: string;
  bankAccountNumber: string;
  amount: number;
  depositDate: string;
  bankReferenceNumber: string;
  remarks: string;
  status: RecordStatus;
  cancelReason?: string;
  isDemo: boolean;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface PaymentTransaction {
  paymentId: string;
  beneficiaryId: string;
  beneficiaryName: string;
  amount: number;
  paymentDate: string;
  paymentReferenceNumber: string;
  remarks: string;
  status: RecordStatus;
  editReason?: string;
  cancelReason?: string;
  adminOverrideApproved: boolean;
  adminOverrideReason?: string;
  isDemo: boolean;
  createdBy: string;
  createdByName: string;
  recordedAtIso: string;
  updatedBy?: string;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface AuditLog {
  logId: string;
  action: string;
  collection: string;
  documentId: string;
  summary: string;
  reason: string;
  oldValues?: string;
  newValues?: string;
  performedBy: string;
  performedByName: string;
  performedByRole: string;
  isDemo: boolean;
  performedAt?: Timestamp | Date | string;
}

export interface AppSettings {
  settingId: string;
  defaultLanguage: Language;
  officeTitleEn: string;
  officeTitleTa: string;
  beneficiaryIdPrefix: string;
  demoSeeded: boolean;
  updatedBy: string;
  updatedAt?: Timestamp | Date | string;
}

export interface BeneficiaryFinancialSummary {
  beneficiary: Beneficiary;
  totalDeposited: number;
  totalPaid: number;
  remainingBalance: number;
  depositCount: number;
  paymentCount: number;
  status: PaymentStatus;
  deposits: BankDeposit[];
  payments: PaymentTransaction[];
  lastPaymentDate: string | null;
}

export interface ProjectFinancialSummary {
  totalBeneficiaries: number;
  totalDeposited: number;
  totalPaid: number;
  remainingBalance: number;
  totalPaymentTransactions: number;
  paidBeneficiariesCount: number;
  unpaidBeneficiariesCount: number;
  fullyPaidCount: number;
  partiallyPaidCount: number;
  exceedsDepositCount: number;
}
