import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Lock,
  RefreshCw,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AuditLog,
  BankDeposit,
  Beneficiary,
  GNDivision,
  Language,
  PaymentTransaction,
  SamurdhiBank,
  StaffInvite,
  UserProfile,
  UserRole,
} from '../types/domain';
import { getT } from '../i18n/translations';
import { changeOwnPassword } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createStaffAccount,
  deleteStaffInvite,
  deleteStaffUser,
  fetchAuditLogsForAdmin,
  fetchUsersAndInvitesForAdmin,
  restoreBackupPayload,
  saveOfficeSettings,
  sendStaffPasswordReset,
  updateInviteRoleOrStatus,
  updateUserRoleOrStatus,
  writeAuditLog,
  type BackupPayload,
} from '../services/firestoreService';
import { formatDateTimeDDMMYYYY } from '../utils/format';

function isInternalDomainEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@manthaiwest.dithwa.lk');
}

function formatVisibleEmail(email: string, lang: Language): string {
  if (!email) return '—';
  if (isInternalDomainEmail(email)) {
    return lang === 'ta' ? 'பயனர் பெயர் உள்நுழைவு' : 'Username Login';
  }
  return email;
}

// ============================================================================
// 1. User Management (Admin Only)
// ============================================================================

interface UserManagementProps {
  lang: Language;
  currentUser: UserProfile;
}

export function UserManagementView({ lang, currentUser }: UserManagementProps) {
  const t = getT(lang);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('DATA_ENTRY');
  const [authMethod, setAuthMethod] = useState<'google' | 'password'>('password');
  const [initialPassword, setInitialPassword] = useState('');
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  // In-memory only for current browser session; never persisted to Firestore or localStorage.
  const [createdCredentials, setCreatedCredentials] = useState<{
    username: string;
    displayName: string;
    password: string;
  } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [sessionPasswords, setSessionPasswords] = useState<Record<string, string>>({});
  const [revealedSessionUsers, setRevealedSessionUsers] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'user'; user: UserProfile }
    | { type: 'invite'; invite: StaffInvite }
    | null
  >(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchUsersAndInvitesForAdmin();
      setUsers(res.users);
      setInvites(res.invites);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!displayName.trim() || !username.trim()) {
      setMsg({ type: 'err', text: t.common.requiredField });
      return;
    }
    if (authMethod === 'google' && !email.trim()) {
      setMsg({ type: 'err', text: t.common.requiredField });
      return;
    }
    if (authMethod === 'password' && initialPassword.length < 6) {
      setMsg({ type: 'err', text: t.users.password });
      return;
    }

    const createdUsername = username.trim();
    const createdDisplayName = displayName.trim();
    const createdPassword = initialPassword;

    setSubmitting(true);
    try {
      await createStaffAccount({
        email: authMethod === 'google' ? email.trim() : undefined,
        username: createdUsername,
        displayName: createdDisplayName,
        role,
        authMethod,
        initialPassword: authMethod === 'password' ? createdPassword : undefined,
        actor: currentUser,
      });
      if (authMethod === 'password') {
        const key = createdUsername.toLowerCase();
        setCreatedCredentials({
          username: createdUsername,
          displayName: createdDisplayName,
          password: createdPassword,
        });
        setCopiedCredentials(false);
        setSessionPasswords((prev) => ({ ...prev, [key]: createdPassword }));
      } else {
        setCreatedCredentials(null);
      }
      setDisplayName('');
      setUsername('');
      setEmail('');
      setInitialPassword('');
      setShowInitialPassword(false);
      setMsg({ type: 'ok', text: t.common.success });
      await loadData();
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : String(err);
      if (errText.includes('auth/operation-not-allowed')) {
        setMsg({ type: 'err', text: t.login.emailProviderDisabled });
      } else if (
        errText.includes('auth/email-already-in-use') ||
        errText.includes('USERNAME_ALREADY_EXISTS')
      ) {
        setMsg({
          type: 'err',
          text:
            lang === 'ta'
              ? 'இந்தப் பயனர் பெயர் அல்லது மின்னஞ்சல் ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது. தயவுசெய்து வேறு தனித்துவமான பயனர் பெயரைப் பயன்படுத்தவும்.'
              : 'This username or email is already registered. Please use a different unique username or email.',
        });
      } else if (errText.includes('USERNAME_INVALID')) {
        setMsg({
          type: 'err',
          text:
            lang === 'ta'
              ? 'பயனர் பெயரில் குறைந்தது 3 ஆங்கில எழுத்துக்கள்/எண்கள் (a-z, 0-9, ., _, -) இருக்க வேண்டும்.'
              : 'Username must contain at least 3 valid characters (a-z, 0-9, ., _, -).',
        });
      } else if (errText.includes('auth/weak-password')) {
        setMsg({ type: 'err', text: t.users.password });
      } else {
        setMsg({ type: 'err', text: errText });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (targetUser: UserProfile) => {
    setMsg(null);
    if (isInternalDomainEmail(targetUser.email)) {
      setMsg({
        type: 'err',
        text:
          lang === 'ta'
            ? `பயனர் "${targetUser.username}" வெளியக மின்னஞ்சல் இல்லாமல் உருவாக்கப்பட்டுள்ளார். பயனர் உள்நுழைந்தவுடன் கடவுச்சொல் சின்னத்தைப் பயன்படுத்தி மாற்றலாம் அல்லது Firebase Console மூலம் மீட்டமைக்கலாம்.`
            : `Staff account "${targetUser.username}" uses username-only login without an external inbox. Ask the user to update their password via the Key icon after signing in, or reset it in Firebase Console.`,
      });
      return;
    }
    try {
      await sendStaffPasswordReset(targetUser.email, targetUser.username, currentUser);
      setMsg({ type: 'ok', text: `${t.users.resetPasswordSent} (${targetUser.username})` });
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !deleteReason.trim()) return;
    setMsg(null);
    setDeleting(true);
    try {
      const targetUsername =
        deleteTarget.type === 'user'
          ? deleteTarget.user.username
          : deleteTarget.invite.username;

      if (deleteTarget.type === 'user') {
        await deleteStaffUser(deleteTarget.user, deleteReason.trim(), currentUser);
      } else {
        await deleteStaffInvite(deleteTarget.invite, deleteReason.trim(), currentUser);
      }

      const key = targetUsername.toLowerCase();
      setSessionPasswords((prev) => {
        if (!(key in prev)) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      if (createdCredentials?.username.toLowerCase() === key) {
        setCreatedCredentials(null);
      }

      setDeleteTarget(null);
      setDeleteReason('');
      setMsg({ type: 'ok', text: t.users.deleteUserSuccess });
      await loadData();
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : String(err);
      if (errText.includes('CANNOT_DELETE_SELF_OR_PRIMARY_ADMIN')) {
        setMsg({ type: 'err', text: t.users.cannotDeletePrimaryAdmin });
      } else {
        setMsg({ type: 'err', text: errText });
      }
      setDeleteTarget(null);
      setDeleteReason('');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Staff Account Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
          <UserCog className="w-5 h-5 text-[#0F294A]" />
          <div>
            <h1 className="text-lg font-bold text-[#0F294A]">{t.users.title}</h1>
            <p className="text-xs text-slate-500">{t.users.subtitle}</p>
          </div>
        </div>

        {msg && (
          <div
            className={`mt-4 p-3.5 rounded-lg text-xs flex items-center gap-2 border ${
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

        <form onSubmit={handleCreateUser} className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">{t.users.fullName} *</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.users.username} *</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="officer1"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">{t.users.role} *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="DATA_ENTRY">{t.roles.DATA_ENTRY}</option>
              <option value="ADMIN">{t.roles.ADMIN}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">{t.users.authMethod} *</label>
            <select
              value={authMethod}
              onChange={(e) => setAuthMethod(e.target.value as 'google' | 'password')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="password">{t.users.authPassword}</option>
              <option value="google">{t.users.authGoogle}</option>
            </select>
          </div>

          {authMethod === 'google' ? (
            <div>
              <label className="block text-xs font-semibold mb-1">{t.users.email} *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold mb-1">{t.users.password} *</label>
              <div className="relative">
                <input
                  type={showInitialPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  className="w-full pl-3 pr-10 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowInitialPassword((v) => !v)}
                  title={showInitialPassword ? t.users.hidePassword : t.users.showPassword}
                  aria-label={showInitialPassword ? t.users.hidePassword : t.users.showPassword}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-[#0F294A]"
                >
                  {showInitialPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {authMethod === 'password' && (
            <div className="md:col-span-3 text-[11px] text-slate-500">
              {t.users.internalPasswordNote}
            </div>
          )}

          <div className="md:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t.users.createUserBtn}</span>
            </button>
          </div>
        </form>

        {createdCredentials && (
          <div className="mt-5 p-4 rounded-xl bg-[#EEF4FF] border border-blue-200">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-[#0F294A]">
                  {t.users.createdCredentialsTitle}
                </h3>
                <p className="text-[11px] text-slate-600 mt-1">
                  {t.users.createdCredentialsNote}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                aria-label={t.common.close}
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-white border border-blue-100 rounded-lg px-3 py-2">
                <div className="text-[11px] text-slate-500">{t.users.fullName}</div>
                <div className="font-semibold text-[#0F294A] mt-0.5">{createdCredentials.displayName}</div>
              </div>
              <div className="bg-white border border-blue-100 rounded-lg px-3 py-2">
                <div className="text-[11px] text-slate-500">{t.users.username}</div>
                <div className="font-mono font-bold text-[#0F294A] mt-0.5">{createdCredentials.username}</div>
              </div>
              <div className="bg-white border border-blue-100 rounded-lg px-3 py-2">
                <div className="text-[11px] text-slate-500">{t.users.passwordColumn}</div>
                <div className="font-mono font-bold text-[#0F294A] mt-0.5">{createdCredentials.password}</div>
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  const text = `${t.users.fullName}: ${createdCredentials.displayName}\n${t.users.username}: ${createdCredentials.username}\n${t.users.passwordColumn}: ${createdCredentials.password}`;
                  await navigator.clipboard.writeText(text);
                  setCopiedCredentials(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
              >
                {copiedCredentials ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCredentials ? t.users.copiedText : t.users.copyCredentialsBtn}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Security Policy Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>{t.users.passwordSecurityBanner}</span>
      </div>

      {/* Active Registered Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0F294A]">
            {t.users.title} ({users.length})
          </h2>
          <button
            type="button"
            onClick={loadData}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">{t.common.loading}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.username}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.fullName}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.authMethod}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.passwordColumn}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.role}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.users.status}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const sessionKey = u.username.toLowerCase();
                  const sessionPwd = sessionPasswords[sessionKey];
                  const isRevealed = Boolean(revealedSessionUsers[sessionKey]);
                  return (
                  <tr key={u.uid}>
                    <td className="py-3 px-4 font-mono font-semibold">{u.username}</td>
                    <td className="py-3 px-4">{u.displayName}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {formatVisibleEmail(u.email, lang)}
                    </td>
                    <td className="py-3 px-4">
                      {u.authMethod !== 'password' ? (
                        <span className="text-slate-400">{t.users.googleAuthHint}</span>
                      ) : sessionPwd ? (
                        <div className="inline-flex items-center gap-2 font-mono text-[#0F294A]">
                          <span>{isRevealed ? sessionPwd : '••••••••'}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSessionUsers((prev) => ({
                                ...prev,
                                [sessionKey]: !prev[sessionKey],
                              }))
                            }
                            title={isRevealed ? t.users.hidePassword : t.users.showPassword}
                            className="text-slate-500 hover:text-[#0F294A]"
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500">
                          <Lock className="w-3 h-3 text-slate-400" />
                          <span>{t.users.passwordEncryptedHint}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        disabled={u.uid === currentUser.uid}
                        onChange={async (e) => {
                          await updateUserRoleOrStatus(
                            u,
                            {
                              role: e.target.value as UserRole,
                              active: u.active,
                              displayName: u.displayName,
                            },
                            currentUser,
                          );
                          await loadData();
                        }}
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="DATA_ENTRY">DATA_ENTRY</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <span className={u.active ? 'text-[#15803D] font-semibold' : 'text-red-700 font-semibold'}>
                        {u.active ? t.users.active : t.users.inactive}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {u.authMethod === 'password' && (
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{t.users.resetPassword}</span>
                        </button>
                      )}
                      {u.uid !== currentUser.uid && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateUserRoleOrStatus(
                              u,
                              { role: u.role, active: !u.active, displayName: u.displayName },
                              currentUser,
                            );
                            await loadData();
                          }}
                          className="text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          {t.users.toggleStatus}
                        </button>
                      )}
                      {u.uid !== currentUser.uid &&
                        u.email.trim().toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget({ type: 'user', user: u });
                              setDeleteReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 rounded text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.users.deleteUserBtn}</span>
                          </button>
                        )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending / Pre-Authorized Staff Invites */}
      {invites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-[#0F294A]">
              {lang === 'ta' ? 'அங்கீகரிக்கப்பட்ட ஊழியர் பட்டியல்' : 'Authorized Staff Directory'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 px-4 font-semibold">{t.users.username}</th>
                  <th className="text-left py-2.5 px-4 font-semibold">{t.users.fullName}</th>
                  <th className="text-left py-2.5 px-4 font-semibold">{t.users.authMethod}</th>
                  <th className="text-left py-2.5 px-4 font-semibold">{t.users.role}</th>
                  <th className="text-left py-2.5 px-4 font-semibold">{t.users.status}</th>
                  <th className="text-right py-2.5 px-4 font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invites.map((inv) => (
                  <tr key={inv.email}>
                    <td className="py-2.5 px-4 font-mono">{inv.username}</td>
                    <td className="py-2.5 px-4">{inv.displayName}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {formatVisibleEmail(inv.email, lang)}
                    </td>
                    <td className="py-2.5 px-4">{inv.role}</td>
                    <td className="py-2.5 px-4">
                      {inv.active ? t.users.active : t.users.inactive}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateInviteRoleOrStatus(
                            inv,
                            { role: inv.role, active: !inv.active },
                            currentUser,
                          );
                          await loadData();
                        }}
                        className="text-xs font-semibold text-[#2563EB] hover:underline"
                      >
                        {t.users.toggleStatus}
                      </button>
                      {inv.email.trim().toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL &&
                        inv.email.trim().toLowerCase() !== currentUser.email.trim().toLowerCase() && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget({ type: 'invite', invite: inv });
                              setDeleteReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-red-200 rounded text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.users.deleteUserBtn}</span>
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirm User / Invite Deletion Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-800">{t.users.confirmDeleteUserTitle}</h3>
            <p className="text-xs text-slate-600">{t.users.confirmDeleteUserDesc}</p>
            <div className="text-xs font-semibold text-[#0F294A]">
              {deleteTarget.type === 'user'
                ? `${deleteTarget.user.username} · ${deleteTarget.user.displayName}`
                : `${deleteTarget.invite.username} · ${deleteTarget.invite.displayName}`}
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
                disabled={deleting}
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
                disabled={deleting || !deleteReason.trim()}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {t.users.deleteUserBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. Audit Logs (Admin Only)
// ============================================================================

export function AuditLogsView({ lang }: { lang: Language }) {
  const t = getT(lang);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setLogs(await fetchAuditLogsForAdmin());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.collection.toLowerCase().includes(q) ||
      l.documentId.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q) ||
      l.performedByName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-[#0F294A]" />
          <div>
            <h1 className="text-lg font-bold text-[#0F294A]">{t.audit.title}</h1>
            <p className="text-xs text-slate-500">{t.audit.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.reports.filters.search}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="button"
            onClick={load}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">{t.common.loading}</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">{t.common.noData}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.timestamp}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.action}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.entity}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.summary}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.reason}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t.audit.performedBy}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((log) => (
                  <tr key={log.logId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-500">
                      {formatDateTimeDDMMYYYY(log.performedAt)}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#0F294A]">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono">
                      {log.collection} · {log.documentId}
                    </td>
                    <td className="py-2.5 px-4">
                      <div>{log.summary}</div>
                      {log.newValues && (
                        <div className="text-[10px] font-mono text-slate-400 truncate max-w-xs mt-0.5">
                          {log.newValues}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.reason}</td>
                    <td className="py-2.5 px-4">
                      <div>{log.performedByName}</div>
                      <div className="text-[11px] text-slate-400">{log.performedByRole}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. Settings, Backup/Restore, Demo Management & Deployment Guide
// ============================================================================

interface SettingsViewProps {
  lang: Language;
  currentUser: UserProfile;
  settings: AppSettings | null;
  gnDivisions: GNDivision[];
  samurdhiBanks: SamurdhiBank[];
  beneficiaries: Beneficiary[];
  deposits: BankDeposit[];
  payments: PaymentTransaction[];
  onSeedDemo: () => Promise<void>;
  onClearDemo: () => Promise<void>;
  seedingDemo: boolean;
}

export function SettingsView({
  lang,
  currentUser,
  settings,
  gnDivisions,
  samurdhiBanks,
  beneficiaries,
  deposits,
  payments,
  onSeedDemo,
  onClearDemo,
  seedingDemo,
}: SettingsViewProps) {
  const t = getT(lang);
  const [defaultLanguage, setDefaultLanguage] = useState<Language>(
    settings?.defaultLanguage || 'ta',
  );
  const [idPrefix, setIdPrefix] = useState(settings?.beneficiaryIdPrefix || 'MW-DTH');
  const [msg, setMsg] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveOfficeSettings(
      {
        defaultLanguage,
        officeTitleEn: 'Divisional Secretariat, Manthai West',
        officeTitleTa: 'பிரதேச செயலகம், மாந்தை மேற்கு',
        beneficiaryIdPrefix: idPrefix.trim() || 'MW-DTH',
        demoSeeded: settings?.demoSeeded ?? false,
      },
      currentUser,
    );
    setMsg(t.common.success);
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) return;
    setPwdSaving(true);
    setMsg(null);
    try {
      await changeOwnPassword(newPassword);
      setNewPassword('');
      setMsg(t.common.success);
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setPwdSaving(false);
    }
  };

  const handleExportBackup = async () => {
    const payload: BackupPayload = {
      exportedAt: new Date().toISOString(),
      system: 'DITHWA HOUSE PAYMENT MANAGEMENT SYSTEM',
      organization: 'Divisional Secretariat, Manthai West',
      gnDivisions: gnDivisions.filter((g) => !g.isDemo),
      samurdhiBanks: samurdhiBanks.filter((b) => !b.isDemo),
      beneficiaries: beneficiaries.filter((b) => !b.isDemo),
      bankDeposits: deposits.filter((d) => !d.isDemo),
      payments: payments.filter((p) => !p.isDemo),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dithwa_ManthaiWest_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    await writeAuditLog({
      action: 'BACKUP_EXPORT',
      collectionName: 'Database',
      documentId: 'FULL_EXPORT',
      summary: `Exported live JSON backup (${payload.beneficiaries.length} beneficiaries)`,
      actor: currentUser,
      isDemo: false,
    });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setMsg(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as BackupPayload & { paymentTransactions?: PaymentTransaction[] };
      const normalizedPayments = raw.payments || raw.paymentTransactions;
      if (!raw.beneficiaries || !raw.bankDeposits || !normalizedPayments) {
        throw new Error('Invalid backup file structure');
      }
      await restoreBackupPayload({ ...raw, payments: normalizedPayments }, currentUser);
      setMsg(t.common.success);
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {msg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Office & Language Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
          <SettingsIcon className="w-5 h-5 text-[#0F294A]" />
          <h1 className="text-lg font-bold text-[#0F294A]">{t.settings.officeConfig}</h1>
        </div>

        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">{t.settings.defaultLang}</label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as Language)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ta">{t.tamil}</option>
              <option value="en">{t.english}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.settings.idPrefix}</label>
            <input
              type="text"
              value={idPrefix}
              onChange={(e) => setIdPrefix(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg"
            >
              {t.settings.saveSettingsBtn}
            </button>
          </div>
        </form>
      </div>

      {/* Password Change for Password-Authenticated Admin */}
      {currentUser.authMethod === 'password' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
            <KeyRound className="w-5 h-5 text-[#0F294A]" />
            <h2 className="text-base font-bold text-[#0F294A]">{t.users.changeOwnPasswordTitle}</h2>
          </div>
          <form onSubmit={handleChangeOwnPassword} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-semibold mb-1">{t.users.newPasswordLabel} *</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-4 py-2.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg"
            >
              {pwdSaving ? t.common.loading : t.users.changePasswordBtn}
            </button>
          </form>
        </div>
      )}

      {/* Database Backup & Restore */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
          <Shield className="w-5 h-5 text-[#15803D]" />
          <h2 className="text-base font-bold text-[#0F294A]">{t.settings.backupTitle}</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{t.settings.backupDesc}</p>
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
          {t.settings.restoreWarning}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F294A] text-white text-xs font-semibold rounded-lg hover:bg-[#163A66]"
          >
            <Download className="w-4 h-4" />
            <span>{t.settings.exportBackupBtn}</span>
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{restoring ? t.common.loading : t.settings.restoreBackupBtn}</span>
            <input
              type="file"
              accept="application/json,.json"
              disabled={restoring}
              onChange={handleRestoreFile}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Isolated Demo Data Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
          <FlaskConical className="w-5 h-5 text-amber-700" />
          <h2 className="text-base font-bold text-[#0F294A]">{t.settings.demoSectionTitle}</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{t.settings.demoSectionDesc}</p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={seedingDemo}
            onClick={onSeedDemo}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg"
          >
            <FlaskConical className="w-4 h-4" />
            <span>{seedingDemo ? t.common.loading : t.dataMode.loadDemoBtn}</span>
          </button>
          <button
            type="button"
            onClick={onClearDemo}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-red-300 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.dataMode.clearDemoBtn}</span>
          </button>
        </div>
      </div>

      {/* Deployment & Auth Instructions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs text-slate-700 leading-relaxed">
        <h2 className="text-base font-bold text-[#0F294A]">{t.settings.deployChecklistTitle}</h2>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>
            <strong>Trusted Initial Admin Bootstrap:</strong> The official Admin account (<code>dsmanthai26@gmail.com</code>) is verified via <code>/api/auth/bootstrap-admin</code> and provisioned as <code>ADMIN</code> without any public Admin signup option.
          </li>
          <li>
            <strong>Enable Email/Password &amp; Google Sign-In:</strong> In Firebase Console → Authentication → Sign-in method, ensure both <em>Google</em> and <em>Email/Password</em> are enabled so staff created with usernames and passwords can sign in.
          </li>
          <li>
            <strong>Atomic Transactions &amp; Firestore Security Rules:</strong> All deposits and payments execute inside Firestore <code>runTransaction</code> with server validation (<code>/api/financial/validate</code>) and database-level negative-balance enforcement in <code>firestore.rules</code>.
          </li>
          <li>
            <strong>Production Build &amp; Server Start:</strong> Build with <code>npm run build</code> and serve via <code>npm start</code> (<code>node server.ts</code>).
          </li>
        </ol>
      </div>
    </div>
  );
}
