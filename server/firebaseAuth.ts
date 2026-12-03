import fs from "fs";
import path from "path";
import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import type { FirebaseConfigStatus } from "../src/types/prowessify.ts";

export interface FirebaseProjectConfig {
  projectId: string;
  authDomain: string;
  firestoreDatabaseId: string;
  apiKeyPresent: boolean;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
  phoneNumber?: string;
  name?: string;
  picture?: string;
  signInProvider: string;
  authTime?: number;
  exp?: number;
}

export type FirebaseTokenVerifierFn = (idToken: string) => Promise<VerifiedFirebaseToken>;

const ROOT_DIR = process.cwd();
let customVerifierForTests: FirebaseTokenVerifierFn | null = null;

export function setFirebaseTokenVerifierForTests(verifier: FirebaseTokenVerifierFn | null): void {
  if (process.env.NODE_ENV !== "test" && !process.env.VITEST) {
    throw new Error("Test verifier override is only permitted inside test environments.");
  }
  customVerifierForTests = verifier;
}

export function loadFirebaseProjectConfig(): FirebaseProjectConfig {
  let fileConfig: Record<string, unknown> = {};
  const configPath = path.resolve(ROOT_DIR, "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (parsed && typeof parsed === "object") {
        fileConfig = parsed as Record<string, unknown>;
      }
    } catch {
      fileConfig = {};
    }
  }

  const envProjectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  const rawProjectId = envProjectId || String(fileConfig.projectId || "").trim();
  const projectId =
    rawProjectId && rawProjectId !== "remixed-project-id" ? rawProjectId : "";

  const authDomain =
    (process.env.VITE_FIREBASE_AUTH_DOMAIN || "").trim() ||
    String(fileConfig.authDomain || "").trim();
  const firestoreDatabaseId =
    (process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "").trim() ||
    String(fileConfig.firestoreDatabaseId || "").trim();
  const apiKeyPresent = Boolean(
    (process.env.VITE_FIREBASE_API_KEY || "").trim() || String(fileConfig.apiKey || "").trim()
  );

  return {
    projectId,
    authDomain,
    firestoreDatabaseId,
    apiKeyPresent,
  };
}

function getOrInitAdminApp(projectId: string): App {
  const appName = `prowessify-${projectId}`;
  const existing = getApps().find((a) => a.name === appName);
  if (existing) return existing;
  if (getApps().length === 0) {
    return initializeApp({ projectId });
  }
  return getApp();
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const token = (idToken || "").trim();
  if (!token) {
    throw new Error("Firebase ID token is required.");
  }

  if (customVerifierForTests) {
    return customVerifierForTests(token);
  }

  const cfg = loadFirebaseProjectConfig();
  if (!cfg.projectId) {
    throw new Error(
      "Firebase project configuration is missing. Connect a Firebase project in firebase-applet-config.json or FIREBASE_PROJECT_ID."
    );
  }

  const app = getOrInitAdminApp(cfg.projectId);
  const decoded: DecodedIdToken = await getAuth(app).verifyIdToken(token);
  const provider =
    typeof decoded.firebase?.sign_in_provider === "string"
      ? decoded.firebase.sign_in_provider
      : "password";

  return {
    uid: decoded.uid,
    email: typeof decoded.email === "string" ? decoded.email.trim().toLowerCase() : undefined,
    emailVerified: Boolean(decoded.email_verified),
    phoneNumber:
      typeof decoded.phone_number === "string" ? decoded.phone_number.trim() : undefined,
    name: typeof decoded.name === "string" ? decoded.name.trim() : undefined,
    picture: typeof decoded.picture === "string" ? decoded.picture.trim() : undefined,
    signInProvider: provider,
    authTime: typeof decoded.auth_time === "number" ? decoded.auth_time : undefined,
    exp: typeof decoded.exp === "number" ? decoded.exp : undefined,
  };
}

export function getFirebaseIntegrationStatus(): FirebaseConfigStatus {
  const cfg = loadFirebaseProjectConfig();
  const configured = Boolean(cfg.projectId && cfg.apiKeyPresent);

  return {
    configured,
    projectId: cfg.projectId,
    authDomain: cfg.authDomain,
    firestoreDatabaseId: cfg.firestoreDatabaseId,
    providers: {
      emailPassword: { enabledInApp: configured, consoleRequired: true },
      google: { enabledInApp: configured, provisionedByPlatform: configured },
      phoneOtp: { enabledInApp: configured, consoleRequired: true, requiresBillingForSms: true },
    },
    appCheckReady: Boolean((process.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || "").trim()),
    adminVerifierReady: Boolean(cfg.projectId),
    setupGuide: [
      "Open Firebase Console -> Build -> Authentication -> Sign-in method.",
      "Enable 'Email/Password' and keep email enumeration protection enabled.",
      "Verify 'Google' provider is enabled and authorized domains include your app preview & production domains.",
      "Optionally enable 'Phone' provider (requires Firebase Blaze plan for live SMS OTP or test phone numbers in Console).",
      "Deploy App Check with reCAPTCHA v3 / Enterprise before broad production launch.",
    ],
  };
}
