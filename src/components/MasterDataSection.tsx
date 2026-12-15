import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, MapPin, Plus } from 'lucide-react';
import type { GNDivision, Language, SamurdhiBank, UserProfile } from '../types/domain';
import { getT } from '../i18n/translations';
import {
  createGNDivision,
  createSamurdhiBank,
  updateGNDivision,
  updateSamurdhiBank,
} from '../services/firestoreService';

interface GNDivisionSectionProps {
  lang: Language;
  user: UserProfile;
  gnDivisions: GNDivision[];
  isDemoMode: boolean;
}

export function GNDivisionSection({
  lang,
  user,
  gnDivisions,
  isDemoMode,
}: GNDivisionSectionProps) {
  const t = getT(lang);
  const [code, setCode] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const visible = gnDivisions.filter((g) => g.isDemo === isDemoMode);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !nameEn.trim() || !nameTa.trim()) return;
    setMsg(null);
    setSubmitting(true);
    try {
      await createGNDivision({
        code: code.trim(),
        divisionNameEnglish: nameEn.trim(),
        divisionNameTamil: nameTa.trim(),
        isDemo: isDemoMode,
        actor: user,
      });
      setCode('');
      setNameEn('');
      setNameTa('');
      setMsg({ type: 'ok', text: t.common.success });
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (gn: GNDivision) => {
    if (user.role !== 'ADMIN') return;
    setMsg(null);
    try {
      await updateGNDivision(
        gn,
        {
          code: gn.code,
          divisionNameEnglish: gn.divisionNameEnglish,
          divisionNameTamil: gn.divisionNameTamil,
          active: !gn.active,
        },
        user,
      );
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
          <MapPin className="w-5 h-5 text-[#0F294A]" />
          <h1 className="text-lg font-bold text-[#0F294A]">{t.master.gnTitle}</h1>
        </div>

        {msg && (
          <div
            className={`mt-4 p-3 rounded-lg text-xs flex items-center gap-2 border ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {msg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        <form onSubmit={handleAdd} className="mt-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.code} *</label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="MN/12"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.nameEn} *</label>
            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.nameTa} *</label>
            <input
              type="text"
              required
              value={nameTa}
              onChange={(e) => setNameTa(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
          >
            <Plus className="w-4 h-4" />
            <span>{t.master.addBtn}</span>
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left py-3 px-4 font-semibold">{t.master.code}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.master.nameEn}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.master.nameTa}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.users.status}</th>
              {user.role === 'ADMIN' && (
                <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((g) => (
              <tr key={g.divisionId}>
                <td className="py-3 px-4 font-mono font-semibold">{g.code}</td>
                <td className="py-3 px-4">{g.divisionNameEnglish}</td>
                <td className="py-3 px-4">{g.divisionNameTamil}</td>
                <td className="py-3 px-4">
                  <span className={g.active ? 'text-[#15803D] font-semibold' : 'text-slate-400'}>
                    {g.active ? t.users.active : t.users.inactive}
                  </span>
                </td>
                {user.role === 'ADMIN' && (
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggle(g)}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      {t.users.toggleStatus}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SamurdhiBankSectionProps {
  lang: Language;
  user: UserProfile;
  samurdhiBanks: SamurdhiBank[];
  isDemoMode: boolean;
}

export function SamurdhiBankSection({
  lang,
  user,
  samurdhiBanks,
  isDemoMode,
}: SamurdhiBankSectionProps) {
  const t = getT(lang);
  const [code, setCode] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [branch, setBranch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const visible = samurdhiBanks.filter((b) => b.isDemo === isDemoMode);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !nameEn.trim() || !nameTa.trim()) return;
    setMsg(null);
    setSubmitting(true);
    try {
      await createSamurdhiBank({
        code: code.trim(),
        bankNameEnglish: nameEn.trim(),
        bankNameTamil: nameTa.trim(),
        branch: branch.trim() || nameEn.trim(),
        isDemo: isDemoMode,
        actor: user,
      });
      setCode('');
      setNameEn('');
      setNameTa('');
      setBranch('');
      setMsg({ type: 'ok', text: t.common.success });
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (bank: SamurdhiBank) => {
    if (user.role !== 'ADMIN') return;
    setMsg(null);
    try {
      await updateSamurdhiBank(
        bank,
        {
          code: bank.code,
          bankNameEnglish: bank.bankNameEnglish,
          bankNameTamil: bank.bankNameTamil,
          branch: bank.branch,
          active: !bank.active,
        },
        user,
      );
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
          <Building2 className="w-5 h-5 text-[#0F294A]" />
          <h1 className="text-lg font-bold text-[#0F294A]">{t.master.bankTitle}</h1>
        </div>

        {msg && (
          <div
            className={`mt-4 p-3 rounded-lg text-xs flex items-center gap-2 border ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {msg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        <form onSubmit={handleAdd} className="mt-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.code} *</label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="SB-MW"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.nameEn} *</label>
            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.nameTa} *</label>
            <input
              type="text"
              required
              value={nameTa}
              onChange={(e) => setNameTa(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.master.branch}</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
          >
            <Plus className="w-4 h-4" />
            <span>{t.master.addBtn}</span>
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left py-3 px-4 font-semibold">{t.master.code}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.master.nameEn}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.master.nameTa}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.master.branch}</th>
              <th className="text-left py-3 px-4 font-semibold">{t.users.status}</th>
              {user.role === 'ADMIN' && (
                <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((b) => (
              <tr key={b.bankId}>
                <td className="py-3 px-4 font-mono font-semibold">{b.code}</td>
                <td className="py-3 px-4">{b.bankNameEnglish}</td>
                <td className="py-3 px-4">{b.bankNameTamil}</td>
                <td className="py-3 px-4">{b.branch}</td>
                <td className="py-3 px-4">
                  <span className={b.active ? 'text-[#15803D] font-semibold' : 'text-slate-400'}>
                    {b.active ? t.users.active : t.users.inactive}
                  </span>
                </td>
                {user.role === 'ADMIN' && (
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggle(b)}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      {t.users.toggleStatus}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
