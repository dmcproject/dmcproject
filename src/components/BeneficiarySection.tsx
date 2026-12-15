import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  Landmark,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Beneficiary,
  BeneficiaryFinancialSummary,
  GNDivision,
  Language,
  PaymentStatus,
  SamurdhiBank,
  UserProfile,
} from '../types/domain';
import { getT } from '../i18n/translations';
import {
  createGNDivision,
  createSamurdhiBank,
  registerBeneficiaryWithInitialDeposit,
  softDeleteBeneficiary,
  updateBeneficiaryProfile,
} from '../services/firestoreService';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatLKR,
  generateBeneficiaryId,
  getTodayISO,
  normalizeAccountNumber,
} from '../utils/format';
import { StatusLabel } from './StatusLabel';

interface BeneficiaryRegistrationProps {
  lang: Language;
  user: UserProfile;
  isDemoMode: boolean;
  idPrefix: string;
  allBeneficiaries: Beneficiary[];
  gnDivisions: GNDivision[];
  samurdhiBanks: SamurdhiBank[];
  editingBeneficiary: Beneficiary | null;
  onDoneEditing: () => void;
  onRegistered: (beneficiaryId: string) => void;
}

export function BeneficiaryRegistrationView({
  lang,
  user,
  isDemoMode,
  idPrefix,
  allBeneficiaries,
  gnDivisions,
  samurdhiBanks,
  editingBeneficiary,
  onDoneEditing,
  onRegistered,
}: BeneficiaryRegistrationProps) {
  const t = getT(lang);
  const isEditing = Boolean(editingBeneficiary);

  const activeGns = useMemo(
    () => gnDivisions.filter((g) => g.active && g.isDemo === isDemoMode),
    [gnDivisions, isDemoMode],
  );
  const activeBanks = useMemo(
    () => samurdhiBanks.filter((b) => b.active && b.isDemo === isDemoMode),
    [samurdhiBanks, isDemoMode],
  );

  const autoId = useMemo(
    () =>
      editingBeneficiary?.beneficiaryId ||
      generateBeneficiaryId(
        allBeneficiaries.filter((b) => b.isDemo === isDemoMode),
        idPrefix,
        isDemoMode,
      ),
    [editingBeneficiary, allBeneficiaries, idPrefix, isDemoMode],
  );

  const [fullName, setFullName] = useState(editingBeneficiary?.fullName || '');
  const [gnDivisionId, setGnDivisionId] = useState(
    editingBeneficiary?.gnDivisionId || activeGns[0]?.divisionId || '',
  );
  const [samurdhiBankId, setSamurdhiBankId] = useState(
    editingBeneficiary?.samurdhiBankId || activeBanks[0]?.bankId || '',
  );
  const [bankAccountNumber, setBankAccountNumber] = useState(
    editingBeneficiary?.bankAccountNumber || '',
  );
  const [depositAmount, setDepositAmount] = useState(
    editingBeneficiary ? String(editingBeneficiary.ledgerTotalDeposited) : '',
  );
  const [depositDate, setDepositDate] = useState(getTodayISO());
  const [depositReference, setDepositReference] = useState('');
  const [nicNumber, setNicNumber] = useState(editingBeneficiary?.nicNumber || '');
  const [phone, setPhone] = useState(editingBeneficiary?.phone || '');
  const [address, setAddress] = useState(editingBeneficiary?.address || '');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Quick-add GN Division Modal
  const [showAddGn, setShowAddGn] = useState(false);
  const [gnCode, setGnCode] = useState('');
  const [gnNameEn, setGnNameEn] = useState('');
  const [gnNameTa, setGnNameTa] = useState('');

  // Quick-add Samurdhi Bank Modal
  const [showAddBank, setShowAddBank] = useState(false);
  const [bankCode, setBankCode] = useState('');
  const [bankNameEn, setBankNameEn] = useState('');
  const [bankNameTa, setBankNameTa] = useState('');
  const [bankBranch, setBankBranch] = useState('');

  const handleQuickAddGn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gnCode.trim() || !gnNameEn.trim() || !gnNameTa.trim()) return;
    setErrorMsg(null);
    try {
      const created = await createGNDivision({
        code: gnCode.trim(),
        divisionNameEnglish: gnNameEn.trim(),
        divisionNameTamil: gnNameTa.trim(),
        isDemo: isDemoMode,
        actor: user,
      });
      setGnDivisionId(created.divisionId);
      setGnCode('');
      setGnNameEn('');
      setGnNameTa('');
      setShowAddGn(false);
    } catch (err: unknown) {
      setShowAddGn(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleQuickAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankCode.trim() || !bankNameEn.trim() || !bankNameTa.trim()) return;
    setErrorMsg(null);
    try {
      const created = await createSamurdhiBank({
        code: bankCode.trim(),
        bankNameEnglish: bankNameEn.trim(),
        bankNameTamil: bankNameTa.trim(),
        branch: bankBranch.trim() || bankNameEn.trim(),
        isDemo: isDemoMode,
        actor: user,
      });
      setSamurdhiBankId(created.bankId);
      setBankCode('');
      setBankNameEn('');
      setBankNameTa('');
      setBankBranch('');
      setShowAddBank(false);
    } catch (err: unknown) {
      setShowAddBank(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const selectedGn = activeGns.find((g) => g.divisionId === gnDivisionId);
    const selectedBank = activeBanks.find((b) => b.bankId === samurdhiBankId);

    if (!fullName.trim() || !selectedGn || !selectedBank || !bankAccountNumber.trim()) {
      setErrorMsg(t.common.requiredField);
      return;
    }

    const parsedAmount = Number(depositAmount);
    if (!isEditing && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
      setErrorMsg(t.common.invalidAmount);
      return;
    }

    if (!isEditing && !depositDate) {
      setErrorMsg(t.common.requiredField);
      return;
    }

    // Duplicate prevention check (Account Number OR Name + GN Division)
    const accNorm = normalizeAccountNumber(bankAccountNumber);
    const nameNorm = fullName.trim().toLowerCase();
    const duplicate = allBeneficiaries.find(
      (b) =>
        !b.isDeleted &&
        b.isDemo === isDemoMode &&
        b.beneficiaryId !== editingBeneficiary?.beneficiaryId &&
        (b.accountNumberNormalized === accNorm ||
          (b.fullName.trim().toLowerCase() === nameNorm &&
            b.gnDivisionId === selectedGn.divisionId)),
    );

    if (duplicate) {
      setErrorMsg(`${t.beneficiary.duplicateWarning} (${duplicate.beneficiaryId})`);
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && editingBeneficiary) {
        await updateBeneficiaryProfile(
          editingBeneficiary,
          {
            fullName: fullName.trim(),
            gnDivision: selectedGn,
            samurdhiBank: selectedBank,
            bankAccountNumber: bankAccountNumber.trim(),
            nicNumber: nicNumber.trim(),
            phone: phone.trim(),
            address: address.trim(),
          },
          user,
        );
        setSuccessMsg(t.common.success);
        onDoneEditing();
      } else {
        await registerBeneficiaryWithInitialDeposit({
          beneficiaryId: autoId,
          fullName: fullName.trim(),
          gnDivision: selectedGn,
          samurdhiBank: selectedBank,
          bankAccountNumber: bankAccountNumber.trim(),
          initialDepositAmount: parsedAmount,
          initialDepositDate: depositDate,
          depositReference: depositReference.trim() || `INIT-${autoId}`,
          nicNumber: nicNumber.trim(),
          phone: phone.trim(),
          address: address.trim(),
          isDemo: isDemoMode,
          actor: user,
        });
        setSuccessMsg(`${t.common.success} — ${autoId}`);
        setFullName('');
        setBankAccountNumber('');
        setDepositAmount('');
        setDepositReference('');
        setNicNumber('');
        setPhone('');
        setAddress('');
        onRegistered(autoId);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#EFF6FF] text-[#0F294A]">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#0F294A]">
                {isEditing ? t.beneficiary.editTitle : t.beneficiary.registerTitle}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {t.beneficiary.beneficiaryId}:{' '}
                <span className="font-mono font-semibold text-[#0F294A]">{autoId}</span>
              </p>
            </div>
          </div>

          {isEditing && (
            <button
              type="button"
              onClick={onDoneEditing}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
            >
              {t.common.cancel}
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mt-5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-5 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Full Name */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.beneficiary.fullName} *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              />
            </div>

            {/* GN Division */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  {t.beneficiary.gnDivision} *
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddGn(true)}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  {t.beneficiary.addNewGnInline}
                </button>
              </div>
              <select
                required
                value={gnDivisionId}
                onChange={(e) => setGnDivisionId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              >
                <option value="">--</option>
                {activeGns.map((gn) => (
                  <option key={gn.divisionId} value={gn.divisionId}>
                    {gn.code} · {lang === 'ta' ? gn.divisionNameTamil : gn.divisionNameEnglish}
                  </option>
                ))}
              </select>
            </div>

            {/* Samurdhi Bank */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  {t.beneficiary.samurdhiBank} *
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddBank(true)}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  {t.beneficiary.addNewBankInline}
                </button>
              </div>
              <select
                required
                value={samurdhiBankId}
                onChange={(e) => setSamurdhiBankId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              >
                <option value="">--</option>
                {activeBanks.map((bank) => (
                  <option key={bank.bankId} value={bank.bankId}>
                    {lang === 'ta' ? bank.bankNameTamil : bank.bankNameEnglish}
                  </option>
                ))}
              </select>
            </div>

            {/* Account Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.beneficiary.accountNumber} *
              </label>
              <input
                type="text"
                required
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              />
            </div>

            {/* NIC Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.beneficiary.nicNumber}
              </label>
              <input
                type="text"
                value={nicNumber}
                onChange={(e) => setNicNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              />
            </div>

            {!isEditing && (
              <>
                {/* Amount Deposited */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.beneficiary.depositAmount} *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                  />
                </div>

                {/* Date of Bank Deposit */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.beneficiary.depositDate} * ({formatDateDDMMYYYY(depositDate)})
                  </label>
                  <input
                    type="date"
                    required
                    value={depositDate}
                    onChange={(e) => setDepositDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                  />
                </div>

                {/* Deposit Reference */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.deposits.reference}
                  </label>
                  <input
                    type="text"
                    value={depositReference}
                    onChange={(e) => setDepositReference(e.target.value)}
                    placeholder={`INIT-${autoId}`}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                  />
                </div>
              </>
            )}

            {/* Phone */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.beneficiary.phone}
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              />
            </div>

            {/* Address */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.beneficiary.address}
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>
                {submitting
                  ? t.common.loading
                  : isEditing
                  ? t.beneficiary.updateBtn
                  : t.beneficiary.registerBtn}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Inline Add GN Division Modal */}
      {showAddGn && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#0F294A]">{t.master.gnTitle}</h3>
              <button type="button" onClick={() => setShowAddGn(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleQuickAddGn} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.code} *
                </label>
                <input
                  type="text"
                  required
                  value={gnCode}
                  onChange={(e) => setGnCode(e.target.value)}
                  placeholder="MN/15"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.nameEn} *
                </label>
                <input
                  type="text"
                  required
                  value={gnNameEn}
                  onChange={(e) => setGnNameEn(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.nameTa} *
                </label>
                <input
                  type="text"
                  required
                  value={gnNameTa}
                  onChange={(e) => setGnNameTa(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddGn(false)}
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

      {/* Inline Add Samurdhi Bank Modal */}
      {showAddBank && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#0F294A]">{t.master.bankTitle}</h3>
              <button type="button" onClick={() => setShowAddBank(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleQuickAddBank} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.code} *
                </label>
                <input
                  type="text"
                  required
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  placeholder="SB-MW"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.nameEn} *
                </label>
                <input
                  type="text"
                  required
                  value={bankNameEn}
                  onChange={(e) => setBankNameEn(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.nameTa} *
                </label>
                <input
                  type="text"
                  required
                  value={bankNameTa}
                  onChange={(e) => setBankNameTa(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.master.branch}
                </label>
                <input
                  type="text"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBank(false)}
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
    </div>
  );
}

interface BeneficiaryListProps {
  lang: Language;
  user: UserProfile;
  summaries: BeneficiaryFinancialSummary[];
  gnDivisions: GNDivision[];
  samurdhiBanks: SamurdhiBank[];
  isDemoMode: boolean;
  selectedProfileId: string | null;
  onSelectProfileId: (id: string | null) => void;
  onEditBeneficiary: (ben: Beneficiary) => void;
  onGoToPayment: (beneficiaryId: string) => void;
  onGoToDeposit: (beneficiaryId: string) => void;
}

export function BeneficiaryListView({
  lang,
  user,
  summaries,
  gnDivisions,
  samurdhiBanks,
  isDemoMode,
  selectedProfileId,
  onSelectProfileId,
  onEditBeneficiary,
  onGoToPayment,
  onGoToDeposit,
}: BeneficiaryListProps) {
  const t = getT(lang);
  const [search, setSearch] = useState('');
  const [gnFilter, setGnFilter] = useState('');
  const [bankFilter, setBankFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');
  const [deleteTarget, setDeleteTarget] = useState<Beneficiary | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  const activeGns = gnDivisions.filter((g) => g.isDemo === isDemoMode);
  const activeBanks = samurdhiBanks.filter((b) => b.isDemo === isDemoMode);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((s) => {
      if (gnFilter && s.beneficiary.gnDivisionId !== gnFilter) return false;
      if (bankFilter && s.beneficiary.samurdhiBankId !== bankFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.beneficiary.fullName.toLowerCase().includes(q) ||
        s.beneficiary.beneficiaryId.toLowerCase().includes(q) ||
        s.beneficiary.gnDivisionName.toLowerCase().includes(q) ||
        s.beneficiary.bankAccountNumber.toLowerCase().includes(q)
      );
    });
  }, [summaries, search, gnFilter, bankFilter, statusFilter]);

  const selectedProfile = useMemo(
    () => summaries.find((s) => s.beneficiary.beneficiaryId === selectedProfileId) || null,
    [summaries, selectedProfileId],
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !deleteReason.trim()) return;
    await softDeleteBeneficiary(deleteTarget, deleteReason.trim(), user);
    setDeleteTarget(null);
    setDeleteReason('');
    if (selectedProfileId === deleteTarget.beneficiaryId) {
      onSelectProfileId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 className="text-lg font-bold text-[#0F294A]">{t.beneficiary.listTitle}</h1>
          <span className="text-xs font-medium text-slate-500 font-mono-nums">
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
              placeholder={t.beneficiary.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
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
        </div>
      </div>

      {/* Beneficiary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-400">{t.common.noData}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.beneficiaryId}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.fullName}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.gnDivision}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.beneficiary.samurdhiBank}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.beneficiary.totalDeposited}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.beneficiary.totalPaid}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.beneficiary.remainingBalance}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.reports.filters.status}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const b = item.beneficiary;
                  return (
                    <tr key={b.beneficiaryId} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F294A] whitespace-nowrap">
                        {b.beneficiaryId}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <div>{b.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {b.bankAccountNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{b.gnDivisionName}</td>
                      <td className="py-3 px-4 text-slate-700">{b.samurdhiBankName}</td>
                      <td className="py-3 px-4 text-right font-mono-nums font-medium">
                        {formatLKR(item.totalDeposited)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums font-medium text-[#15803D]">
                        {formatLKR(item.totalPaid)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums font-bold text-[#0F294A]">
                        {formatLKR(item.remainingBalance)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={item.status} lang={lang} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectProfileId(b.beneficiaryId)}
                            title={t.beneficiary.viewProfile}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onGoToPayment(b.beneficiaryId)}
                            title={t.beneficiary.recordPayment}
                            className="p-1.5 rounded-md border border-emerald-200 text-[#15803D] hover:bg-emerald-50"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditBeneficiary(b)}
                            title={t.beneficiary.editInfo}
                            className="p-1.5 rounded-md border border-slate-200 text-[#2563EB] hover:bg-blue-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {user.role === 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(b)}
                              title={t.beneficiary.deleteInfo}
                              className="p-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Complete Beneficiary Profile Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono text-sm font-bold text-[#2563EB]">
                    {selectedProfile.beneficiary.beneficiaryId}
                  </span>
                  <StatusLabel status={selectedProfile.status} lang={lang} />
                </div>
                <h2 className="text-xl font-bold text-[#0F294A] mt-1">
                  {selectedProfile.beneficiary.fullName}
                </h2>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-2 gap-y-1">
                  <span>{selectedProfile.beneficiary.gnDivisionName}</span>
                  <span>·</span>
                  <span>{selectedProfile.beneficiary.samurdhiBankName}</span>
                  <span>·</span>
                  <span className="font-mono">{selectedProfile.beneficiary.bankAccountNumber}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectProfileId(null)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Financial Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-[#EFF6FF] border border-blue-200">
                <div className="text-xs text-slate-600">{t.beneficiary.totalDeposited}</div>
                <div className="text-lg font-bold text-[#0F294A] font-mono-nums mt-1">
                  {formatLKR(selectedProfile.totalDeposited)}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-[#ECFDF5] border border-emerald-200">
                <div className="text-xs text-slate-600">{t.beneficiary.totalPaid}</div>
                <div className="text-lg font-bold text-[#15803D] font-mono-nums mt-1">
                  {formatLKR(selectedProfile.totalPaid)}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-600">{t.beneficiary.remainingBalance}</div>
                <div
                  className={`text-lg font-bold font-mono-nums mt-1 ${
                    selectedProfile.remainingBalance < 0 ? 'text-red-700' : 'text-[#0F294A]'
                  }`}
                >
                  {formatLKR(selectedProfile.remainingBalance)}
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const id = selectedProfile.beneficiary.beneficiaryId;
                  onSelectProfileId(null);
                  onGoToDeposit(id);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>{t.beneficiary.addDeposit}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = selectedProfile.beneficiary.beneficiaryId;
                  onSelectProfileId(null);
                  onGoToPayment(id);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-lg hover:bg-[#166534]"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{t.beneficiary.recordPayment}</span>
              </button>
            </div>

            {/* Bank Deposits Ledger */}
            <div>
              <h3 className="text-sm font-bold text-[#0F294A] mb-2">
                {t.nav.deposits} ({selectedProfile.deposits.length})
              </h3>
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.deposits.date}</th>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.deposits.reference}</th>
                      <th className="text-left py-2.5 px-3 font-semibold">{t.deposits.remarks}</th>
                      <th className="text-right py-2.5 px-3 font-semibold">{t.deposits.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedProfile.deposits.map((d) => (
                      <tr key={d.depositId}>
                        <td className="py-2.5 px-3 font-mono">{formatDateDDMMYYYY(d.depositDate)}</td>
                        <td className="py-2.5 px-3 font-mono">{d.bankReferenceNumber}</td>
                        <td className="py-2.5 px-3 text-slate-600">{d.remarks || '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono-nums font-semibold">
                          {formatLKR(d.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Chronological Payment History */}
            <div>
              <h3 className="text-sm font-bold text-[#0F294A] mb-2">
                {t.payments.historyTitle} ({selectedProfile.payments.length})
              </h3>
              {selectedProfile.payments.length === 0 ? (
                <div className="p-4 text-xs text-slate-400 border border-slate-200 rounded-lg">
                  {t.common.noData}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="text-left py-2.5 px-3 font-semibold">{t.payments.date}</th>
                        <th className="text-left py-2.5 px-3 font-semibold">{t.payments.reference}</th>
                        <th className="text-left py-2.5 px-3 font-semibold">{t.payments.remarks}</th>
                        <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedBy}</th>
                        <th className="text-left py-2.5 px-3 font-semibold">{t.payments.recordedAt}</th>
                        <th className="text-right py-2.5 px-3 font-semibold">{t.payments.amount}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedProfile.payments.map((p) => (
                        <tr key={p.paymentId}>
                          <td className="py-2.5 px-3 font-mono">{formatDateDDMMYYYY(p.paymentDate)}</td>
                          <td className="py-2.5 px-3 font-mono">{p.paymentReferenceNumber}</td>
                          <td className="py-2.5 px-3 text-slate-600">{p.remarks || '—'}</td>
                          <td className="py-2.5 px-3">{p.createdByName}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {formatDateTimeDDMMYYYY(p.recordedAtIso)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-nums font-semibold text-[#15803D]">
                            {formatLKR(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Archive/Delete Modal (Admin Only) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-800">{t.beneficiary.confirmDeleteTitle}</h3>
            <p className="text-xs text-slate-600">{t.beneficiary.confirmDeleteDesc}</p>
            <div className="text-xs font-semibold text-[#0F294A]">
              {deleteTarget.beneficiaryId} · {deleteTarget.fullName}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.payments.mandatoryReason} *
              </label>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteReason('');
                }}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={!deleteReason.trim()}
                onClick={handleConfirmDelete}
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
