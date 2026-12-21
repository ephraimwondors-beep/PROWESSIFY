import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  applyActionCode,
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPhoneNumber,
  linkWithPopup,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  unlink,
  updateProfile,
  verifyPasswordResetCode,
  type Auth,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import rawFirebaseConfig from '../../firebase-applet-config.json';
import type { AuthProviderId, SupportedLanguage, ThemePreference } from '../types/prowessify';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

interface FirebaseJsonShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const PLACEHOLDER_ENV_VALUES = new Set([
  '6767',
  '676767',
  'remixed-project-id',
  'changeme',
  'change-me',
  'placeholder',
  'undefined',
  'null',
]);

function cleanFirebaseEnvValue(raw: string | undefined): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val || val.length < 6) return '';
  if (PLACEHOLDER_ENV_VALUES.has(val.toLowerCase()) || /^(.)\1+$/.test(val)) {
    return '';
  }
  return val;
}

const fileCfg = (rawFirebaseConfig || {}) as FirebaseJsonShape;
const viteEnv = ((import.meta as { env?: Record<string, string | undefined> }).env ?? {});

export const firebaseClientConfig = {
  apiKey: cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_API_KEY) || fileCfg.apiKey || '',
  authDomain: cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_AUTH_DOMAIN) || fileCfg.authDomain || '',
  projectId: cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_PROJECT_ID) || fileCfg.projectId || '',
  storageBucket: cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_STORAGE_BUCKET) || fileCfg.storageBucket || '',
  messagingSenderId:
    cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID) ||
    fileCfg.messagingSenderId ||
    '',
  appId: cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_APP_ID) || fileCfg.appId || '',
  firestoreDatabaseId:
    cleanFirebaseEnvValue(viteEnv.VITE_FIREBASE_FIRESTORE_DATABASE_ID) ||
    fileCfg.firestoreDatabaseId ||
    '',
};

export const isFirebaseConfigured = Boolean(
  firebaseClientConfig.apiKey &&
    firebaseClientConfig.projectId &&
    firebaseClientConfig.projectId !== 'remixed-project-id'
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseClientConfig);
  authInstance = getAuth(appInstance);
  const dbId = firebaseClientConfig.firestoreDatabaseId || undefined;
  dbInstance = dbId ? getFirestore(appInstance, dbId) : getFirestore(appInstance);
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (!db || typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function translateFirebaseError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid sign-in credentials. Check your email or password and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email address. Please sign in or recover your password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected for security protection. Wait a few minutes before retrying.';
    case 'auth/network-request-failed':
      return 'Network connection error while contacting authentication servers. Check your internet connection.';
    case 'auth/user-disabled':
      return 'This account has been disabled by an administrator.';
    case 'auth/operation-not-allowed':
      return 'This authentication method is not yet enabled in Firebase Console (Authentication -> Sign-in method).';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing verification.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup window. Allow popups for this site and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method. Sign in with your existing method first, then link Google or Phone in Security Centre.';
    case 'auth/requires-recent-login':
      return 'For your security, please reauthenticate before completing this sensitive action.';
    case 'auth/invalid-verification-code':
      return 'The verification code you entered is incorrect. Please check and try again.';
    case 'auth/code-expired':
    case 'auth/expired-action-code':
      return 'This verification link or code has expired. Please request a fresh one.';
    case 'auth/invalid-action-code':
      return 'This verification or reset link is invalid or has already been used.';
    case 'auth/invalid-phone-number':
    case 'auth/missing-phone-number':
      return 'Please enter a valid phone number in international format (e.g., +254712345678).';
    case 'auth/quota-exceeded':
      return 'SMS verification quota exceeded temporarily. Please try again later.';
    default:
      if (/invalid-credential|wrong-password|user-not-found/i.test(msg)) {
        return 'Invalid sign-in credentials. Check your email or password and try again.';
      }
      return msg || 'Authentication failed. Please try again.';
  }
}

function requireFirebaseAuth(): Auth {
  if (!auth || !isFirebaseConfigured) {
    throw new Error(
      'Firebase authentication is not configured yet. Connect your Firebase project configuration before signing in with Firebase.'
    );
  }
  return auth;
}

async function applyPersistencePreference(firebaseAuth: Auth, rememberMe: boolean): Promise<void> {
  await setPersistence(
    firebaseAuth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
}

export async function firebaseRegisterWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{ idToken: string; user: User; verificationSent: boolean }> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    await applyPersistencePreference(firebaseAuth, false);
    const cred = await createUserWithEmailAndPassword(
      firebaseAuth,
      params.email.trim(),
      params.password
    );
    if (params.displayName.trim()) {
      await updateProfile(cred.user, { displayName: params.displayName.trim() }).catch(
        () => undefined
      );
    }
    let verificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    const idToken = await cred.user.getIdToken(true);
    return { idToken, user: cred.user, verificationSent };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseSignInWithEmail(params: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<{ idToken: string; user: User }> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    await applyPersistencePreference(firebaseAuth, params.rememberMe);
    const cred = await signInWithEmailAndPassword(
      firebaseAuth,
      params.email.trim(),
      params.password
    );
    const idToken = await cred.user.getIdToken(true);
    return { idToken, user: cred.user };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseSignInWithGoogle(rememberMe = true): Promise<{
  idToken: string;
  user: User;
}> {
  const firebaseAuth = requireFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await applyPersistencePreference(firebaseAuth, rememberMe);
    const cred = await signInWithPopup(firebaseAuth, provider);
    const idToken = await cred.user.getIdToken(true);
    return { idToken, user: cred.user };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseStartPhoneSignIn(
  phoneNumber: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    const verifier = new RecaptchaVerifier(firebaseAuth, recaptchaContainerId, {
      size: 'invisible',
    });
    return await signInWithPhoneNumber(firebaseAuth, phoneNumber.trim(), verifier);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseConfirmPhoneOtp(
  confirmation: ConfirmationResult,
  code: string
): Promise<{ idToken: string; user: User }> {
  try {
    const cred = await confirmation.confirm(code.trim());
    const idToken = await cred.user.getIdToken(true);
    return { idToken, user: cred.user };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseSendResetEmail(email: string): Promise<void> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseVerifyResetCode(oobCode: string): Promise<string> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    return await verifyPasswordResetCode(firebaseAuth, oobCode.trim());
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseConfirmResetCode(
  oobCode: string,
  newPassword: string
): Promise<void> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    await confirmPasswordReset(firebaseAuth, oobCode.trim(), newPassword);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseApplyEmailVerificationCode(oobCode: string): Promise<void> {
  const firebaseAuth = requireFirebaseAuth();
  try {
    await applyActionCode(firebaseAuth, oobCode.trim());
    if (firebaseAuth.currentUser) {
      await firebaseAuth.currentUser.reload().catch(() => undefined);
    }
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseResendVerificationEmail(): Promise<void> {
  const firebaseAuth = requireFirebaseAuth();
  if (!firebaseAuth.currentUser) {
    throw new Error('Sign in with your Firebase email credential first to resend the verification email.');
  }
  try {
    await sendEmailVerification(firebaseAuth.currentUser);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseRefreshCurrentUserToken(): Promise<{
  idToken: string;
  emailVerified: boolean;
} | null> {
  if (!auth?.currentUser) return null;
  await auth.currentUser.reload().catch(() => undefined);
  const idToken = await auth.currentUser.getIdToken(true);
  return {
    idToken,
    emailVerified: Boolean(auth.currentUser.emailVerified),
  };
}

export async function firebaseLinkGoogleToCurrentUser(): Promise<{ idToken: string }> {
  const firebaseAuth = requireFirebaseAuth();
  if (!firebaseAuth.currentUser) {
    throw new Error('Please sign in with Firebase first to link Google Sign-In.');
  }
  const provider = new GoogleAuthProvider();
  try {
    const res = await linkWithPopup(firebaseAuth.currentUser, provider);
    const idToken = await res.user.getIdToken(true);
    return { idToken };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseLinkEmailPasswordToCurrentUser(
  email: string,
  password: string
): Promise<{ idToken: string }> {
  const firebaseAuth = requireFirebaseAuth();
  if (!firebaseAuth.currentUser) {
    throw new Error('Please sign in with Firebase first to link an email credential.');
  }
  try {
    const cred = EmailAuthProvider.credential(email.trim(), password);
    const res = await linkWithCredential(firebaseAuth.currentUser, cred);
    const idToken = await res.user.getIdToken(true);
    return { idToken };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseLinkPhoneStart(
  phoneNumber: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  const firebaseAuth = requireFirebaseAuth();
  if (!firebaseAuth.currentUser) {
    throw new Error('Please sign in with Firebase first to link a phone number.');
  }
  try {
    const verifier = new RecaptchaVerifier(firebaseAuth, recaptchaContainerId, {
      size: 'invisible',
    });
    return await linkWithPhoneNumber(firebaseAuth.currentUser, phoneNumber.trim(), verifier);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseUnlinkProviderFromCurrentUser(
  providerId: AuthProviderId
): Promise<{ idToken: string } | null> {
  const firebaseAuth = requireFirebaseAuth();
  if (!firebaseAuth.currentUser) return null;
  try {
    await unlink(firebaseAuth.currentUser, providerId);
    const idToken = await firebaseAuth.currentUser.getIdToken(true);
    return { idToken };
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseReauthenticateWithPassword(password: string): Promise<string> {
  const firebaseAuth = requireFirebaseAuth();
  const user = firebaseAuth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active Firebase email user for reauthentication.');
  }
  try {
    const cred = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, cred);
    return await user.getIdToken(true);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseReauthenticateWithGoogle(): Promise<string> {
  const firebaseAuth = requireFirebaseAuth();
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('No active Firebase session for reauthentication.');
  }
  try {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
    return await user.getIdToken(true);
  } catch (err) {
    throw new Error(translateFirebaseError(err), { cause: err });
  }
}

export async function firebaseSignOutCurrentUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth).catch(() => undefined);
}

export async function firebaseRollbackCreatedUser(user: User | null | undefined): Promise<void> {
  if (!user) return;
  await user.delete().catch(() => undefined);
}

export async function syncUserIdentityMirror(params: {
  themeMode: ThemePreference;
  preferredLanguage: SupportedLanguage;
  onboardingCompleted: boolean;
}): Promise<void> {
  if (!db || !auth?.currentUser || !auth.currentUser.emailVerified) return;
  const uid = auth.currentUser.uid;
  const path = `userIdentityMirror/${uid}`;
  try {
    await setDoc(
      doc(db, 'userIdentityMirror', uid),
      {
        uid,
        themeMode: params.themeMode,
        preferredLanguage: params.preferredLanguage,
        onboardingCompleted: Boolean(params.onboardingCompleted),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    // Only invoke strict error telemetry if Firestore threw permission/write errors
    if (err instanceof Error && /permission/i.test(err.message)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }
}
