import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FlaskConical,
  Landmark,
  MapPin,
  Receipt,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  BankDeposit,
  BeneficiaryFinancialSummary,
  Language,
  NavSection,
  PaymentTransaction,
  UserProfile,
} from '../types/domain';
import { getT } from '../i18n/translations';
import {
  computeBankSummary,
  computeGNDivisionSummary,
  computeMonthlySeries,
  computeProjectSummary,
  formatDateDDMMYYYY,
  formatLKR,
} from '../utils/format';
import { StatusLabel } from './StatusLabel';

interface DashboardViewProps {
  lang: Language;
  user: UserProfile;
  summaries: BeneficiaryFinancialSummary[];
  deposits: BankDeposit[];
  payments: PaymentTransaction[];
  isDemoMode: boolean;
  onNavigate: (section: NavSection) => void;
  onOpenBeneficiaryProfile: (beneficiaryId: string) => void;
  onSeedDemo: () => Promise<void>;
  seedingDemo: boolean;
}

export function DashboardView({
  lang,
  user,
  summaries,
  deposits,
  payments,
  isDemoMode,
  onNavigate,
  onOpenBeneficiaryProfile,
  onSeedDemo,
  seedingDemo,
}: DashboardViewProps) {
  const t = getT(lang);
  const project = computeProjectSummary(summaries);
  const gnRows = computeGNDivisionSummary(summaries);
  const bankRows = computeBankSummary(summaries);
  const monthlySeries = computeMonthlySeries(deposits, payments);

  const recentPayments = [...payments]
    .filter((p) => p.status === 'ACTIVE')
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
    .slice(0, 8);

  const statCards = [
    {
      label: t.dashboard.cardTotalBeneficiaries,
      value: String(project.totalBeneficiaries),
      icon: Users,
      tone: 'text-[#0F294A] bg-[#EFF6FF]',
    },
    {
      label: t.dashboard.cardTotalDeposited,
      value: formatLKR(project.totalDeposited),
      icon: Landmark,
      tone: 'text-[#1D4ED8] bg-[#EFF6FF]',
    },
    {
      label: t.dashboard.cardTotalPaid,
      value: formatLKR(project.totalPaid),
      icon: CreditCard,
      tone: 'text-[#15803D] bg-[#ECFDF5]',
    },
    {
      label: t.dashboard.cardRemainingBalance,
      value: formatLKR(project.remainingBalance),
      icon: Wallet,
      tone:
        project.remainingBalance < 0
          ? 'text-[#B91C1C] bg-[#FEF2F2]'
          : 'text-[#0F294A] bg-slate-100',
    },
    {
      label: t.dashboard.cardTotalTransactions,
      value: String(project.totalPaymentTransactions),
      icon: Receipt,
      tone: 'text-[#0F294A] bg-slate-100',
    },
    {
      label: t.dashboard.cardPaidBeneficiaries,
      value: String(project.paidBeneficiariesCount),
      icon: CheckCircle2,
      tone: 'text-[#15803D] bg-[#ECFDF5]',
    },
    {
      label: t.dashboard.cardUnpaidBeneficiaries,
      value: String(project.unpaidBeneficiariesCount),
      icon: Clock,
      tone: 'text-[#B45309] bg-[#FFFBEB]',
    },
  ];

  const paidPct =
    project.totalDeposited > 0
      ? Math.min(100, Math.round((project.totalPaid / project.totalDeposited) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F294A]">
            {t.dashboard.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t.dashboard.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {summaries.length === 0 && user.role === 'ADMIN' && (
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seedingDemo}
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold rounded-lg hover:bg-amber-100 transition-colors"
            >
              <FlaskConical className="w-4 h-4" />
              <span>{seedingDemo ? t.common.loading : t.dataMode.loadDemoBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('beneficiary_register')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66] transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t.nav.beneficiary_register}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payment_entry')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-lg hover:bg-[#166534] transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            <span>{t.nav.payment_entry}</span>
          </button>
        </div>
      </div>

      {/* Empty Dataset Helper */}
      {summaries.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <h2 className="text-base font-bold text-[#0F294A]">
            {isDemoMode
              ? lang === 'ta'
                ? 'மாதிரித் தரவு (DEMO DATA) இன்னும் ஏற்றப்படவில்லை'
                : 'No DEMO DATA Loaded Yet'
              : lang === 'ta'
              ? 'உண்மையான பயனாளிப் பதிவுகள் இன்னும் சேர்க்கப்படவில்லை'
              : 'No Live Beneficiary Records Yet'}
          </h2>
          <p className="text-sm text-slate-500 max-w-xl mx-auto mt-2">
            {lang === 'ta'
              ? 'புதிய பயனாளியைப் பதிவு செய்யவும் அல்லது கணினியைப் பரிசோதிக்க தனிமைப்படுத்தப்பட்ட மாதிரித் தரவை (DEMO DATA) ஏற்றவும்.'
              : 'Register your first housing beneficiary to begin tracking bank deposits and disbursements, or load isolated DEMO DATA for training.'}
          </p>
        </div>
      )}

      {/* 7 Mandatory Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 leading-snug">
                  {card.label}
                </div>
                <div className="mt-2.5 text-lg sm:text-xl font-bold text-[#0F294A] font-mono-nums truncate">
                  {card.value}
                </div>
              </div>
              <div className={`p-2.5 rounded-lg shrink-0 ${card.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}

        {/* 8th Grid Slot: Payment Activity Overview Progress */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {t.dashboard.activityOverviewTitle}
            </span>
            <span className="text-xs font-bold text-[#15803D] font-mono-nums">
              {paidPct}%
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden my-3">
            <div
              className="h-full bg-[#15803D] transition-all duration-300"
              style={{ width: `${paidPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 font-mono-nums">
            <span>
              {t.status.FULLY_PAID}: <strong>{project.fullyPaidCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.status.PARTIALLY_PAID}: <strong>{project.partiallyPaidCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.status.NOT_YET_PAID}: <strong>{project.unpaidBeneficiariesCount}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Monthly Chart + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <h2 className="text-base font-bold text-[#0F294A]">
              {t.dashboard.monthlyChartTitle}
            </h2>
            <span className="text-xs text-slate-500 font-mono-nums">LKR</span>
          </div>

          {monthlySeries.length === 0 ? (
            <div className="h-[280px] flex items-center justify-center text-sm text-slate-400">
              {t.dashboard.noChartData}
            </div>
          ) : (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 10, right: 12, left: 4, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v) =>
                      v >= 1000000
                        ? `${(v / 1000000).toFixed(1)}M`
                        : v >= 1000
                        ? `${Math.round(v / 1000)}K`
                        : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatLKR(Number(val || 0))}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="deposited"
                    name={t.dashboard.depositedLegend}
                    fill="#1D4ED8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="paid"
                    name={t.dashboard.paidLegend}
                    fill="#15803D"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Recent Payment Transactions */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#0F294A]">
              {t.dashboard.recentTransactionsTitle}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('payment_history')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <span>{t.nav.payment_history}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentPayments.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 py-12">
              {t.common.noData}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-[300px]">
              {recentPayments.map((p) => (
                <div
                  key={p.paymentId}
                  onClick={() => onOpenBeneficiaryProfile(p.beneficiaryId)}
                  className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F294A] truncate">
                      {p.beneficiaryName}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono">{p.beneficiaryId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateDDMMYYYY(p.paymentDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{p.paymentReferenceNumber}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-[#15803D] font-mono-nums">
                      {formatLKR(p.amount)}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[120px]">
                      {p.createdByName}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* GN Division-wise & Bank-wise Financial Summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* GN Division Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#2563EB]" />
              <h2 className="text-base font-bold text-[#0F294A]">
                {t.dashboard.gnSummaryTitle}
              </h2>
            </div>
          </div>

          {gnRows.length === 0 ? (
            <div className="text-sm text-slate-400 py-8 text-center">{t.common.noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2.5 pr-3 font-semibold">
                      {t.beneficiary.gnDivision}
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">#</th>
                    <th className="text-right py-2.5 px-2 font-semibold">
                      {t.beneficiary.totalDeposited}
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">
                      {t.beneficiary.totalPaid}
                    </th>
                    <th className="text-right py-2.5 pl-2 font-semibold">
                      {t.beneficiary.remainingBalance}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gnRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-medium text-[#0F294A]">{row.name}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums">{row.beneficiaryCount}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums">{formatLKR(row.totalDeposited)}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums text-[#15803D]">{formatLKR(row.totalPaid)}</td>
                      <td className="py-2.5 pl-2 text-right font-mono-nums font-semibold">
                        {formatLKR(row.remainingBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Samurdhi Bank Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#2563EB]" />
              <h2 className="text-base font-bold text-[#0F294A]">
                {t.dashboard.bankSummaryTitle}
              </h2>
            </div>
          </div>

          {bankRows.length === 0 ? (
            <div className="text-sm text-slate-400 py-8 text-center">{t.common.noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2.5 pr-3 font-semibold">
                      {t.beneficiary.samurdhiBank}
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">#</th>
                    <th className="text-right py-2.5 px-2 font-semibold">
                      {t.beneficiary.totalDeposited}
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">
                      {t.beneficiary.totalPaid}
                    </th>
                    <th className="text-right py-2.5 pl-2 font-semibold">
                      {t.beneficiary.remainingBalance}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bankRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-medium text-[#0F294A]">{row.name}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums">{row.beneficiaryCount}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums">{formatLKR(row.totalDeposited)}</td>
                      <td className="py-2.5 px-2 text-right font-mono-nums text-[#15803D]">{formatLKR(row.totalPaid)}</td>
                      <td className="py-2.5 pl-2 text-right font-mono-nums font-semibold">
                        {formatLKR(row.remainingBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Warning Callout if any beneficiary exceeds deposit */}
      {project.exceedsDepositCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <StatusLabel status="EXCEEDS_DEPOSIT" lang={lang} />
            <span className="text-xs font-medium text-red-900">
              {lang === 'ta'
                ? `${project.exceedsDepositCount} பயனாளி(களின்) கொடுப்பனவு வங்கி வைப்பை விட அதிகமாக உள்ளது.`
                : `${project.exceedsDepositCount} beneficiary record(s) have payments exceeding deposited amounts.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('beneficiary_list')}
            className="text-xs font-semibold text-red-800 underline"
          >
            {t.nav.beneficiary_list}
          </button>
        </div>
      )}
    </div>
  );
}
