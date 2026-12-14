import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Globe,
  Lock,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { Language } from '../types/domain';
import { getT } from '../i18n/translations';
import {
  resolveStaffLoginEmail,
  signInStaffWithEmailPassword,
  signInWithGooglePopup,
  signOutStaff,
} from '../lib/firebase';

interface LoginViewProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  authBlockReason: 'NONE' | 'UNAUTHORIZED' | 'INACTIVE' | 'UNVERIFIED';
  currentUserEmail: string | null;
  onAuthSuccess: () => Promise<void>;
}

export function LoginView({
  lang,
  onChangeLang,
  authBlockReason,
  currentUserEmail,
  onAuthSuccess,
}: LoginViewProps) {
  const t = getT(lang);
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = usernameOrEmail.trim();
    if (!trimmed || !password) {
      setErrorMsg(t.common.requiredField);
      return;
    }

    setLoading(true);
    try {
      // Resolve username -> internal Firebase Auth login email securely on backend
      const loginEmail = await resolveStaffLoginEmail(trimmed);
      await signInStaffWithEmailPassword(loginEmail, password);
      await onAuthSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/operation-not-allowed')) {
        setErrorMsg(t.login.emailProviderDisabled);
      } else if (
        msg.includes('auth/invalid-credential') ||
        msg.includes('auth/wrong-password') ||
        msg.includes('auth/user-not-found')
      ) {
        setErrorMsg(
          lang === 'ta'
            ? 'தவறான பயனர் பெயர் அல்லது கடவுச்சொல்.'
            : 'Invalid username or password.',
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithGooglePopup();
      await onAuthSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('auth/popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const showVisibleEmail =
    currentUserEmail && !currentUserEmail.endsWith('@manthaiwest.dithwa.lk');

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#0F294A]">
      {/* Left Architectural Showcase Panel */}
      <div className="relative lg:col-span-7 flex flex-col justify-between p-8 lg:p-12 text-white overflow-hidden min-h-[320px]">
        <img
          src="/src/assets/images/login_civic_backdrop_1797260029670.jpg"
          alt="Divisional Secretariat Manthai West"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(155deg, rgba(15,41,74,0.92) 0%, rgba(15,41,74,0.72) 55%, rgba(12,56,42,0.82) 100%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/src/assets/images/manthai_emblem_crest_1797260029802.jpg"
              alt="Manthai West Disaster Management Emblem"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-lg object-cover border border-white/25 bg-white shrink-0"
            />
            <div>
              <p className="text-xs font-medium tracking-wider text-sky-200 uppercase">
                {t.orgName}
              </p>
              <p className="text-sm font-semibold text-white">{t.deptName}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-lg p-1 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLang('ta')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'ta'
                  ? 'bg-white text-[#0F294A]'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              தமிழ்
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-white text-[#0F294A]'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="relative z-10 max-w-2xl my-8 lg:my-0">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            {t.appTitle}
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
            {lang === 'ta'
              ? 'மாந்தை மேற்கு பிரதேச செயலக அனர்த்த முகாமைத்துவப் பிரிவின் வீட்டுப் புனர்நிர்மாண வங்கி வைப்புகள், தவணைக் கொடுப்பனவுகள் மற்றும் நிதி அறிக்கைகளைத் துல்லியமாக நிர்வகிக்கும் உத்தியோகபூர்வ இணையவழி முறைமை.'
              : 'Official financial ledger and disbursement management system for tracking Samurdhi bank deposits, multi-installment beneficiary housing grants, and divisional reports.'}
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/20 pt-6 text-xs text-sky-100">
            <div>
              <div className="font-semibold text-white">
                {lang === 'ta' ? 'துல்லியக் கணக்கீடு' : 'Ledger Accuracy'}
              </div>
              <div className="mt-1 text-slate-300">
                {lang === 'ta'
                  ? 'வைப்பு மற்றும் கொடுப்பனவுகளின் நேரடி மீதி'
                  : 'Real-time LKR balance reconciliation'}
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">
                {lang === 'ta' ? 'பங்கு அடிப்படையிலான அணுகல்' : 'Role-Based Access'}
              </div>
              <div className="mt-1 text-slate-300">
                {lang === 'ta'
                  ? 'நிர்வாகி மற்றும் தரவுப் பதிவு உத்தியோகத்தர்'
                  : 'Admin & Data Entry security separation'}
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">
                {lang === 'ta' ? 'நிரந்தரத் தணிக்கைப் பதிவு' : 'Immutable Audit Trail'}
              </div>
              <div className="mt-1 text-slate-300">
                {lang === 'ta'
                  ? 'ஒவ்வொரு பரிவர்த்தனையும் பதிவு செய்யப்படும்'
                  : 'Every edit and cancellation tracked'}
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{t.login.authNotice}</span>
        </div>
      </div>

      {/* Right Login Card Panel */}
      <div className="lg:col-span-5 bg-[#F4F7FA] flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 sm:p-9">
          <div className="flex items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-xl font-bold text-[#0F294A]">
                {t.login.welcomeTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {t.login.welcomeSubtitle}
              </p>
            </div>
            <Globe className="w-5 h-5 text-[#2563EB] shrink-0" />
          </div>

          {authBlockReason !== 'NONE' && (
            <div className="mb-6 p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {authBlockReason === 'INACTIVE'
                    ? t.login.inactiveTitle
                    : authBlockReason === 'UNVERIFIED'
                    ? t.login.verifyEmailWarning
                    : t.login.unauthorizedTitle}
                </span>
              </div>
              <p className="leading-relaxed">
                {authBlockReason === 'INACTIVE'
                  ? t.login.inactiveDesc
                  : authBlockReason === 'UNVERIFIED'
                  ? t.login.verifyEmailWarning
                  : t.login.unauthorizedDesc}
              </p>
              {showVisibleEmail && (
                <p className="font-mono text-[11px] text-amber-800">
                  {currentUserEmail}
                </p>
              )}
              <button
                type="button"
                onClick={() => signOutStaff()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F294A] underline mt-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.nav.logout}</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.login.usernameLabel}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={usernameOrEmail}
                  onChange={(e) => setUsernameOrEmail(e.target.value)}
                  placeholder={t.login.usernamePlaceholder}
                  autoComplete="username"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.login.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.login.passwordPlaceholder}
                  autoComplete="current-password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0F294A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {loading ? t.login.signingIn : t.login.signInBtn}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px bg-slate-200 flex-1" />
            <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
              {t.login.orDivider}
            </span>
            <div className="h-px bg-slate-200 flex-1" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{t.login.googleSignInBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
