import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-consent-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-consent-secret-key-minimum-32-chars!';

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

describe('Link Code Lifecycle & Parental Consent Ledger', () => {
  let studentToken = '';
  let parentToken = '';
  let unlinkedParentToken = '';
  let teacherToken = '';
  let studentId = '';
  let initialLinkCode = '';
  let rotatedLinkCode = '';

  it('always initializes parentalConsentVerified to false and issues a PRW-XXXXXXXX link code', async () => {
    const stuReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'child@learner.test',
        password: 'Password!2026',
        displayName: 'Kamau Learner',
        category: 'student',
      });
    expect(stuReg.status).toBe(201);
    studentToken = stuReg.body.token;

    // Even if client sends parentalConsentVerified: true, server forces false
    const createRes = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        fullName: 'Kamau Second Profile',
        gradeLevel: 'Grade 9',
        curriculum: 'CBC',
        parentalConsentVerified: true,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.student.parentalConsentVerified).toBe(false);
    expect(createRes.body.student.consentStatus).toBe('pending');
    expect(createRes.body.student.linkCode).toMatch(/^PRW-[A-Z0-9]{8}$/);

    studentId = createRes.body.student.id;
    initialLinkCode = createRes.body.student.linkCode;
  });

  it('rotates link codes, invalidates old codes, and enforces role-based linking rules', async () => {
    const rotRes = await request(app)
      .post(`/api/students/${studentId}/link-code/rotate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(rotRes.status).toBe(200);
    rotatedLinkCode = rotRes.body.linkCode;
    expect(rotatedLinkCode).toMatch(/^PRW-[A-Z0-9]{8}$/);
    expect(rotatedLinkCode).not.toBe(initialLinkCode);

    const parentReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'guardian@parent.test',
        password: 'Password!2026',
        displayName: 'Grace Guardian',
        category: 'parent',
      });
    parentToken = parentReg.body.token;

    const unlinkedReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'stranger@parent.test',
        password: 'Password!2026',
        displayName: 'Other Parent',
        category: 'parent',
      });
    unlinkedParentToken = unlinkedReg.body.token;

    const teacherReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'mentor@teacher.test',
        password: 'Password!2026',
        displayName: 'Mr. Otieno',
        category: 'teacher',
      });
    teacherToken = teacherReg.body.token;

    // Revoked old link code fails with 410
    const oldCodeAttempt = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ code: initialLinkCode, linkAs: 'parent' });
    expect(oldCodeAttempt.status).toBe(410);

    // Teacher cannot link as parent
    const wrongRoleAttempt = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ code: rotatedLinkCode, linkAs: 'parent' });
    expect(wrongRoleAttempt.status).toBe(403);

    // Parent cannot link as teacher
    const parentAsTeacher = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ code: rotatedLinkCode, linkAs: 'teacher' });
    expect(parentAsTeacher.status).toBe(403);

    // Valid guardian and teacher linking via rotated code
    const parentLinkOk = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ code: rotatedLinkCode, linkAs: 'parent' });
    expect(parentLinkOk.status).toBe(200);
    expect(parentLinkOk.body.studentId).toBe(studentId);

    const teacherLinkOk = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ code: rotatedLinkCode, linkAs: 'teacher' });
    expect(teacherLinkOk.status).toBe(200);

    // Revoke link codes -> subsequent use returns 410
    const revokeRes = await request(app)
      .delete(`/api/students/${studentId}/link-code`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${unlinkedParentToken}`)
      .send({ code: rotatedLinkCode, linkAs: 'parent' });
    expect(afterRevoke.status).toBe(410);
  });

  it('restricts parental consent grant/withdraw strictly to actively linked guardian and blocks AI when withdrawn', async () => {
    // Student cannot self-grant consent
    const stuGrant = await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'granted' });
    expect(stuGrant.status).toBe(403);

    // Teacher cannot grant consent
    const tchGrant = await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'granted' });
    expect(tchGrant.status).toBe(403);

    // Unlinked parent cannot grant consent
    const unlinkedGrant = await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${unlinkedParentToken}`)
      .send({ status: 'granted' });
    expect(unlinkedGrant.status).toBe(403);

    // AI analyze blocked with 412 before consent is granted
    const aiBeforeConsent = await request(app)
      .post('/api/ai/analyze')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ studentId });
    expect(aiBeforeConsent.status).toBe(412);
    expect(aiBeforeConsent.body.code).toBe('PARENTAL_CONSENT_REQUIRED');

    // Linked parent grants consent -> immutable ledger entry written
    const grantRes = await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ status: 'granted', consentVersion: 'v2026.2', note: 'Verified at home' });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.student.parentalConsentVerified).toBe(true);
    expect(grantRes.body.consentRecord.status).toBe('granted');
    expect(grantRes.body.consentRecord.consentVersion).toBe('v2026.2');

    // Linked parent withdraws consent -> history has 2 entries & AI is blocked again
    const withdrawRes = await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ status: 'withdrawn', note: 'Pausing AI analysis' });
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.student.parentalConsentVerified).toBe(false);
    expect(withdrawRes.body.student.consentStatus).toBe('withdrawn');

    const historyRes = await request(app)
      .get(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.history).toHaveLength(2);

    const aiAfterWithdraw = await request(app)
      .post('/api/ai/analyze')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ studentId });
    expect(aiAfterWithdraw.status).toBe(412);
  });
});
