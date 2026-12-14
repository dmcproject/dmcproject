import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CreditCard,
  FileText,
  FlaskConical,
  History,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Settings,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Language, NavSection, UserProfile } from '../types/domain';
import { getT } from '../i18n/translations';
import { changeOwnPassword } from '../lib/firebase';

interface AppShellProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  user: UserProfile;
  isDemoMode: boolean;
  onToggleDemoMode: (val: boolean) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppShell({
  lang,
  onChangeLang,
  activeSection,
  onSelectSection,
  user,
  isDemoMode,
  onToggleDemoMode,
  onLogout,
  children,
}: AppShellProps) {
  const t = getT(lang);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const isAdmin = user.role === 'ADMIN';

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'beneficiary_register', label: t.nav.beneficiary_register, icon: UserPlus },
    { id: 'beneficiary_list', label: t.nav.beneficiary_list, icon: Users },
    { id: 'deposits', label: t.nav.deposits, icon: Landmark },
    { id: 'payment_entry', label: t.nav.payment_entry, icon: CreditCard },
    { id: 'payment_history', label: t.nav.payment_history, icon: History },
    { id: 'reports', label: t.nav.reports, icon: FileText },
    { id: 'gn_divisions', label: t.nav.gn_divisions, icon: MapPin },
    { id: 'samurdhi_banks', label: t.nav.samurdhi_banks, icon: Building2 },
    { id: 'users', label: t.nav.users, icon: UserCog, adminOnly: true },
    { id: 'audit_logs', label: t.nav.audit_logs, icon: Activity, adminOnly: true },
    { id: 'settings', label: t.nav.settings, icon: Settings, adminOnly: true },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  const handleNavClick = (id: NavSection) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  const handleUpdateOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPwd.length < 6) {
      setPwdMsg({ type: 'err', text: t.users.password });
      return;
    }
    setSavingPwd(true);
    try {
      await changeOwnPassword(newPwd);
      setNewPwd('');
      setPwdMsg({ type: 'ok', text: t.common.success });
    } catch (err: unknown) {
      setPwdMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingPwd(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F294A] text-white">
      {/* Organization Brand */}
      <div className="p-5 border-b border-white/10 flex items-center gap-3">
        <img
          src="/src/assets/images/manthai_emblem_crest_1797260029802.jpg"
          alt="Manthai West Crest"
          referrerPolicy="no-referrer"
          className="w-10 h-10 rounded-lg object-cover bg-white shrink-0"
        />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-sky-200 truncate">
            {t.orgName}
          </div>
          <div className="text-sm font-bold text-white truncate">
            {t.appShortTitle}
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom User Summary & Logout */}
      <div className="p-3 border-t border-white/10 space-y-2">
        <div className="px-3 py-2 rounded-lg bg-white/5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {user.displayName}
            </div>
            <div className="text-[11px] text-sky-200 truncate">
              {t.roles[user.role]}
            </div>
          </div>
          {user.authMethod === 'password' && (
            <button
              type="button"
              onClick={() => {
                setPwdMsg(null);
                setShowPwdModal(true);
              }}
              title={t.users.changeOwnPasswordTitle}
              className="p-1.5 rounded-md text-sky-200 hover:bg-white/10 hover:text-white shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-red-200 hover:bg-red-500/20 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{t.nav.logout}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F7FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[270px] shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 p-1.5 text-white/80 hover:text-white z-20"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-[#0F294A] truncate">
                {visibleNavItems.find((i) => i.id === activeSection)?.label || t.appTitle}
              </div>
              <div className="text-[11px] text-slate-500 hidden sm:flex items-center gap-1.5 truncate">
                <span>{t.orgName}</span>
                <span aria-hidden="true">·</span>
                <span>{t.deptName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Live / Demo Mode Switch */}
            <button
              type="button"
              onClick={() => onToggleDemoMode(!isDemoMode)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isDemoMode
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-[#ECFDF5] border-[#86EFAC] text-[#15803D] hover:bg-[#DCFCE7]'
              }`}
            >
              {isDemoMode ? (
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isDemoMode ? t.dataMode.demoMode : t.dataMode.liveMode}
              </span>
              <span className="sm:hidden">{isDemoMode ? 'DEMO' : 'LIVE'}</span>
            </button>

            {/* Tamil / English Language Switcher */}
            <div className="flex items-center gap-0.5 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onChangeLang('ta')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'ta'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                தமிழ்
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </header>

        {/* Demo Mode Isolation Banner */}
        {isDemoMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 no-print">
            <div className="flex items-center gap-2 font-medium">
              <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{t.dataMode.demoWarningBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => onToggleDemoMode(false)}
              className="px-3 py-1 bg-white border border-amber-300 rounded-md font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              {t.dataMode.switchToLive}
            </button>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto print-full">
          {children}
        </main>
      </div>

      {/* Change Own Password Modal for Password-Authenticated Staff */}
      {showPwdModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F294A]">
                {t.users.changeOwnPasswordTitle}
              </h3>
              <button type="button" onClick={() => setShowPwdModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            {pwdMsg && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  pwdMsg.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {pwdMsg.text}
              </div>
            )}
            <form onSubmit={handleUpdateOwnPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.users.newPasswordLabel} *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPwdModal(false)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
                >
                  {t.common.close}
                </button>
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg"
                >
                  {savingPwd ? t.common.loading : t.users.changePasswordBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
