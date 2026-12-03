import React, { useEffect, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Link2,
  Lock,
  Mail,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlink,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import {
  cancelAccountDeletion,
  changeAccountPassword,
  deleteMyAccount,
  exportMyAccountData,
  fetchLinkedSwitchAccounts,
  fetchSecurityCentre,
  linkAuthProvider,
  linkExistingSwitchAccount,
  reauthenticateSession,
  requestAccountDeletion,
  revokeAuthSession,
  revokeOtherAuthSessions,
  switchActiveAccount,
  syncFirebaseVerification,
  unlinkAuthProvider,
  updateUserProfileSettings,
} from '../../lib/apiClient';
import {
  auth,
  firebaseLinkEmailPasswordToCurrentUser,
  firebaseLinkGoogleToCurrentUser,
  firebaseLinkPhoneStart,
  firebaseReauthenticateWithGoogle,
  firebaseReauthenticateWithPassword,
  firebaseRefreshCurrentUserToken,
  firebaseResendVerificationEmail,
  firebaseSendResetEmail,
  firebaseUnlinkProviderFromCurrentUser,
  isFirebaseConfigured,
  syncUserIdentityMirror,
} from '../../lib/firebase';
import { hapticError, hapticNav, hapticSuccess } from '../../lib/haptics';
import type {
  AccessibilityMode,
  AuthProviderId,
  AuthSessionInfo,
  FirebaseConfigStatus,
  LinkedSwitchAccount,
  LoginHistoryEvent,
  NotificationPreferences,
  PrivacyPreferences,
  SecurityAlertItem,
  SupportedLanguage,
  ThemePreference,
  UserAccount,
} from '../../types/prowessify';

export type SecurityCenterTab = 'profile' | 'providers' | 'security' | 'switching' | 'privacy';

interface AccountSecurityCenterModalProps {
  userAccount: UserAccount;
  initialTab?: SecurityCenterTab;
  onClose: () => void;
  onAccountUpdated: (user: UserAccount, reloadWorkspace?: boolean) => Promise<void> | void;
  onSignedOut: () => Promise<void> | void;
  onOpenOnboarding?: () => void;
}

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 160;
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image canvas unsupported in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Could not decode selected image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const AccountSecurityCenterModal: React.FC<AccountSecurityCenterModalProps> = ({
  userAccount,
  initialTab = 'profile',
  onClose,
  onAccountUpdated,
  onSignedOut,
  onOpenOnboarding,
}) => {
  const [activeTab, setActiveTab] = useState<SecurityCenterTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Profile & Prefs state
  const [firstName, setFirstName] = useState(
    userAccount.firstName || userAccount.displayName.split(' ')[0] || ''
  );
  const [lastName, setLastName] = useState(
    userAccount.lastName || userAccount.displayName.split(' ').slice(1).join(' ') || ''
  );
  const [photoUrl, setPhotoUrl] = useState(userAccount.photoUrl || '');
  const [country, setCountry] = useState(userAccount.country || 'Kenya');
  const [phone, setPhone] = useState(userAccount.phone || '');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    userAccount.preferredLanguage || 'en'
  );
  const [accessibilityMode, setAccessibilityMode] = useState<AccessibilityMode>(
    userAccount.accessibilityMode || 'standard'
  );
  const [themeMode, setThemeMode] = useState<ThemePreference>(userAccount.themeMode || 'light');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(
    userAccount.notificationPrefs || {
      emailProgressDigests: true,
      securityAlerts: true,
      guardianUpdates: true,
      productAnnouncements: false,
    }
  );
  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPreferences>(
    userAccount.privacyPrefs || {
      directoryVisible: false,
      allowBenchmarkComparisons: true,
      sharePortfolioWithVerifiedEducators: true,
    }
  );

  // Security Centre state
  const [activeSessions, setActiveSessions] = useState<AuthSessionInfo[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEvent[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertItem[]>([]);
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseConfigStatus | null>(null);
  const [loadingSecurity, setLoadingSecurity] = useState(false);

  // Password Change & Reauthentication state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [recentReauthAt, setRecentReauthAt] = useState<string | null>(null);

  // Provider linking state
  const [linkEmailPassword, setLinkEmailPassword] = useState('');
  const [linkPhoneInput, setLinkPhoneInput] = useState(userAccount.phone || '');
  const [linkPhoneConfirm, setLinkPhoneConfirm] = useState<ConfirmationResult | null>(null);
  const [linkPhoneOtp, setLinkPhoneOtp] = useState('');

  // Switching state
  const [linkedAccounts, setLinkedAccounts] = useState<LinkedSwitchAccount[]>([]);
  const [switchEmail, setSwitchEmail] = useState('');
  const [switchPassword, setSwitchPassword] = useState('');

  // Privacy / Deletion state
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const loadSecurityAndSwitching = async () => {
    setLoadingSecurity(true);
    try {
      const [sec, links] = await Promise.all([
        fetchSecurityCentre(),
        fetchLinkedSwitchAccounts().catch((): LinkedSwitchAccount[] => []),
      ]);
      setActiveSessions(sec.activeSessions || []);
      setLoginHistory(sec.loginHistory || []);
      setSecurityAlerts(sec.securityAlerts || []);
      setFirebaseStatus(sec.firebaseStatus || null);
      setLinkedAccounts(links);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load security details.');
    } finally {
      setLoadingSecurity(false);
    }
  };

  useEffect(() => {
    void loadSecurityAndSwitching();
  }, [userAccount.uid]);

  const linkedProviders =
    userAccount.linkedProviders && userAccount.linkedProviders.length > 0
      ? userAccount.linkedProviders
      : (['password'] as AuthProviderId[]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await updateUserProfileSettings({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        displayName: `${firstName.trim()} ${lastName.trim()}`.trim() || userAccount.displayName,
        photoUrl: photoUrl.trim(),
        country: country.trim(),
        phone: phone.trim(),
        preferredLanguage,
        accessibilityMode,
        themeMode,
        notificationPrefs,
        privacyPrefs,
      });
      await syncUserIdentityMirror({
        themeMode: updated.themeMode || 'light',
        preferredLanguage: updated.preferredLanguage || 'en',
        onboardingCompleted: Boolean(updated.onboardingCompleted),
      }).catch(() => undefined);
      await onAccountUpdated(updated, false);
      hapticSuccess();
      setStatusMsg('Profile, theme, and privacy preferences saved.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile updates.');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const resized = await resizeImageFileToDataUrl(file);
      setPhotoUrl(resized);
      setStatusMsg('Avatar ready. Click Save Profile Settings to persist.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process selected image.');
    }
  };

  const handleResendVerification = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await firebaseResendVerificationEmail();
      hapticSuccess();
      setStatusMsg(`Verification link sent to ${userAccount.email}. Check your inbox.`);
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const refreshed = await firebaseRefreshCurrentUserToken();
      if (!refreshed) {
        throw new Error(
          'Sign in with your Firebase email credential first to sync verification status.'
        );
      }
      const updated = await syncFirebaseVerification(refreshed.idToken);
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      if (updated.emailVerified) {
        hapticSuccess();
        setStatusMsg('Email verification confirmed and synced to PROWESSIFY.');
      } else {
        setStatusMsg('Verification is still pending in Firebase. Open the link in your email first.');
      }
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sync verification status.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGoogle = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { idToken } = await firebaseLinkGoogleToCurrentUser();
      const updated = await linkAuthProvider({ idToken, providerId: 'google.com' });
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      hapticSuccess();
      setStatusMsg('Google Sign-In linked to your PROWESSIFY account.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link Google Sign-In.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkEmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (linkEmailPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { idToken } = await firebaseLinkEmailPasswordToCurrentUser(
        userAccount.email,
        linkEmailPassword
      );
      const updated = await linkAuthProvider({ idToken, providerId: 'password' });
      setLinkEmailPassword('');
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      hapticSuccess();
      setStatusMsg('Email & Password credential linked successfully.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link email password.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartPhoneLink = async () => {
    if (!linkPhoneInput.trim().startsWith('+')) {
      setErrorMsg('Enter your phone number in international format, e.g. +254712345678.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const conf = await firebaseLinkPhoneStart(linkPhoneInput.trim(), 'link-phone-recaptcha');
      setLinkPhoneConfirm(conf);
      hapticSuccess();
      setStatusMsg('Verification SMS dispatched. Enter the 6-digit code below.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start phone verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPhoneLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkPhoneConfirm) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const cred = await linkPhoneConfirm.confirm(linkPhoneOtp.trim());
      const idToken = await cred.user.getIdToken(true);
      const updated = await linkAuthProvider({ idToken, providerId: 'phone' });
      setLinkPhoneConfirm(null);
      setLinkPhoneOtp('');
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      hapticSuccess();
      setStatusMsg('Phone OTP linked as a verified sign-in method.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async (providerId: AuthProviderId) => {
    if (linkedProviders.length <= 1) {
      setErrorMsg('Keep at least one active sign-in method to prevent account lockout.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (isFirebaseConfigured && auth?.currentUser) {
        await firebaseUnlinkProviderFromCurrentUser(providerId).catch(() => null);
      }
      const updated = await unlinkAuthProvider(providerId);
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      hapticSuccess();
      setStatusMsg(`Unlinked ${providerId} from your account.`);
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to unlink provider.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await changeAccountPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      await onAccountUpdated(updated, false);
      await loadSecurityAndSwitching();
      hapticSuccess();
      setStatusMsg('Password updated and other active sessions rotated.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleReauthenticate = async (method: 'password' | 'google') => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let res;
      if (method === 'google') {
        const idToken = await firebaseReauthenticateWithGoogle();
        res = await reauthenticateSession({ idToken });
      } else if (isFirebaseConfigured && auth?.currentUser && auth.currentUser.email) {
        const idToken = await firebaseReauthenticateWithPassword(reauthPassword);
        res = await reauthenticateSession({ idToken });
      } else {
        res = await reauthenticateSession({ password: reauthPassword });
      }
      setReauthPassword('');
      setRecentReauthAt(res.reauthenticatedAt);
      hapticSuccess();
      setStatusMsg('Identity reauthenticated successfully for sensitive actions.');
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Reauthentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: SecurityCenterTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'profile', label: 'Profile & Prefs', icon: UserCog },
    { id: 'providers', label: 'Sign-In Methods', icon: Link2 },
    { id: 'security', label: 'Security Centre', icon: ShieldCheck },
    { id: 'switching', label: 'Switch Accounts', icon: ArrowLeftRight },
    { id: 'privacy', label: 'Privacy & Account', icon: Trash2 },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Account Settings and Security Centre"
    >
      <div className="max-w-4xl w-full bg-white dark:bg-[#16141A] border border-black/[0.08] dark:border-white/[0.1] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-black/[0.07] dark:border-white/10 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {userAccount.photoUrl ? (
              <img
                src={userAccount.photoUrl}
                alt={userAccount.displayName}
                className="w-11 h-11 rounded-2xl object-cover border border-black/10 dark:border-white/15"
              />
            ) : (
              <div className="w-11 h-11 rounded-2xl bg-[#37003C] text-[#00FF85] flex items-center justify-center font-bold text-sm">
                {(userAccount.firstName || userAccount.displayName || 'P').charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-[#1D1D1F] dark:text-white">
                {userAccount.displayName}
              </h2>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                {userAccount.email} · {userAccount.role.replace('_', ' ')} ·{' '}
                {userAccount.emailVerified || userAccount.phoneVerified
                  ? 'Identity Verified'
                  : 'Verification Pending'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Account & Security Centre"
            className="p-2 rounded-xl text-[#6E6E73] dark:text-[#A1A1AA] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-black/[0.06] dark:border-white/10 flex items-center gap-1.5 overflow-x-auto bg-[#F5F5F7]/70 dark:bg-[#120F16]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  setActiveTab(tab.id);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028]'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1 text-[#1D1D1F] dark:text-[#F5F5F7]">
          {statusMsg && (
            <div className="p-3.5 rounded-2xl bg-[#047857]/12 border border-[#047857]/25 text-xs text-[#047857] dark:text-[#34D399] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-[#E90052]/10 border border-[#E90052]/25 text-xs text-[#A6003A] dark:text-[#FF8FB6] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: PROFILE & PREFERENCES */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt="Avatar preview"
                        className="w-14 h-14 rounded-2xl object-cover border border-black/10 dark:border-white/15"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#37003C] text-[#00FF85] flex items-center justify-center font-bold text-lg">
                        {(firstName || 'P').charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold">Profile Photo</p>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl cursor-pointer hover:opacity-90">
                      <Camera className="w-3.5 h-3.5" />
                      Upload Avatar Image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {userAccount.role !== 'platform_owner' && onOpenOnboarding && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOnboarding();
                    }}
                    className="px-3.5 py-2 text-xs font-semibold border border-[#37003C]/30 dark:border-[#00FF85]/40 text-[#37003C] dark:text-[#00FF85] rounded-xl hover:bg-[#37003C]/5 cursor-pointer"
                  >
                    Re-open Onboarding Setup
                  </button>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">First Name</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+2547..."
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Language</label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  >
                    <option value="en">English (EN)</option>
                    <option value="sw">Kiswahili (SW)</option>
                    <option value="fr">Français (FR)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Appearance Theme</label>
                  <select
                    value={themeMode}
                    onChange={(e) => setThemeMode(e.target.value as ThemePreference)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  >
                    <option value="light">Light Mode</option>
                    <option value="dark">Dark Mode</option>
                    <option value="system">System Preference</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Accessibility Mode</label>
                  <select
                    value={accessibilityMode}
                    onChange={(e) => setAccessibilityMode(e.target.value as AccessibilityMode)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  >
                    <option value="standard">Standard</option>
                    <option value="dyslexia-friendly">Dyslexia-Friendly</option>
                    <option value="high-contrast">High Contrast</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Avatar Photo URL (Optional)</label>
                  <input
                    type="url"
                    value={photoUrl.startsWith('data:') ? '' : photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.08] dark:border-white/10 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-2.5">
                  <p className="text-xs font-bold">Notification Preferences</p>
                  {[
                    { key: 'emailProgressDigests' as const, label: 'Weekly progress & goal digests' },
                    { key: 'securityAlerts' as const, label: 'New device sign-in & security alerts' },
                    { key: 'guardianUpdates' as const, label: 'Parent / educator verification notices' },
                    { key: 'productAnnouncements' as const, label: 'New learning modules & updates' },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationPrefs[item.key]}
                        onChange={(e) =>
                          setNotificationPrefs((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="rounded accent-[#37003C]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-2.5">
                  <p className="text-xs font-bold">Privacy Controls</p>
                  {[
                    { key: 'directoryVisible' as const, label: 'Visible inside verified institution directory' },
                    { key: 'allowBenchmarkComparisons' as const, label: 'Include anonymized cohort benchmarks' },
                    {
                      key: 'sharePortfolioWithVerifiedEducators' as const,
                      label: 'Allow verified educators to view portfolio artifacts',
                    },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={privacyPrefs[item.key]}
                        onChange={(e) =>
                          setPrivacyPrefs((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="rounded accent-[#37003C]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 min-h-[42px] bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] text-xs font-bold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Profile Settings'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: SIGN-IN METHODS & VERIFICATION */}
          {activeTab === 'providers' && (
            <div className="space-y-5">
              {/* Email Verification Status Card */}
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Mail className="w-5 h-5 text-[#37003C] dark:text-[#00FF85]" />
                  <div className="text-xs">
                    <p className="font-bold">
                      Email Verification: {userAccount.emailVerified ? 'Verified' : 'Pending Verification'}
                    </p>
                    <p className="text-[#6E6E73] dark:text-[#A1A1AA]">{userAccount.email}</p>
                  </div>
                </div>
                {!userAccount.emailVerified && isFirebaseConfigured && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleResendVerification}
                      className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl cursor-pointer"
                    >
                      Resend Verification Email
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRefreshVerification}
                      className="px-3.5 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                    >
                      Sync Verification
                    </button>
                  </div>
                )}
              </div>

              {/* Currently Linked Providers */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6E73] dark:text-[#A1A1AA]">
                  Connected Sign-In Methods ({linkedProviders.length})
                </h3>
                <div className="grid sm:grid-cols-3 gap-3">
                  {(['password', 'google.com', 'phone'] as AuthProviderId[]).map((pid) => {
                    const isLinked = linkedProviders.includes(pid);
                    const label =
                      pid === 'password'
                        ? 'Email & Password'
                        : pid === 'google.com'
                          ? 'Google Sign-In'
                          : 'Phone OTP';
                    return (
                      <div
                        key={pid}
                        className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold">{label}</p>
                          <p
                            className={`text-[11px] mt-0.5 ${
                              isLinked
                                ? 'text-[#047857] dark:text-[#34D399]'
                                : 'text-[#6E6E73] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {isLinked ? 'Connected' : 'Not linked'}
                          </p>
                        </div>

                        {isLinked ? (
                          <button
                            type="button"
                            disabled={busy || linkedProviders.length <= 1}
                            onClick={() => handleUnlink(pid)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#E90052]/30 text-[#E90052] disabled:opacity-40 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            {linkedProviders.length <= 1 ? 'Primary Method' : 'Unlink'}
                          </button>
                        ) : pid === 'google.com' ? (
                          <button
                            type="button"
                            disabled={busy || !isFirebaseConfigured}
                            onClick={handleLinkGoogle}
                            className="px-3 py-1.5 text-xs font-bold rounded-xl bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] disabled:opacity-50 cursor-pointer"
                          >
                            Connect Google
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6E6E73] dark:text-[#A1A1AA]">
                            Link below
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Link Email/Password if missing */}
              {!linkedProviders.includes('password') && isFirebaseConfigured && (
                <form
                  onSubmit={handleLinkEmailPassword}
                  className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3"
                >
                  <p className="text-xs font-bold">Add Email &amp; Password Credential</p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={linkEmailPassword}
                      onChange={(e) => setLinkEmailPassword(e.target.value)}
                      placeholder="Set backup password (min 8 chars)"
                      className="flex-1 px-3.5 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                    >
                      Link Password
                    </button>
                  </div>
                </form>
              )}

              {/* Link Phone OTP */}
              {!linkedProviders.includes('phone') && isFirebaseConfigured && (
                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3">
                  <p className="text-xs font-bold flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    Link Phone Number (SMS OTP)
                  </p>
                  {!linkPhoneConfirm ? (
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="tel"
                        value={linkPhoneInput}
                        onChange={(e) => setLinkPhoneInput(e.target.value)}
                        placeholder="+254712345678"
                        className="flex-1 px-3.5 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStartPhoneLink}
                        className="px-4 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                      >
                        Send SMS Code
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleConfirmPhoneLink} className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={linkPhoneOtp}
                        onChange={(e) => setLinkPhoneOtp(e.target.value)}
                        placeholder="Enter 6-digit SMS code"
                        className="flex-1 px-3.5 py-2 text-xs font-mono bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 text-xs font-bold bg-[#047857] text-white rounded-xl cursor-pointer"
                      >
                        Verify &amp; Link Phone
                      </button>
                    </form>
                  )}
                  <div id="link-phone-recaptcha" />
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SECURITY CENTRE */}
          {activeTab === 'security' && (
            <div className="space-y-5">
              {/* Security Alerts */}
              {securityAlerts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6E73] dark:text-[#A1A1AA]">
                    Security Alerts &amp; Recommendations
                  </h3>
                  {securityAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold">{alert.title}</p>
                        <p className="text-[#6E6E73] dark:text-[#A1A1AA] mt-0.5">
                          {alert.description}
                        </p>
                      </div>
                      {alert.actionLabel === 'Verify Email' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('providers')}
                          className="px-3 py-1.5 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                        >
                          Open Verification
                        </button>
                      )}
                      {alert.actionLabel === 'Link Provider' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('providers')}
                          className="px-3 py-1.5 text-xs font-semibold border border-black/15 dark:border-white/15 rounded-xl cursor-pointer"
                        >
                          Add Method
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Active Sessions */}
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Monitor className="w-4 h-4 text-[#37003C] dark:text-[#00FF85]" />
                      Active Sessions ({activeSessions.length})
                    </h3>
                    <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                      Revoke unrecognized browsers or terminate all other signed-in devices immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || loadingSecurity}
                    onClick={async () => {
                      setBusy(true);
                      setErrorMsg(null);
                      try {
                        const res = await revokeOtherAuthSessions();
                        await onAccountUpdated(res.user, false);
                        await loadSecurityAndSwitching();
                        hapticSuccess();
                        setStatusMsg('Signed out all other active devices.');
                      } catch (err: unknown) {
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Unable to sign out other devices.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 text-xs font-bold bg-[#E90052]/12 text-[#E90052] rounded-xl hover:bg-[#E90052]/20 cursor-pointer"
                  >
                    Sign Out Other Devices
                  </button>
                </div>

                {activeSessions.length === 0 ? (
                  <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                    Current API session active.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeSessions.map((sess) => (
                      <div
                        key={sess.jti}
                        className="p-3 rounded-xl bg-white dark:bg-[#16141A] border border-black/[0.06] dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <Laptop className="w-4 h-4 text-[#6E6E73] dark:text-[#A1A1AA]" />
                          <div>
                            <p className="font-semibold">
                              {sess.deviceLabel}{' '}
                              {sess.isCurrent && (
                                <span className="text-[#047857] dark:text-[#34D399] font-bold">
                                  · This Device
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#6E6E73] dark:text-[#A1A1AA]">
                              IP {sess.ipMasked} · {sess.providerId} · Last active{' '}
                              {new Date(sess.lastActiveAt).toLocaleString()}
                            </p>
                          </div>
                        </div>

                        {!sess.isCurrent && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await revokeAuthSession(sess.jti);
                                await loadSecurityAndSwitching();
                                hapticSuccess();
                                setStatusMsg('Device session revoked.');
                              } catch (err: unknown) {
                                setErrorMsg(
                                  err instanceof Error ? err.message : 'Could not revoke session.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold border border-[#E90052]/30 text-[#E90052] rounded-lg cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Password Update & Reauthentication */}
              <div className="grid md:grid-cols-2 gap-4">
                <form
                  onSubmit={handleChangePassword}
                  className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      Password Management
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="text-[11px] text-[#6E6E73] dark:text-[#A1A1AA] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {showPasswords ? 'Hide' : 'Show'}
                    </button>
                  </div>

                  {userAccount.firebaseUid && isFirebaseConfigured ? (
                    <div className="space-y-2.5 text-xs">
                      <p className="text-[#6E6E73] dark:text-[#A1A1AA]">
                        Password recovery and updates for your Firebase identity are sent directly to{' '}
                        <span className="font-mono">{userAccount.email}</span>.
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await firebaseSendResetEmail(userAccount.email);
                            hapticSuccess();
                            setStatusMsg(`Password reset link sent to ${userAccount.email}.`);
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to dispatch reset link.'
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-4 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                      >
                        Send Password Reset Link
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Current password"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                      >
                        Update Password &amp; Rotate Sessions
                      </button>
                    </>
                  )}
                </form>

                {/* Reauthentication & MFA Status */}
                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3 text-xs">
                  <h3 className="font-bold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Reauthentication &amp; MFA Status
                  </h3>
                  <p className="text-[#6E6E73] dark:text-[#A1A1AA]">
                    MFA Mode: {userAccount.role === 'platform_owner' ? 'Developer Security PIN Active' : 'Phone OTP & Email Verification Ready'} · Firebase Admin Check:{' '}
                    {firebaseStatus?.adminVerifierReady ? 'Ready' : 'Standard'}
                  </p>
                  {recentReauthAt && (
                    <p className="text-[#047857] dark:text-[#34D399] font-semibold">
                      Freshly verified at {new Date(recentReauthAt).toLocaleTimeString()}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={reauthPassword}
                      onChange={(e) => setReauthPassword(e.target.value)}
                      placeholder="Confirm current password"
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                    />
                    <button
                      type="button"
                      disabled={busy || !reauthPassword}
                      onClick={() => handleReauthenticate('password')}
                      className="px-3.5 py-2 font-bold bg-white dark:bg-[#16141A] border border-black/15 dark:border-white/15 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      Verify
                    </button>
                  </div>
                  {linkedProviders.includes('google.com') && isFirebaseConfigured && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReauthenticate('google')}
                      className="w-full px-3.5 py-2 font-semibold border border-black/10 dark:border-white/15 rounded-xl cursor-pointer"
                    >
                      Reauthenticate with Google Popup
                    </button>
                  )}
                </div>
              </div>

              {/* Login History */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6E73] dark:text-[#A1A1AA]">
                  Recent Authentication Activity
                </h3>
                <div className="max-h-52 overflow-y-auto space-y-1.5">
                  {loginHistory.map((evt) => (
                    <div
                      key={evt.id}
                      className="p-2.5 rounded-xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.05] dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold">{evt.eventType}</span>
                        <span className="text-[#6E6E73] dark:text-[#A1A1AA] ml-2">
                          {evt.deviceSummary} · IP {evt.ipMasked}
                        </span>
                      </div>
                      <span
                        className={
                          evt.success
                            ? 'text-[#047857] dark:text-[#34D399]'
                            : 'text-[#E90052]'
                        }
                      >
                        {evt.success ? 'Success' : evt.reason || 'Blocked'} ·{' '}
                        {new Date(evt.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: MULTI-ROLE ACCOUNT SWITCHING */}
          {activeTab === 'switching' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#37003C] dark:text-[#00FF85]" />
                  Verified Linked Accounts
                </h3>
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                  Switch seamlessly between accounts you have explicitly authenticated and linked (for example, a Parent profile and a verified Teacher profile). Administrative owner consoles remain strictly isolated.
                </p>

                <div className="space-y-2">
                  {linkedAccounts.map((acc) => (
                    <div
                      key={acc.uid}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#16141A] border border-black/[0.06] dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold">
                          {acc.displayName}{' '}
                          {acc.isCurrent && (
                            <span className="text-[#047857] dark:text-[#34D399]">(Active)</span>
                          )}
                        </p>
                        <p className="text-[#6E6E73] dark:text-[#A1A1AA]">
                          {acc.email} · {acc.role.replace('_', ' ')}{' '}
                          {acc.institutionName ? `· ${acc.institutionName}` : ''}
                        </p>
                      </div>
                      {!acc.isCurrent && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setErrorMsg(null);
                            try {
                              const switchedUser = await switchActiveAccount(acc.uid);
                              await onAccountUpdated(switchedUser, true);
                              hapticSuccess();
                              onClose();
                            } catch (err: unknown) {
                              hapticError();
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Unable to switch accounts.'
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-2 font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                        >
                          Switch Workspace
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {userAccount.role !== 'platform_owner' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setErrorMsg(null);
                    try {
                      await linkExistingSwitchAccount({ email: switchEmail, password: switchPassword });
                      setSwitchEmail('');
                      setSwitchPassword('');
                      await loadSecurityAndSwitching();
                      hapticSuccess();
                      setStatusMsg('Owned secondary account verified and linked for switching.');
                    } catch (err: unknown) {
                      hapticError();
                      setErrorMsg(
                        err instanceof Error ? err.message : 'Could not verify target account.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-3"
                >
                  <p className="text-xs font-bold">Link Another Owned PROWESSIFY Account</p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="email"
                      required
                      value={switchEmail}
                      onChange={(e) => setSwitchEmail(e.target.value)}
                      placeholder="Secondary account email"
                      className="px-3.5 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                    />
                    <input
                      type="password"
                      required
                      value={switchPassword}
                      onChange={(e) => setSwitchPassword(e.target.value)}
                      placeholder="Secondary account password"
                      className="px-3.5 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-bold bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] rounded-xl cursor-pointer"
                  >
                    Verify &amp; Link Account
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 5: DATA PORTABILITY & ACCOUNT DELETION */}
          {activeTab === 'privacy' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 space-y-2.5">
                <h3 className="text-sm font-bold">Personal Data Portability (JSON)</h3>
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA] leading-relaxed">
                  Download a complete archive of your identity settings, consent records, and accessible learning portfolio records.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrorMsg(null);
                    try {
                      const archive = await exportMyAccountData();
                      const blob = new Blob([JSON.stringify(archive, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `prowessify-data-export-${userAccount.uid.slice(0, 8)}.json`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                      hapticSuccess();
                      setStatusMsg('Personal data archive downloaded.');
                    } catch (err: unknown) {
                      hapticError();
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to export data.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#37003C] text-white dark:bg-[#00FF85] dark:text-[#240028] text-xs font-bold rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download My Data (JSON)
                </button>
              </div>

              {userAccount.role !== 'platform_owner' ? (
                <>
                  {/* Recoverable Schedule / Cancel Deletion */}
                  <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1E1B24] border border-black/[0.06] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-bold">
                        {userAccount.deletionRequestedAt
                          ? 'Scheduled Deletion Request Pending'
                          : 'Schedule Recoverable Deletion Review'}
                      </p>
                      <p className="text-[#6E6E73] dark:text-[#A1A1AA] mt-0.5">
                        {userAccount.deletionRequestedAt
                          ? `Requested on ${new Date(userAccount.deletionRequestedAt).toLocaleString()}. Cancel anytime before permanent removal.`
                          : 'Flag your account for closure review while keeping recovery possible.'}
                      </p>
                    </div>
                    {userAccount.deletionRequestedAt ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const updated = await cancelAccountDeletion();
                            await onAccountUpdated(updated, false);
                            hapticSuccess();
                            setStatusMsg('Deletion request cancelled. Account remains active.');
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to cancel deletion.'
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-4 py-2 text-xs font-bold bg-[#047857] text-white rounded-xl cursor-pointer"
                      >
                        Cancel Deletion Request
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const updated = await requestAccountDeletion();
                            await onAccountUpdated(updated, false);
                            hapticSuccess();
                            setStatusMsg('Deletion request recorded.');
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to request deletion.'
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-4 py-2 text-xs font-semibold border border-[#E90052]/35 text-[#E90052] rounded-xl cursor-pointer"
                      >
                        Request Scheduled Deletion
                      </button>
                    )}
                  </div>

                  {/* Permanent Immediate De-identification */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (deleteConfirmText.trim() !== 'DELETE MY ACCOUNT') {
                        setErrorMsg('Please type DELETE MY ACCOUNT exactly to confirm.');
                        return;
                      }
                      setBusy(true);
                      setErrorMsg(null);
                      try {
                        if (userAccount.firebaseUid && isFirebaseConfigured && auth?.currentUser) {
                          const freshIdToken = linkedProviders.includes('password') && deletePassword
                            ? await firebaseReauthenticateWithPassword(deletePassword)
                            : await auth.currentUser.getIdToken(true);
                          await deleteMyAccount({ reauthIdToken: freshIdToken });
                        } else {
                          await deleteMyAccount({ password: deletePassword });
                        }
                        hapticSuccess();
                        onClose();
                        await onSignedOut();
                      } catch (err: unknown) {
                        hapticError();
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Unable to delete account.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="p-4 rounded-2xl bg-[#E90052]/[0.05] border border-[#E90052]/25 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[#E90052]" />
                      <h3 className="text-sm font-bold text-[#A6003A] dark:text-[#FF8FB6]">
                        Permanently Delete &amp; De-identify Account
                      </h3>
                    </div>
                    <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA] leading-relaxed">
                      De-identifies your profile details, clears guardian/educator links, and revokes all active tokens.
                      {userAccount.role === 'student' &&
                        ' Minors under 18 should consult a parent or guardian before permanent removal.'}
                    </p>
                    <input
                      type="text"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="Type DELETE MY ACCOUNT"
                      className="w-full px-3.5 py-2 text-xs font-mono bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                    />
                    {(!userAccount.firebaseUid || linkedProviders.includes('password')) && (
                      <input
                        type="password"
                        required={!userAccount.firebaseUid}
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Confirm current password"
                        className="w-full px-3.5 py-2 text-xs bg-white dark:bg-[#16141A] border border-black/10 dark:border-white/15 rounded-xl"
                      />
                    )}
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={
                          busy ||
                          deleteConfirmText.trim() !== 'DELETE MY ACCOUNT' ||
                          (!userAccount.firebaseUid && !deletePassword)
                        }
                        className="px-4 py-2 text-xs font-bold bg-[#E90052] text-white rounded-xl hover:bg-[#c50045] disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? 'Deleting...' : 'Delete Account Permanently'}
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1AA]">
                  Platform Owner accounts cannot be deleted via self-service.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
