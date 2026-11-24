import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Cpu,
  Database,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
import {
  createInstitution,
  developerUpdateInstitutionStatus,
  developerUpdateUserAccount,
  ensurePlatformOwnerAdminRecord,
  fetchDeveloperConfig,
  listAllUsersForDeveloper,
  listAuditLogs,
  listInstitutions,
  recordAuditLog,
  saveDeveloperConfig,
} from '../lib/firestoreService';
import {
  TEACHER_LEVEL_LABELS,
  type AuditLog,
  type Institution,
  type SystemConfig,
  type TeacherLevel,
  type UserAccount,
  type UserRole,
} from '../types/prowessify';

type DevTab =
  | 'overview'
  | 'users'
  | 'schools'
  | 'roles'
  | 'analytics'
  | 'ai'
  | 'system';

interface AiTelemetrySnapshot {
  totalRequests: number;
  analyzeRequests: number;
  tutorRequests: number;
  careerRequests: number;
  errorCount: number;
  lastModelUsed: string;
  averageLatencyMs: number;
  serverUptimeSeconds: number;
  geminiConfigured: boolean;
  recentErrors: { timestamp: string; endpoint: string; message: string }[];
}

interface DeveloperConsoleAppProps {
  firebaseUser: User | null;
  onSignInDeveloperGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onReturnToPublicApp: () => void;
}

export const DeveloperConsoleApp: React.FC<DeveloperConsoleAppProps> = ({
  firebaseUser,
  onSignInDeveloperGoogle,
  onSignOut,
  onReturnToPublicApp,
}) => {
  const isOwnerEmail =
    Boolean(firebaseUser?.email) &&
    firebaseUser!.email!.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    firebaseUser!.emailVerified;

  const [devConfig, setDevConfig] = useState<SystemConfig | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<DevTab>('overview');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [telemetry, setTelemetry] = useState<AiTelemetrySnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Filters & forms
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedUser, setSelectedUser] = useState<UserAccount | null>(null);

  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolType, setNewSchoolType] = useState<Institution['type']>('Secondary');
  const [newSchoolRegion, setNewSchoolRegion] = useState('Nairobi');
  const [newSchoolCountry, setNewSchoolCountry] = useState('Kenya');

  const [aiThreshold, setAiThreshold] = useState<number>(65);
  const [aiModelName, setAiModelName] = useState<string>('gemini-4-hydrogen');
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);

  // Load MFA config once platform owner email is authenticated
  useEffect(() => {
    if (!isOwnerEmail || !firebaseUser) {
      setConfigLoaded(false);
      setDevToken(null);
      return;
    }
    let mounted = true;
    (async () => {
      try {
        await ensurePlatformOwnerAdminRecord(firebaseUser.uid, firebaseUser.email!);
        const cfg = await fetchDeveloperConfig();
        if (mounted) {
          setDevConfig(cfg);
          if (cfg?.aiAdvisoryThreshold !== undefined) setAiThreshold(cfg.aiAdvisoryThreshold);
          if (cfg?.aiModel) setAiModelName(cfg.aiModel);
          if (cfg?.maintenanceMode !== undefined) setMaintenanceMode(cfg.maintenanceMode);
          setConfigLoaded(true);
        }
      } catch (err: unknown) {
        if (mounted) {
          setMfaError(err instanceof Error ? err.message : 'Unable to load developer security configuration.');
          setConfigLoaded(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isOwnerEmail, firebaseUser?.uid]);

  const loadConsoleData = async (tokenOverride?: string) => {
    const activeToken = tokenOverride || devToken;
    if (!activeToken) return;
    setLoadingData(true);
    try {
      const [allUsers, allInsts, logs, telResp] = await Promise.all([
        listAllUsersForDeveloper(),
        listInstitutions(),
        listAuditLogs(),
        fetch('/api/developer/telemetry', {
          headers: { 'x-prowessify-dev-token': activeToken },
        }).then((r) => (r.ok ? r.json() : null)),
      ]);
      setUsers(allUsers);
      setInstitutions(allInsts);
      setAuditLogs(logs);
      if (telResp) setTelemetry(telResp);
    } catch (err: unknown) {
      setMfaError(err instanceof Error ? err.message : 'Failed to load platform governance data.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (devToken) {
      loadConsoleData(devToken);
    }
  }, [devToken]);

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.email) return;
    if (pinInput.length < 6) {
      setMfaError('Security PIN must be at least 6 characters.');
      return;
    }
    if (pinInput !== confirmPinInput) {
      setMfaError('Security PIN confirmation does not match.');
      return;
    }
    setMfaBusy(true);
    setMfaError(null);
    try {
      const hashResp = await fetch('/api/developer/hash-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: firebaseUser.email, pin: pinInput }),
      });
      const hashData = await hashResp.json();
      if (!hashResp.ok) throw new Error(hashData.error || 'Unable to configure MFA PIN.');

      await saveDeveloperConfig({
        mfaPinHash: hashData.mfaPinHash,
        aiModel: 'gemini-4-hydrogen',
        aiAdvisoryThreshold: 65,
        maintenanceMode: false,
      });

      const verifyResp = await fetch('/api/developer/verify-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: firebaseUser.email,
          uid: firebaseUser.uid,
          pin: pinInput,
          expectedHash: hashData.mfaPinHash,
        }),
      });
      const verifyData = await verifyResp.json();
      if (!verifyResp.ok) throw new Error(verifyData.error || 'Unable to verify MFA session.');

      setDevConfig((prev) => ({ ...(prev || {}), mfaPinHash: hashData.mfaPinHash }));
      setDevToken(verifyData.token);
      setPinInput('');
      setConfirmPinInput('');
    } catch (err: unknown) {
      setMfaError(err instanceof Error ? err.message : 'MFA configuration failed.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.email || !devConfig?.mfaPinHash) return;
    setMfaBusy(true);
    setMfaError(null);
    try {
      const resp = await fetch('/api/developer/verify-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: firebaseUser.email,
          uid: firebaseUser.uid,
          pin: pinInput,
          expectedHash: devConfig.mfaPinHash,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'MFA PIN rejected.');
      setDevToken(data.token);
      setPinInput('');
    } catch (err: unknown) {
      setMfaError(err instanceof Error ? err.message : 'MFA verification failed.');
    } finally {
      setMfaBusy(false);
    }
  };

  // --- GATE 1: Unauthenticated or Unauthorized User ---
  if (!firebaseUser || !isOwnerEmail) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-6">
        <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-sm font-bold tracking-tight">
            <Shield className="w-4 h-4 text-sky-400" />
            <span>Prowessify Developer Console</span>
          </div>
          <button
            type="button"
            onClick={onReturnToPublicApp}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Public Application
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-400">RESTRICTED PLATFORM GOVERNANCE</p>
            <h1 className="text-2xl font-bold text-white">Developer Console Sign-In</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              This private administration plane is isolated from the public Prowessify application. Only the verified Platform Owner credential is authorized; School Principals and Administrators do not have access.
            </p>
          </div>

          {firebaseUser && !isOwnerEmail && (
            <div className="p-4 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-200 space-y-2">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-400" />
                Unauthorized Account ({firebaseUser.email})
              </p>
              <p>
                Signed-in session does not match the authorized Platform Owner identity. Sign out or return to the public Prowessify dashboard.
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 bg-red-800 text-white rounded hover:bg-red-700 cursor-pointer"
              >
                Sign Out Current Account
              </button>
            </div>
          )}

          {mfaError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-200">
              {mfaError}
            </div>
          )}

          <button
            type="button"
            onClick={onSignInDeveloperGoogle}
            className="w-full py-2.5 px-4 bg-sky-600 text-white text-sm font-semibold rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
          >
            Authenticate Platform Owner via Google
          </button>
        </div>

        <div className="text-center text-xs text-slate-600 font-mono">
          Isolated Backend Governance · Audit-Logged Session
        </div>
      </div>
    );
  }

  // --- GATE 2: MFA Security PIN Challenge / Initial Setup ---
  if (!configLoaded || !devToken) {
    const needsSetup = configLoaded && !devConfig?.mfaPinHash;
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center p-6">
        <div className="max-w-md w-full mx-auto bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-400">SECOND-FACTOR VERIFICATION</p>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-sky-400" />
              {needsSetup ? 'Initialize Developer MFA PIN' : 'Enter Developer Security PIN'}
            </h1>
            <p className="text-xs text-slate-400">
              Authenticated as <span className="font-mono text-slate-200">{firebaseUser.email}</span>
            </p>
          </div>

          {mfaError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-200">
              {mfaError}
            </div>
          )}

          {!configLoaded ? (
            <p className="text-sm text-slate-400">Loading cryptographic MFA policy...</p>
          ) : needsSetup ? (
            <form onSubmit={handleSetupPin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Create Console Security PIN (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Confirm Security PIN
                </label>
                <input
                  type="password"
                  required
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <button
                type="submit"
                disabled={mfaBusy}
                className="w-full py-2.5 px-4 bg-sky-600 text-white text-sm font-semibold rounded-lg hover:bg-sky-500 disabled:opacity-60 cursor-pointer"
              >
                {mfaBusy ? 'Securing Console...' : 'Save MFA PIN & Unlock Console'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Developer Console MFA PIN
                </label>
                <input
                  type="password"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter MFA PIN"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <button
                type="submit"
                disabled={mfaBusy}
                className="w-full py-2.5 px-4 bg-sky-600 text-white text-sm font-semibold rounded-lg hover:bg-sky-500 disabled:opacity-60 cursor-pointer"
              >
                {mfaBusy ? 'Verifying...' : 'Verify MFA & Enter Console'}
              </button>
            </form>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
            <button type="button" onClick={onReturnToPublicApp} className="hover:text-white cursor-pointer">
              Public App
            </button>
            <button type="button" onClick={onSignOut} className="hover:text-white cursor-pointer">
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED PRIVATE DEVELOPER CONSOLE ---
  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.institutionName || '').toLowerCase().includes(q);
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    const matchesStatus =
      statusFilter === 'ALL' ||
      u.accountStatus === statusFilter ||
      u.verificationStatus === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const roleCounts = {
    student: users.filter((u) => u.role === 'student').length,
    parent: users.filter((u) => u.role === 'parent').length,
    teacher: users.filter((u) => u.role === 'teacher').length,
    school_admin: users.filter((u) => u.role === 'school_admin').length,
    platform_owner: users.filter((u) => u.role === 'platform_owner').length,
  };

  const countryDistribution = Array.from(
    users.reduce((acc, u) => {
      const c = u.country || 'Unspecified';
      acc.set(c, (acc.get(c) || 0) + 1);
      return acc;
    }, new Map<string, number>())
  ).sort((a, b) => b[1] - a[1]);

  const navTabs: { id: DevTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Platform Overview', icon: Activity },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'schools', label: 'School Management', icon: Building2 },
    { id: 'roles', label: 'Roles & Audit Logs', icon: Lock },
    { id: 'analytics', label: 'Platform Analytics', icon: Database },
    { id: 'ai', label: 'AI Management', icon: Cpu },
    { id: 'system', label: 'System Config', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <Shield className="w-5 h-5 text-sky-400" />
            <div>
              <span className="text-base font-bold text-white whitespace-nowrap">
                Prowessify Developer Console
              </span>
              <span className="hidden sm:inline text-xs text-slate-400 ml-2 font-mono">
                SUPER_ADMIN
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => loadConsoleData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync
            </button>
            <button
              type="button"
              onClick={onReturnToPublicApp}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Public App
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-300 border border-red-900/60 rounded-lg hover:bg-red-950 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit Console
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 pb-2 flex items-center gap-1 overflow-x-auto">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-6">
        {actionBanner && (
          <div className="p-3.5 bg-sky-950/60 border border-sky-800 rounded-lg text-xs text-sky-200 flex items-center justify-between">
            <span>{actionBanner}</span>
            <button type="button" onClick={() => setActionBanner(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {loadingData && users.length === 0 ? (
          <div className="p-12 bg-slate-900 border border-slate-800 rounded-xl text-center text-sm text-slate-400">
            Synchronizing platform governance datasets...
          </div>
        ) : (
          <>
            {/* 1. PLATFORM OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Total Users</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {users.length}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Students</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-1">
                      {roleCounts.student}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Parents · Teachers</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {roleCounts.parent} · {roleCounts.teacher}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Schools Registered</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                      {institutions.length}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 col-span-2 lg:col-span-1">
                    <p className="text-xs text-slate-400">Pending Verifications</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
                      {users.filter((u) => u.verificationStatus === 'pending').length +
                        institutions.filter((i) => i.status === 'pending').length}
                    </p>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">Pending Account Verifications</h2>
                    {users.filter((u) => u.verificationStatus === 'pending').length === 0 ? (
                      <p className="text-xs text-slate-400">All user accounts are currently verified.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {users
                          .filter((u) => u.verificationStatus === 'pending')
                          .map((u) => (
                            <div
                              key={u.uid}
                              className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                            >
                              <div className="text-xs">
                                <p className="font-semibold text-white">{u.displayName}</p>
                                <p className="text-slate-400">
                                  {u.role.replace('_', ' ')} · {u.institutionName || 'Unspecified'} · {u.email}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  await developerUpdateUserAccount({
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email!,
                                    targetUid: u.uid,
                                    updates: { verificationStatus: 'verified' },
                                  });
                                  setActionBanner(`Verified ${u.displayName}.`);
                                  await loadConsoleData();
                                }}
                                className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded hover:bg-emerald-500 cursor-pointer shrink-0"
                              >
                                Approve
                              </button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">Recent Immutable Audit Events</h2>
                    {auditLogs.length === 0 ? (
                      <p className="text-xs text-slate-400">No administrative actions recorded yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {auditLogs.slice(0, 10).map((log) => (
                          <div key={log.id} className="p-2.5 rounded bg-slate-950 border border-slate-800 text-xs">
                            <div className="flex justify-between text-sky-400 font-mono">
                              <span>{log.action}</span>
                              <span>{log.targetType}</span>
                            </div>
                            <p className="text-slate-300 mt-0.5 truncate">{log.details}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">Actor: {log.actorEmail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 2. USER MANAGEMENT */}
            {activeTab === 'users' && (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap gap-3 items-center">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users by name, email, or institution..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="student">Student</option>
                    <option value="parent">Parent</option>
                    <option value="teacher">Teacher</option>
                    <option value="school_admin">School Admin</option>
                    <option value="platform_owner">Platform Owner</option>
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="pending">Pending Verification</option>
                    <option value="verified">Verified</option>
                  </select>
                </div>

                {selectedUser && (
                  <div className="bg-slate-900 border border-sky-700 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        User Inspection: {selectedUser.displayName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSelectedUser(null)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3 text-xs text-slate-300">
                      <div>Email: {selectedUser.email}</div>
                      <div>Country: {selectedUser.country || 'N/A'}</div>
                      <div>Phone: {selectedUser.phone || 'N/A'}</div>
                      <div>Institution: {selectedUser.institutionName || 'None'}</div>
                      <div>Subjects / Pos: {selectedUser.teachingSubjects || selectedUser.adminPosition || 'N/A'}</div>
                      <div>UID: <span className="font-mono">{selectedUser.uid}</span></div>
                    </div>
                  </div>
                )}

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-4 font-medium">User</th>
                        <th className="py-2 pr-4 font-medium">Role</th>
                        <th className="py-2 pr-4 font-medium">Verification</th>
                        <th className="py-2 pr-4 font-medium">Status</th>
                        <th className="py-2 text-right font-medium">Governance Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-slate-800/40">
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-white">{u.displayName}</p>
                            <p className="text-slate-400">{u.email}</p>
                          </td>
                          <td className="py-3 pr-4 text-slate-300">
                            {u.role.replace('_', ' ')}
                            {u.teacherLevel ? ` (L${u.teacherLevel})` : ''}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={
                                u.verificationStatus === 'verified'
                                  ? 'text-emerald-400'
                                  : u.verificationStatus === 'pending'
                                    ? 'text-amber-400'
                                    : 'text-red-400'
                              }
                            >
                              {u.verificationStatus}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={
                                u.accountStatus === 'active' ? 'text-sky-400' : 'text-red-400 font-semibold'
                              }
                            >
                              {u.accountStatus}
                            </span>
                          </td>
                          <td className="py-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => setSelectedUser(u)}
                              className="px-2.5 py-1 border border-slate-700 rounded text-slate-300 hover:bg-slate-800 cursor-pointer"
                            >
                              Inspect
                            </button>
                            {u.verificationStatus !== 'verified' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await developerUpdateUserAccount({
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email!,
                                    targetUid: u.uid,
                                    updates: { verificationStatus: 'verified' },
                                  });
                                  await loadConsoleData();
                                }}
                                className="px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-600 cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                            {u.uid !== firebaseUser.uid && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus =
                                    u.accountStatus === 'active' ? 'suspended' : 'active';
                                  await developerUpdateUserAccount({
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email!,
                                    targetUid: u.uid,
                                    updates: { accountStatus: nextStatus },
                                  });
                                  setActionBanner(
                                    `${u.displayName} account set to ${nextStatus}.`
                                  );
                                  await loadConsoleData();
                                }}
                                className={`px-2.5 py-1 rounded cursor-pointer ${
                                  u.accountStatus === 'active'
                                    ? 'bg-red-900/80 text-red-100 hover:bg-red-800'
                                    : 'bg-sky-700 text-white hover:bg-sky-600'
                                }`}
                              >
                                {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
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

            {/* 3. SCHOOL MANAGEMENT */}
            {activeTab === 'schools' && (
              <div className="space-y-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newSchoolName.trim()) return;
                    const id = await createInstitution({
                      name: newSchoolName,
                      type: newSchoolType,
                      region: newSchoolRegion,
                      country: newSchoolCountry,
                      status: 'verified',
                      createdBy: firebaseUser.uid,
                    });
                    await recordAuditLog({
                      actorUid: firebaseUser.uid,
                      actorEmail: firebaseUser.email!,
                      action: 'INSTITUTION_REGISTERED',
                      targetType: 'institution',
                      targetId: id,
                      details: `Registered verified institution ${newSchoolName}`,
                    });
                    setNewSchoolName('');
                    setActionBanner('Institution registered and verified.');
                    await loadConsoleData();
                  }}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5 grid sm:grid-cols-5 gap-3 items-end"
                >
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">School Name</label>
                    <input
                      type="text"
                      required
                      value={newSchoolName}
                      onChange={(e) => setNewSchoolName(e.target.value)}
                      placeholder="e.g., Mombasa Marine High School"
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Type</label>
                    <select
                      value={newSchoolType}
                      onChange={(e) => setNewSchoolType(e.target.value as Institution['type'])}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    >
                      <option value="Primary">Primary</option>
                      <option value="Secondary">Secondary</option>
                      <option value="High School">High School</option>
                      <option value="University">University</option>
                      <option value="Academy">Academy</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Region</label>
                    <input
                      type="text"
                      required
                      value={newSchoolRegion}
                      onChange={(e) => setNewSchoolRegion(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2 px-4 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-500 cursor-pointer"
                  >
                    Register School
                  </button>
                </form>

                <div className="grid md:grid-cols-2 gap-4">
                  {institutions.map((inst) => (
                    <div
                      key={inst.id}
                      className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-sky-400">{inst.schoolCode || inst.id}</span>
                          <span
                            className={
                              inst.status === 'verified'
                                ? 'text-emerald-400'
                                : inst.status === 'pending'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }
                          >
                            {inst.status}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1">{inst.name}</h3>
                        <p className="text-xs text-slate-400">
                          {inst.type} · {inst.region}, {inst.country || 'Kenya'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={async () => {
                            await developerUpdateInstitutionStatus({
                              actorUid: firebaseUser.uid,
                              actorEmail: firebaseUser.email!,
                              institutionId: inst.id,
                              status: 'verified',
                            });
                            await loadConsoleData();
                          }}
                          className="px-3 py-1.5 bg-emerald-700 text-white text-xs rounded hover:bg-emerald-600 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await developerUpdateInstitutionStatus({
                              actorUid: firebaseUser.uid,
                              actorEmail: firebaseUser.email!,
                              institutionId: inst.id,
                              status: inst.status === 'suspended' ? 'verified' : 'suspended',
                            });
                            await loadConsoleData();
                          }}
                          className="px-3 py-1.5 bg-slate-800 text-slate-200 text-xs rounded hover:bg-slate-700 cursor-pointer"
                        >
                          {inst.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. ROLES & PERMISSIONS + AUDIT LOGS */}
            {activeTab === 'roles' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 overflow-x-auto">
                  <h2 className="text-sm font-bold text-white">
                    Role & Teacher Hierarchy Assignments
                  </h2>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-4 font-medium">User</th>
                        <th className="py-2 pr-4 font-medium">Assigned Role</th>
                        <th className="py-2 pr-4 font-medium">Teacher Tier (1-5)</th>
                        <th className="py-2 pr-4 font-medium">Institution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {users.map((u) => (
                        <tr key={u.uid}>
                          <td className="py-3 pr-4">
                            <span className="font-semibold text-white">{u.displayName}</span>
                            <div className="text-slate-400">{u.email}</div>
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.role}
                              disabled={u.uid === firebaseUser.uid}
                              onChange={async (e) => {
                                await developerUpdateUserAccount({
                                  actorUid: firebaseUser.uid,
                                  actorEmail: firebaseUser.email!,
                                  targetUid: u.uid,
                                  updates: { role: e.target.value as UserRole },
                                });
                                await loadConsoleData();
                              }}
                              className="px-2 py-1 bg-slate-950 border border-slate-700 rounded text-white"
                            >
                              <option value="student">student</option>
                              <option value="parent">parent</option>
                              <option value="teacher">teacher</option>
                              <option value="school_admin">school_admin</option>
                              <option value="platform_owner">platform_owner</option>
                            </select>
                          </td>
                          <td className="py-3 pr-4">
                            {u.role === 'teacher' ? (
                              <select
                                value={u.teacherLevel || 1}
                                onChange={async (e) => {
                                  await developerUpdateUserAccount({
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email!,
                                    targetUid: u.uid,
                                    updates: {
                                      teacherLevel: Number(e.target.value) as TeacherLevel,
                                    },
                                  });
                                  await loadConsoleData();
                                }}
                                className="px-2 py-1 bg-slate-950 border border-slate-700 rounded text-white"
                              >
                                {([1, 2, 3, 4, 5] as TeacherLevel[]).map((lvl) => (
                                  <option key={lvl} value={lvl}>
                                    {TEACHER_LEVEL_LABELS[lvl]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-slate-500">N/A</span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.institutionId || ''}
                              onChange={async (e) => {
                                const inst = institutions.find((i) => i.id === e.target.value);
                                await developerUpdateUserAccount({
                                  actorUid: firebaseUser.uid,
                                  actorEmail: firebaseUser.email!,
                                  targetUid: u.uid,
                                  updates: {
                                    institutionId: e.target.value,
                                    institutionName: inst?.name || '',
                                  },
                                });
                                await loadConsoleData();
                              }}
                              className="px-2 py-1 bg-slate-950 border border-slate-700 rounded text-white max-w-[200px]"
                            >
                              <option value="">Unassigned</option>
                              {institutions.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 5. PLATFORM ANALYTICS */}
            {activeTab === 'analytics' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">User Distribution by Role</h2>
                  <div className="space-y-3 text-xs">
                    {Object.entries(roleCounts).map(([role, count]) => {
                      const pct = users.length > 0 ? Math.round((count / users.length) * 100) : 0;
                      return (
                        <div key={role} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-300 capitalize">{role.replace('_', ' ')}</span>
                            <span className="font-mono tabular-nums text-white">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-sky-500 rounded-full"
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">Geographic Distribution</h2>
                  <div className="space-y-2.5 text-xs">
                    {countryDistribution.map(([country, count]) => (
                      <div
                        key={country}
                        className="flex items-center justify-between p-2.5 rounded bg-slate-950 border border-slate-800"
                      >
                        <span className="text-slate-300">{country}</span>
                        <span className="font-mono tabular-nums text-sky-400">{count} accounts</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 6. AI MANAGEMENT */}
            {activeTab === 'ai' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Total AI Requests</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {telemetry?.totalRequests ?? 0}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Avg AI Latency</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-1">
                      {telemetry?.averageLatencyMs ?? 0} ms
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">Analyze · Tutor · Career</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-white mt-2">
                      {telemetry?.analyzeRequests ?? 0} · {telemetry?.tutorRequests ?? 0} · {telemetry?.careerRequests ?? 0}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                    <p className="text-xs text-slate-400">AI Error Count</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
                      {telemetry?.errorCount ?? 0}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">AI Model & Advisory Threshold Config</h2>
                  <div className="grid sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block text-slate-400 mb-1">Active Gemini Model Alias</label>
                      <input
                        type="text"
                        value={aiModelName}
                        onChange={(e) => setAiModelName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">
                        Academic Support Flag Threshold ({aiThreshold}%)
                      </label>
                      <input
                        type="range"
                        min="40"
                        max="85"
                        value={aiThreshold}
                        onChange={(e) => setAiThreshold(Number(e.target.value))}
                        className="w-full mt-2"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveDeveloperConfig({
                        aiModel: aiModelName,
                        aiAdvisoryThreshold: aiThreshold,
                      });
                      await recordAuditLog({
                        actorUid: firebaseUser.uid,
                        actorEmail: firebaseUser.email!,
                        action: 'AI_CONFIG_UPDATED',
                        targetType: 'systemConfig',
                        targetId: 'developerSecurity',
                        details: `Model=${aiModelName}, Threshold=${aiThreshold}`,
                      });
                      setActionBanner('AI configuration saved.');
                      await loadConsoleData();
                    }}
                    className="px-4 py-2 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-500 cursor-pointer"
                  >
                    Save AI Configuration
                  </button>
                </div>
              </div>
            )}

            {/* 7. SYSTEM MANAGEMENT */}
            {activeTab === 'system' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">Platform Operational Controls</h2>
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-xs">
                      <p className="font-semibold text-white">Public Maintenance Mode</p>
                      <p className="text-slate-400">
                        Gemini Key Configured: {telemetry?.geminiConfigured ? 'Yes' : 'No'} · Uptime: {telemetry?.serverUptimeSeconds ?? 0}s
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = !maintenanceMode;
                        setMaintenanceMode(next);
                        await saveDeveloperConfig({ maintenanceMode: next });
                        await recordAuditLog({
                          actorUid: firebaseUser.uid,
                          actorEmail: firebaseUser.email!,
                          action: 'MAINTENANCE_MODE_TOGGLE',
                          targetType: 'systemConfig',
                          targetId: 'developerSecurity',
                          details: `Maintenance mode set to ${next}`,
                        });
                        setActionBanner(`Maintenance mode ${next ? 'enabled' : 'disabled'}.`);
                      }}
                      className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                        maintenanceMode ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      {maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
                  <h2 className="text-sm font-bold text-white">Full Security & Governance Audit Trail</h2>
                  <div className="max-h-96 overflow-y-auto space-y-2">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                        <div className="flex justify-between font-mono text-sky-400">
                          <span>{log.action}</span>
                          <span>{log.targetType}: {log.targetId}</span>
                        </div>
                        <p className="text-slate-300 mt-1">{log.details}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">By {log.actorEmail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
