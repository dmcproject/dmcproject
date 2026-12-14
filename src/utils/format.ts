import type {
  BankDeposit,
  Beneficiary,
  BeneficiaryFinancialSummary,
  PaymentStatus,
  PaymentTransaction,
  ProjectFinancialSummary,
} from '../types/domain';

export function formatLKR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `LKR ${safe.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateDDMMYYYY(isoDate: string | Date | null | undefined): string {
  if (!isoDate) return '—';
  if (isoDate instanceof Date) {
    if (Number.isNaN(isoDate.getTime())) return '—';
    const d = String(isoDate.getDate()).padStart(2, '0');
    const m = String(isoDate.getMonth() + 1).padStart(2, '0');
    const y = isoDate.getFullYear();
    return `${d}/${m}/${y}`;
  }
  const str = String(isoDate).trim();
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    return `${d}/${m}/${y}`;
  }
  return str;
}

export function formatDateTimeDDMMYYYY(value: unknown): string {
  if (!value) return '—';
  let dateObj: Date | null = null;
  if (value instanceof Date) {
    dateObj = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    dateObj = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    dateObj = new Date(value);
  }
  if (!dateObj || Number.isNaN(dateObj.getTime())) return '—';
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const y = dateObj.getFullYear();
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} ${hh}:${mm}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeAccountNumber(acc: string): string {
  return acc.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function sanitizeIdSegment(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
}

export function generateBeneficiaryId(
  existingBeneficiaries: Beneficiary[],
  prefix: string,
  isDemo: boolean,
): string {
  const effectivePrefix = isDemo ? 'DEMO-DTH' : (prefix || 'MW-DTH').replace(/[^a-zA-Z0-9_-]/g, '');
  let maxSeq = 0;
  for (const b of existingBeneficiaries) {
    const match = b.beneficiaryId.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  const next = String(maxSeq + 1).padStart(4, '0');
  return `${effectivePrefix}-${next}`;
}

export function generateRecordId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now()}-${rand}`;
}

export function determinePaymentStatus(totalDeposited: number, totalPaid: number): PaymentStatus {
  const eps = 0.005;
  if (totalPaid > totalDeposited + eps) {
    return 'EXCEEDS_DEPOSIT';
  }
  if (totalPaid <= eps) {
    return 'NOT_YET_PAID';
  }
  if (totalDeposited > eps && Math.abs(totalDeposited - totalPaid) <= eps) {
    return 'FULLY_PAID';
  }
  if (totalPaid >= totalDeposited - eps && totalDeposited > 0) {
    return 'FULLY_PAID';
  }
  return 'PARTIALLY_PAID';
}

export function computeBeneficiarySummaries(
  beneficiaries: Beneficiary[],
  deposits: BankDeposit[],
  payments: PaymentTransaction[],
): BeneficiaryFinancialSummary[] {
  const depositsByBen = new Map<string, BankDeposit[]>();
  for (const d of deposits) {
    if (d.status !== 'ACTIVE') continue;
    const list = depositsByBen.get(d.beneficiaryId) ?? [];
    list.push(d);
    depositsByBen.set(d.beneficiaryId, list);
  }

  const paymentsByBen = new Map<string, PaymentTransaction[]>();
  for (const p of payments) {
    if (p.status !== 'ACTIVE') continue;
    const list = paymentsByBen.get(p.beneficiaryId) ?? [];
    list.push(p);
    paymentsByBen.set(p.beneficiaryId, list);
  }

  return beneficiaries
    .filter((b) => !b.isDeleted)
    .map((beneficiary) => {
      const benDeposits = (depositsByBen.get(beneficiary.beneficiaryId) ?? []).sort((a, b) =>
        a.depositDate.localeCompare(b.depositDate),
      );
      const benPayments = (paymentsByBen.get(beneficiary.beneficiaryId) ?? []).sort((a, b) =>
        a.paymentDate.localeCompare(b.paymentDate),
      );

      const totalDeposited = benDeposits.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const totalPaid = benPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const remainingBalance = totalDeposited - totalPaid;
      const status = determinePaymentStatus(totalDeposited, totalPaid);
      const lastPaymentDate =
        benPayments.length > 0 ? benPayments[benPayments.length - 1].paymentDate : null;

      return {
        beneficiary,
        totalDeposited,
        totalPaid,
        remainingBalance,
        depositCount: benDeposits.length,
        paymentCount: benPayments.length,
        status,
        deposits: benDeposits,
        payments: benPayments,
        lastPaymentDate,
      };
    });
}

export function computeProjectSummary(
  summaries: BeneficiaryFinancialSummary[],
): ProjectFinancialSummary {
  let totalDeposited = 0;
  let totalPaid = 0;
  let totalPaymentTransactions = 0;
  let paidBeneficiariesCount = 0;
  let unpaidBeneficiariesCount = 0;
  let fullyPaidCount = 0;
  let partiallyPaidCount = 0;
  let exceedsDepositCount = 0;

  for (const s of summaries) {
    totalDeposited += s.totalDeposited;
    totalPaid += s.totalPaid;
    totalPaymentTransactions += s.paymentCount;
    if (s.totalPaid > 0.005) {
      paidBeneficiariesCount += 1;
    } else {
      unpaidBeneficiariesCount += 1;
    }
    if (s.status === 'FULLY_PAID') fullyPaidCount += 1;
    else if (s.status === 'PARTIALLY_PAID') partiallyPaidCount += 1;
    else if (s.status === 'EXCEEDS_DEPOSIT') exceedsDepositCount += 1;
  }

  return {
    totalBeneficiaries: summaries.length,
    totalDeposited,
    totalPaid,
    remainingBalance: totalDeposited - totalPaid,
    totalPaymentTransactions,
    paidBeneficiariesCount,
    unpaidBeneficiariesCount,
    fullyPaidCount,
    partiallyPaidCount,
    exceedsDepositCount,
  };
}

export interface GroupFinancialRow {
  id: string;
  name: string;
  beneficiaryCount: number;
  totalDeposited: number;
  totalPaid: number;
  remainingBalance: number;
}

export function computeGNDivisionSummary(
  summaries: BeneficiaryFinancialSummary[],
): GroupFinancialRow[] {
  const map = new Map<string, GroupFinancialRow>();
  for (const s of summaries) {
    const id = s.beneficiary.gnDivisionId;
    const cur = map.get(id) ?? {
      id,
      name: s.beneficiary.gnDivisionName,
      beneficiaryCount: 0,
      totalDeposited: 0,
      totalPaid: 0,
      remainingBalance: 0,
    };
    cur.beneficiaryCount += 1;
    cur.totalDeposited += s.totalDeposited;
    cur.totalPaid += s.totalPaid;
    cur.remainingBalance += s.remainingBalance;
    map.set(id, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.totalDeposited - a.totalDeposited);
}

export function computeBankSummary(
  summaries: BeneficiaryFinancialSummary[],
): GroupFinancialRow[] {
  const map = new Map<string, GroupFinancialRow>();
  for (const s of summaries) {
    const id = s.beneficiary.samurdhiBankId;
    const cur = map.get(id) ?? {
      id,
      name: s.beneficiary.samurdhiBankName,
      beneficiaryCount: 0,
      totalDeposited: 0,
      totalPaid: 0,
      remainingBalance: 0,
    };
    cur.beneficiaryCount += 1;
    cur.totalDeposited += s.totalDeposited;
    cur.totalPaid += s.totalPaid;
    cur.remainingBalance += s.remainingBalance;
    map.set(id, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.totalDeposited - a.totalDeposited);
}

export interface MonthlyChartPoint {
  monthKey: string;
  label: string;
  deposited: number;
  paid: number;
}

export function computeMonthlySeries(
  deposits: BankDeposit[],
  payments: PaymentTransaction[],
): MonthlyChartPoint[] {
  const map = new Map<string, { deposited: number; paid: number }>();

  for (const d of deposits) {
    if (d.status !== 'ACTIVE' || !d.depositDate) continue;
    const key = d.depositDate.slice(0, 7);
    const cur = map.get(key) ?? { deposited: 0, paid: 0 };
    cur.deposited += Number(d.amount || 0);
    map.set(key, cur);
  }

  for (const p of payments) {
    if (p.status !== 'ACTIVE' || !p.paymentDate) continue;
    const key = p.paymentDate.slice(0, 7);
    const cur = map.get(key) ?? { deposited: 0, paid: 0 };
    cur.paid += Number(p.amount || 0);
    map.set(key, cur);
  }

  const sortedKeys = Array.from(map.keys()).sort();
  return sortedKeys.map((key) => {
    const [y, m] = key.split('-');
    const val = map.get(key)!;
    return {
      monthKey: key,
      label: `${m}/${y}`,
      deposited: val.deposited,
      paid: val.paid,
    };
  });
}
