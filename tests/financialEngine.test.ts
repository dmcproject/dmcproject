import assert from 'node:assert/strict';
import type {
  BankDeposit,
  Beneficiary,
  PaymentTransaction,
} from '../src/types/domain';
import {
  computeBankSummary,
  computeBeneficiarySummaries,
  computeGNDivisionSummary,
  computeMonthlySeries,
  computeProjectSummary,
  determinePaymentStatus,
  formatDateDDMMYYYY,
  formatLKR,
  generateBeneficiaryId,
  normalizeAccountNumber,
} from '../src/utils/format';

function makeBeneficiary(overrides: Partial<Beneficiary> & { beneficiaryId: string }): Beneficiary {
  return {
    fullName: 'Test Beneficiary',
    gnDivisionId: 'GN-01',
    gnDivisionName: 'Pallamadhu',
    samurdhiBankId: 'BNK-01',
    samurdhiBankName: 'Manthai West Samurdhi Bank',
    bankAccountNumber: '100-200-300',
    accountNumberNormalized: '100200300',
    ledgerTotalDeposited: 0,
    ledgerTotalPaid: 0,
    ledgerVersion: 1,
    isDemo: false,
    isDeleted: false,
    createdBy: 'admin-uid',
    createdByName: 'Admin',
    ...overrides,
  };
}

function makeDeposit(
  overrides: Partial<BankDeposit> & { depositId: string; beneficiaryId: string; amount: number },
): BankDeposit {
  return {
    beneficiaryName: 'Test Beneficiary',
    samurdhiBankId: 'BNK-01',
    samurdhiBankName: 'Manthai West Samurdhi Bank',
    bankAccountNumber: '100-200-300',
    depositDate: '2026-01-15',
    bankReferenceNumber: 'DEP-001',
    remarks: 'Housing deposit',
    status: 'ACTIVE',
    isDemo: false,
    createdBy: 'admin-uid',
    createdByName: 'Admin',
    ...overrides,
  };
}

function makePayment(
  overrides: Partial<PaymentTransaction> & {
    paymentId: string;
    beneficiaryId: string;
    amount: number;
  },
): PaymentTransaction {
  return {
    beneficiaryName: 'Test Beneficiary',
    paymentDate: '2026-02-10',
    paymentReferenceNumber: 'PV-001',
    remarks: 'Installment',
    status: 'ACTIVE',
    adminOverrideApproved: false,
    isDemo: false,
    createdBy: 'officer-uid',
    createdByName: 'Officer 1',
    recordedAtIso: '2026-02-10T10:00:00.000Z',
    ...overrides,
  };
}

// ----------------------------------------------------------------------------
// Scenario 1-4: Multi-deposit & multi-payment exact benchmark verification
// Deposit 100,000 + 25,000 = 125,000
// Payments 20,000 + 30,000 + 25,000 = 75,000
// Remaining balance = 50,000 -> PARTIALLY_PAID
// ----------------------------------------------------------------------------
{
  const ben1 = makeBeneficiary({
    beneficiaryId: 'MW-DTH-0001',
    fullName: 'Kandasamy Selvarajah',
    gnDivisionId: 'GN-01',
    gnDivisionName: 'Pallamadhu',
    samurdhiBankId: 'BNK-01',
    samurdhiBankName: 'Manthai West Samurdhi Bank',
  });

  const deposits: BankDeposit[] = [
    makeDeposit({
      depositId: 'DEP-1',
      beneficiaryId: 'MW-DTH-0001',
      amount: 100000,
      depositDate: '2026-01-10',
      bankReferenceNumber: 'DEP-100',
    }),
    makeDeposit({
      depositId: 'DEP-2',
      beneficiaryId: 'MW-DTH-0001',
      amount: 25000,
      depositDate: '2026-02-05',
      bankReferenceNumber: 'DEP-101',
    }),
    // Cancelled deposit must be ignored
    makeDeposit({
      depositId: 'DEP-CANCEL',
      beneficiaryId: 'MW-DTH-0001',
      amount: 50000,
      depositDate: '2026-02-06',
      status: 'CANCELLED',
    }),
  ];

  const payments: PaymentTransaction[] = [
    makePayment({
      paymentId: 'PAY-1',
      beneficiaryId: 'MW-DTH-0001',
      amount: 20000,
      paymentDate: '2026-01-20',
      paymentReferenceNumber: 'PV-01',
    }),
    makePayment({
      paymentId: 'PAY-2',
      beneficiaryId: 'MW-DTH-0001',
      amount: 30000,
      paymentDate: '2026-02-12',
      paymentReferenceNumber: 'PV-02',
    }),
    makePayment({
      paymentId: 'PAY-3',
      beneficiaryId: 'MW-DTH-0001',
      amount: 25000,
      paymentDate: '2026-03-01',
      paymentReferenceNumber: 'PV-03',
    }),
    // Cancelled payment must be ignored
    makePayment({
      paymentId: 'PAY-CANCEL',
      beneficiaryId: 'MW-DTH-0001',
      amount: 15000,
      paymentDate: '2026-03-05',
      status: 'CANCELLED',
    }),
  ];

  const summaries = computeBeneficiarySummaries([ben1], deposits, payments);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].totalDeposited, 125000);
  assert.equal(summaries[0].totalPaid, 75000);
  assert.equal(summaries[0].remainingBalance, 50000);
  assert.equal(summaries[0].depositCount, 2);
  assert.equal(summaries[0].paymentCount, 3);
  assert.equal(summaries[0].status, 'PARTIALLY_PAID');
  assert.equal(summaries[0].lastPaymentDate, '2026-03-01');
}

// ----------------------------------------------------------------------------
// Scenario 5-8: Project KPIs, GN-wise, Bank-wise, Fully Paid, Unpaid, Overpaid
// ----------------------------------------------------------------------------
{
  const bens: Beneficiary[] = [
    makeBeneficiary({
      beneficiaryId: 'MW-DTH-0001',
      gnDivisionId: 'GN-01',
      gnDivisionName: 'Pallamadhu',
      samurdhiBankId: 'BNK-01',
      samurdhiBankName: 'Bank A',
    }),
    makeBeneficiary({
      beneficiaryId: 'MW-DTH-0002',
      gnDivisionId: 'GN-01',
      gnDivisionName: 'Pallamadhu',
      samurdhiBankId: 'BNK-02',
      samurdhiBankName: 'Bank B',
    }),
    makeBeneficiary({
      beneficiaryId: 'MW-DTH-0003',
      gnDivisionId: 'GN-02',
      gnDivisionName: 'Adampan',
      samurdhiBankId: 'BNK-02',
      samurdhiBankName: 'Bank B',
    }),
    // Soft-deleted beneficiary must be excluded
    makeBeneficiary({
      beneficiaryId: 'MW-DTH-0004',
      isDeleted: true,
    }),
  ];

  const deps: BankDeposit[] = [
    makeDeposit({ depositId: 'D1', beneficiaryId: 'MW-DTH-0001', amount: 100000, depositDate: '2026-01-05' }),
    makeDeposit({ depositId: 'D2', beneficiaryId: 'MW-DTH-0002', amount: 80000, depositDate: '2026-01-10' }),
    makeDeposit({ depositId: 'D3', beneficiaryId: 'MW-DTH-0003', amount: 60000, depositDate: '2026-02-10' }),
    makeDeposit({ depositId: 'D4', beneficiaryId: 'MW-DTH-0004', amount: 999999, depositDate: '2026-02-10' }),
  ];

  const pays: PaymentTransaction[] = [
    makePayment({ paymentId: 'P1', beneficiaryId: 'MW-DTH-0001', amount: 100000, paymentDate: '2026-01-18' }), // Fully paid
    makePayment({ paymentId: 'P2', beneficiaryId: 'MW-DTH-0002', amount: 30000, paymentDate: '2026-02-20' }),  // Partially paid
    // MW-DTH-0003 has 0 payments -> NOT_YET_PAID
  ];

  const summaries = computeBeneficiarySummaries(bens, deps, pays);
  assert.equal(summaries.length, 3);

  const project = computeProjectSummary(summaries);
  assert.equal(project.totalBeneficiaries, 3);
  assert.equal(project.totalDeposited, 240000);
  assert.equal(project.totalPaid, 130000);
  assert.equal(project.remainingBalance, 110000);
  assert.equal(project.totalPaymentTransactions, 2);
  assert.equal(project.paidBeneficiariesCount, 2);
  assert.equal(project.unpaidBeneficiariesCount, 1);
  assert.equal(project.fullyPaidCount, 1);
  assert.equal(project.partiallyPaidCount, 1);

  const gnSummary = computeGNDivisionSummary(summaries);
  assert.equal(gnSummary.length, 2);
  const gn1 = gnSummary.find((g) => g.id === 'GN-01')!;
  assert.equal(gn1.totalDeposited, 180000);
  assert.equal(gn1.totalPaid, 130000);
  assert.equal(gn1.remainingBalance, 50000);

  const bankSummary = computeBankSummary(summaries);
  assert.equal(bankSummary.length, 2);
  const b2 = bankSummary.find((b) => b.id === 'BNK-02')!;
  assert.equal(b2.totalDeposited, 140000);
  assert.equal(b2.totalPaid, 30000);
  assert.equal(b2.remainingBalance, 110000);

  const monthly = computeMonthlySeries(deps.slice(0, 3), pays);
  assert.equal(monthly.length, 2);
  assert.equal(monthly[0].label, '01/2026');
  assert.equal(monthly[0].deposited, 180000);
  assert.equal(monthly[0].paid, 100000);
  assert.equal(monthly[1].label, '02/2026');
  assert.equal(monthly[1].deposited, 60000);
  assert.equal(monthly[1].paid, 30000);
}

// ----------------------------------------------------------------------------
// Scenario 9-12: Formatting, ID generation, Duplicate normalization, Over-deposit
// ----------------------------------------------------------------------------
{
  assert.equal(determinePaymentStatus(100000, 0), 'NOT_YET_PAID');
  assert.equal(determinePaymentStatus(100000, 40000), 'PARTIALLY_PAID');
  assert.equal(determinePaymentStatus(100000, 100000), 'FULLY_PAID');
  assert.equal(determinePaymentStatus(100000, 105000), 'EXCEEDS_DEPOSIT');

  assert.equal(formatDateDDMMYYYY('2026-03-09'), '09/03/2026');
  assert.equal(formatLKR(125000), 'LKR 125,000.00');
  assert.equal(normalizeAccountNumber('401-229-0118'), '4012290118');

  const nextId = generateBeneficiaryId(
    [makeBeneficiary({ beneficiaryId: 'MW-DTH-0001' }), makeBeneficiary({ beneficiaryId: 'MW-DTH-0009' })],
    'MW-DTH',
    false,
  );
  assert.equal(nextId, 'MW-DTH-0010');

  const demoId = generateBeneficiaryId([], 'MW-DTH', true);
  assert.equal(demoId, 'DEMO-DTH-0001');
}

console.log('ALL FINANCIAL ENGINE & SCENARIO TESTS PASSED (12/12)');
