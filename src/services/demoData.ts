import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { UserProfile } from '../types/domain';
import { generateRecordId, normalizeAccountNumber } from '../utils/format';

export async function seedIsolatedDemoDataset(actor: UserProfile): Promise<void> {
  const batch = writeBatch(db);

  const gnDivisions = [
    { divisionId: 'DEMO-GN-01', code: 'MN/01', divisionNameEnglish: 'Adampan', divisionNameTamil: 'அடம்பன்' },
    { divisionId: 'DEMO-GN-02', code: 'MN/04', divisionNameEnglish: 'Vaddakkandal', divisionNameTamil: 'வடக்கண்டல்' },
    { divisionId: 'DEMO-GN-03', code: 'MN/07', divisionNameEnglish: 'Pappamoddai', divisionNameTamil: 'பாப்பாமோட்டை' },
    { divisionId: 'DEMO-GN-04', code: 'MN/11', divisionNameEnglish: 'Vidathaltivu', divisionNameTamil: 'விடத்தல்தீவு' },
  ];

  for (const gn of gnDivisions) {
    batch.set(doc(db, 'gnDivisions', gn.divisionId), {
      ...gn,
      active: true,
      isDemo: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const banks = [
    {
      bankId: 'DEMO-BNK-01',
      code: 'SB-ADP',
      bankNameEnglish: 'Samurdhi Bank - Adampan',
      bankNameTamil: 'சமுர்த்தி வங்கி - அடம்பன்',
      branch: 'Adampan',
    },
    {
      bankId: 'DEMO-BNK-02',
      code: 'SB-VDT',
      bankNameEnglish: 'Samurdhi Bank - Vidathaltivu',
      bankNameTamil: 'சமுர்த்தி வங்கி - விடத்தல்தீவு',
      branch: 'Vidathaltivu',
    },
    {
      bankId: 'DEMO-BNK-03',
      code: 'SB-MW',
      bankNameEnglish: 'Samurdhi Bank - Manthai West',
      bankNameTamil: 'சமுர்த்தி வங்கி - மாந்தை மேற்கு',
      branch: 'Manthai West Town',
    },
  ];

  for (const bank of banks) {
    batch.set(doc(db, 'samurdhiBanks', bank.bankId), {
      ...bank,
      active: true,
      isDemo: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Includes exact Section E multi-deposit & multi-payment reference case (100,000 + 25,000 = 125,000; 20,000 + 30,000 + 25,000 = 75,000; Balance = 50,000)
  const demoBeneficiaries = [
    {
      beneficiaryId: 'DEMO-DTH-0001',
      fullName: 'கணபதிபிள்ளை சுந்தரலிங்கம் (DEMO BENEFICIARY)',
      gn: gnDivisions[0],
      bank: banks[0],
      accountNumber: 'SB-ADP-104821',
      deposits: [
        { amount: 100000, date: '2026-11-01', ref: 'TR-DEMO-0001-A', remarks: 'DEMO DATA — Deposit 1' },
        { amount: 25000, date: '2026-11-15', ref: 'TR-DEMO-0001-B', remarks: 'DEMO DATA — Deposit 2' },
      ],
      paidTotal: 75000,
      nicNumber: '197823401122',
      phone: '0772345610',
      address: 'Adampan South, Manthai West',
    },
    {
      beneficiaryId: 'DEMO-DTH-0002',
      fullName: 'அந்தோனிப்பிள்ளை மேரி ஜெனிதா (DEMO)',
      gn: gnDivisions[1],
      bank: banks[2],
      accountNumber: 'SB-MW-208415',
      deposits: [{ amount: 500000, date: '2026-09-18', ref: 'TR-DEMO-0002', remarks: 'DEMO DATA — Housing Allocation' }],
      paidTotal: 325000,
      nicNumber: '198461202244',
      phone: '0715482210',
      address: 'Vaddakkandal Main Road',
    },
    {
      beneficiaryId: 'DEMO-DTH-0003',
      fullName: 'சின்னத்தம்பி மகேந்திரன் (DEMO)',
      gn: gnDivisions[2],
      bank: banks[0],
      accountNumber: 'SB-ADP-309112',
      deposits: [{ amount: 450000, date: '2026-10-04', ref: 'TR-DEMO-0003', remarks: 'DEMO DATA — Housing Allocation' }],
      paidTotal: 450000,
      nicNumber: '196911203388',
      phone: '0768821145',
      address: 'Pappamoddai, Manthai West',
    },
    {
      beneficiaryId: 'DEMO-DTH-0004',
      fullName: 'முகம்மது இப்ராஹிம் பௌசியா (DEMO)',
      gn: gnDivisions[3],
      bank: banks[1],
      accountNumber: 'SB-VDT-440192',
      deposits: [{ amount: 600000, date: '2026-10-15', ref: 'TR-DEMO-0004', remarks: 'DEMO DATA — Housing Allocation' }],
      paidTotal: 225000,
      nicNumber: '198972301980',
      phone: '0759023311',
      address: 'Vidathaltivu Coastal Ward 02',
    },
    {
      beneficiaryId: 'DEMO-DTH-0005',
      fullName: 'வேலுப்பிள்ளை நாகேஸ்வரி (DEMO)',
      gn: gnDivisions[0],
      bank: banks[2],
      accountNumber: 'SB-MW-551029',
      deposits: [{ amount: 500000, date: '2026-11-02', ref: 'TR-DEMO-0005', remarks: 'DEMO DATA — Housing Allocation' }],
      paidTotal: 0,
      nicNumber: '197254109912',
      phone: '0779901122',
      address: 'Adampan North, Manthai West',
    },
    {
      beneficiaryId: 'DEMO-DTH-0006',
      fullName: 'செபஸ்தியாம்பிள்ளை யூதாஸ் (DEMO)',
      gn: gnDivisions[3],
      bank: banks[1],
      accountNumber: 'SB-VDT-662910',
      deposits: [{ amount: 400000, date: '2026-11-20', ref: 'TR-DEMO-0006', remarks: 'DEMO DATA — Housing Allocation' }],
      paidTotal: 0,
      nicNumber: '198133204512',
      phone: '0773348871',
      address: 'Vidathaltivu East',
    },
  ];

  for (const b of demoBeneficiaries) {
    const depSum = b.deposits.reduce((s, d) => s + d.amount, 0);
    batch.set(doc(db, 'beneficiaries', b.beneficiaryId), {
      beneficiaryId: b.beneficiaryId,
      fullName: b.fullName,
      gnDivisionId: b.gn.divisionId,
      gnDivisionName: b.gn.divisionNameEnglish,
      samurdhiBankId: b.bank.bankId,
      samurdhiBankName: b.bank.bankNameEnglish,
      bankAccountNumber: b.accountNumber,
      accountNumberNormalized: normalizeAccountNumber(b.accountNumber),
      ledgerTotalDeposited: depSum,
      ledgerTotalPaid: b.paidTotal,
      ledgerVersion: 1,
      nicNumber: b.nicNumber,
      phone: b.phone,
      address: b.address,
      isDemo: true,
      isDeleted: false,
      createdBy: actor.uid,
      createdByName: actor.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    b.deposits.forEach((d, idx) => {
      const depId = `DEMO-DEP-${b.beneficiaryId.slice(-4)}-${idx + 1}`;
      batch.set(doc(db, 'bankDeposits', depId), {
        depositId: depId,
        beneficiaryId: b.beneficiaryId,
        beneficiaryName: b.fullName,
        samurdhiBankId: b.bank.bankId,
        samurdhiBankName: b.bank.bankNameEnglish,
        bankAccountNumber: b.accountNumber,
        amount: d.amount,
        depositDate: d.date,
        bankReferenceNumber: d.ref,
        remarks: d.remarks,
        status: 'ACTIVE',
        isDemo: true,
        createdBy: actor.uid,
        createdByName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  const demoPayments = [
    {
      paymentId: 'DEMO-PAY-0001',
      beneficiaryId: 'DEMO-DTH-0001',
      beneficiaryName: demoBeneficiaries[0].fullName,
      amount: 20000,
      paymentDate: '2026-11-05',
      paymentReferenceNumber: 'PV-MW-2026-101',
      remarks: 'DEMO DATA — Installment 1',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0002',
      beneficiaryId: 'DEMO-DTH-0001',
      beneficiaryName: demoBeneficiaries[0].fullName,
      amount: 30000,
      paymentDate: '2026-11-15',
      paymentReferenceNumber: 'PV-MW-2026-148',
      remarks: 'DEMO DATA — Installment 2',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0003',
      beneficiaryId: 'DEMO-DTH-0001',
      beneficiaryName: demoBeneficiaries[0].fullName,
      amount: 25000,
      paymentDate: '2026-12-01',
      paymentReferenceNumber: 'PV-MW-2026-199',
      remarks: 'DEMO DATA — Installment 3',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0004',
      beneficiaryId: 'DEMO-DTH-0002',
      beneficiaryName: demoBeneficiaries[1].fullName,
      amount: 175000,
      paymentDate: '2026-10-08',
      paymentReferenceNumber: 'PV-MW-2026-119',
      remarks: 'DEMO DATA — Stage 1 Foundation Release',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0005',
      beneficiaryId: 'DEMO-DTH-0002',
      beneficiaryName: demoBeneficiaries[1].fullName,
      amount: 150000,
      paymentDate: '2026-11-14',
      paymentReferenceNumber: 'PV-MW-2026-172',
      remarks: 'DEMO DATA — Stage 2 Masonry Progress',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0006',
      beneficiaryId: 'DEMO-DTH-0003',
      beneficiaryName: demoBeneficiaries[2].fullName,
      amount: 450000,
      paymentDate: '2026-11-01',
      paymentReferenceNumber: 'PV-MW-2026-160',
      remarks: 'DEMO DATA — Full Construction Settlement',
      adminOverrideApproved: false,
    },
    {
      paymentId: 'DEMO-PAY-0007',
      beneficiaryId: 'DEMO-DTH-0004',
      beneficiaryName: demoBeneficiaries[3].fullName,
      amount: 225000,
      paymentDate: '2026-11-10',
      paymentReferenceNumber: 'PV-MW-2026-166',
      remarks: 'DEMO DATA — Initial Structural Installment',
      adminOverrideApproved: false,
    },
  ];

  for (const p of demoPayments) {
    batch.set(doc(db, 'payments', p.paymentId), {
      ...p,
      status: 'ACTIVE',
      isDemo: true,
      createdBy: actor.uid,
      createdByName: actor.displayName,
      recordedAtIso: `${p.paymentDate}T10:30:00.000Z`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logId = generateRecordId('LOG');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    action: 'DEMO_SEED',
    collection: 'demoSandbox',
    documentId: 'DEMO_DATA',
    summary: 'Seeded isolated DEMO DATA dataset (6 beneficiaries, 7 deposits, 7 payments)',
    reason: 'Admin activated sample demonstration dataset',
    performedBy: actor.uid,
    performedByName: actor.displayName,
    performedByRole: actor.role,
    isDemo: true,
    performedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_seed');
  }
}
