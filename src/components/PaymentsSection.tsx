import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Edit3,
  History,
  MinusCircle,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {
  BeneficiaryFinancialSummary,
  Language,
  PaymentTransaction,
  UserProfile,
} from '../types/domain';
import { getT } from '../i18n/translations';
import {
  cancelPaymentTransaction,
  createPaymentTransaction,
  editPaymentTransaction,
} from '../services/firestoreService';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatLKR,
  getTodayISO,
} from '../utils/format';
import { StatusLabel } from './StatusLabel';

interface PaymentEntryProps {
  lang: Language;
  user: UserProfile;
  summaries: BeneficiaryFinancialSummary[];
  preselectedBeneficiaryId: string | null;
}

export function PaymentEntryView({
  lang,
  user,
  summaries,
  preselectedBeneficiaryId,
}: PaymentEntryProps) {
  const t = getT(lang);
  const [beneficiaryId, setBeneficiaryId] = useState(
    preselectedBeneficiaryId || summaries[0]?.beneficiary.beneficiaryId || '',
  );
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [paymentReferenceNumber, setPaymentReferenceNumber] = useState('');
  const [remarks, setRemarks] = useState('');

  const [adminOverrideApproved, setAdminOverrideApproved] = useState(false);
  const [adminOverrideReason, setAdminOverrideReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.beneficiary.beneficiaryId === beneficiaryId) || null,
    [summaries, beneficiaryId],
  );

  const numericAmount = Number(amount) || 0;
  const exceedsBalance =
    Boolean(selectedSummary) &&
    numericAmount > (selectedSummary?.remainingBalance ?? 0) + 0.005;

  const isAdmin = user.role === 'ADMIN';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedSummary) {
      setErrorMsg(t.common.requiredField);
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMsg(t.common.invalidAmount);
      return;
    }
    if (!paymentDate || !paymentReferenceNumber.trim()) {
      setErrorMsg(t.common.requiredField);
      return;
    }

    if (exceedsBalance) {
      if (!isAdmin) {
        setErrorMsg(t.payments.exceedsBlockedUser);
        return;
      }
      if (!adminOverrideApproved || adminOverrideReason.trim().length < 3) {
        setErrorMsg(t.payments.adminOverrideReason);
        return;
      }
    }

    setSubmitting(true);
    try {
      await createPaymentTransaction({
        beneficiary: selectedSummary.beneficiary,
        amount: numericAmount,
        paymentDate,
        paymentReferenceNumber: paymentReferenceNumber.trim(),
        remarks: remarks.trim() || 'House construction installment payment',
        adminOverrideApproved: exceedsBalance && isAdmin && adminOverrideApproved,
        adminOverrideReason: exceedsBalance ? adminOverrideReason.trim() : undefined,
        actor: user,
      });

      setAmount('');
      setPaymentReferenceNumber('');
      setRemarks('');
      setAdminOverrideApproved(false);
      setAdminOverrideReason('');
      setSuccessMsg(t.common.success);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
          <div className="p-2.5 rounded-lg bg-[#ECFDF5] text-[#15803D]">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0F294A]">{t.payments.entryTitle}</h1>
            <p className="text-xs text-slate-500 mt-0.5">{t.payments.entrySubtitle}</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t.payments.selectBeneficiary} *
            </label>
            <select
              required
              value={beneficiaryId}
              onChange={(e) => {
                setBeneficiaryId(e.target.value);
                setAdminOverrideApproved(false);
                setAdminOverrideReason('');
              }}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">--</option>
              {summaries.map((s) => (
                <option key={s.beneficiary.beneficiaryId} value={s.beneficiary.beneficiaryId}>
                  {s.beneficiary.beneficiaryId} · {s.beneficiary.fullName} · {t.beneficiary.remainingBalance}:{' '}
                  {formatLKR(s.remainingBalance)}
                </option>
              ))}
            </select>
          </div>

          {selectedSummary && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500">{t.beneficiary.totalDeposited}</div>
                <div className="text-sm font-bold text-[#0F294A] font-mono-nums mt-0.5">
                  {formatLKR(selectedSummary.totalDeposited)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t.beneficiary.totalPaid}</div>
                <div className="text-sm font-bold text-[#15803D] font-mono-nums mt-0.5">
                  {formatLKR(selectedSummary.totalPaid)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t.payments.availableBalance}</div>
                <div
                  className={`text-sm font-bold font-mono-nums mt-0.5 ${
                    selectedSummary.remainingBalance <= 0 ? 'text-amber-700' : 'text-[#0F294A]'
                  }`}
                >
                  {formatLKR(selectedSummary.remainingBalance)}
                </div>
              </div>
              <div className="flex items-center sm:justify-end">
                <StatusLabel status={selectedSummary.status} lang={lang} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.payments.amount} *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-nums border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.payments.date} * ({formatDateDDMMYYYY(paymentDate)})
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.payments.reference} *
              </label>
              <input
                type="text"
                required
                value={paymentReferenceNumber}
                onChange={(e) => setPaymentReferenceNumber(e.target.value)}
                placeholder="PV-MW-2026-..."
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.payments.remarks}
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Over-Balance Warning & Admin Exception Gate */}
          {exceedsBalance && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
              <div className="flex items-start gap-2.5 text-red-900">
                <ShieldAlert className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
                <div>
                  <div className="text-xs font-bold">{t.payments.exceedsWarningTitle}</div>
                  <p className="text-xs mt-1">
                    {isAdmin ? t.payments.exceedsWarningDesc : t.payments.exceedsBlockedUser}
                  </p>
                </div>
              </div>

              {isAdmin && (
                <div className="pl-7 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-red-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminOverrideApproved}
                      onChange={(e) => setAdminOverrideApproved(e.target.checked)}
                      className="rounded border-red-400"
                    />
                    <span>{t.payments.adminOverrideCheckbox}</span>
                  </label>
                  {adminOverrideApproved && (
                    <input
                      type="text"
                      required
                      value={adminOverrideReason}
                      onChange={(e) => setAdminOverrideReason(e.target.value)}
                      placeholder={t.payments.adminOverrideReason}
                      className="w-full px-3 py-2 text-xs bg-white border border-red-300 rounded-lg"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <div>
              {t.payments.recordedBy}: <strong className="text-[#0F294A]">{user.displayName}</strong>
            </div>
            <button
              type="submit"
              disabled={submitting || !selectedSummary || (exceedsBalance && !isAdmin)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
            >
              <CreditCard className="w-4 h-4" />
              <span>{submitting ? t.common.loading : t.payments.savePaymentBtn}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Selected Beneficiary Chronological Payment History */}
      {selectedSummary && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-bold text-[#0F294A] mb-3">
            {t.payments.historyTitle} — {selectedSummary.beneficiary.beneficiaryId} (
            {selectedSummary.payments.length})
          </h2>
          {selectedSummary.payments.length === 0 ? (
            <p className="text-xs text-slate-400">{t.common.noData}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2.5 px-3 font-semibold">#</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.date}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.reference}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.remarks}</th>
                    <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedBy}</th>
                    <th className="text-right py-2.5 px-3 font-semibold">{t.payments.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedSummary.payments.map((p, idx) => (
                    <tr key={p.paymentId}>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono">{formatDateDDMMYYYY(p.paymentDate)}</td>
                      <td className="py-2.5 px-3 font-mono">{p.paymentReferenceNumber}</td>
                      <td className="py-2.5 px-3 text-slate-600">{p.remarks}</td>
                      <td className="py-2.5 px-3">{p.createdByName}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums font-bold text-[#15803D]">
                        {formatLKR(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PaymentHistoryProps {
  lang: Language;
  user: UserProfile;
  payments: PaymentTransaction[];
  summaries: BeneficiaryFinancialSummary[];
}

export function PaymentHistoryView({
  lang,
  user,
  payments,
  summaries,
}: PaymentHistoryProps) {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'CANCELLED'>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [editTarget, setEditTarget] = useState<PaymentTransaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editRef, setEditRef] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<PaymentTransaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const isAdmin = user.role === 'ADMIN';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (fromDate && p.paymentDate < fromDate) return false;
      if (toDate && p.paymentDate > toDate) return false;
      if (!q) return true;
      return (
        p.beneficiaryId.toLowerCase().includes(q) ||
        p.beneficiaryName.toLowerCase().includes(q) ||
        p.paymentReferenceNumber.toLowerCase().includes(q) ||
        p.createdByName.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter, fromDate, toDate]);

  const openEdit = (p: PaymentTransaction) => {
    setEditTarget(p);
    setEditAmount(String(p.amount));
    setEditDate(p.paymentDate);
    setEditRef(p.paymentReferenceNumber);
    setEditRemarks(p.remarks);
    setEditReason('');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError(null);
    const amt = Number(editAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setEditError(t.common.invalidAmount);
      return;
    }
    if (editReason.trim().length < 3) {
      setEditError(t.payments.mandatoryReason);
      return;
    }
    const benSummary = summaries.find(
      (s) => s.beneficiary.beneficiaryId === editTarget.beneficiaryId,
    );
    const otherPaid = (benSummary?.totalPaid ?? 0) - editTarget.amount;
    const totalDep = benSummary?.totalDeposited ?? 0;
    const needsOverride = otherPaid + amt > totalDep + 0.005;

    try {
      await editPaymentTransaction(
        editTarget,
        {
          amount: amt,
          paymentDate: editDate,
          paymentReferenceNumber: editRef.trim(),
          remarks: editRemarks.trim(),
          editReason: editReason.trim(),
          adminOverrideApproved: needsOverride,
          adminOverrideReason: needsOverride ? editReason.trim() : undefined,
        },
        user,
      );
      setEditTarget(null);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    await cancelPaymentTransaction(cancelTarget, cancelReason.trim(), user);
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[#0F294A]" />
            <div>
              <h1 className="text-lg font-bold text-[#0F294A]">{t.payments.historyTitle}</h1>
              <p className="text-xs text-slate-500">{t.payments.historyNeverErased}</p>
            </div>
          </div>
          <span className="text-xs font-mono-nums text-slate-500">
            {filtered.length} {t.common.recordsCount}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'CANCELLED')}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{t.reports.filters.status}: {t.reports.filters.all}</option>
            <option value="ACTIVE">{t.status.ACTIVE}</option>
            <option value="CANCELLED">{t.status.CANCELLED}</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label={t.reports.filters.fromDate}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label={t.reports.filters.toDate}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">{t.common.noData}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold">{t.payments.date}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.beneficiaryId}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.fullName}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.payments.reference}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.payments.remarks}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.payments.recordedBy}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.payments.recordedAt}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.payments.amount}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.status}</th>
                  {isAdmin && (
                    <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr
                    key={p.paymentId}
                    className={p.status === 'CANCELLED' ? 'bg-slate-50/80 opacity-75' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {formatDateDDMMYYYY(p.paymentDate)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F294A]">
                      {p.beneficiaryId}
                    </td>
                    <td className="py-3 px-4 font-medium">{p.beneficiaryName}</td>
                    <td className="py-3 px-4 font-mono">{p.paymentReferenceNumber}</td>
                    <td className="py-3 px-4 text-slate-600 max-w-[200px]">
                      <div>{p.remarks || '—'}</div>
                      {p.editReason && (
                        <div className="text-[11px] text-blue-700 mt-0.5">
                          Edit: {p.editReason}
                        </div>
                      )}
                      {p.cancelReason && (
                        <div className="text-[11px] text-red-700 mt-0.5">
                          Cancel: {p.cancelReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">{p.createdByName}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTimeDDMMYYYY(p.recordedAtIso)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums font-bold text-[#15803D]">
                      {formatLKR(p.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={p.status} lang={lang} />
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4">
                        {p.status === 'ACTIVE' && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              title={t.common.edit}
                              className="p-1.5 rounded-md border border-slate-200 text-[#2563EB] hover:bg-blue-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(p)}
                              title={t.payments.cancelPaymentTitle}
                              className="p-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50"
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Edit Transaction Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F294A]">{t.payments.editPaymentTitle}</h3>
            <div className="text-xs text-slate-600">
              {editTarget.beneficiaryId} · {editTarget.beneficiaryName}
            </div>
            {editError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {editError}
              </div>
            )}
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{t.payments.amount} *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.payments.date} *</label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.payments.reference} *</label>
                <input
                  type="text"
                  required
                  value={editRef}
                  onChange={(e) => setEditRef(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.payments.remarks}</label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-red-800 mb-1">
                  {t.payments.mandatoryReason} *
                </label>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-red-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Cancel Transaction Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-800">{t.payments.cancelPaymentTitle}</h3>
            <p className="text-xs text-slate-600">{t.payments.historyNeverErased}</p>
            <div className="text-xs font-semibold">
              {cancelTarget.beneficiaryId} · {formatLKR(cancelTarget.amount)} ({cancelTarget.paymentReferenceNumber})
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.payments.mandatoryReason} *
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason('');
                }}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={cancelReason.trim().length < 3}
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-xs font-semibold bg-red-700 disabled:opacity-50 text-white rounded-lg"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
