import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import {
  loadFirebaseProjectConfig,
  setFirebaseTokenVerifierForTests,
  type VerifiedFirebaseToken,
} from '../server/firebaseAuth.ts';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-fb-auth-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret-key-minimum-32-chars!!';

let app: Express;
const tokenMap = new Map<string, VerifiedFirebaseToken>();

beforeAll(async () => {
  setFirebaseTokenVerifierForTests(async (idToken: string) => {
    if (idToken === 'EXPIRED_TOKEN') {
      const err = new Error('Firebase ID token has expired.') as Error & { code?: string };
      err.code = 'auth/id-token-expired';
      throw err;
    }
    const decoded = tokenMap.get(idToken);
    if (!decoded) {
      throw new Error('Invalid Firebase token signature.');
    }
    return decoded;
  });

  const mod = await import('../server.ts');
  app = await mod.createApp({ enableVite: false });
});

afterAll(() => {
  setFirebaseTokenVerifierForTests(null);
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }
});

describe('Firebase Auth, Identity Bridge, Security Centre & Lifecycle Governance', () => {
  let ownerToken = '';
  let studentToken = '';
  let studentUid = '';
  let legacyStudentToken = '';
  let legacyStudentUid = '';
  let secondaryUserToken = '';
  let stakeholderToken = '';
  let stakeholderUid = '';
  let instId = '';

  it('bootstraps platform owner and checks Firebase readiness endpoint', async () => {
    const statusRes = await request(app).get('/api/auth/firebase/config-status');
    expect(statusRes.status).toBe(200);
    expect(typeof statusRes.body.configured).toBe('boolean');
    expect(Array.isArray(statusRes.body.setupGuide)).toBe(true);

    const guestRes = await request(app).get('/api/public/guest-explore');
    expect(guestRes.status).toBe(200);
    expect(guestRes.body.guestMode).toBe(true);
    expect(guestRes.body.sampleLearner).toBeTruthy();

    const boot = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '654321',
      });
    expect(boot.status).toBe(201);
    ownerToken = boot.body.token;

    const instRes = await request(app)
      .post('/api/institutions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Lakeview Innovation High',
        type: 'Secondary',
        region: 'Kisumu',
        country: 'Kenya',
        status: 'verified',
      });
    expect(instRes.status).toBe(201);
    instId = instRes.body.institution.id;
  });

  it('registers first-time Firebase user, enforces ToS, blocks privilege escalation & verifies email gate', async () => {
    tokenMap.set('FB_STU_UNVERIFIED', {
      uid: 'fb-uid-stu-1',
      email: 'zuri.learner@example.com',
      emailVerified: false,
      name: 'Zuri Njeri',
      signInProvider: 'password',
    });

    // Missing ToS acceptance blocked
    const noTos = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({
        idToken: 'FB_STU_UNVERIFIED',
        isRegistration: true,
        category: 'student',
        termsAccepted: false,
        privacyAccepted: true,
      });
    expect(noTos.status).toBe(400);

    // Role escalation attempt via category='platform_owner' rejected
    const badCategory = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({
        idToken: 'FB_STU_UNVERIFIED',
        isRegistration: true,
        category: 'platform_owner',
        termsAccepted: true,
        privacyAccepted: true,
      });
    expect(badCategory.status).toBe(400);

    // Valid Firebase email registration (initially emailVerified: false)
    const reg = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({
        idToken: 'FB_STU_UNVERIFIED',
        isRegistration: true,
        category: 'student',
        firstName: 'Zuri',
        lastName: 'Njeri',
        institutionId: instId,
        termsAccepted: true,
        privacyAccepted: true,
      });
    expect(reg.status).toBe(201);
    expect(reg.body.isNewUser).toBe(true);
    expect(reg.body.user.emailVerified).toBe(false);
    expect(reg.body.user.accountState).toBe('email_verification_pending');
    studentToken = reg.body.token;
    studentUid = reg.body.user.uid;

    // Sensitive endpoint blocks unverified email
    const listRes = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(listRes.status).toBe(200);
    const createdStudentId = listRes.body.students[0].id as string;

    const blockedRotate = await request(app)
      .post(`/api/students/${createdStudentId}/link-code/rotate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(blockedRotate.status).toBe(403);
    expect(blockedRotate.body.code).toBe('EMAIL_VERIFICATION_REQUIRED');

    // Sync verified Firebase email token -> unlocks sensitive endpoint
    tokenMap.set('FB_STU_VERIFIED', {
      uid: 'fb-uid-stu-1',
      email: 'zuri.learner@example.com',
      emailVerified: true,
      name: 'Zuri Njeri',
      signInProvider: 'password',
    });
    const syncRes = await request(app)
      .post('/api/auth/sync-verification')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ idToken: 'FB_STU_VERIFIED' });
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.user.emailVerified).toBe(true);
    expect(syncRes.body.user.accountState).toBe('active');

    const unlockedRotate = await request(app)
      .post(`/api/students/${createdStudentId}/link-code/rotate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(unlockedRotate.status).toBe(200);
    expect(unlockedRotate.body.linkCode).toMatch(/^PRW-/);
  });

  it('rejects tampered/expired Firebase tokens and blocks unverified pre-hijack collisions', async () => {
    const expired = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({ idToken: 'EXPIRED_TOKEN' });
    expect(expired.status).toBe(401);
    expect(expired.body.code).toBe('FIREBASE_TOKEN_EXPIRED');

    const tampered = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({ idToken: 'TAMPERED_GARBAGE' });
    expect(tampered.status).toBe(401);
    expect(tampered.body.code).toBe('INVALID_FIREBASE_TOKEN');

    // Legacy local SQLite user exists with email legacy@example.com
    const legacyReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'legacy@example.com',
        password: 'LegacyPass!2026',
        firstName: 'Legacy',
        lastName: 'Student',
        displayName: 'Legacy Student',
        category: 'student',
        institutionId: instId,
      });
    expect(legacyReg.status).toBe(201);
    legacyStudentToken = legacyReg.body.token;
    legacyStudentUid = legacyReg.body.user.uid;

    // Duplicate local register fails with 409
    const dupReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'legacy@example.com',
        password: 'LegacyPass!2026',
        displayName: 'Duplicate',
        category: 'student',
      });
    expect(dupReg.status).toBe(409);

    // Unverified Firebase token matching legacy@example.com MUST be blocked (pre-hijack defense)
    tokenMap.set('FB_LEGACY_UNVERIFIED', {
      uid: 'fb-uid-hijack',
      email: 'legacy@example.com',
      emailVerified: false,
      signInProvider: 'password',
    });
    const hijackBlocked = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({ idToken: 'FB_LEGACY_UNVERIFIED' });
    expect(hijackBlocked.status).toBe(409);
    expect(hijackBlocked.body.code).toBe('ACCOUNT_EXISTS_UNVERIFIED');

    // Verified Google Sign-In seamlessly binds to legacy SQLite user without creating duplicates
    tokenMap.set('FB_LEGACY_GOOGLE_VERIFIED', {
      uid: 'fb-uid-legacy-google',
      email: 'legacy@example.com',
      emailVerified: true,
      name: 'Legacy Student',
      picture: 'https://example.com/avatar.jpg',
      signInProvider: 'google.com',
    });
    const mergedGoogle = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({ idToken: 'FB_LEGACY_GOOGLE_VERIFIED' });
    expect(mergedGoogle.status).toBe(200);
    expect(mergedGoogle.body.isNewUser).toBe(false);
    expect(mergedGoogle.body.user.uid).toBe(legacyStudentUid);
    expect(mergedGoogle.body.user.linkedProviders).toContain('google.com');

    // Different firebase_uid attempting to claim already-bound email is blocked (409 DUPLICATE_IDENTITY_CONFLICT)
    tokenMap.set('FB_DIFFERENT_UID', {
      uid: 'fb-uid-someone-else',
      email: 'legacy@example.com',
      emailVerified: true,
      signInProvider: 'google.com',
    });
    const mismatchConflict = await request(app)
      .post('/api/auth/firebase/exchange')
      .set('X-Requested-With', 'prowessify')
      .send({ idToken: 'FB_DIFFERENT_UID' });
    expect(mismatchConflict.status).toBe(409);
    expect(mismatchConflict.body.code).toBe('DUPLICATE_IDENTITY_CONFLICT');
  });

  it('supports provider linking with last-method unlink protection, onboarding, and profile preferences', async () => {
    // Student currently only has 'password' linked -> cannot unlink last provider
    const blockUnlink = await request(app)
      .post('/api/auth/providers/unlink')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ providerId: 'password' });
    expect(blockUnlink.status).toBe(400);
    expect(blockUnlink.body.code).toBe('CANNOT_UNLINK_LAST_PROVIDER');

    // Link Google provider -> now can unlink password
    tokenMap.set('FB_LINK_GOOGLE_TO_STU', {
      uid: 'fb-uid-stu-1',
      email: 'zuri.learner@example.com',
      emailVerified: true,
      signInProvider: 'google.com',
    });
    const linkRes = await request(app)
      .post('/api/auth/providers/link')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ idToken: 'FB_LINK_GOOGLE_TO_STU', providerId: 'google.com' });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.user.linkedProviders).toContain('google.com');

    const unlinkPw = await request(app)
      .post('/api/auth/providers/unlink')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ providerId: 'password' });
    expect(unlinkPw.status).toBe(200);
    expect(unlinkPw.body.user.linkedProviders).not.toContain('password');

    // Progressive onboarding skip then complete
    const skipRes = await request(app)
      .patch('/api/auth/onboarding')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ skip: true, completed: false });
    expect(skipRes.status).toBe(200);
    expect(skipRes.body.user.onboardingData.skippedAt).toBeTruthy();

    const completeRes = await request(app)
      .patch('/api/auth/onboarding')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        completed: true,
        completedSteps: ['identity_role', 'workspace_context', 'goals_interests'],
        classGrade: 'Grade 11',
        goalsFocus: 'Master physics circuit design',
        preferredSubjects: ['Physics', 'Mathematics'],
        careerInterests: ['Renewable Energy & Climate'],
      });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.user.onboardingCompleted).toBe(true);
    expect(completeRes.body.user.classGrade).toBe('Grade 11');

    // Profile, theme, notification & privacy updates
    const profileRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        themeMode: 'dark',
        preferredLanguage: 'sw',
        notificationPrefs: { emailProgressDigests: false },
        privacyPrefs: { directoryVisible: true },
      });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.user.themeMode).toBe('dark');
    expect(profileRes.body.user.preferredLanguage).toBe('sw');
    expect(profileRes.body.user.notificationPrefs.emailProgressDigests).toBe(false);
    expect(profileRes.body.user.privacyPrefs.directoryVisible).toBe(true);
  });

  it('enforces Security Centre session revocation, password rotation, and verified account switching', async () => {
    // Register a parent account to test password change, session revocation, and account switching
    const parentReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'guardian.multi@example.com',
        password: 'ParentPass!2026',
        firstName: 'Wanjiku',
        lastName: 'Kamau',
        displayName: 'Wanjiku Kamau',
        category: 'parent',
      });
    expect(parentReg.status).toBe(201);
    const parentTokenOldDevice = parentReg.body.token as string;
    const parentUid = parentReg.body.user.uid as string;

    // Second sign-in simulates another device
    const parentLoginDevice2 = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'guardian.multi@example.com',
        password: 'ParentPass!2026',
      });
    expect(parentLoginDevice2.status).toBe(200);
    const parentTokenDevice2 = parentLoginDevice2.body.token as string;

    const secCentre = await request(app)
      .get('/api/auth/security-centre')
      .set('Authorization', `Bearer ${parentTokenDevice2}`);
    expect(secCentre.status).toBe(200);
    expect(secCentre.body.activeSessions.length).toBeGreaterThanOrEqual(2);
    expect(secCentre.body.loginHistory.length).toBeGreaterThanOrEqual(1);

    // Revoke other sessions from device 2 -> device 1 token invalidated
    const revokeOthers = await request(app)
      .post('/api/auth/sessions/revoke-others')
      .set('Authorization', `Bearer ${parentTokenDevice2}`)
      .send({});
    expect(revokeOthers.status).toBe(200);
    const freshDevice2Token = revokeOthers.body.token as string;

    const device1Check = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${parentTokenOldDevice}`);
    expect(device1Check.status).toBe(401);

    // Reauthenticate + change password
    const reauthOk = await request(app)
      .post('/api/auth/reauthenticate')
      .set('Authorization', `Bearer ${freshDevice2Token}`)
      .send({ password: 'ParentPass!2026' });
    expect(reauthOk.status).toBe(200);
    expect(reauthOk.body.verified).toBe(true);

    const pwChange = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${freshDevice2Token}`)
      .send({ currentPassword: 'ParentPass!2026', newPassword: 'ParentNewPass!2026' });
    expect(pwChange.status).toBe(200);
    secondaryUserToken = pwChange.body.token as string;

    // Older token invalidated after password change
    const staleAfterPw = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${freshDevice2Token}`);
    expect(staleAfterPw.status).toBe(401);

    // Account switching: unauthorized switch blocked (403)
    const unauthorizedSwitch = await request(app)
      .post('/api/auth/switch-account')
      .set('Authorization', `Bearer ${secondaryUserToken}`)
      .send({ targetUid: studentUid });
    expect(unauthorizedSwitch.status).toBe(403);

    // Verified credential link to legacy@example.com enables switching
    const addLink = await request(app)
      .post('/api/auth/linked-accounts')
      .set('Authorization', `Bearer ${secondaryUserToken}`)
      .send({ email: 'legacy@example.com', password: 'LegacyPass!2026' });
    expect(addLink.status).toBe(201);

    const listLinks = await request(app)
      .get('/api/auth/linked-accounts')
      .set('Authorization', `Bearer ${secondaryUserToken}`);
    expect(listLinks.status).toBe(200);
    expect(listLinks.body.accounts.some((a: { uid: string }) => a.uid === legacyStudentUid)).toBe(true);

    const switched = await request(app)
      .post('/api/auth/switch-account')
      .set('Authorization', `Bearer ${secondaryUserToken}`)
      .send({ targetUid: legacyStudentUid });
    expect(switched.status).toBe(200);
    expect(switched.body.user.uid).toBe(legacyStudentUid);

    // Recoverable schedule & cancel deletion on secondary parent user
    const freshParentLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'guardian.multi@example.com', password: 'ParentNewPass!2026' });
    expect(freshParentLogin.status).toBe(200);
    const pToken = freshParentLogin.body.token as string;

    const schedDel = await request(app)
      .post('/api/auth/request-deletion')
      .set('Authorization', `Bearer ${pToken}`)
      .send({});
    expect(schedDel.status).toBe(200);
    expect(schedDel.body.user.accountState).toBe('deletion_requested');

    const cancelDel = await request(app)
      .post('/api/auth/cancel-deletion')
      .set('Authorization', `Bearer ${pToken}`)
      .send({});
    expect(cancelDel.status).toBe(200);
    expect(cancelDel.body.user.accountState).toBe('active');
    expect(parentUid).toBeTruthy();
  });

  it('governs stakeholder verification, disabled accounts, and protected developer auth analytics', async () => {
    // Register educational stakeholder -> unverified by default
    const stkReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'partner@educationtrust.org',
        password: 'PartnerPass!2026',
        firstName: 'David',
        lastName: 'Onyango',
        displayName: 'David Onyango',
        category: 'stakeholder',
        institutionId: instId,
        adminPosition: 'STEM Scholarship Director',
      });
    expect(stkReg.status).toBe(201);
    expect(stkReg.body.user.role).toBe('stakeholder');
    expect(stkReg.body.user.verificationStatus).toBe('pending');
    stakeholderToken = stkReg.body.token;
    stakeholderUid = stkReg.body.user.uid;

    // Unverified stakeholder cannot inspect student records
    const beforeVerify = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${stakeholderToken}`);
    expect(beforeVerify.status).toBe(200);
    expect(beforeVerify.body.students).toEqual([]);

    // Non-owner blocked from /api/developer/auth-analytics
    const nonOwnerAnl = await request(app)
      .get('/api/developer/auth-analytics')
      .set('Authorization', `Bearer ${stakeholderToken}`);
    expect(nonOwnerAnl.status).toBe(403);

    // Platform Owner verifies stakeholder -> now sees institution cohort students
    const approveStk = await request(app)
      .patch(`/api/developer/users/${stakeholderUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });
    expect(approveStk.status).toBe(200);

    const afterVerify = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${stakeholderToken}`);
    expect(afterVerify.status).toBe(200);
    expect(afterVerify.body.students.length).toBeGreaterThanOrEqual(1);

    // Disabled account enforcement -> immediate 403 ACCOUNT_DISABLED
    const disableRes = await request(app)
      .patch(`/api/developer/users/${stakeholderUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountStatus: 'disabled' });
    expect(disableRes.status).toBe(200);

    const disabledAccess = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${stakeholderToken}`);
    expect(disabledAccess.status).toBe(403);
    expect(disabledAccess.body.code).toBe('ACCOUNT_DISABLED');

    // Developer auth analytics returns aggregate funnel & provider breakdown without secret leakage
    const funnelPing = await request(app)
      .post('/api/auth/funnel')
      .set('X-Requested-With', 'prowessify')
      .send({ stage: 'started', providerId: 'google.com' });
    expect(funnelPing.status).toBe(200);

    const ownerAnl = await request(app)
      .get('/api/developer/auth-analytics')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerAnl.status).toBe(200);
    expect(ownerAnl.body.analytics.totalUsers).toBeGreaterThanOrEqual(4);
    expect(ownerAnl.body.analytics.disabledUsers).toBeGreaterThanOrEqual(1);
    expect(ownerAnl.body.analytics.providerBreakdown.google).toBeGreaterThanOrEqual(1);
    const serialized = JSON.stringify(ownerAnl.body);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('OwnerPass!2026');

    // Permanent self-service deletion with Firebase reauth token
    const fbDel = await request(app)
      .post('/api/auth/delete-account')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reauthIdToken: 'FB_STU_VERIFIED' });
    expect(fbDel.status).toBe(200);

    const afterDelCheck = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(afterDelCheck.status).toBe(401);
    expect(legacyStudentToken).toBeTruthy();
  });

  it('ignores container placeholder env values (6767/676767) for Firebase config and TOTP status', async () => {
    const prevVars = {
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
      VITE_FIREBASE_PROJECT_ID: process.env.VITE_FIREBASE_PROJECT_ID,
      VITE_FIREBASE_API_KEY: process.env.VITE_FIREBASE_API_KEY,
      VITE_FIREBASE_AUTH_DOMAIN: process.env.VITE_FIREBASE_AUTH_DOMAIN,
      VITE_FIREBASE_FIRESTORE_DATABASE_ID: process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
      DEVELOPER_TOTP_SECRET: process.env.DEVELOPER_TOTP_SECRET,
    };

    process.env.FIREBASE_PROJECT_ID = '676767';
    process.env.VITE_FIREBASE_PROJECT_ID = '676767';
    process.env.VITE_FIREBASE_API_KEY = '676767';
    process.env.VITE_FIREBASE_AUTH_DOMAIN = '676767';
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID = '676767';
    process.env.DEVELOPER_TOTP_SECRET = '676767';

    try {
      const fbCfg = loadFirebaseProjectConfig();
      expect(fbCfg.projectId).not.toBe('676767');
      expect(fbCfg.projectId).toBe('essential-computing-pmn89');
      expect(fbCfg.firestoreDatabaseId).toBe('ai-studio-968a3ca1-a187-40ef-9a48-40de906ed7a2');

      const bootStatus = await request(app).get('/api/developer/bootstrap-status');
      expect(bootStatus.status).toBe(200);
      expect(bootStatus.body.hasTotp).toBe(false);
    } finally {
      for (const [k, v] of Object.entries(prevVars)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

