import { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  BankDeposit,
  BeneficiaryFinancialSummary,
  GNDivision,
  Language,
  PaymentStatus,
  PaymentTransaction,
  SamurdhiBank,
} from '../types/domain';
import { getT } from '../i18n/translations';
import {
  computeBankSummary,
  computeGNDivisionSummary,
  computeProjectSummary,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatLKR,
} from '../utils/format';
import { StatusLabel } from './StatusLabel';

type ReportType =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N'
  | 'O'
  | 'P';

interface ReportsSectionProps {
  lang: Language;
  summaries: BeneficiaryFinancialSummary[];
  deposits: BankDeposit[];
  payments: PaymentTransaction[];
  gnDivisions: GNDivision[];
  samurdhiBanks: SamurdhiBank[];
  isDemoMode: boolean;
}

interface StatementLedgerEntry {
  id: string;
  date: string;
  type: 'DEPOSIT' | 'PAYMENT';
  reference: string;
  remarks: string;
  recordedBy: string;
  credit: number;
  debit: number;
  runningBalance: number;
}

interface MonthlyStatementRow {
  monthKey: string;
  label: string;
  depositCount: number;
  deposited: number;
  paymentCount: number;
  paid: number;
  netFlow: number;
  cumulativeBalance: number;
}

export function ReportsSection({
  lang,
  summaries,
  deposits,
  payments,
  gnDivisions,
  samurdhiBanks,
  isDemoMode,
}: ReportsSectionProps) {
  const t = getT(lang);
  const reportRef = useRef<HTMLDivElement | null>(null);

  const [reportType, setReportType] = useState<ReportType>('A');
  const [gnFilter, setGnFilter] = useState('');
  const [bankFilter, setBankFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedStatementBenId, setSelectedStatementBenId] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const activeGns = gnDivisions.filter((g) => g.isDemo === isDemoMode);
  const activeBanks = samurdhiBanks.filter((b) => b.isDemo === isDemoMode);

  const generatedAt = formatDateTimeDDMMYYYY(new Date());

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = summaries.filter((s) => {
      if (gnFilter && s.beneficiary.gnDivisionId !== gnFilter) return false;
      if (bankFilter && s.beneficiary.samurdhiBankId !== bankFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (q) {
        const hit =
          s.beneficiary.fullName.toLowerCase().includes(q) ||
          s.beneficiary.beneficiaryId.toLowerCase().includes(q) ||
          s.beneficiary.bankAccountNumber.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      sortAsc
        ? a.beneficiary.beneficiaryId.localeCompare(b.beneficiary.beneficiaryId)
        : b.beneficiary.beneficiaryId.localeCompare(a.beneficiary.beneficiaryId),
    );
  }, [summaries, gnFilter, bankFilter, statusFilter, search, sortAsc]);

  const projectSummary = useMemo(
    () => computeProjectSummary(filteredSummaries),
    [filteredSummaries],
  );
  const gnSummary = useMemo(
    () => computeGNDivisionSummary(filteredSummaries),
    [filteredSummaries],
  );
  const bankSummary = useMemo(
    () => computeBankSummary(filteredSummaries),
    [filteredSummaries],
  );

  const filteredBenIds = useMemo(
    () => new Set(filteredSummaries.map((s) => s.beneficiary.beneficiaryId)),
    [filteredSummaries],
  );

  const dateFilteredDeposits = useMemo(() => {
    return deposits
      .filter((d) => d.status === 'ACTIVE')
      .filter((d) => filteredBenIds.has(d.beneficiaryId))
      .filter((d) => (!fromDate || d.depositDate >= fromDate) && (!toDate || d.depositDate <= toDate))
      .sort((a, b) =>
        sortAsc
          ? a.depositDate.localeCompare(b.depositDate)
          : b.depositDate.localeCompare(a.depositDate),
      );
  }, [deposits, filteredBenIds, fromDate, toDate, sortAsc]);

  const dateFilteredPayments = useMemo(() => {
    return payments
      .filter((p) => p.status === 'ACTIVE')
      .filter((p) => filteredBenIds.has(p.beneficiaryId))
      .filter((p) => (!fromDate || p.paymentDate >= fromDate) && (!toDate || p.paymentDate <= toDate))
      .sort((a, b) =>
        sortAsc
          ? a.paymentDate.localeCompare(b.paymentDate)
          : b.paymentDate.localeCompare(a.paymentDate),
      );
  }, [payments, filteredBenIds, fromDate, toDate, sortAsc]);

  const outstandingRows = useMemo(
    () => filteredSummaries.filter((s) => s.remainingBalance > 0.005),
    [filteredSummaries],
  );
  const fullyPaidRows = useMemo(
    () => filteredSummaries.filter((s) => s.status === 'FULLY_PAID'),
    [filteredSummaries],
  );
  const unpaidRows = useMemo(
    () => filteredSummaries.filter((s) => s.status === 'NOT_YET_PAID'),
    [filteredSummaries],
  );

  // Report J: Individual Beneficiary Statement
  const effectiveStatementBenId =
    selectedStatementBenId &&
    summaries.some((s) => s.beneficiary.beneficiaryId === selectedStatementBenId)
      ? selectedStatementBenId
      : filteredSummaries[0]?.beneficiary.beneficiaryId ||
        summaries[0]?.beneficiary.beneficiaryId ||
        '';

  const statementSummary = useMemo(
    () =>
      summaries.find((s) => s.beneficiary.beneficiaryId === effectiveStatementBenId) || null,
    [summaries, effectiveStatementBenId],
  );

  const statementLedger = useMemo<StatementLedgerEntry[]>(() => {
    if (!statementSummary) return [];
    const combined: Array<{
      id: string;
      date: string;
      type: 'DEPOSIT' | 'PAYMENT';
      reference: string;
      remarks: string;
      recordedBy: string;
      credit: number;
      debit: number;
    }> = [
      ...statementSummary.deposits
        .filter((d) => (!fromDate || d.depositDate >= fromDate) && (!toDate || d.depositDate <= toDate))
        .map((d) => ({
          id: d.depositId,
          date: d.depositDate,
          type: 'DEPOSIT' as const,
          reference: d.bankReferenceNumber,
          remarks: d.remarks,
          recordedBy: d.createdByName,
          credit: d.amount,
          debit: 0,
        })),
      ...statementSummary.payments
        .filter((p) => (!fromDate || p.paymentDate >= fromDate) && (!toDate || p.paymentDate <= toDate))
        .map((p) => ({
          id: p.paymentId,
          date: p.paymentDate,
          type: 'PAYMENT' as const,
          reference: p.paymentReferenceNumber,
          remarks: p.remarks,
          recordedBy: p.createdByName,
          credit: 0,
          debit: p.amount,
        })),
    ].sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      return a.type === 'DEPOSIT' && b.type === 'PAYMENT' ? -1 : 1;
    });

    let running = 0;
    return combined.map((row) => {
      running += row.credit - row.debit;
      return { ...row, runningBalance: running };
    });
  }, [statementSummary, fromDate, toDate]);

  // Report M: Monthly Financial Statement
  const monthlyStatementRows = useMemo<MonthlyStatementRow[]>(() => {
    const map = new Map<
      string,
      { depositCount: number; deposited: number; paymentCount: number; paid: number }
    >();
    for (const d of dateFilteredDeposits) {
      if (!d.depositDate) continue;
      const key = d.depositDate.slice(0, 7);
      const cur = map.get(key) ?? { depositCount: 0, deposited: 0, paymentCount: 0, paid: 0 };
      cur.depositCount += 1;
      cur.deposited += Number(d.amount || 0);
      map.set(key, cur);
    }
    for (const p of dateFilteredPayments) {
      if (!p.paymentDate) continue;
      const key = p.paymentDate.slice(0, 7);
      const cur = map.get(key) ?? { depositCount: 0, deposited: 0, paymentCount: 0, paid: 0 };
      cur.paymentCount += 1;
      cur.paid += Number(p.amount || 0);
      map.set(key, cur);
    }
    const keys = Array.from(map.keys()).sort();
    let cumulative = 0;
    const rows = keys.map((key) => {
      const [y, m] = key.split('-');
      const val = map.get(key)!;
      const netFlow = val.deposited - val.paid;
      cumulative += netFlow;
      return {
        monthKey: key,
        label: `${m}/${y}`,
        depositCount: val.depositCount,
        deposited: val.deposited,
        paymentCount: val.paymentCount,
        paid: val.paid,
        netFlow,
        cumulativeBalance: cumulative,
      };
    });
    return sortAsc ? rows : [...rows].reverse();
  }, [dateFilteredDeposits, dateFilteredPayments, sortAsc]);

  // Reports N & O: Outstanding Balance by GN Division & Bank
  const gnOutstandingRows = useMemo(
    () => gnSummary.filter((r) => r.remainingBalance > 0.005),
    [gnSummary],
  );
  const bankOutstandingRows = useMemo(
    () => bankSummary.filter((r) => r.remainingBalance > 0.005),
    [bankSummary],
  );

  const resetFilters = () => {
    setGnFilter('');
    setBankFilter('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setSearch('');
  };

  const handleDownloadPdf = async () => {
    if (!reportRef.current) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const printableWidth = pageWidth - margin * 2;
      const imgHeight = (canvas.height * printableWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = margin;

      pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight);
      heightLeft -= pageHeight - margin * 2;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight + margin;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', margin, position, printableWidth, imgHeight);
        heightLeft -= pageHeight - margin * 2;
      }

      pdf.save(`Dithwa_Report_${reportType}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    const headerRows: Array<Array<string | number>> = [
      ['DIVISIONAL SECRETARIAT, MANTHAI WEST'],
      ['DISASTER MANAGEMENT DIVISION'],
      ['DITHWA HOUSE PAYMENT MANAGEMENT SYSTEM'],
      [t.reports.types[reportType]],
      [`${t.reports.generatedOn}: ${generatedAt}`],
      [],
    ];

    let bodyRows: Array<Array<string | number>> = [];

    if (reportType === 'A') {
      bodyRows = [
        ['Metric', 'Value'],
        [t.dashboard.cardTotalBeneficiaries, projectSummary.totalBeneficiaries],
        [t.dashboard.cardTotalDeposited, projectSummary.totalDeposited],
        [t.dashboard.cardTotalPaid, projectSummary.totalPaid],
        [t.dashboard.cardRemainingBalance, projectSummary.remainingBalance],
        [t.dashboard.cardTotalTransactions, projectSummary.totalPaymentTransactions],
        [t.dashboard.cardPaidBeneficiaries, projectSummary.paidBeneficiariesCount],
        [t.dashboard.cardUnpaidBeneficiaries, projectSummary.unpaidBeneficiariesCount],
      ];
    } else if (reportType === 'B' || reportType === 'G' || reportType === 'H' || reportType === 'I') {
      const source =
        reportType === 'G'
          ? outstandingRows
          : reportType === 'H'
          ? fullyPaidRows
          : reportType === 'I'
          ? unpaidRows
          : filteredSummaries;

      bodyRows = [
        [
          t.beneficiary.beneficiaryId,
          t.beneficiary.fullName,
          t.beneficiary.gnDivision,
          t.beneficiary.samurdhiBank,
          t.beneficiary.accountNumber,
          t.beneficiary.totalDeposited,
          t.beneficiary.totalPaid,
          t.beneficiary.remainingBalance,
          t.beneficiary.txCount,
          t.reports.filters.status,
        ],
        ...source.map((s) => [
          s.beneficiary.beneficiaryId,
          s.beneficiary.fullName,
          s.beneficiary.gnDivisionName,
          s.beneficiary.samurdhiBankName,
          s.beneficiary.bankAccountNumber,
          s.totalDeposited,
          s.totalPaid,
          s.remainingBalance,
          s.paymentCount,
          t.status[s.status],
        ]),
      ];
    } else if (reportType === 'C' || reportType === 'L') {
      bodyRows = [
        [
          'Payment ID',
          t.beneficiary.beneficiaryId,
          t.beneficiary.fullName,
          t.payments.date,
          t.payments.reference,
          t.payments.amount,
          t.payments.recordedBy,
          t.payments.remarks,
        ],
        ...dateFilteredPayments.map((p) => [
          p.paymentId,
          p.beneficiaryId,
          p.beneficiaryName,
          formatDateDDMMYYYY(p.paymentDate),
          p.paymentReferenceNumber,
          p.amount,
          p.createdByName,
          p.remarks,
        ]),
      ];
    } else if (reportType === 'D' || reportType === 'E' || reportType === 'N' || reportType === 'O') {
      const isGn = reportType === 'D' || reportType === 'N';
      const source =
        reportType === 'D'
          ? gnSummary
          : reportType === 'E'
          ? bankSummary
          : reportType === 'N'
          ? gnOutstandingRows
          : bankOutstandingRows;
      bodyRows = [
        [
          isGn ? t.beneficiary.gnDivision : t.beneficiary.samurdhiBank,
          t.dashboard.cardTotalBeneficiaries,
          t.beneficiary.totalDeposited,
          t.beneficiary.totalPaid,
          t.beneficiary.remainingBalance,
        ],
        ...source.map((r) => [
          r.name,
          r.beneficiaryCount,
          r.totalDeposited,
          r.totalPaid,
          r.remainingBalance,
        ]),
      ];
    } else if (reportType === 'F') {
      bodyRows = [
        ['Type', 'Date', t.beneficiary.beneficiaryId, t.beneficiary.fullName, 'Reference', 'Amount (LKR)'],
        ...dateFilteredDeposits.map((d) => [
          'DEPOSIT',
          formatDateDDMMYYYY(d.depositDate),
          d.beneficiaryId,
          d.beneficiaryName,
          d.bankReferenceNumber,
          d.amount,
        ]),
        ...dateFilteredPayments.map((p) => [
          'PAYMENT',
          formatDateDDMMYYYY(p.paymentDate),
          p.beneficiaryId,
          p.beneficiaryName,
          p.paymentReferenceNumber,
          p.amount,
        ]),
      ];
    } else if (reportType === 'J' && statementSummary) {
      bodyRows = [
        [
          t.beneficiary.beneficiaryId,
          statementSummary.beneficiary.beneficiaryId,
          t.beneficiary.fullName,
          statementSummary.beneficiary.fullName,
        ],
        [
          t.beneficiary.gnDivision,
          statementSummary.beneficiary.gnDivisionName,
          t.beneficiary.samurdhiBank,
          `${statementSummary.beneficiary.samurdhiBankName} (${statementSummary.beneficiary.bankAccountNumber})`,
        ],
        [],
        ['Date', 'Type', 'Reference', 'Remarks', 'Recorded By', 'Deposit (+ LKR)', 'Payment (- LKR)', 'Balance (LKR)'],
        ...statementLedger.map((entry) => [
          formatDateDDMMYYYY(entry.date),
          entry.type,
          entry.reference,
          entry.remarks,
          entry.recordedBy,
          entry.credit,
          entry.debit,
          entry.runningBalance,
        ]),
      ];
    } else if (reportType === 'K') {
      bodyRows = [
        [
          'Deposit ID',
          t.deposits.date,
          t.beneficiary.beneficiaryId,
          t.beneficiary.fullName,
          t.beneficiary.samurdhiBank,
          t.beneficiary.accountNumber,
          t.deposits.reference,
          t.deposits.amount,
          t.payments.recordedBy,
          t.deposits.remarks,
        ],
        ...dateFilteredDeposits.map((d) => [
          d.depositId,
          formatDateDDMMYYYY(d.depositDate),
          d.beneficiaryId,
          d.beneficiaryName,
          d.samurdhiBankName,
          d.bankAccountNumber,
          d.bankReferenceNumber,
          d.amount,
          d.createdByName,
          d.remarks,
        ]),
      ];
    } else if (reportType === 'M') {
      bodyRows = [
        ['Month', 'Deposit Count', 'Deposited (LKR)', 'Payment Count', 'Paid (LKR)', 'Net Monthly Flow (LKR)', 'Cumulative Balance (LKR)'],
        ...monthlyStatementRows.map((m) => [
          m.label,
          m.depositCount,
          m.deposited,
          m.paymentCount,
          m.paid,
          m.netFlow,
          m.cumulativeBalance,
        ]),
      ];
    } else if (reportType === 'P') {
      bodyRows = [
        [
          t.beneficiary.beneficiaryId,
          t.beneficiary.fullName,
          'Record Type',
          'Date',
          'Reference',
          'Deposit (LKR)',
          'Payment (LKR)',
          'Remaining Balance (LKR)',
        ],
      ];
      for (const s of filteredSummaries) {
        for (const d of s.deposits) {
          bodyRows.push([
            s.beneficiary.beneficiaryId,
            s.beneficiary.fullName,
            'DEPOSIT',
            formatDateDDMMYYYY(d.depositDate),
            d.bankReferenceNumber,
            d.amount,
            0,
            '',
          ]);
        }
        for (const p of s.payments) {
          bodyRows.push([
            s.beneficiary.beneficiaryId,
            s.beneficiary.fullName,
            'PAYMENT',
            formatDateDDMMYYYY(p.paymentDate),
            p.paymentReferenceNumber,
            0,
            p.amount,
            '',
          ]);
        }
        bodyRows.push([
          s.beneficiary.beneficiaryId,
          s.beneficiary.fullName,
          'BENEFICIARY_TOTAL',
          '',
          t.status[s.status],
          s.totalDeposited,
          s.totalPaid,
          s.remainingBalance,
        ]);
      }
    }

    const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...bodyRows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Report_${reportType}`);
    XLSX.writeFile(wb, `Dithwa_Report_${reportType}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const reportTabs: ReportType[] = [
    'A',
    'B',
    'C',
    'D',
    'E',
    'F',
    'G',
    'H',
    'I',
    'J',
    'K',
    'L',
    'M',
    'N',
    'O',
    'P',
  ];

  return (
    <div className="space-y-6">
      {/* Controls & Filters (hidden on print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[#0F294A]" />
            <div>
              <h1 className="text-lg font-bold text-[#0F294A]">{t.reports.title}</h1>
              <p className="text-xs text-slate-500">{t.reports.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortAsc((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortAsc ? 'A–Z' : 'Z–A'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg hover:bg-[#163A66]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingPdf ? t.common.loading : t.reports.downloadPdf}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg hover:bg-[#166534]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{t.reports.downloadExcel}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.reports.printReport}</span>
            </button>
          </div>
        </div>

        {/* Report Type Selector A–P */}
        <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100 rounded-lg">
          {reportTabs.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setReportType(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                reportType === key
                  ? 'bg-[#0F294A] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {t.reports.types[key]}
            </button>
          ))}
        </div>

        {/* Beneficiary Selector when viewing Individual Account Statement (J) */}
        {reportType === 'J' && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="text-xs font-semibold text-slate-700">
              {t.reports.selectBeneficiaryLabel}:
            </label>
            <select
              value={effectiveStatementBenId}
              onChange={(e) => setSelectedStatementBenId(e.target.value)}
              className="flex-1 min-w-[260px] px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {summaries.map((s) => (
                <option key={s.beneficiary.beneficiaryId} value={s.beneficiary.beneficiaryId}>
                  {s.beneficiary.beneficiaryId} · {s.beneficiary.fullName} ({s.beneficiary.bankAccountNumber})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Multi-criteria Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.reports.filters.search}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={gnFilter}
            onChange={(e) => setGnFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{t.reports.filters.gnDivision}: {t.reports.filters.all}</option>
            {activeGns.map((g) => (
              <option key={g.divisionId} value={g.divisionId}>
                {lang === 'ta' ? g.divisionNameTamil : g.divisionNameEnglish}
              </option>
            ))}
          </select>

          <select
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{t.reports.filters.bank}: {t.reports.filters.all}</option>
            {activeBanks.map((b) => (
              <option key={b.bankId} value={b.bankId}>
                {lang === 'ta' ? b.bankNameTamil : b.bankNameEnglish}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PaymentStatus | '')}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{t.reports.filters.status}: {t.reports.filters.all}</option>
            <option value="FULLY_PAID">{t.status.FULLY_PAID}</option>
            <option value="PARTIALLY_PAID">{t.status.PARTIALLY_PAID}</option>
            <option value="NOT_YET_PAID">{t.status.NOT_YET_PAID}</option>
            <option value="EXCEEDS_DEPOSIT">{t.status.EXCEEDS_DEPOSIT}</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label={t.reports.filters.fromDate}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />

          <div className="flex gap-2">
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label={t.reports.filters.toDate}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg min-w-0"
            />
            <button
              type="button"
              onClick={resetFilters}
              title={t.reports.filters.reset}
              className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Printable & PDF Exportable Official Report Sheet */}
      <div
        ref={reportRef}
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 print-full"
      >
        {/* Mandatory Official Government Organization Header */}
        <div className="border-b-2 border-[#0F294A] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-bold tracking-wide text-[#0F294A]">
              DIVISIONAL SECRETARIAT, MANTHAI WEST
            </div>
            <div className="text-xs font-semibold text-slate-600">
              DISASTER MANAGEMENT DIVISION
            </div>
            <div className="text-base font-bold text-[#0F294A] pt-1">
              DITHWA HOUSE PAYMENT MANAGEMENT SYSTEM
            </div>
            {lang === 'ta' && (
              <div className="text-xs text-slate-600">
                {t.officialHeaderLine1} · {t.officialHeaderLine2} · {t.officialHeaderLine3}
              </div>
            )}
          </div>
          <div className="text-right text-xs text-slate-600 space-y-1">
            <div className="font-bold text-[#0F294A]">{t.reports.types[reportType]}</div>
            <div className="font-mono">
              {t.reports.generatedOn}: {generatedAt}
            </div>
            {isDemoMode && (
              <div className="font-bold text-amber-800">DEMO DATA REPORT</div>
            )}
          </div>
        </div>

        {/* Report A: Overall Financial Report */}
        {reportType === 'A' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{t.dashboard.cardTotalDeposited}</div>
              <div className="text-xl font-bold text-[#0F294A] font-mono-nums mt-1">
                {formatLKR(projectSummary.totalDeposited)}
              </div>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{t.dashboard.cardTotalPaid}</div>
              <div className="text-xl font-bold text-[#15803D] font-mono-nums mt-1">
                {formatLKR(projectSummary.totalPaid)}
              </div>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{t.dashboard.cardRemainingBalance}</div>
              <div className="text-xl font-bold text-[#0F294A] font-mono-nums mt-1">
                {formatLKR(projectSummary.remainingBalance)}
              </div>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{t.dashboard.cardTotalBeneficiaries}</div>
              <div className="text-xl font-bold font-mono-nums mt-1">
                {projectSummary.totalBeneficiaries}
              </div>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{t.dashboard.cardTotalTransactions}</div>
              <div className="text-xl font-bold font-mono-nums mt-1">
                {projectSummary.totalPaymentTransactions}
              </div>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">
                {t.dashboard.cardPaidBeneficiaries} / {t.dashboard.cardUnpaidBeneficiaries}
              </div>
              <div className="text-xl font-bold font-mono-nums mt-1">
                {projectSummary.paidBeneficiariesCount} / {projectSummary.unpaidBeneficiariesCount}
              </div>
            </div>
          </div>
        )}

        {/* Reports B, G, H, I */}
        {(reportType === 'B' || reportType === 'G' || reportType === 'H' || reportType === 'I') && (() => {
          const rows =
            reportType === 'G'
              ? outstandingRows
              : reportType === 'H'
              ? fullyPaidRows
              : reportType === 'I'
              ? unpaidRows
              : filteredSummaries;

          const totDep = rows.reduce((s, r) => s + r.totalDeposited, 0);
          const totPaid = rows.reduce((s, r) => s + r.totalPaid, 0);
          const totBal = rows.reduce((s, r) => s + r.remainingBalance, 0);

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.beneficiaryId}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.fullName}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.gnDivision}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.samurdhiBank}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.accountNumber}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.totalDeposited}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.totalPaid}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.remainingBalance}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.txCount}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.reports.filters.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.beneficiary.beneficiaryId}>
                      <td className="py-2.5 px-3 font-mono font-semibold">{r.beneficiary.beneficiaryId}</td>
                      <td className="py-2.5 px-3 font-medium">{r.beneficiary.fullName}</td>
                      <td className="py-2.5 px-3">{r.beneficiary.gnDivisionName}</td>
                      <td className="py-2.5 px-3">{r.beneficiary.samurdhiBankName}</td>
                      <td className="py-2.5 px-3 font-mono">{r.beneficiary.bankAccountNumber}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(r.totalDeposited)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">{formatLKR(r.totalPaid)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums font-bold">{formatLKR(r.remainingBalance)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums">{r.paymentCount}</td>
                      <td className="py-2.5 px-3">
                        <StatusLabel status={r.status} lang={lang} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                  <tr>
                    <td colSpan={5} className="py-2.5 px-3 text-right">Total ({rows.length})</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(totDep)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">{formatLKR(totPaid)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(totBal)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        })()}

        {/* Reports C & L: Payment History / Complete Payment Register */}
        {(reportType === 'C' || reportType === 'L') && (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {reportType === 'L' && (
                      <th className="text-left py-2.5 px-3 font-semibold">Payment ID</th>
                    )}
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.beneficiaryId}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.fullName}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.date}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.reference}</th>
                    {reportType === 'L' && (
                      <th className="text-left py-2.5 px-3 font-semibold">{t.payments.remarks}</th>
                    )}
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedBy}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.payments.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dateFilteredPayments.map((p) => (
                    <tr key={p.paymentId}>
                      {reportType === 'L' && (
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{p.paymentId}</td>
                      )}
                      <td className="py-2.5 px-3 font-mono font-semibold">{p.beneficiaryId}</td>
                      <td className="py-2.5 px-3 font-medium">{p.beneficiaryName}</td>
                      <td className="py-2.5 px-3 font-mono">{formatDateDDMMYYYY(p.paymentDate)}</td>
                      <td className="py-2.5 px-3 font-mono">{p.paymentReferenceNumber}</td>
                      {reportType === 'L' && (
                        <td className="py-2.5 px-3 text-slate-600">{p.remarks || '—'}</td>
                      )}
                      <td className="py-2.5 px-3">{p.createdByName}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums font-bold text-[#15803D]">
                        {formatLKR(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                  <tr>
                    <td colSpan={reportType === 'L' ? 7 : 5} className="py-2.5 px-3 text-right">
                      {t.dashboard.cardTotalTransactions}: {dateFilteredPayments.length}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">
                      {formatLKR(dateFilteredPayments.reduce((s, p) => s + p.amount, 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Reports D, E, N, O: GN Division-wise & Bank-wise (All vs Outstanding) */}
        {(reportType === 'D' || reportType === 'E' || reportType === 'N' || reportType === 'O') && (() => {
          const isGn = reportType === 'D' || reportType === 'N';
          const rows =
            reportType === 'D'
              ? gnSummary
              : reportType === 'E'
              ? bankSummary
              : reportType === 'N'
              ? gnOutstandingRows
              : bankOutstandingRows;
          const totDep = rows.reduce((s, r) => s + r.totalDeposited, 0);
          const totPaid = rows.reduce((s, r) => s + r.totalPaid, 0);
          const totBal = rows.reduce((s, r) => s + r.remainingBalance, 0);
          const totBen = rows.reduce((s, r) => s + r.beneficiaryCount, 0);

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2.5 px-3 font-semibold">
                      {isGn ? t.beneficiary.gnDivision : t.beneficiary.samurdhiBank}
                    </th>
                    <th className="text-right py-2.5 px-3 font-semibold">
                      {t.dashboard.cardTotalBeneficiaries}
                    </th>
                    <th className="text-right py-2.5 px-3 font-semibold">
                      {t.beneficiary.totalDeposited}
                    </th>
                    <th className="text-right py-2.5 px-3 font-semibold">
                      {t.beneficiary.totalPaid}
                    </th>
                    <th className="text-right py-2.5 px-3 font-semibold">
                      {t.beneficiary.remainingBalance}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-medium text-[#0F294A]">{r.name}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums">{r.beneficiaryCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(r.totalDeposited)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">{formatLKR(r.totalPaid)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums font-bold">{formatLKR(r.remainingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                  <tr>
                    <td className="py-2.5 px-3">Total</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{totBen}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(totDep)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">{formatLKR(totPaid)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{formatLKR(totBal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        })()}

        {/* Report F: Date-wise Report (Deposits & Payments) */}
        {reportType === 'F' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">
                  {t.nav.deposits} ({dateFilteredDeposits.length})
                </div>
                <div className="text-lg font-bold text-[#0F294A] font-mono-nums mt-1">
                  {formatLKR(dateFilteredDeposits.reduce((s, d) => s + d.amount, 0))}
                </div>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">
                  {t.payments.historyTitle} ({dateFilteredPayments.length})
                </div>
                <div className="text-lg font-bold text-[#15803D] font-mono-nums mt-1">
                  {formatLKR(dateFilteredPayments.reduce((s, p) => s + p.amount, 0))}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-[#0F294A] uppercase tracking-wide mb-2">
                {t.nav.deposits}
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2 px-3">{t.deposits.date}</th>
                      <th className="text-left py-2 px-3">{t.beneficiary.beneficiaryId}</th>
                      <th className="text-left py-2 px-3">{t.beneficiary.fullName}</th>
                      <th className="text-left py-2 px-3">{t.deposits.reference}</th>
                      <th className="text-right py-2 px-3">{t.deposits.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dateFilteredDeposits.map((d) => (
                      <tr key={d.depositId}>
                        <td className="py-2 px-3 font-mono">{formatDateDDMMYYYY(d.depositDate)}</td>
                        <td className="py-2 px-3 font-mono">{d.beneficiaryId}</td>
                        <td className="py-2 px-3">{d.beneficiaryName}</td>
                        <td className="py-2 px-3 font-mono">{d.bankReferenceNumber}</td>
                        <td className="py-2 px-3 text-right font-mono-nums font-semibold">
                          {formatLKR(d.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-[#15803D] uppercase tracking-wide mb-2">
                {t.payments.historyTitle}
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2 px-3">{t.payments.date}</th>
                      <th className="text-left py-2 px-3">{t.beneficiary.beneficiaryId}</th>
                      <th className="text-left py-2 px-3">{t.beneficiary.fullName}</th>
                      <th className="text-left py-2 px-3">{t.payments.reference}</th>
                      <th className="text-right py-2 px-3">{t.payments.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dateFilteredPayments.map((p) => (
                      <tr key={p.paymentId}>
                        <td className="py-2 px-3 font-mono">{formatDateDDMMYYYY(p.paymentDate)}</td>
                        <td className="py-2 px-3 font-mono">{p.beneficiaryId}</td>
                        <td className="py-2 px-3">{p.beneficiaryName}</td>
                        <td className="py-2 px-3 font-mono">{p.paymentReferenceNumber}</td>
                        <td className="py-2 px-3 text-right font-mono-nums font-semibold text-[#15803D]">
                          {formatLKR(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Report J (1): Individual Beneficiary Account Statement */}
        {reportType === 'J' && (
          statementSummary ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">{t.beneficiary.beneficiaryId}: </span>
                    <strong className="font-mono text-[#0F294A]">
                      {statementSummary.beneficiary.beneficiaryId}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">{t.beneficiary.fullName}: </span>
                    <strong className="text-[#0F294A]">
                      {statementSummary.beneficiary.fullName}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">{t.beneficiary.gnDivision}: </span>
                    <strong>{statementSummary.beneficiary.gnDivisionName}</strong>
                  </div>
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">{t.beneficiary.samurdhiBank}: </span>
                    <strong>{statementSummary.beneficiary.samurdhiBankName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">{t.beneficiary.accountNumber}: </span>
                    <strong className="font-mono">
                      {statementSummary.beneficiary.bankAccountNumber}
                    </strong>
                  </div>
                  <div>
                    <StatusLabel status={statementSummary.status} lang={lang} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3.5 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">{t.beneficiary.totalDeposited}</div>
                  <div className="text-base font-bold text-[#0F294A] font-mono-nums mt-0.5">
                    {formatLKR(statementSummary.totalDeposited)}
                  </div>
                </div>
                <div className="p-3.5 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">{t.beneficiary.totalPaid}</div>
                  <div className="text-base font-bold text-[#15803D] font-mono-nums mt-0.5">
                    {formatLKR(statementSummary.totalPaid)}
                  </div>
                </div>
                <div className="p-3.5 border border-slate-200 rounded-lg">
                  <div className="text-xs text-slate-500">{t.beneficiary.remainingBalance}</div>
                  <div className="text-base font-bold text-[#0F294A] font-mono-nums mt-0.5">
                    {formatLKR(statementSummary.remainingBalance)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.payments.date}</th>
                      <th className="text-left py-2.5 px-3 font-semibold">Type</th>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.payments.reference}</th>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.payments.remarks}</th>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedBy}</th>
                      <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.totalDeposited} (+)</th>
                      <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.totalPaid} (-)</th>
                      <th className="text-right py-2.5 px-3 font-semibold">{t.beneficiary.remainingBalance}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statementLedger.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          {formatDateDDMMYYYY(entry.date)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">
                          <span className={entry.type === 'DEPOSIT' ? 'text-[#1D4ED8]' : 'text-[#15803D]'}>
                            {entry.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{entry.reference}</td>
                        <td className="py-2.5 px-3 text-slate-600">{entry.remarks || '—'}</td>
                        <td className="py-2.5 px-3">{entry.recordedBy}</td>
                        <td className="py-2.5 px-3 text-right font-mono-nums text-[#1D4ED8]">
                          {entry.credit > 0 ? formatLKR(entry.credit) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">
                          {entry.debit > 0 ? formatLKR(entry.debit) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-nums font-bold text-[#0F294A]">
                          {formatLKR(entry.runningBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">{t.common.noData}</div>
          )
        )}

        {/* Report K (2): Complete Bank Deposit Register */}
        {reportType === 'K' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 px-3 font-semibold">Deposit ID</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.deposits.date}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.beneficiaryId}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.fullName}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.samurdhiBank}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.beneficiary.accountNumber}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.deposits.reference}</th>
                  <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedBy}</th>
                  <th className="text-right py-2.5 px-3 font-semibold">{t.deposits.amount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dateFilteredDeposits.map((d) => (
                  <tr key={d.depositId}>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{d.depositId}</td>
                    <td className="py-2.5 px-3 font-mono">{formatDateDDMMYYYY(d.depositDate)}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold">{d.beneficiaryId}</td>
                    <td className="py-2.5 px-3 font-medium">{d.beneficiaryName}</td>
                    <td className="py-2.5 px-3">{d.samurdhiBankName}</td>
                    <td className="py-2.5 px-3 font-mono">{d.bankAccountNumber}</td>
                    <td className="py-2.5 px-3 font-mono">{d.bankReferenceNumber}</td>
                    <td className="py-2.5 px-3">{d.createdByName}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums font-bold text-[#0F294A]">
                      {formatLKR(d.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                <tr>
                  <td colSpan={8} className="py-2.5 px-3 text-right">
                    Total ({dateFilteredDeposits.length})
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-nums text-[#0F294A]">
                    {formatLKR(dateFilteredDeposits.reduce((s, d) => s + d.amount, 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Report M (4): Monthly Financial Statement */}
        {reportType === 'M' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 px-3 font-semibold">Month</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Deposits (#)</th>
                  <th className="text-right py-2.5 px-3 font-semibold">{t.dashboard.depositedLegend} (LKR)</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Payments (#)</th>
                  <th className="text-right py-2.5 px-3 font-semibold">{t.dashboard.paidLegend} (LKR)</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Net Monthly Flow</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Cumulative Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyStatementRows.map((m) => (
                  <tr key={m.monthKey}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#0F294A]">{m.label}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{m.depositCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums text-[#1D4ED8]">{formatLKR(m.deposited)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums">{m.paymentCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">{formatLKR(m.paid)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-nums font-semibold">
                      {formatLKR(m.netFlow)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-nums font-bold text-[#0F294A]">
                      {formatLKR(m.cumulativeBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold">
                <tr>
                  <td className="py-2.5 px-3">Total</td>
                  <td className="py-2.5 px-3 text-right font-mono-nums">
                    {monthlyStatementRows.reduce((s, r) => s + r.depositCount, 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-nums text-[#1D4ED8]">
                    {formatLKR(monthlyStatementRows.reduce((s, r) => s + r.deposited, 0))}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-nums">
                    {monthlyStatementRows.reduce((s, r) => s + r.paymentCount, 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-nums text-[#15803D]">
                    {formatLKR(monthlyStatementRows.reduce((s, r) => s + r.paid, 0))}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-nums">
                    {formatLKR(monthlyStatementRows.reduce((s, r) => s + r.netFlow, 0))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Report P (7): Beneficiary-wise Transaction Statement */}
        {reportType === 'P' && (
          <div className="space-y-5">
            {filteredSummaries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">{t.common.noData}</div>
            ) : (
              filteredSummaries.map((s) => (
                <div
                  key={s.beneficiary.beneficiaryId}
                  className="border border-slate-200 rounded-lg overflow-hidden"
                >
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#0F294A]">
                        {s.beneficiary.beneficiaryId}
                      </span>
                      <span className="mx-2 text-slate-300">|</span>
                      <span className="font-bold text-slate-900">{s.beneficiary.fullName}</span>
                      <span className="mx-2 text-slate-300">|</span>
                      <span className="text-slate-600">
                        {s.beneficiary.gnDivisionName} · {s.beneficiary.samurdhiBankName} (
                        {s.beneficiary.bankAccountNumber})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono-nums">
                      <span>
                        {t.beneficiary.totalDeposited}:{' '}
                        <strong>{formatLKR(s.totalDeposited)}</strong>
                      </span>
                      <span className="text-[#15803D]">
                        {t.beneficiary.totalPaid}: <strong>{formatLKR(s.totalPaid)}</strong>
                      </span>
                      <span className="text-[#0F294A]">
                        {t.beneficiary.remainingBalance}:{' '}
                        <strong>{formatLKR(s.remainingBalance)}</strong>
                      </span>
                      <StatusLabel status={s.status} lang={lang} />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="text-left py-2 px-4 font-semibold">Date</th>
                          <th className="text-left py-2 px-4 font-semibold">Type</th>
                          <th className="text-left py-2 px-4 font-semibold">Reference</th>
                          <th className="text-left py-2 px-4 font-semibold">Remarks</th>
                          <th className="text-right py-2 px-4 font-semibold">Amount (LKR)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {s.deposits.map((d) => (
                          <tr key={d.depositId}>
                            <td className="py-2 px-4 font-mono">{formatDateDDMMYYYY(d.depositDate)}</td>
                            <td className="py-2 px-4 font-semibold text-[#1D4ED8]">DEPOSIT</td>
                            <td className="py-2 px-4 font-mono">{d.bankReferenceNumber}</td>
                            <td className="py-2 px-4 text-slate-600">{d.remarks}</td>
                            <td className="py-2 px-4 text-right font-mono-nums font-semibold text-[#1D4ED8]">
                              + {formatLKR(d.amount)}
                            </td>
                          </tr>
                        ))}
                        {s.payments.map((p) => (
                          <tr key={p.paymentId}>
                            <td className="py-2 px-4 font-mono">{formatDateDDMMYYYY(p.paymentDate)}</td>
                            <td className="py-2 px-4 font-semibold text-[#15803D]">PAYMENT</td>
                            <td className="py-2 px-4 font-mono">{p.paymentReferenceNumber}</td>
                            <td className="py-2 px-4 text-slate-600">{p.remarks}</td>
                            <td className="py-2 px-4 text-right font-mono-nums font-semibold text-[#15803D]">
                              - {formatLKR(p.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
