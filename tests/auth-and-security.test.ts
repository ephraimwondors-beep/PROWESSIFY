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
});
