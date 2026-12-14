import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Landmark,
  MinusCircle,
  Plus,
  Search,
} from 'lucide-react';
import type {
  BankDeposit,
  BeneficiaryFinancialSummary,
  Language,
  UserProfile,
} from '../types/domain';
import { getT } from '../i18n/translations';
import { cancelBankDeposit, createBankDeposit } from '../services/firestoreService';
import { formatDateDDMMYYYY, formatLKR, getTodayISO } from '../utils/format';
import { StatusLabel } from './StatusLabel';

interface DepositsSectionProps {
  lang: Language;
  user: UserProfile;
  summaries: BeneficiaryFinancialSummary[];
  deposits: BankDeposit[];
  preselectedBeneficiaryId: string | null;
}

export function DepositsSection({
  lang,
  user,
  summaries,
  deposits,
  preselectedBeneficiaryId,
}: DepositsSectionProps) {
  const t = getT(lang);
  const [beneficiaryId, setBeneficiaryId] = useState(
    preselectedBeneficiaryId || summaries[0]?.beneficiary.beneficiaryId || '',
  );
  const [amount, setAmount] = useState('');
  const [depositDate, setDepositDate] = useState(getTodayISO());
  const [bankReferenceNumber, setBankReferenceNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [cancelTarget, setCancelTarget] = useState<BankDeposit | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.beneficiary.beneficiaryId === beneficiaryId) || null,
    [summaries, beneficiaryId],
  );

  const filteredDeposits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deposits.filter((d) => {
      if (!q) return true;
      return (
        d.beneficiaryId.toLowerCase().includes(q) ||
        d.beneficiaryName.toLowerCase().includes(q) ||
        d.bankReferenceNumber.toLowerCase().includes(q) ||
        d.samurdhiBankName.toLowerCase().includes(q)
      );
    });
  }, [deposits, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedSummary) {
      setErrorMsg(t.common.requiredField);
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg(t.common.invalidAmount);
      return;
    }
    if (!depositDate) {
      setErrorMsg(t.common.requiredField);
      return;
    }

    setSubmitting(true);
    try {
      await createBankDeposit({
        beneficiary: selectedSummary.beneficiary,
        amount: parsedAmount,
        depositDate,
        bankReferenceNumber:
          bankReferenceNumber.trim() || `DEP-${Date.now().toString().slice(-6)}`,
        remarks: remarks.trim() || 'Additional bank deposit',
        actor: user,
      });
      setAmount('');
      setBankReferenceNumber('');
      setRemarks('');
      setSuccessMsg(t.common.success);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    await cancelBankDeposit(cancelTarget, cancelReason.trim(), user);
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-6">
      {/* Record Additional Deposit Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
          <div className="p-2.5 rounded-lg bg-[#EFF6FF] text-[#0F294A]">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0F294A]">{t.deposits.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5">{t.deposits.subtitle}</p>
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.deposits.selectBeneficiary} *
              </label>
              <select
                required
                value={beneficiaryId}
                onChange={(e) => setBeneficiaryId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">--</option>
                {summaries.map((s) => (
                  <option key={s.beneficiary.beneficiaryId} value={s.beneficiary.beneficiaryId}>
                    {s.beneficiary.beneficiaryId} · {s.beneficiary.fullName} (
                    {s.beneficiary.bankAccountNumber})
                  </option>
                ))}
              </select>
            </div>

            {selectedSummary && (
              <div className="md:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <span className="text-slate-500">{t.beneficiary.samurdhiBank}: </span>
                  <strong className="text-[#0F294A]">
                    {selectedSummary.beneficiary.samurdhiBankName}
                  </strong>
                  <span className="mx-2 text-slate-300">|</span>
                  <span className="font-mono">{selectedSummary.beneficiary.bankAccountNumber}</span>
                </div>
                <div className="flex flex-wrap gap-4 font-mono-nums">
                  <span>
                    {t.beneficiary.totalDeposited}:{' '}
                    <strong>{formatLKR(selectedSummary.totalDeposited)}</strong>
                  </span>
                  <span>
                    {t.beneficiary.remainingBalance}:{' '}
                    <strong className="text-[#15803D]">
                      {formatLKR(selectedSummary.remainingBalance)}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.deposits.amount} *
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
                {t.deposits.date} * ({formatDateDDMMYYYY(depositDate)})
              </label>
              <input
                type="date"
                required
                value={depositDate}
                onChange={(e) => setDepositDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.deposits.reference}
              </label>
              <input
                type="text"
                value={bankReferenceNumber}
                onChange={(e) => setBankReferenceNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.deposits.remarks}
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting || !selectedSummary}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{t.deposits.saveBtn}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Deposit Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#0F294A]">
            {t.nav.deposits} ({filteredDeposits.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.reports.filters.search}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {filteredDeposits.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">{t.common.noData}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold">{t.deposits.date}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.beneficiaryId}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.fullName}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.samurdhiBank}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.deposits.reference}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.deposits.amount}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.status}</th>
                  {user.role === 'ADMIN' && (
                    <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDeposits.map((d) => (
                  <tr
                    key={d.depositId}
                    className={d.status === 'CANCELLED' ? 'bg-slate-50/70 opacity-75' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {formatDateDDMMYYYY(d.depositDate)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F294A]">
                      {d.beneficiaryId}
                    </td>
                    <td className="py-3 px-4 font-medium">{d.beneficiaryName}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{d.samurdhiBankName}</div>
                      <div className="font-mono text-[11px]">{d.bankAccountNumber}</div>
                    </td>
                    <td className="py-3 px-4 font-mono">{d.bankReferenceNumber}</td>
                    <td className="py-3 px-4 text-right font-mono-nums font-bold text-[#0F294A]">
                      {formatLKR(d.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={d.status} lang={lang} />
                      {d.cancelReason && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{d.cancelReason}</div>
                      )}
                    </td>
                    {user.role === 'ADMIN' && (
                      <td className="py-3 px-4 text-right">
                        {d.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(d)}
                            title={t.deposits.cancelDepositBtn}
                            className="p-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50"
                          >
                            <MinusCircle className="w-3.5 h-3.5" />
                          </button>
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

      {/* Cancel Deposit Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-800">{t.deposits.cancelDepositBtn}</h3>
            <p className="text-xs text-slate-600">{t.payments.historyNeverErased}</p>
            <div className="text-xs font-semibold">
              {cancelTarget.beneficiaryId} · {formatLKR(cancelTarget.amount)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.deposits.cancelReasonPrompt} *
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
