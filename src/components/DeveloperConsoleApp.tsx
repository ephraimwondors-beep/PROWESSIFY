import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Building2,
  Copy,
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
import {
  bootstrapPlatformOwner,
  createInstitution,
  developerResetUserPassword,
  developerUpdateInstitutionStatus,
  developerUpdateUserAccount,
  disableDeveloperTotp,
  enableDeveloperTotp,
  fetchAuditLogsPage,
  fetchDeveloperAuthAnalytics,
  fetchDeveloperBootstrapStatus,
  fetchDeveloperConfig,
  fetchDeveloperDbHealth,
  fetchDeveloperUsersPage,
  fetchFirebaseConfigStatus,
  getClientSessionHeaders,
  initiateDeveloperTotpSetup,
  listDeveloperPasswordResetRequests,
  resolveApiUrl,
  listInstitutions,
  loginDeveloperOwner,
  PLATFORM_OWNER_EMAIL,
  resetDeveloperAccess,
  runDeveloperDbMaintenance,
  saveDeveloperConfig,
  setupDeveloperPin,
  verifyDeveloperPin,
  type PasswordResetRequestItem,
} from '../lib/apiClient';
import { firebaseSignInWithGoogle, isFirebaseConfigured } from '../lib/firebase';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import { DeveloperEcosystemTabs } from './expansion/DeveloperEcosystemTabs';
import { DeveloperAiConsole } from './DeveloperAiConsole';
import {
  TEACHER_LEVEL_LABELS,
  type AuditLog,
  type AuthFunnelAnalyticsSummary,
  type DatabaseStorageMetrics,
  type FirebaseConfigStatus,
  type Institution,
  type TeacherLevel,
  type UserAccount,
  type UserRole,
} from '../types/prowessify';

type DevTab =
  | 'overview'
  | 'users'
  | 'schools'
  | 'roles'
  | 'auth_analytics'
  | 'analytics'
  | 'ai'
  | 'ecosystem_flags'
  | 'integrations_api'
  | 'incidents_research'
  | 'data_quality'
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
  inferenceConfigured: boolean;
  recentErrors: { timestamp: string; endpoint: string; message: string }[];
}

interface DeveloperConsoleAppProps {
  sessionUser: UserAccount | null;
  mfaVerified: boolean;
  onAuthenticated: (user: UserAccount, mfaVerified: boolean) => Promise<void> | void;
  onSignOut: () => Promise<void>;
  onReturnToPublicApp: () => void;
}

export const DeveloperConsoleApp: React.FC<DeveloperConsoleAppProps> = ({
  sessionUser,
  mfaVerified,
  onAuthenticated,
  onSignOut,
  onReturnToPublicApp,
}) => {
  const isOwnerSession =
    Boolean(sessionUser) &&
    sessionUser!.role === 'platform_owner' &&
    sessionUser!.email.toLowerCase() === PLATFORM_OWNER_EMAIL;

  const [bootstrapStatus, setBootstrapStatus] = useState<{
    ownerEmail: string;
    needsBootstrap: boolean;
    hasMfaPin: boolean;
    hasTotp?: boolean;
    firebaseConfigured?: boolean;
    hasResetTokenConfigured?: boolean;
    bootstrapRequiresProof?: boolean;
  } | null>(null);

  // Auth / bootstrap form state
  const [authEmail, setAuthEmail] = useState(PLATFORM_OWNER_EMAIL);
  const [authPassword, setAuthPassword] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [bootstrapRecoveryToken, setBootstrapRecoveryToken] = useState('');
  const [mfaMode, setMfaMode] = useState<'pin' | 'totp'>('pin');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Owner Password / MFA recovery drawer state (Gate 1 & Gate 2)
  const [showOwnerReset, setShowOwnerReset] = useState(false);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetConfirmPin, setResetConfirmPin] = useState('');
  const [resetRecoveryToken, setResetRecoveryToken] = useState('');
  const [resetOwnerBusy, setResetOwnerBusy] = useState(false);
  const [resetOwnerError, setResetOwnerError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DevTab>('overview');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [usersOffset, setUsersOffset] = useState(0);
  const [usersTotal, setUsersTotal] = useState(0);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditTotal, setAuditTotal] = useState(0);
  const [telemetry, setTelemetry] = useState<AiTelemetrySnapshot | null>(null);
  const [authAnalytics, setAuthAnalytics] = useState<AuthFunnelAnalyticsSummary | null>(null);
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseConfigStatus | null>(null);
  const [dbHealth, setDbHealth] = useState<DatabaseStorageMetrics | null>(null);
  const [dbBusy, setDbBusy] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [totpSetupInfo, setTotpSetupInfo] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpDisablePin, setTotpDisablePin] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Filters & forms
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedUser, setSelectedUser] = useState<UserAccount | null>(null);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequestItem[]>([]);
  const [resetModalUser, setResetModalUser] = useState<UserAccount | null>(null);
  const [customResetPassword, setCustomResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    email: string;
    temporaryPassword?: string;
  } | null>(null);
  const [copiedTempPw, setCopiedTempPw] = useState(false);

  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolType, setNewSchoolType] = useState<Institution['type']>('Secondary');
  const [newSchoolRegion, setNewSchoolRegion] = useState('Nairobi');
  const [newSchoolCountry] = useState('Kenya');

  const [aiThreshold, setAiThreshold] = useState<number>(65);
  const [aiModelName, setAiModelName] = useState<string>('prowessify-edu-core-v1');
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const status = await fetchDeveloperBootstrapStatus();
      setBootstrapStatus(status);
      if (status.hasTotp) setMfaMode('totp');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to check owner status.');
    }
  }, []);

  useEffect(() => {
    void refreshBootstrapStatus();
  }, [refreshBootstrapStatus, sessionUser?.uid, mfaVerified]);

  const PAGE_SIZE = 50;

  const loadConsoleData = useCallback(
    async (nextUsersOffset = usersOffset, nextAuditOffset = auditOffset) => {
      if (!isOwnerSession || !mfaVerified) return;
      setLoadingData(true);
      try {
        const [usersPage, allInsts, logsPage, cfg, telResp, pendingResets, authAnl, fbCfg, dbStats] =
          await Promise.all([
            fetchDeveloperUsersPage({ limit: PAGE_SIZE, offset: nextUsersOffset }),
            listInstitutions(),
            fetchAuditLogsPage({ limit: PAGE_SIZE, offset: nextAuditOffset }),
            fetchDeveloperConfig(),
            fetch(resolveApiUrl('/api/developer/telemetry'), {
              credentials: 'include',
              headers: getClientSessionHeaders(),
            }).then((r) => (r.ok ? r.json() : null)),
            listDeveloperPasswordResetRequests().catch(() => []),
            fetchDeveloperAuthAnalytics().catch(() => null),
            fetchFirebaseConfigStatus().catch(() => null),
            fetchDeveloperDbHealth().catch(() => null),
          ]);
        setUsers(usersPage.users);
        setUsersTotal(usersPage.pagination.total);
        setInstitutions(allInsts);
        setAuditLogs(logsPage.auditLogs);
        setAuditTotal(logsPage.pagination.total);
        setResetRequests(pendingResets);
        if (cfg?.aiAdvisoryThreshold !== undefined) setAiThreshold(cfg.aiAdvisoryThreshold);
        if (cfg?.aiModel) setAiModelName(cfg.aiModel);
        if (cfg?.maintenanceMode !== undefined) setMaintenanceMode(cfg.maintenanceMode);
        setTotpEnabled(Boolean(cfg?.mfaTotpEnabled));
        if (telResp) setTelemetry(telResp);
        if (authAnl) setAuthAnalytics(authAnl);
        if (fbCfg) setFirebaseStatus(fbCfg);
        if (dbStats) setDbHealth(dbStats);
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Failed to load governance data.');
      } finally {
        setLoadingData(false);
      }
    },
    [isOwnerSession, mfaVerified, usersOffset, auditOffset]
  );

  useEffect(() => {
    if (isOwnerSession && mfaVerified) {
      void loadConsoleData(usersOffset, auditOffset);
    }
  }, [isOwnerSession, mfaVerified, usersOffset, auditOffset, loadConsoleData]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authPassword.length < 8) {
      hapticError();
      setAuthError('Owner password must be at least 8 characters.');
      return;
    }
    if (pinInput.length < 6) {
      hapticError();
      setAuthError('Developer MFA PIN must be at least 6 characters.');
      return;
    }
    if (pinInput !== confirmPinInput) {
      hapticError();
      setAuthError('Security PIN confirmation does not match.');
      return;
    }
    if (bootstrapStatus?.bootstrapRequiresProof && bootstrapRecoveryToken.trim().length < 16) {
      hapticError();
      setAuthError('Enter your configured server recovery token (at least 16 characters).');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await bootstrapPlatformOwner({
        email: authEmail,
        password: authPassword,
        mfaPin: pinInput,
        ...(bootstrapRecoveryToken.trim()
          ? { recoveryToken: bootstrapRecoveryToken.trim() }
          : {}),
      });
      setAuthPassword('');
      setPinInput('');
      setConfirmPinInput('');
      setBootstrapRecoveryToken('');
      await onAuthenticated(res.user, true);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to claim owner account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await loginDeveloperOwner({ email: authEmail, password: authPassword });
      setAuthPassword('');
      await onAuthenticated(res.user, false);
      await refreshBootstrapStatus();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Developer sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionUser) return;
    if (pinInput.length < 6) {
      hapticError();
      setAuthError('Security PIN must be at least 6 characters.');
      return;
    }
    if (pinInput !== confirmPinInput) {
      hapticError();
      setAuthError('Security PIN confirmation does not match.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await setupDeveloperPin(pinInput);
      setPinInput('');
      setConfirmPinInput('');
      await onAuthenticated(sessionUser, true);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'MFA setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await verifyDeveloperPin(pinInput, mfaMode);
      setPinInput('');
      await onAuthenticated(sessionUser, true);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'MFA verification rejected.');
    } finally {
      setAuthBusy(false);
    }
  };

  const validateOwnerResetInputs = (): string | null => {
    if (resetNewPassword.length < 8) {
      return 'New owner password must be at least 8 characters.';
    }
    if (resetNewPassword !== resetConfirmPassword) {
      return 'New password and confirmation do not match.';
    }
    if (resetNewPin.length < 6) {
      return 'New MFA Security PIN must be at least 6 characters.';
    }
    if (resetNewPin !== resetConfirmPin) {
      return 'MFA Security PIN confirmation does not match.';
    }
    return null;
  };

  const clearOwnerResetForm = () => {
    setShowOwnerReset(false);
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetNewPin('');
    setResetConfirmPin('');
    setResetRecoveryToken('');
    setResetOwnerError(null);
  };

  const handleOwnerGoogleReset = async () => {
    const validationErr = validateOwnerResetInputs();
    if (validationErr) {
      hapticError();
      setResetOwnerError(validationErr);
      return;
    }
    setResetOwnerBusy(true);
    setResetOwnerError(null);
    try {
      const { idToken, user } = await firebaseSignInWithGoogle(false);
      if ((user.email || '').toLowerCase() !== PLATFORM_OWNER_EMAIL) {
        throw new Error(`Signed-in Google account (${user.email || 'unknown'}) does not match ${PLATFORM_OWNER_EMAIL}.`);
      }
      const res = await resetDeveloperAccess({
        email: PLATFORM_OWNER_EMAIL,
        newPassword: resetNewPassword,
        newMfaPin: resetNewPin,
        firebaseIdToken: idToken,
      });
      clearOwnerResetForm();
      await onAuthenticated(res.user, true);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setResetOwnerError(err instanceof Error ? err.message : 'Unable to verify Google identity for owner reset.');
    } finally {
      setResetOwnerBusy(false);
    }
  };

  const handleOwnerTokenReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateOwnerResetInputs();
    if (validationErr) {
      hapticError();
      setResetOwnerError(validationErr);
      return;
    }
    if (resetRecoveryToken.trim().length < 16) {
      hapticError();
      setResetOwnerError('Enter your configured server DEVELOPER_RESET_TOKEN (at least 16 characters).');
      return;
    }
    setResetOwnerBusy(true);
    setResetOwnerError(null);
    try {
      const res = await resetDeveloperAccess({
        email: PLATFORM_OWNER_EMAIL,
        newPassword: resetNewPassword,
        newMfaPin: resetNewPin,
        recoveryToken: resetRecoveryToken.trim(),
      });
      clearOwnerResetForm();
      await onAuthenticated(res.user, true);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setResetOwnerError(err instanceof Error ? err.message : 'Recovery token rejected.');
    } finally {
      setResetOwnerBusy(false);
    }
  };

  const renderOwnerRecoveryPanel = () => (
    <div className="p-4 rounded-2xl bg-[#0F1117] border border-[#2A2F3D] space-y-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-white">Reset Platform Owner Password &amp; MFA</p>
        <button
          type="button"
          onClick={() => {
            setShowOwnerReset(false);
            setResetOwnerError(null);
          }}
          className="text-white/60 hover:text-white cursor-pointer"
        >
          Cancel
        </button>
      </div>
      <p className="text-[11px] text-white/65 leading-relaxed">
        Sets a fresh password and MFA PIN for <span className="font-mono text-[#818CF8]">{PLATFORM_OWNER_EMAIL}</span>, clears any locked TOTP authenticator, and revokes older session tokens.
      </p>

      {resetOwnerError && (
        <div className="p-2.5 rounded-xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-[#FFB3CA]">
          {resetOwnerError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] text-white/75 mb-1">New Password (8+)</label>
          <input
            type="password"
            minLength={8}
            value={resetNewPassword}
            onChange={(e) => setResetNewPassword(e.target.value)}
            className="w-full px-3 py-2 min-h-[38px] bg-[#171A23] border border-[#2A2F3D] rounded-xl text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-white/75 mb-1">Confirm Password</label>
          <input
            type="password"
            minLength={8}
            value={resetConfirmPassword}
            onChange={(e) => setResetConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 min-h-[38px] bg-[#171A23] border border-[#2A2F3D] rounded-xl text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-white/75 mb-1">New MFA PIN (6+)</label>
          <input
            type="password"
            minLength={6}
            value={resetNewPin}
            onChange={(e) => setResetNewPin(e.target.value)}
            className="w-full px-3 py-2 min-h-[38px] font-mono bg-[#171A23] border border-[#2A2F3D] rounded-xl text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-white/75 mb-1">Confirm MFA PIN</label>
          <input
            type="password"
            minLength={6}
            value={resetConfirmPin}
            onChange={(e) => setResetConfirmPin(e.target.value)}
            className="w-full px-3 py-2 min-h-[38px] font-mono bg-[#171A23] border border-[#2A2F3D] rounded-xl text-white"
          />
        </div>
      </div>

      {isFirebaseConfigured && bootstrapStatus?.firebaseConfigured && (
        <button
          type="button"
          disabled={resetOwnerBusy}
          onClick={() => void handleOwnerGoogleReset()}
          className="w-full py-2.5 min-h-[40px] px-3 bg-white text-[#171A23] font-bold rounded-xl hover:bg-white/90 disabled:opacity-60 cursor-pointer"
        >
          {resetOwnerBusy ? 'Verifying Identity...' : `Verify ${PLATFORM_OWNER_EMAIL} with Google & Reset`}
        </button>
      )}

      {bootstrapStatus?.hasResetTokenConfigured && (
        <form onSubmit={handleOwnerTokenReset} className="space-y-2 pt-2 border-t border-[#2A2F3D]">
          <label className="block text-[11px] text-white/75">
            Or Verify with Server Recovery Token (DEVELOPER_RESET_TOKEN)
          </label>
          <div className="flex gap-2">
            <input
              type="password"
              value={resetRecoveryToken}
              onChange={(e) => setResetRecoveryToken(e.target.value)}
              placeholder="Paste DEVELOPER_RESET_TOKEN..."
              className="flex-1 px-3 py-2 min-h-[38px] font-mono bg-[#171A23] border border-[#2A2F3D] rounded-xl text-white"
            />
            <button
              type="submit"
              disabled={resetOwnerBusy}
              className="px-3.5 py-2 min-h-[38px] bg-[#818CF8] text-[#1F2430] font-bold rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          </div>
        </form>
      )}

      {!bootstrapStatus?.hasResetTokenConfigured && !(isFirebaseConfigured && bootstrapStatus?.firebaseConfigured) && (
        <p className="text-[11px] text-amber-300/90 leading-relaxed">
          Configure <span className="font-mono">DEVELOPER_RESET_TOKEN</span> in server environment variables or run{' '}
          <span className="font-mono">npx tsx scripts/reset-owner.ts</span> on the host to reset owner credentials.
        </p>
      )}
    </div>
  );

  // --- GATE 1: Bootstrap Owner or Authenticate Platform Owner ---
  if (!isOwnerSession) {
    const needsBootstrap = bootstrapStatus?.needsBootstrap ?? false;
    return (
      <div className="min-h-screen bg-[#0F1117] text-white flex flex-col justify-between p-6">
        <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-sm font-bold tracking-tight">
            <Shield className="w-4 h-4 text-[#818CF8]" />
            <span>Prowessify Developer Console</span>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              onReturnToPublicApp();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Public Application
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-[#171A23] border border-[#2A2F3D] rounded-3xl p-8 space-y-6 shadow-2xl">
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[#818CF8]">
              {needsBootstrap ? 'First-Run Owner Setup' : 'Restricted Platform Governance'}
            </p>
            <h1 className="text-2xl font-bold text-white">
              {needsBootstrap ? 'Claim Platform Owner Account' : 'Developer Console Sign-In'}
            </h1>
            <p className="text-sm text-white/70 leading-relaxed">
              {needsBootstrap
                ? `Initialize your dedicated Platform Owner password and 2FA Security PIN for ${PLATFORM_OWNER_EMAIL}.`
                : 'Isolated governance plane for Prowessify. Only the verified Platform Owner credential is authorized.'}
            </p>
          </div>

          {sessionUser && !isOwnerSession && (
            <div className="p-4 rounded-2xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-white space-y-2">
              <p className="font-semibold flex items-center gap-1.5 text-[#FF85AD]">
                <ShieldAlert className="w-4 h-4" />
                Unauthorized Account ({sessionUser.email})
              </p>
              <p className="text-white/80">
                Active session does not match the authorized Platform Owner identity. Sign out or return to the public dashboard.
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-2 bg-[#FB7185] text-white rounded-xl hover:opacity-90 cursor-pointer"
              >
                Sign Out Current Account
              </button>
            </div>
          )}

          {authError && (
            <div className="p-3.5 rounded-2xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-[#FFB3CA]">
              {authError}
            </div>
          )}

          {!bootstrapStatus ? (
            <p className="text-sm text-white/65">Checking security status...</p>
          ) : needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Authorized Owner Email
                </label>
                <input
                  type="email"
                  readOnly
                  value={authEmail}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-[#818CF8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Owner Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  MFA Security PIN (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Confirm MFA Security PIN
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              {bootstrapStatus?.bootstrapRequiresProof && (
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    Server Recovery Token (Required in Production)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={16}
                    value={bootstrapRecoveryToken}
                    onChange={(e) => setBootstrapRecoveryToken(e.target.value)}
                    placeholder="Paste configured server recovery token..."
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 min-h-[48px] px-4 bg-[#818CF8] text-[#1F2430] text-sm font-bold rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? 'Initializing Owner Console...' : 'Claim Owner Account & Enter'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleOwnerLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    Platform Owner Email
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">Password</label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 min-h-[48px] px-4 bg-[#818CF8] text-[#1F2430] text-sm font-bold rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer"
                >
                  {authBusy ? 'Authenticating...' : 'Sign In as Platform Owner'}
                </button>
              </form>

              {showOwnerReset ? (
                renderOwnerRecoveryPanel()
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    hapticSelection();
                    setShowOwnerReset(true);
                    setResetOwnerError(null);
                  }}
                  className="w-full text-center text-xs text-[#818CF8] hover:underline cursor-pointer"
                >
                  Forgot Password or MFA PIN? Reset Owner Access
                </button>
              )}
            </div>
          )}
        </div>

        <div className="text-center text-xs text-white/45 font-mono">
          Isolated SQLite Governance · Scrypt + HMAC MFA Session
        </div>
      </div>
    );
  }

  // --- GATE 2: MFA Security Challenge (TOTP Authenticator or PIN) ---
  if (!mfaVerified) {
    const hasTotp = Boolean(bootstrapStatus?.hasTotp);
    const needsPinSetup = bootstrapStatus
      ? !bootstrapStatus.hasMfaPin && !hasTotp
      : false;
    return (
      <div className="min-h-screen bg-[#0F1117] text-white flex flex-col justify-center p-6">
        <div className="max-w-md w-full mx-auto bg-[#171A23] border border-[#2A2F3D] rounded-3xl p-8 space-y-6 shadow-2xl">
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[#818CF8]">
              Second-Factor Verification
            </p>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#818CF8]" />
              {needsPinSetup
                ? 'Initialize Developer MFA PIN'
                : mfaMode === 'totp' && hasTotp
                  ? 'Enter Authenticator App Code'
                  : 'Enter Developer Security PIN'}
            </h1>
            <p className="text-xs text-white/70">
              Authenticated as <span className="font-mono text-white">{sessionUser!.email}</span>
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-2xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-[#FFB3CA]">
              {authError}
            </div>
          )}

          {needsPinSetup ? (
            <form onSubmit={handleSetupPin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Create Console Security PIN (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Confirm Security PIN
                </label>
                <input
                  type="password"
                  required
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 min-h-[48px] px-4 bg-[#818CF8] text-[#1F2430] text-sm font-bold rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? 'Securing Console...' : 'Save MFA PIN & Unlock Console'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPin} className="space-y-4">
              {hasTotp && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaMode('totp');
                      setPinInput('');
                    }}
                    className={`py-2 rounded-lg font-semibold cursor-pointer ${
                      mfaMode === 'totp'
                        ? 'bg-[#818CF8] text-[#1F2430]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    Authenticator (6-Digit)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaMode('pin');
                      setPinInput('');
                    }}
                    className={`py-2 rounded-lg font-semibold cursor-pointer ${
                      mfaMode === 'pin'
                        ? 'bg-[#818CF8] text-[#1F2430]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    Recovery PIN
                  </button>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  {mfaMode === 'totp' && hasTotp
                    ? '6-Digit TOTP Code (Authenticator App)'
                    : 'Developer Console MFA PIN'}
                </label>
                <input
                  type={mfaMode === 'totp' && hasTotp ? 'text' : 'password'}
                  inputMode={mfaMode === 'totp' && hasTotp ? 'numeric' : undefined}
                  maxLength={mfaMode === 'totp' && hasTotp ? 8 : 64}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder={mfaMode === 'totp' && hasTotp ? '000000' : 'Enter MFA PIN'}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 min-h-[48px] px-4 bg-[#818CF8] text-[#1F2430] text-sm font-bold rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? 'Verifying...' : 'Verify MFA & Enter Console'}
              </button>
            </form>
          )}

          <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-[11px] text-white/65 leading-relaxed">
            {hasTotp
              ? 'RFC 6238 Authenticator App MFA is active with SQLite-backed lockout throttling and encrypted secret storage.'
              : 'Console MFA uses scrypt-hashed PIN verification with SQLite lockout throttling. Enable RFC 6238 Authenticator App TOTP inside System Config after sign-in.'}
          </div>

          {!needsPinSetup && (
            showOwnerReset ? (
              renderOwnerRecoveryPanel()
            ) : (
              <button
                type="button"
                onClick={() => {
                  hapticSelection();
                  setShowOwnerReset(true);
                  setResetOwnerError(null);
                }}
                className="w-full text-center text-xs text-[#818CF8] hover:underline cursor-pointer"
              >
                Lost Authenticator or Forgot MFA PIN? Reset Owner Access
              </button>
            )
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[#2A2F3D] text-xs text-white/65">
            <button
              type="button"
              onClick={() => {
                hapticNav();
                onReturnToPublicApp();
              }}
              className="hover:text-white cursor-pointer"
            >
              Public App
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                void onSignOut();
              }}
              className="hover:text-white cursor-pointer"
            >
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
    stakeholder: users.filter((u) => u.role === 'stakeholder').length,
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
    { id: 'auth_analytics', label: 'Auth & Security Analytics', icon: KeyRound },
    { id: 'analytics', label: 'Platform Analytics', icon: Database },
    { id: 'ai', label: 'AI Management', icon: Cpu },
    { id: 'ecosystem_flags', label: 'Flags, A/B & Marketplace', icon: Shield },
    { id: 'integrations_api', label: 'LMS & API Keys', icon: KeyRound },
    { id: 'incidents_research', label: 'Incidents & Research', icon: ShieldAlert },
    { id: 'data_quality', label: 'Data Quality & Lifecycle', icon: Database },
    { id: 'system', label: 'System Config', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#0F1117] text-white flex flex-col">
      <header className="border-b border-[#2A2F3D] bg-[#171A23] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <Shield className="w-5 h-5 text-[#818CF8]" />
            <div>
              <span className="text-base font-bold text-white whitespace-nowrap">
                Prowessify Developer Console
              </span>
              <span className="hidden sm:inline text-xs text-[#818CF8] ml-2 font-mono">
                SUPER_ADMIN
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                hapticNav();
                void loadConsoleData();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-white/85 border border-[#2A2F3D] bg-[#1F2430] rounded-xl hover:bg-[#2A2F3D] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                onReturnToPublicApp();
              }}
              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-white/85 border border-[#2A2F3D] bg-[#1F2430] rounded-xl hover:bg-[#2A2F3D] cursor-pointer whitespace-nowrap"
            >
              Public App
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                void onSignOut();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#FFB3CA] border border-[#FB7185]/40 bg-[#FB7185]/10 rounded-xl hover:bg-[#FB7185]/20 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit Console
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-2.5 flex items-center gap-1.5 overflow-x-auto">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  setActiveTab(tab.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#818CF8] text-[#1F2430]'
                    : 'text-white/70 hover:text-white hover:bg-[#2A2F3D]/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {actionBanner && (
          <div className="p-3.5 bg-[#818CF8]/12 border border-[#818CF8]/35 rounded-2xl text-xs text-[#818CF8] flex items-center justify-between">
            <span>{actionBanner}</span>
            <button type="button" onClick={() => setActionBanner(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {loadingData && users.length === 0 ? (
          <div className="p-12 bg-[#171A23] border border-[#2A2F3D] rounded-3xl text-center text-sm text-white/65">
            Synchronizing platform governance datasets...
          </div>
        ) : (
          <>
            {/* 1. PLATFORM OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Total Users</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {users.length}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Students</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#818CF8] mt-1">
                      {roleCounts.student}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Parents · Teachers</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {roleCounts.parent} · {roleCounts.teacher}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Schools Registered</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#818CF8] mt-1">
                      {institutions.length}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 col-span-2 lg:col-span-1">
                    <p className="text-xs text-white/60">Pending Verifications</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#FB7185] mt-1">
                      {users.filter((u) => u.verificationStatus === 'pending').length +
                        institutions.filter((i) => i.status === 'pending').length}
                    </p>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">Pending Account Verifications</h2>
                    {users.filter((u) => u.verificationStatus === 'pending').length === 0 ? (
                      <p className="text-xs text-white/60">All user accounts are currently verified.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {users
                          .filter((u) => u.verificationStatus === 'pending')
                          .map((u) => (
                            <div
                              key={u.uid}
                              className="p-3.5 rounded-2xl bg-[#0F1117] border border-[#2A2F3D] flex items-center justify-between gap-3"
                            >
                              <div className="text-xs">
                                <p className="font-semibold text-white">{u.displayName}</p>
                                <p className="text-white/65">
                                  {u.role.replace('_', ' ')} · {u.institutionName || 'Unspecified'} ·{' '}
                                  {u.email}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  await developerUpdateUserAccount({
                                    targetUid: u.uid,
                                    updates: { verificationStatus: 'verified' },
                                  });
                                  setActionBanner(`Verified ${u.displayName}.`);
                                  await loadConsoleData();
                                  hapticSuccess();
                                }}
                                className="px-3.5 py-2 min-h-[38px] bg-[#818CF8] text-[#1F2430] text-xs font-bold rounded-xl hover:bg-[#6366F1] cursor-pointer shrink-0"
                              >
                                Approve
                              </button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">Recent Immutable Audit Events</h2>
                    {auditLogs.length === 0 ? (
                      <p className="text-xs text-white/60">No administrative actions recorded yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {auditLogs.slice(0, 10).map((log) => (
                          <div
                            key={log.id}
                            className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs"
                          >
                            <div className="flex justify-between text-[#818CF8] font-mono">
                              <span>{log.action}</span>
                              <span>{log.targetType}</span>
                            </div>
                            <p className="text-white/85 mt-0.5 truncate">{log.details}</p>
                            <p className="text-[11px] text-white/50 mt-0.5 flex items-center gap-2">
                              <span>Actor: {log.actorEmail}</span>
                              {log.actorRole && (
                                <span className="px-1.5 py-0.5 rounded bg-[#2A2F3D]/80 text-[#818CF8] font-mono text-[10px] uppercase">
                                  {log.actorRole}
                                </span>
                              )}
                            </p>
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
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-4 flex flex-wrap gap-3 items-center">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-white/50 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users by name, email, or institution..."
                      className="w-full pl-9 pr-3 py-2 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="px-3 py-2 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="student">Student</option>
                    <option value="parent">Parent</option>
                    <option value="teacher">Teacher</option>
                    <option value="school_admin">School Admin</option>
                    <option value="stakeholder">Educational Stakeholder</option>
                    <option value="platform_owner">Platform Owner</option>
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="disabled">Disabled</option>
                    <option value="pending">Pending Verification</option>
                    <option value="verified">Verified</option>
                  </select>
                </div>

                {resetRequests.length > 0 && (
                  <div className="bg-[#171A23] border border-amber-400/40 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                        <KeyRound className="w-4 h-4 text-amber-300" />
                        Pending Password Recovery Requests ({resetRequests.length})
                      </div>
                      <span className="text-[11px] text-white/60">
                        Issue a temporary password to resolve each request
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {resetRequests.map((reqItem) => {
                        const matchedUser = users.find(
                          (u) => u.email.toLowerCase() === reqItem.email.toLowerCase()
                        );
                        return (
                          <div
                            key={reqItem.id}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs"
                          >
                            <span className="text-white font-medium">{reqItem.email}</span>
                            {matchedUser && (
                              <button
                                type="button"
                                onClick={() => {
                                  hapticSelection();
                                  setResetModalUser(matchedUser);
                                  setCustomResetPassword('');
                                  setResetError(null);
                                  setResetResult(null);
                                  setCopiedTempPw(false);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#818CF8] text-[#1F2430] font-bold hover:bg-[#6366F1] cursor-pointer"
                              >
                                Reset Password
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {resetModalUser && (
                  <div
                    className="bg-[#171A23] border border-[#818CF8]/60 rounded-2xl p-5 space-y-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Reset password for ${resetModalUser.displayName}`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5">
                        <KeyRound className="w-4 h-4 text-[#818CF8]" />
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            Reset Password: {resetModalUser.displayName}
                          </h3>
                          <p className="text-xs text-white/65">{resetModalUser.email}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setResetModalUser(null);
                          setResetResult(null);
                          setResetError(null);
                        }}
                        className="text-xs text-white/65 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>

                    {resetResult ? (
                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl bg-[#818CF8]/12 border border-[#818CF8]/40 text-xs text-white space-y-2">
                          <p className="font-semibold text-[#818CF8]">
                            Password updated for {resetResult.email}.
                          </p>
                          {resetResult.temporaryPassword ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0F1117] px-3 py-2 rounded-lg border border-[#2A2F3D]">
                              <span className="font-mono text-sm text-[#818CF8] select-all">
                                {resetResult.temporaryPassword}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(resetResult.temporaryPassword || '');
                                  setCopiedTempPw(true);
                                  hapticSuccess();
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2A2F3D] text-white hover:bg-[#373D4F] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                {copiedTempPw ? 'Copied' : 'Copy Temporary Password'}
                              </button>
                            </div>
                          ) : (
                            <p className="text-white/80">
                              The custom temporary password has been hashed and saved.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setResetError(null);
                          const trimmed = customResetPassword.trim();
                          if (trimmed && trimmed.length < 8) {
                            setResetError('Custom password must be at least 8 characters.');
                            return;
                          }
                          setResetBusy(true);
                          try {
                            const res = await developerResetUserPassword(
                              resetModalUser.uid,
                              trimmed || undefined
                            );
                            setResetResult(res);
                            setActionBanner(`Password reset issued for ${resetModalUser.email}.`);
                            await loadConsoleData();
                            hapticSuccess();
                          } catch (err: unknown) {
                            hapticError();
                            setResetError(
                              err instanceof Error ? err.message : 'Unable to reset password.'
                            );
                          } finally {
                            setResetBusy(false);
                          }
                        }}
                        className="flex flex-col sm:flex-row sm:items-end gap-3"
                      >
                        <div className="flex-1">
                          <label className="block text-xs text-white/75 mb-1.5">
                            Custom Password (leave blank to auto-generate a secure 12-char password)
                          </label>
                          <input
                            type="text"
                            value={customResetPassword}
                            onChange={(e) => setCustomResetPassword(e.target.value)}
                            placeholder="Optional custom password (min 8 chars)"
                            className="w-full px-3.5 py-2 min-h-[40px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={resetBusy}
                          className="px-4 py-2 min-h-[40px] bg-[#818CF8] text-[#1F2430] font-bold text-xs rounded-xl hover:bg-[#6366F1] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          {resetBusy ? 'Resetting...' : 'Issue Password Reset'}
                        </button>
                      </form>
                    )}

                    {resetError && (
                      <div className="text-xs text-[#FFB3CA] bg-[#FB7185]/20 border border-[#FB7185]/40 rounded-xl px-3 py-2">
                        {resetError}
                      </div>
                    )}
                  </div>
                )}

                {selectedUser && (
                  <div className="bg-[#171A23] border border-[#818CF8]/50 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        User Inspection: {selectedUser.displayName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSelectedUser(null)}
                        className="text-xs text-white/65 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3 text-xs text-white/80">
                      <div>Email: {selectedUser.email}</div>
                      <div>Country: {selectedUser.country || 'N/A'}</div>
                      <div>Phone: {selectedUser.phone || 'N/A'}</div>
                      <div>Institution: {selectedUser.institutionName || 'None'}</div>
                      <div>
                        Subjects / Pos: {selectedUser.teachingSubjects || selectedUser.adminPosition || 'N/A'}
                      </div>
                      <div>
                        Email Verified: {selectedUser.emailVerified ? 'Verified' : 'Pending'}
                      </div>
                      <div>
                        Providers: {(selectedUser.linkedProviders || ['password']).join(', ')}
                      </div>
                      <div>
                        Onboarding: {selectedUser.onboardingCompleted ? 'Completed' : 'Pending'}
                      </div>
                      <div>
                        UID: <span className="font-mono">{selectedUser.uid}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4 font-semibold">User</th>
                        <th className="py-2 pr-4 font-semibold">Role</th>
                        <th className="py-2 pr-4 font-semibold">Verification</th>
                        <th className="py-2 pr-4 font-semibold">Status</th>
                        <th className="py-2 text-right font-semibold">Governance Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {filteredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-[#1F2430]/70">
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-white">{u.displayName}</p>
                            <p className="text-white/60">{u.email}</p>
                          </td>
                          <td className="py-3 pr-4 text-white/85">
                            {u.role.replace('_', ' ')}
                            {u.teacherLevel ? ` (L${u.teacherLevel})` : ''}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={
                                u.verificationStatus === 'verified'
                                  ? 'text-[#818CF8]'
                                  : u.verificationStatus === 'pending'
                                    ? 'text-amber-300'
                                    : 'text-[#FB7185]'
                              }
                            >
                              {u.verificationStatus}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={
                                u.accountStatus === 'active'
                                  ? 'text-[#818CF8]'
                                  : 'text-[#FB7185] font-semibold'
                              }
                            >
                              {u.accountStatus}
                            </span>
                          </td>
                          <td className="py-3 text-right space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  hapticSelection();
                                  setSelectedUser(u);
                                }}
                                className="px-3 py-1.5 border border-[#2A2F3D] rounded-xl text-white/80 hover:bg-[#2A2F3D] cursor-pointer"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  hapticSelection();
                                  setResetModalUser(u);
                                  setCustomResetPassword('');
                                  setResetError(null);
                                  setResetResult(null);
                                  setCopiedTempPw(false);
                                }}
                                className="px-3 py-1.5 border border-[#818CF8]/40 rounded-xl text-[#818CF8] hover:bg-[#818CF8]/15 cursor-pointer"
                              >
                                Reset Password
                              </button>
                            {u.verificationStatus !== 'verified' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await developerUpdateUserAccount({
                                    targetUid: u.uid,
                                    updates: { verificationStatus: 'verified' },
                                  });
                                  await loadConsoleData();
                                  hapticSuccess();
                                }}
                                className="px-3 py-1.5 bg-[#818CF8] text-[#1F2430] font-bold rounded-xl hover:bg-[#6366F1] cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                            {u.uid !== sessionUser!.uid && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextStatus =
                                      u.accountStatus === 'active' ? 'suspended' : 'active';
                                    await developerUpdateUserAccount({
                                      targetUid: u.uid,
                                      updates: { accountStatus: nextStatus },
                                    });
                                    setActionBanner(`${u.displayName} account set to ${nextStatus}.`);
                                    await loadConsoleData();
                                    hapticSuccess();
                                  }}
                                  className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer ${
                                    u.accountStatus === 'active'
                                      ? 'bg-[#FB7185]/20 text-[#FFB3CA] hover:bg-[#FB7185]/35'
                                      : 'bg-[#818CF8] text-[#1F2430]'
                                  }`}
                                >
                                  {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextStatus =
                                      u.accountStatus === 'disabled' ? 'active' : 'disabled';
                                    await developerUpdateUserAccount({
                                      targetUid: u.uid,
                                      updates: { accountStatus: nextStatus },
                                    });
                                    setActionBanner(`${u.displayName} account set to ${nextStatus}.`);
                                    await loadConsoleData();
                                    hapticSuccess();
                                  }}
                                  className="px-3 py-1.5 border border-white/20 rounded-xl text-white/80 hover:bg-[#2A2F3D] cursor-pointer"
                                >
                                  {u.accountStatus === 'disabled' ? 'Enable' : 'Disable'}
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-[#2A2F3D] text-xs text-white/70">
                    <span>
                      Showing {usersTotal === 0 ? 0 : usersOffset + 1}–{Math.min(usersOffset + users.length, usersTotal)} of {usersTotal} users
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={usersOffset === 0 || loadingData}
                        onClick={() => setUsersOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2F3D] bg-[#0F1117] text-white/85 disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={usersOffset + PAGE_SIZE >= usersTotal || loadingData}
                        onClick={() => setUsersOffset((prev) => prev + PAGE_SIZE)}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2F3D] bg-[#0F1117] text-white/85 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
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
                    await createInstitution({
                      name: newSchoolName,
                      type: newSchoolType,
                      region: newSchoolRegion,
                      country: newSchoolCountry,
                      status: 'verified',
                    });
                    setNewSchoolName('');
                    setActionBanner('Institution registered and verified.');
                    await loadConsoleData();
                    hapticSuccess();
                  }}
                  className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 grid sm:grid-cols-5 gap-3 items-end"
                >
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-white/70 mb-1.5">School Name</label>
                    <input
                      type="text"
                      required
                      value={newSchoolName}
                      onChange={(e) => setNewSchoolName(e.target.value)}
                      placeholder="e.g., Mombasa Marine High School"
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/70 mb-1.5">Type</label>
                    <select
                      value={newSchoolType}
                      onChange={(e) => setNewSchoolType(e.target.value as Institution['type'])}
                      className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                    >
                      <option value="Primary">Primary</option>
                      <option value="Secondary">Secondary</option>
                      <option value="High School">High School</option>
                      <option value="University">University</option>
                      <option value="Academy">Academy</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-white/70 mb-1.5">Region</label>
                    <input
                      type="text"
                      required
                      value={newSchoolRegion}
                      onChange={(e) => setNewSchoolRegion(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2.5 px-4 min-h-[42px] bg-[#818CF8] text-[#1F2430] text-xs font-bold rounded-xl hover:bg-[#6366F1] cursor-pointer"
                  >
                    Register School
                  </button>
                </form>

                <div className="grid md:grid-cols-2 gap-4">
                  {institutions.map((inst) => (
                    <div
                      key={inst.id}
                      className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-[#818CF8]">{inst.schoolCode || inst.id}</span>
                          <span
                            className={
                              inst.status === 'verified'
                                ? 'text-[#818CF8]'
                                : inst.status === 'pending'
                                  ? 'text-amber-300'
                                  : 'text-[#FB7185]'
                            }
                          >
                            {inst.status}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1">{inst.name}</h3>
                        <p className="text-xs text-white/65">
                          {inst.type} · {inst.region}, {inst.country || 'Kenya'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t border-[#2A2F3D]">
                        <button
                          type="button"
                          onClick={async () => {
                            await developerUpdateInstitutionStatus({
                              institutionId: inst.id,
                              status: 'verified',
                            });
                            await loadConsoleData();
                            hapticSuccess();
                          }}
                          className="px-3.5 py-2 min-h-[36px] bg-[#818CF8] text-[#1F2430] text-xs font-bold rounded-xl hover:bg-[#6366F1] cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await developerUpdateInstitutionStatus({
                              institutionId: inst.id,
                              status: inst.status === 'suspended' ? 'verified' : 'suspended',
                            });
                            await loadConsoleData();
                            hapticSuccess();
                          }}
                          className="px-3.5 py-2 min-h-[36px] bg-[#1F2430] border border-[#2A2F3D] text-white/85 text-xs rounded-xl hover:bg-[#2A2F3D] cursor-pointer"
                        >
                          {inst.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. ROLES & PERMISSIONS */}
            {activeTab === 'roles' && (
              <div className="space-y-6">
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 overflow-x-auto">
                  <h2 className="text-sm font-bold text-white">
                    Role &amp; Teacher Hierarchy Assignments
                  </h2>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4 font-semibold">User</th>
                        <th className="py-2 pr-4 font-semibold">Assigned Role</th>
                        <th className="py-2 pr-4 font-semibold">Teacher Tier (1-5)</th>
                        <th className="py-2 pr-4 font-semibold">Institution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {users.map((u) => (
                        <tr key={u.uid}>
                          <td className="py-3 pr-4">
                            <span className="font-semibold text-white">{u.displayName}</span>
                            <div className="text-white/60">{u.email}</div>
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.role}
                              disabled={u.uid === sessionUser!.uid}
                                onChange={async (e) => {
                                  await developerUpdateUserAccount({
                                    targetUid: u.uid,
                                    updates: { role: e.target.value as UserRole },
                                  });
                                  await loadConsoleData();
                                  hapticSuccess();
                                }}
                              className="px-2.5 py-1.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                            >
                              <option value="student">student</option>
                              <option value="parent">parent</option>
                              <option value="teacher">teacher</option>
                              <option value="school_admin">school_admin</option>
                              <option value="stakeholder">stakeholder</option>
                              <option value="platform_owner">platform_owner</option>
                            </select>
                          </td>
                          <td className="py-3 pr-4">
                            {u.role === 'teacher' ? (
                              <select
                                value={u.teacherLevel || 1}
                                onChange={async (e) => {
                                  await developerUpdateUserAccount({
                                    targetUid: u.uid,
                                    updates: {
                                      teacherLevel: Number(e.target.value) as TeacherLevel,
                                    },
                                  });
                                  await loadConsoleData();
                                  hapticSuccess();
                                }}
                                className="px-2.5 py-1.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                              >
                                {([1, 2, 3, 4, 5] as TeacherLevel[]).map((lvl) => (
                                  <option key={lvl} value={lvl}>
                                    {TEACHER_LEVEL_LABELS[lvl]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-white/45">N/A</span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.institutionId || ''}
                              onChange={async (e) => {
                                const inst = institutions.find((i) => i.id === e.target.value);
                                await developerUpdateUserAccount({
                                  targetUid: u.uid,
                                  updates: {
                                    institutionId: e.target.value,
                                    institutionName: inst?.name || '',
                                  },
                                });
                                await loadConsoleData();
                                hapticSuccess();
                              }}
                              className="px-2.5 py-1.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white max-w-[200px]"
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

            {/* 4B. AUTHENTICATION, FUNNEL & FIREBASE READINESS ANALYTICS */}
            {activeTab === 'auth_analytics' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Total Accounts</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {authAnalytics?.totalUsers ?? usersTotal}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Email Verification Rate</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#818CF8] mt-1">
                      {authAnalytics?.emailVerificationRatePct ?? 0}%
                    </p>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      {authAnalytics?.emailVerifiedUsers ?? 0} verified emails
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">24h Login Success</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#818CF8] mt-1">
                      {authAnalytics?.loginSuccessRatePct ?? 100}%
                    </p>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      {authAnalytics?.loginAttempts24h ?? 0} attempts
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                    <p className="text-xs text-white/60">Active Sessions</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {authAnalytics?.activeSessionsCount ?? 0}
                    </p>
                  </div>
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 col-span-2 lg:col-span-1">
                    <p className="text-xs text-white/60">Suspended · Disabled</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#FB7185] mt-1">
                      {authAnalytics?.suspendedUsers ?? 0} · {authAnalytics?.disabledUsers ?? 0}
                    </p>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">
                      Registration &amp; Onboarding Funnel
                    </h2>
                    <div className="space-y-3 text-xs">
                      {[
                        {
                          label: '1. Registration Started',
                          val: authAnalytics?.registrationFunnel.started ?? 0,
                        },
                        {
                          label: '2. Submitted Form',
                          val: authAnalytics?.registrationFunnel.submitted ?? 0,
                        },
                        {
                          label: '3. Account Created',
                          val: authAnalytics?.registrationFunnel.accountCreated ?? 0,
                        },
                        {
                          label: '4. Email Verified',
                          val: authAnalytics?.registrationFunnel.emailVerified ?? 0,
                        },
                        {
                          label: '5. Onboarding Completed',
                          val: authAnalytics?.registrationFunnel.onboardingCompleted ?? 0,
                        },
                      ].map((stage) => {
                        const base = Math.max(authAnalytics?.registrationFunnel.started ?? 1, 1);
                        const pct = Math.min(100, Math.round((stage.val / base) * 100));
                        return (
                          <div key={stage.label} className="space-y-1">
                            <div className="flex justify-between">
                              <span className="text-white/85">{stage.label}</span>
                              <span className="font-mono tabular-nums text-[#818CF8]">
                                {stage.val} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 bg-[#0F1117] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#818CF8] rounded-full"
                                style={{ width: `${Math.max(3, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-[#2A2F3D] grid grid-cols-3 gap-2 text-xs">
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                        <p className="text-white/55">Email/Password</p>
                        <p className="font-mono font-bold text-white mt-0.5">
                          {authAnalytics?.providerBreakdown.password ?? 0}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                        <p className="text-white/55">Google Sign-In</p>
                        <p className="font-mono font-bold text-[#818CF8] mt-0.5">
                          {authAnalytics?.providerBreakdown.google ?? 0}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                        <p className="text-white/55">Phone OTP</p>
                        <p className="font-mono font-bold text-white mt-0.5">
                          {authAnalytics?.providerBreakdown.phone ?? 0}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                    <h2 className="text-sm font-bold text-white">
                      Firebase Project &amp; Console Readiness
                    </h2>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                        <p className="text-white/55">Project Status</p>
                        <p className="font-mono font-bold text-[#818CF8] mt-0.5">
                          {firebaseStatus?.configured ? 'Connected' : 'Pending Config'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                        <p className="text-white/55">Backend Admin Verifier</p>
                        <p className="font-mono font-bold text-white mt-0.5">
                          {firebaseStatus?.adminVerifierReady ? 'Ready (verifyIdToken)' : 'Uninitialized'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] sm:col-span-2">
                        <p className="text-white/55">Firebase Project · Auth Domain</p>
                        <p className="font-mono text-white mt-0.5 break-all">
                          {firebaseStatus?.projectId || 'Not configured'} ·{' '}
                          {firebaseStatus?.authDomain || 'N/A'}
                        </p>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-[11px] text-white/75 space-y-1.5 leading-relaxed">
                      <p className="font-semibold text-[#818CF8]">
                        Firebase Console Production Checklist
                      </p>
                      <p>1. Authentication &rarr; Sign-in method: enable Email/Password, Google, and Phone (SMS requires Blaze plan + test numbers).</p>
                      <p>2. Authentication &rarr; Settings &rarr; Authorized domains: verify production Run domain + localhost.</p>
                      <p>3. App Check: register reCAPTCHA v3 / Play Integrity for abuse protection.</p>
                    </div>
                  </div>
                </div>

                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-3">
                  <h2 className="text-sm font-bold text-white">
                    Recent Failed Sign-Ins &amp; Security Alerts (Privacy-Safe)
                  </h2>
                  {(authAnalytics?.recentFailuresAndAlerts || []).length === 0 ? (
                    <p className="text-xs text-white/60">
                      No failed authentication events or security lockouts recorded.
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-2">
                      {(authAnalytics?.recentFailuresAndAlerts || []).map((evt) => (
                        <div
                          key={evt.id}
                          className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-mono text-[#FFB3CA] font-semibold">
                              {evt.eventType}
                            </span>
                            <span className="text-white/65 ml-2">
                              {evt.deviceSummary} · IP {evt.ipMasked} · {evt.providerId}
                            </span>
                          </div>
                          <span className="text-white/55">
                            {evt.reason || 'blocked'} · {new Date(evt.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 5. PLATFORM ANALYTICS */}
            {activeTab === 'analytics' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">User Distribution by Role</h2>
                  <div className="space-y-3 text-xs">
                    {Object.entries(roleCounts).map(([role, count]) => {
                      const pct = users.length > 0 ? Math.round((count / users.length) * 100) : 0;
                      return (
                        <div key={role} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-white/80 capitalize">{role.replace('_', ' ')}</span>
                            <span className="font-mono tabular-nums text-white">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 bg-[#0F1117] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#818CF8] rounded-full"
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">Geographic Distribution</h2>
                  <div className="space-y-2.5 text-xs">
                    {countryDistribution.map(([country, count]) => (
                      <div
                        key={country}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D]"
                      >
                        <span className="text-white/85">{country}</span>
                        <span className="font-mono tabular-nums text-[#818CF8]">
                          {count} accounts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 6. AI MANAGEMENT (PROWESSIFY INTELLIGENCE CONTROL PLANE) */}
            {activeTab === 'ai' && (
              <DeveloperAiConsole
                aiModelName={aiModelName}
                setAiModelName={setAiModelName}
                aiThreshold={aiThreshold}
                setAiThreshold={setAiThreshold}
                onRefreshHostConsole={async () => {
                  await loadConsoleData();
                }}
                onBanner={(msg) => setActionBanner(msg)}
              />
            )}

            {/* 7. SYSTEM MANAGEMENT */}
            {activeTab === 'system' && (
              <div className="space-y-6">
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                  <h2 className="text-sm font-bold text-white">Platform Operational Controls</h2>
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#0F1117] border border-[#2A2F3D]">
                    <div className="text-xs">
                      <p className="font-semibold text-white">Public Maintenance Mode</p>
                      <p className="text-white/65">
                        Open-Weight Endpoint Configured: {telemetry?.inferenceConfigured ? 'Yes' : 'No (Local Hybrid Active)'} · Uptime:{' '}
                        {telemetry?.serverUptimeSeconds ?? 0}s · Storage: Embedded SQLite
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = !maintenanceMode;
                        setMaintenanceMode(next);
                        await saveDeveloperConfig({ maintenanceMode: next });
                        setActionBanner(`Maintenance mode ${next ? 'enabled' : 'disabled'}.`);
                        await loadConsoleData();
                        hapticSuccess();
                      }}
                      className={`px-4 py-2.5 min-h-[42px] text-xs font-bold rounded-xl cursor-pointer ${
                        maintenanceMode
                          ? 'bg-[#FB7185] text-white'
                          : 'bg-[#1F2430] border border-[#2A2F3D] text-white'
                      }`}
                    >
                      {maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
                    </button>
                  </div>
                </div>

                {/* DATABASE STORAGE & WAL PROTECTION */}
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        SQLite Storage, WAL &amp; Backup Health
                      </h2>
                      <p className="text-xs text-white/65 mt-0.5">
                        Runtime storage isolated from tracked source code with non-blocking WAL checkpointing and verified snapshots.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={dbBusy}
                        onClick={async () => {
                          setDbBusy(true);
                          try {
                            const res = await runDeveloperDbMaintenance('checkpoint');
                            setDbHealth(res.metrics);
                            setActionBanner('SQLite WAL checkpoint completed safely.');
                            await loadConsoleData();
                            hapticSuccess();
                          } catch (err: unknown) {
                            hapticError();
                            setActionBanner(
                              err instanceof Error ? err.message : 'WAL checkpoint failed.'
                            );
                          } finally {
                            setDbBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 min-h-[40px] rounded-xl border border-[#2A2F3D] bg-[#0F1117] text-xs font-semibold text-white hover:border-[#818CF8]/50 disabled:opacity-50 cursor-pointer"
                      >
                        Checkpoint WAL
                      </button>
                      <button
                        type="button"
                        disabled={dbBusy}
                        onClick={async () => {
                          setDbBusy(true);
                          try {
                            const res = await runDeveloperDbMaintenance('backup');
                            setDbHealth(res.metrics);
                            setActionBanner('Verified online SQLite snapshot created in backup directory.');
                            await loadConsoleData();
                            hapticSuccess();
                          } catch (err: unknown) {
                            hapticError();
                            setActionBanner(
                              err instanceof Error ? err.message : 'Database backup failed.'
                            );
                          } finally {
                            setDbBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#818CF8] text-[#1F2430] text-xs font-bold hover:bg-[#6366F1] disabled:opacity-50 cursor-pointer"
                      >
                        Create Verified Backup
                      </button>
                    </div>
                  </div>

                  {dbHealth && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                          <p className="text-white/60">Active DB + WAL</p>
                          <p className="text-base font-bold font-mono text-white mt-1">
                            {dbHealth.totalActiveMb} MB
                          </p>
                          <p className="text-[11px] text-white/50 mt-0.5">
                            Threshold: {dbHealth.warningThresholdMb} MB
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                          <p className="text-white/60">WAL / SHM Size</p>
                          <p className="text-base font-bold font-mono text-[#818CF8] mt-1">
                            {Math.round(dbHealth.walFileBytes / 1024)} KB
                          </p>
                          <p className="text-[11px] text-white/50 mt-0.5">
                            Journal: {dbHealth.journalMode.toUpperCase()}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                          <p className="text-white/60">Verified Backups</p>
                          <p className="text-base font-bold font-mono text-white mt-1">
                            {dbHealth.backupCount} snapshots
                          </p>
                          <p className="text-[11px] text-white/50 mt-0.5">
                            {Math.round(dbHealth.backupTotalBytes / 1024)} KB stored
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#2A2F3D]">
                          <p className="text-white/60">Storage Persistence</p>
                          <p
                            className={`text-sm font-bold mt-1 ${
                              dbHealth.ephemeralStorageRisk ? 'text-amber-300' : 'text-[#818CF8]'
                            }`}
                          >
                            {dbHealth.ephemeralStorageRisk ? 'Local ./data (Ephemeral Risk)' : 'External DATA_DIR'}
                          </p>
                          <p className="text-[11px] text-white/50 mt-0.5">
                            {dbHealth.databaseBasename}
                          </p>
                        </div>
                      </div>
                      {(dbHealth.warningExceeded || dbHealth.ephemeralStorageRisk) && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-100 leading-relaxed">
                          {dbHealth.warningExceeded && (
                            <p className="font-semibold">
                              Storage warning threshold ({dbHealth.warningThresholdMb} MB) exceeded. Consider running VACUUM/archiving or migrating to managed PostgreSQL.
                            </p>
                          )}
                          {dbHealth.ephemeralStorageRisk && <p>{dbHealth.ephemeralStorageNote}</p>}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* AUTHENTICATOR APP (TOTP RFC 6238) MFA UPGRADE */}
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        Owner Authenticator App (RFC 6238 TOTP 2FA)
                      </h2>
                      <p className="text-xs text-white/65 mt-0.5">
                        Status:{' '}
                        <span className={totpEnabled ? 'text-[#818CF8] font-semibold' : 'text-amber-300 font-semibold'}>
                          {totpEnabled ? 'Enabled (Authenticator + Recovery PIN)' : 'PIN Only (TOTP Recommended)'}
                        </span>
                      </p>
                    </div>
                    {!totpEnabled && !totpSetupInfo && (
                      <button
                        type="button"
                        disabled={totpBusy}
                        onClick={async () => {
                          setTotpBusy(true);
                          try {
                            const info = await initiateDeveloperTotpSetup();
                            setTotpSetupInfo(info);
                            hapticSuccess();
                          } catch (err: unknown) {
                            hapticError();
                            setActionBanner(
                              err instanceof Error ? err.message : 'Unable to start TOTP enrollment.'
                            );
                          } finally {
                            setTotpBusy(false);
                          }
                        }}
                        className="px-4 py-2 min-h-[40px] rounded-xl bg-[#818CF8] text-[#1F2430] text-xs font-bold hover:bg-[#6366F1] cursor-pointer"
                      >
                        Enroll Authenticator App
                      </button>
                    )}
                  </div>

                  {totpSetupInfo && !totpEnabled && (
                    <div className="p-4 rounded-2xl bg-[#0F1117] border border-[#2A2F3D] space-y-3 text-xs">
                      <p className="font-semibold text-[#818CF8]">
                        Step 1: Add this setup key to Google Authenticator, 1Password, or Authy
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="px-3 py-2 rounded-xl bg-[#171A23] border border-[#2A2F3D] font-mono text-white select-all">
                          {totpSetupInfo.secret}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard?.writeText(totpSetupInfo.otpauthUri);
                            setActionBanner('Copied otpauth:// URI to clipboard.');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#2A2F3D] text-white/80 hover:text-white cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy otpauth URI
                        </button>
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setTotpBusy(true);
                          try {
                            await enableDeveloperTotp(totpVerifyCode);
                            setTotpEnabled(true);
                            setTotpSetupInfo(null);
                            setTotpVerifyCode('');
                            setActionBanner('Authenticator App TOTP MFA enabled.');
                            await refreshBootstrapStatus();
                            await loadConsoleData();
                            hapticSuccess();
                          } catch (err: unknown) {
                            hapticError();
                            setActionBanner(
                              err instanceof Error ? err.message : 'Invalid TOTP verification code.'
                            );
                          } finally {
                            setTotpBusy(false);
                          }
                        }}
                        className="flex flex-wrap items-center gap-2 pt-1"
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          required
                          placeholder="Enter 6-digit code"
                          value={totpVerifyCode}
                          onChange={(e) => setTotpVerifyCode(e.target.value)}
                          className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#171A23] border border-[#2A2F3D] font-mono text-white"
                        />
                        <button
                          type="submit"
                          disabled={totpBusy}
                          className="px-4 py-2 min-h-[40px] rounded-xl bg-[#818CF8] text-[#1F2430] font-bold hover:bg-[#6366F1] cursor-pointer"
                        >
                          Verify &amp; Activate TOTP
                        </button>
                      </form>
                    </div>
                  )}

                  {totpEnabled && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setTotpBusy(true);
                        try {
                          await disableDeveloperTotp(totpDisablePin);
                          setTotpEnabled(false);
                          setTotpDisablePin('');
                          setActionBanner('TOTP MFA disabled; fallback recovery PIN remains active.');
                          await refreshBootstrapStatus();
                          await loadConsoleData();
                          hapticSuccess();
                        } catch (err: unknown) {
                          hapticError();
                          setActionBanner(
                            err instanceof Error ? err.message : 'Could not disable TOTP.'
                          );
                        } finally {
                          setTotpBusy(false);
                        }
                      }}
                      className="flex flex-wrap items-center gap-2 text-xs"
                    >
                      <input
                        type="password"
                        required
                        placeholder="Recovery PIN to reset TOTP"
                        value={totpDisablePin}
                        onChange={(e) => setTotpDisablePin(e.target.value)}
                        className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#0F1117] border border-[#2A2F3D] font-mono text-white"
                      />
                      <button
                        type="submit"
                        disabled={totpBusy}
                        className="px-4 py-2 min-h-[40px] rounded-xl border border-[#FB7185]/50 text-[#FFB3CA] hover:bg-[#FB7185]/15 cursor-pointer"
                      >
                        Reset / Disable TOTP
                      </button>
                    </form>
                  )}
                </div>

                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">
                      Full Security &amp; Governance Audit Trail ({auditTotal})
                    </h2>
                    <span className="text-[11px] text-white/55">
                      MFA Gate: {totpEnabled ? 'RFC 6238 TOTP + Recovery PIN' : 'Scrypt PIN'} + SQLite rate limit
                    </span>
                  </div>
                  <div className="max-h-96 overflow-y-auto space-y-2">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs"
                      >
                        <div className="flex justify-between font-mono text-[#818CF8]">
                          <span>{log.action}</span>
                          <span>
                            {log.targetType}: {log.targetId}
                          </span>
                        </div>
                        <p className="text-white/85 mt-1">{log.details}</p>
                        <div className="text-[11px] text-white/50 mt-1 flex flex-wrap items-center gap-2">
                          <span>By {log.actorEmail}</span>
                          {log.actorRole && (
                            <span className="px-1.5 py-0.5 rounded bg-[#2A2F3D]/80 text-[#818CF8] font-mono text-[10px] uppercase">
                              {log.actorRole}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#2A2F3D] text-xs text-white/70">
                    <span>
                      Showing {auditTotal === 0 ? 0 : auditOffset + 1}–{Math.min(auditOffset + auditLogs.length, auditTotal)} of {auditTotal} events
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={auditOffset === 0 || loadingData}
                        onClick={() => setAuditOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2F3D] bg-[#0F1117] text-white/85 disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={auditOffset + PAGE_SIZE >= auditTotal || loadingData}
                        onClick={() => setAuditOffset((prev) => prev + PAGE_SIZE)}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2F3D] bg-[#0F1117] text-white/85 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {(activeTab === 'ecosystem_flags' ||
              activeTab === 'integrations_api' ||
              activeTab === 'incidents_research' ||
              activeTab === 'data_quality') && (
              <DeveloperEcosystemTabs
                section={activeTab}
                institutions={institutions}
                onBanner={setActionBanner}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};
