import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-auth-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret-key-minimum-32-chars!!';

let app: Express;

beforeAll(async () => {
  const mod = await import('../server.ts');
  app = await mod.createApp({ enableVite: false });
});

afterAll(() => {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }
});

describe('Authentication, Authorization, Isolation & Developer Security', () => {
  let ownerToken = '';
  let studentToken = '';
  let studentUid = '';
  let studentId = '';
  let teacherInstAToken = '';
  let teacherInstAUid = '';
  let instAId = '';
  let instBAdminToken = '';
  let instBId = '';

  it('requires CSRF header or Bearer token on state-changing API calls', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password123!',
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('verification header');
  });

  it('bootstraps Platform Owner exactly once and prevents re-bootstrapping or unauthorized registration', async () => {
    const statusBefore = await request(app).get('/api/developer/bootstrap-status');
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.needsBootstrap).toBe(true);

    // Non-owner email cannot bootstrap
    const badBootstrap = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'attacker@example.com',
        password: 'StrongPassword123!',
        mfaPin: '998877',
      });
    expect(badBootstrap.status).toBe(403);

    // Normal registration blocks Platform Owner email
    const badReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'StrongPassword123!',
        displayName: 'Fake Owner',
        category: 'student',
      });
    expect(badReg.status).toBe(403);

    // Legitimate first-run bootstrap
    const bootRes = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '774411',
      });
    expect(bootRes.status).toBe(201);
    expect(bootRes.body.user.role).toBe('platform_owner');
    ownerToken = bootRes.body.token;

    // Second bootstrap blocked
    const secondBoot = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '774411',
      });
    expect(secondBoot.status).toBe(409);
  });

  it('requires verified MFA session for /api/developer/* routes', async () => {
    // Login without completing MFA gives mfaVerified: false token
    const devLogin = await request(app)
      .post('/api/developer/login')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'ephraimwondors@gmail.com', password: 'OwnerPass!2026' });
    expect(devLogin.status).toBe(200);
    const unverifiedToken = devLogin.body.token as string;

    const blockedConfig = await request(app)
      .get('/api/developer/config')
      .set('Authorization', `Bearer ${unverifiedToken}`);
    expect(blockedConfig.status).toBe(403);

    const mfaRes = await request(app)
      .post('/api/developer/verify-mfa')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ pin: '774411' });
    expect(mfaRes.status).toBe(200);
    expect(mfaRes.body.verified).toBe(true);
    ownerToken = mfaRes.body.token;

    const okConfig = await request(app)
      .get('/api/developer/config')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(okConfig.status).toBe(200);
    expect(okConfig.body.config.hasMfaPin).toBe(true);
  });

  it('prevents role escalation during registration and enforces cross-institution staff isolation', async () => {
    // Register School Admin A -> creates Inst A
    const adminARes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'admin.a@school.test',
        password: 'Password!2026',
        displayName: 'Principal Alpha',
        category: 'school_admin',
        institutionName: 'Alpha High School',
      });
    expect(adminARes.status).toBe(201);
    instAId = adminARes.body.user.institutionId;

    // Platform owner verifies admin A & institution A
    const verifyAdminA = await request(app)
      .patch(`/api/developer/users/${adminARes.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });
    expect(verifyAdminA.status).toBe(200);

    // Register School Admin B -> creates Inst B and verify
    const adminBRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'admin.b@school.test',
        password: 'Password!2026',
        displayName: 'Principal Beta',
        category: 'school_admin',
        institutionName: 'Beta Academy',
      });
    expect(adminBRes.status).toBe(201);
    instBId = adminBRes.body.user.institutionId;
    instBAdminToken = adminBRes.body.token;

    await request(app)
      .patch(`/api/developer/users/${adminBRes.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });

    // Teacher in Inst A registers with attempted role escalation field (should ignore role field and use category)
    const teacherRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'teacher.a@school.test',
        password: 'Password!2026',
        displayName: 'Teacher A',
        category: 'teacher',
        role: 'platform_owner',
        institutionId: instAId,
      });
    expect(teacherRes.status).toBe(201);
    expect(teacherRes.body.user.role).toBe('teacher');
    expect(teacherRes.body.user.verificationStatus).toBe('pending');
    teacherInstAToken = teacherRes.body.token;
    teacherInstAUid = teacherRes.body.user.uid;

    // Admin B (Inst B) CANNOT modify Teacher A (Inst A)
    const crossUpdate = await request(app)
      .patch(`/api/institutions/staff/${teacherInstAUid}`)
      .set('Authorization', `Bearer ${instBAdminToken}`)
      .send({ verificationStatus: 'verified' });
    expect(crossUpdate.status).toBe(403);

    // Admin B CANNOT list Inst A staff
    const crossList = await request(app)
      .get(`/api/institutions/${instAId}/users`)
      .set('Authorization', `Bearer ${instBAdminToken}`);
    expect(crossList.status).toBe(403);
    expect(instBId).not.toBe(instAId);
  });

  it('revokes tokens on logout, enforces suspended accounts immediately, and locks brute-force login', async () => {
    const stuRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'learner1@student.test',
        password: 'Password!2026',
        displayName: 'Learner One',
        category: 'student',
        institutionId: instAId,
      });
    expect(stuRes.status).toBe(201);
    studentToken = stuRes.body.token;
    studentUid = stuRes.body.user.uid;

    const listRes = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(listRes.status).toBe(200);
    studentId = listRes.body.students[0].id;
    expect(studentId).toBeTruthy();

    // Token works before logout
    const exportOk = await request(app)
      .get('/api/auth/export-my-data')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(exportOk.status).toBe(200);
    expect(exportOk.body.students).toHaveLength(1);

    // Logout revokes token
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(afterLogout.status).toBe(401);

    // Sign in again to obtain a fresh token, then suspend user
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'learner1@student.test', password: 'Password!2026' });
    expect(loginRes.status).toBe(200);
    const activeToken = loginRes.body.token as string;

    const suspendRes = await request(app)
      .patch(`/api/developer/users/${studentUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountStatus: 'suspended' });
    expect(suspendRes.status).toBe(200);

    // Existing Bearer token must immediately fail with 403 ACCOUNT_SUSPENDED
    const blockedReq = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${activeToken}`);
    expect(blockedReq.status).toBe(403);
    expect(blockedReq.body.code).toBe('ACCOUNT_SUSPENDED');

    // Suspended user cannot log back in
    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'learner1@student.test', password: 'Password!2026' });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('ACCOUNT_SUSPENDED');

    // Re-activate and verify brute-force rate limit triggers 429 after 10 bad attempts
    await request(app)
      .patch(`/api/developer/users/${studentUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountStatus: 'active' });

    for (let i = 0; i < 10; i++) {
      const badTry = await request(app)
        .post('/api/auth/login')
        .set('X-Requested-With', 'prowessify')
        .send({ email: 'bruteforce@student.test', password: 'WrongPassword!' });
      expect(badTry.status).toBe(401);
    }
    const lockedTry = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'bruteforce@student.test', password: 'WrongPassword!' });
    expect(lockedTry.status).toBe(429);
  });

  it('supports password reset requests uniformly and self-service account deletion', async () => {
    const resetRes = await request(app)
      .post('/api/auth/reset-password-request')
      .set('X-Requested-With', 'prowessify')
      .send({ email: 'teacher.a@school.test' });
    expect(resetRes.status).toBe(200);

    const pendingList = await request(app)
      .get('/api/developer/password-reset-requests')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.requests.some((r: { email: string }) => r.email === 'teacher.a@school.test')).toBe(true);

    // Self-service account deletion de-identifies user and invalidates token
    const delRes = await request(app)
      .post('/api/auth/delete-account')
      .set('Authorization', `Bearer ${teacherInstAToken}`)
      .send({ password: 'Password!2026' });
    expect(delRes.status).toBe(200);

    const afterDelete = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${teacherInstAToken}`);
    expect(afterDelete.status).toBe(401);
  });

  it('provides an isolated interactive Guest Explorer sandbox with zero DB writes and zero real-user leakage', async () => {
    const guestRes = await request(app)
      .post('/api/auth/guest')
      .set('X-Requested-With', 'prowessify')
      .send({});
    expect(guestRes.status).toBe(200);
    expect(guestRes.body.user.isGuest).toBe(true);
    const guestToken = guestRes.body.token as string;
    expect(guestToken).toBeTruthy();

    // Guest sees ONLY the synthetic sample student, never real learner records
    const guestStudents = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(guestStudents.status).toBe(200);
    expect(guestStudents.body.students).toHaveLength(1);
    expect(guestStudents.body.students[0].id).toBe('guest_sample_student');
    expect(guestStudents.body.students[0].id).not.toBe(studentId);

    // Direct access to real student bundle, developer routes, and export are blocked
    const realBundle = await request(app)
      .get(`/api/students/${studentId}/bundle`)
      .set('Authorization', `Bearer ${guestToken}`);
    expect(realBundle.status).toBe(403);

    const devBlocked = await request(app)
      .get('/api/developer/config')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(devBlocked.status).toBe(403);

    const exportBlocked = await request(app)
      .get('/api/auth/export-my-data')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(exportBlocked.status).toBe(403);

    // Guest sample bundle loads cleanly
    const sampleBundle = await request(app)
      .get('/api/students/guest_sample_student/bundle')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(sampleBundle.status).toBe(200);
    expect(sampleBundle.body.academics.length).toBeGreaterThan(0);

    // Persistent DB mutations are blocked with GUEST_READ_ONLY (403)
    const blockedProfile = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ displayName: 'Tampered Guest' });
    expect(blockedProfile.status).toBe(403);
    expect(blockedProfile.body.code).toBe('GUEST_READ_ONLY');

    const blockedAcad = await request(app)
      .post('/api/students/guest_sample_student/academics')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ subject: 'Mathematics', title: 'Test', score: 90, maxScore: 100 });
    expect(blockedAcad.status).toBe(403);
    expect(blockedAcad.body.code).toBe('GUEST_READ_ONLY');

    const blockedOptIn = await request(app)
      .post('/api/intelligence/students/guest_sample_student/training-optin')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ studentOptIn: true });
    expect(blockedOptIn.status).toBe(403);
    expect(blockedOptIn.body.code).toBe('GUEST_READ_ONLY');

    // Interactive Intelligence tools (Curriculum RAG + non-persisted Reasoning Evaluator) work cleanly
    const ragRes = await request(app)
      .post('/api/intelligence/knowledge/query')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ query: 'completing the square', curriculum: 'CBC', studentId: 'guest_sample_student' });
    expect(ragRes.status).toBe(200);
    expect(Array.isArray(ragRes.body.retrievedFacts)).toBe(true);

    const beforeEvalList = await request(app)
      .get('/api/intelligence/students/guest_sample_student/reasoning-evaluations')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(beforeEvalList.status).toBe(200);
    const baselineCount = beforeEvalList.body.evaluations.length;

    const evalRes = await request(app)
      .post('/api/intelligence/students/guest_sample_student/evaluate-reasoning')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({
        domain: 'mathematical_reasoning',
        subject: 'Mathematics',
        promptOrTask: 'Solve 2x + 4 = 10',
        studentWork: 'Subtract 4 to get 2x = 6, then divide by 2 to get x = 3.',
        referenceAnswer: 'x = 3',
      });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.evaluation.reasoningClassification).toBe('correct_valid_reasoning');

    const afterEvalList = await request(app)
      .get('/api/intelligence/students/guest_sample_student/reasoning-evaluations')
      .set('Authorization', `Bearer ${guestToken}`);
    expect(afterEvalList.status).toBe(200);
    expect(afterEvalList.body.evaluations).toHaveLength(baselineCount);
  });

  it('resets Platform Owner login & MFA securely via DEVELOPER_RESET_TOKEN and invalidates old tokens', async () => {
    const prevResetToken = process.env.DEVELOPER_RESET_TOKEN;
    process.env.DEVELOPER_RESET_TOKEN = 'test-dev-reset-token-minimum-32-chars!!';
    try {
      const nonOwnerReset = await request(app)
        .post('/api/developer/reset-access')
        .set('X-Requested-With', 'prowessify')
        .send({
          email: 'attacker@example.com',
          newPassword: 'ResetOwnerPass!2026',
          newMfaPin: '654321',
          recoveryToken: process.env.DEVELOPER_RESET_TOKEN,
        });
      expect(nonOwnerReset.status).toBe(403);

      const badSecretReset = await request(app)
        .post('/api/developer/reset-access')
        .set('X-Requested-With', 'prowessify')
        .send({
          email: 'ephraimwondors@gmail.com',
          newPassword: 'ResetOwnerPass!2026',
          newMfaPin: '654321',
          recoveryToken: 'wrong-reset-token-value-123456',
        });
      expect(badSecretReset.status).toBe(401);

      const okReset = await request(app)
        .post('/api/developer/reset-access')
        .set('X-Requested-With', 'prowessify')
        .send({
          email: 'ephraimwondors@gmail.com',
          newPassword: 'ResetOwnerPass!2026',
          newMfaPin: '654321',
          recoveryToken: process.env.DEVELOPER_RESET_TOKEN,
        });
      expect(okReset.status).toBe(200);
      expect(okReset.body.reset).toBe(true);
      const resetSessionToken = okReset.body.token as string;

      // Old ownerToken is immediately revoked via token_version increment
      const oldTokenRes = await request(app)
        .get('/api/developer/config')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(oldTokenRes.status).toBe(401);

      // Reset response token already has mfaVerified: true
      const newTokenConfig = await request(app)
        .get('/api/developer/config')
        .set('Authorization', `Bearer ${resetSessionToken}`);
      expect(newTokenConfig.status).toBe(200);

      // Fresh password + new MFA PIN login also succeeds
      const freshLogin = await request(app)
        .post('/api/developer/login')
        .set('X-Requested-With', 'prowessify')
        .send({ email: 'ephraimwondors@gmail.com', password: 'ResetOwnerPass!2026' });
      expect(freshLogin.status).toBe(200);

      const freshMfa = await request(app)
        .post('/api/developer/verify-mfa')
        .set('Authorization', `Bearer ${freshLogin.body.token}`)
        .send({ pin: '654321' });
      expect(freshMfa.status).toBe(200);
      expect(freshMfa.body.verified).toBe(true);
    } finally {
      if (prevResetToken === undefined) {
        delete process.env.DEVELOPER_RESET_TOKEN;
      } else {
        process.env.DEVELOPER_RESET_TOKEN = prevResetToken;
      }
    }
  });

  it('sends hardened security headers without exposing X-Powered-By', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("object-src 'none'");
    expect(res.headers['content-security-policy']).toContain('frame-ancestors');
  });

  it('returns JSON 404 for unknown or wrong-method /api routes instead of HTML fallback', async () => {
    const unknownRes = await request(app).get('/api/does-not-exist');
    expect(unknownRes.status).toBe(404);
    expect(unknownRes.headers['content-type']).toContain('application/json');
    expect(unknownRes.body.error).toBe('API endpoint not found.');

    const wrongMethodRes = await request(app).get('/api/auth/guest');
    expect(wrongMethodRes.status).toBe(404);
    expect(wrongMethodRes.headers['content-type']).toContain('application/json');
  });
});
