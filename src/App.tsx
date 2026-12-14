import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, signOutStaff, testConnection } from './lib/firebase';
import {
  clearAllDemoRecords,
  resolveOrProvisionCurrentUserProfile,
  subscribeAppSettings,
  subscribeBankDeposits,
  subscribeBeneficiaries,
  subscribeGNDivisions,
  subscribePaymentTransactions,
  subscribeSamurdhiBanks,
  updateUserLanguagePreference,
} from './services/firestoreService';
import { seedIsolatedDemoDataset } from './services/demoData';
import type {
  AppSettings,
  BankDeposit,
  Beneficiary,
  GNDivision,
  Language,
  NavSection,
  PaymentTransaction,
  SamurdhiBank,
  UserProfile,
} from './types/domain';
import { computeBeneficiarySummaries } from './utils/format';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import {
  BeneficiaryListView,
  BeneficiaryRegistrationView,
} from './components/BeneficiarySection';
import { DepositsSection } from './components/DepositsSection';
import { PaymentEntryView, PaymentHistoryView } from './components/PaymentsSection';
import { ReportsSection } from './components/ReportsSection';
import { GNDivisionSection, SamurdhiBankSection } from './components/MasterDataSection';
import {
  AuditLogsView,
  SettingsView,
  UserManagementView,
} from './components/AdminSections';

function MainApp() {
  // Default language: Tamil ('ta')
  const [lang, setLang] = useState<Language>('ta');
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authBlockReason, setAuthBlockReason] = useState<
    'NONE' | 'UNAUTHORIZED' | 'INACTIVE' | 'UNVERIFIED'
  >('NONE');
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  // Contextual navigation states
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [preselectedBenId, setPreselectedBenId] = useState<string | null>(null);

  // Live Firestore collections
  const [gnDivisions, setGnDivisions] = useState<GNDivision[]>([]);
  const [samurdhiBanks, setSamurdhiBanks] = useState<SamurdhiBank[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [deposits, setDeposits] = useState<BankDeposit[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    void testConnection();
  }, []);

  const syncCurrentUser = useCallback(async () => {
    if (!auth.currentUser) {
      setCurrentUser(null);
      setFirebaseEmail(null);
      setAuthBlockReason('NONE');
      setAuthReady(true);
      return;
    }

    setFirebaseEmail(auth.currentUser.email || null);
    const resolved = await resolveOrProvisionCurrentUserProfile();
    if (resolved.status === 'ACTIVE' && resolved.profile) {
      setCurrentUser(resolved.profile);
      if (
        resolved.profile.languagePreference === 'ta' ||
        resolved.profile.languagePreference === 'en'
      ) {
        setLang(resolved.profile.languagePreference);
      }
      setAuthBlockReason('NONE');
    } else {
      setCurrentUser(null);
      setAuthBlockReason(resolved.status === 'ACTIVE' ? 'NONE' : resolved.status);
    }
    setAuthReady(true);
  }, []);

  const handleChangeLang = useCallback(
    (newLang: Language) => {
      setLang(newLang);
      if (currentUser) {
        setCurrentUser((prev) =>
          prev ? { ...prev, languagePreference: newLang } : prev,
        );
        void updateUserLanguagePreference(currentUser.uid, newLang);
      }
    },
    [currentUser],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => {
      void syncCurrentUser();
    });
    return unsub;
  }, [syncCurrentUser]);

  // Subscribe to Firestore collections only once auth is ready & user is active
  const currentUid = currentUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !currentUid) return;

    const unsubs = [
      subscribeGNDivisions(setGnDivisions),
      subscribeSamurdhiBanks(setSamurdhiBanks),
      subscribeBeneficiaries(setBeneficiaries),
      subscribeBankDeposits(setDeposits),
      subscribePaymentTransactions(setPayments),
      subscribeAppSettings((settings) => {
        setAppSettings(settings);
      }),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, currentUid]);

  // Strict isolation: filter records by Live vs Demo Mode
  const modeBeneficiaries = useMemo(
    () => beneficiaries.filter((b) => b.isDemo === isDemoMode && !b.isDeleted),
    [beneficiaries, isDemoMode],
  );
  const modeDeposits = useMemo(
    () => deposits.filter((d) => d.isDemo === isDemoMode),
    [deposits, isDemoMode],
  );
  const modePayments = useMemo(
    () => payments.filter((p) => p.isDemo === isDemoMode),
    [payments, isDemoMode],
  );

  const summaries = useMemo(
    () => computeBeneficiarySummaries(modeBeneficiaries, modeDeposits, modePayments),
    [modeBeneficiaries, modeDeposits, modePayments],
  );

  const handleSeedDemo = async () => {
    if (!currentUser || currentUser.role !== 'ADMIN') return;
    setSeedingDemo(true);
    try {
      await seedIsolatedDemoDataset(currentUser);
      setIsDemoMode(true);
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleClearDemo = async () => {
    if (!currentUser || currentUser.role !== 'ADMIN') return;
    setSeedingDemo(true);
    try {
      await clearAllDemoRecords(currentUser);
      setIsDemoMode(false);
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleLogout = async () => {
    await signOutStaff();
    setCurrentUser(null);
    setActiveSection('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0F294A] flex items-center justify-center p-6">
        <div className="text-center text-white space-y-3">
          <div className="w-10 h-10 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
          <div className="text-sm font-medium">
            {lang === 'ta' ? 'முறைமை தயாராகிறது...' : 'Initializing system...'}
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        lang={lang}
        onChangeLang={setLang}
        authBlockReason={authBlockReason}
        currentUserEmail={firebaseEmail}
        onAuthSuccess={syncCurrentUser}
      />
    );
  }

  const isAdmin = currentUser.role === 'ADMIN';

  return (
    <AppShell
      lang={lang}
      onChangeLang={handleChangeLang}
      activeSection={activeSection}
      onSelectSection={(sec) => {
        if (sec !== 'beneficiary_register') setEditingBeneficiary(null);
        setActiveSection(sec);
      }}
      user={currentUser}
      isDemoMode={isDemoMode}
      onToggleDemoMode={(val) => {
        setIsDemoMode(val);
        setSelectedProfileId(null);
        setPreselectedBenId(null);
      }}
      onLogout={handleLogout}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          lang={lang}
          user={currentUser}
          summaries={summaries}
          deposits={modeDeposits}
          payments={modePayments}
          isDemoMode={isDemoMode}
          onNavigate={setActiveSection}
          onOpenBeneficiaryProfile={(id) => {
            setSelectedProfileId(id);
            setActiveSection('beneficiary_list');
          }}
          onSeedDemo={handleSeedDemo}
          seedingDemo={seedingDemo}
        />
      )}

      {activeSection === 'beneficiary_register' && (
        <BeneficiaryRegistrationView
          lang={lang}
          user={currentUser}
          isDemoMode={isDemoMode}
          idPrefix={appSettings?.beneficiaryIdPrefix || 'MW-DTH'}
          allBeneficiaries={beneficiaries}
          gnDivisions={gnDivisions}
          samurdhiBanks={samurdhiBanks}
          editingBeneficiary={editingBeneficiary}
          onDoneEditing={() => {
            setEditingBeneficiary(null);
            setActiveSection('beneficiary_list');
          }}
          onRegistered={(id) => {
            setSelectedProfileId(id);
          }}
        />
      )}

      {activeSection === 'beneficiary_list' && (
        <BeneficiaryListView
          lang={lang}
          user={currentUser}
          summaries={summaries}
          gnDivisions={gnDivisions}
          samurdhiBanks={samurdhiBanks}
          isDemoMode={isDemoMode}
          selectedProfileId={selectedProfileId}
          onSelectProfileId={setSelectedProfileId}
          onEditBeneficiary={(ben) => {
            setEditingBeneficiary(ben);
            setActiveSection('beneficiary_register');
          }}
          onGoToPayment={(id) => {
            setPreselectedBenId(id);
            setActiveSection('payment_entry');
          }}
          onGoToDeposit={(id) => {
            setPreselectedBenId(id);
            setActiveSection('deposits');
          }}
        />
      )}

      {activeSection === 'deposits' && (
        <DepositsSection
          lang={lang}
          user={currentUser}
          summaries={summaries}
          deposits={modeDeposits}
          preselectedBeneficiaryId={preselectedBenId}
        />
      )}

      {activeSection === 'payment_entry' && (
        <PaymentEntryView
          lang={lang}
          user={currentUser}
          summaries={summaries}
          preselectedBeneficiaryId={preselectedBenId}
        />
      )}

      {activeSection === 'payment_history' && (
        <PaymentHistoryView
          lang={lang}
          user={currentUser}
          payments={modePayments}
          summaries={summaries}
        />
      )}

      {activeSection === 'reports' && (
        <ReportsSection
          lang={lang}
          summaries={summaries}
          deposits={modeDeposits}
          payments={modePayments}
          gnDivisions={gnDivisions}
          samurdhiBanks={samurdhiBanks}
          isDemoMode={isDemoMode}
        />
      )}

      {activeSection === 'gn_divisions' && (
        <GNDivisionSection
          lang={lang}
          user={currentUser}
          gnDivisions={gnDivisions}
          isDemoMode={isDemoMode}
        />
      )}

      {activeSection === 'samurdhi_banks' && (
        <SamurdhiBankSection
          lang={lang}
          user={currentUser}
          samurdhiBanks={samurdhiBanks}
          isDemoMode={isDemoMode}
        />
      )}

      {activeSection === 'users' && isAdmin && (
        <UserManagementView lang={lang} currentUser={currentUser} />
      )}

      {activeSection === 'audit_logs' && isAdmin && <AuditLogsView lang={lang} />}

      {activeSection === 'settings' && isAdmin && (
        <SettingsView
          lang={lang}
          currentUser={currentUser}
          settings={appSettings}
          gnDivisions={gnDivisions}
          samurdhiBanks={samurdhiBanks}
          beneficiaries={beneficiaries}
          deposits={deposits}
          payments={payments}
          onSeedDemo={handleSeedDemo}
          onClearDemo={handleClearDemo}
          seedingDemo={seedingDemo}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
