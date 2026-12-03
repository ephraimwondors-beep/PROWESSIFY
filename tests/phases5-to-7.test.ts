import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-p5-7-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-phases-5-to-7-secret-min-32-chars!!';

let app: Express;
let engines: typeof import('../server/expansionEngines.ts');

beforeAll(async () => {
  engines = await import('../server/expansionEngines.ts');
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

describe('Phases 5-7 Pure Engine Unit Tests', () => {
  it('enforces SSRF URL rejection for localhost and RFC1918 targets (F92)', () => {
    expect(engines.validateExternalIntegrationUrl('https://127.0.0.1/lti').ok).toBe(false);
    expect(engines.validateExternalIntegrationUrl('http://localhost:8080/webhook').ok).toBe(false);
    expect(engines.validateExternalIntegrationUrl('https://10.0.0.5/api').ok).toBe(false);
    expect(engines.validateExternalIntegrationUrl('https://192.168.1.10/lms').ok).toBe(false);
    expect(engines.validateExternalIntegrationUrl('https://lms.strathmore.edu/lti/launch').ok).toBe(true);
  });
});

describe('Phases 5-7 End-to-End API, Institutional Isolation & Developer Ecosystem Integration', () => {
  let ownerToken = '';
  let instAId = '';
  let instBId = '';
  let teacherAToken = '';
  let adminBToken = '';
  let studentAToken = '';
  let studentAId = '';

  it('provisions isolated Institution A and Institution B staff and students', async () => {
    const boot = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '778899',
      });
    expect(boot.status).toBe(201);
    ownerToken = boot.body.token;

    const adminARes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'admin.a.p57@school.test',
        password: 'Password!2026',
        displayName: 'Principal A',
        category: 'school_admin',
        institutionName: 'School Alpha',
      });
    instAId = adminARes.body.user.institutionId;
    await request(app)
      .patch(`/api/developer/users/${adminARes.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });

    const adminBRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'admin.b.p57@school.test',
        password: 'Password!2026',
        displayName: 'Principal B',
        category: 'school_admin',
        institutionName: 'School Beta',
      });
    instBId = adminBRes.body.user.institutionId;
    adminBToken = adminBRes.body.token;
    await request(app)
      .patch(`/api/developer/users/${adminBRes.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });

    const tchARes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'teacher.a.p57@school.test',
        password: 'Password!2026',
        displayName: 'Mr. Kamau',
        category: 'teacher',
        institutionId: instAId,
      });
    teacherAToken = tchARes.body.token;
    await request(app)
      .patch(`/api/developer/users/${tchARes.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });

    const stuARes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'student.a.p57@learner.test',
        password: 'Password!2026',
        displayName: 'Zuri Student A',
        category: 'student',
        institutionId: instAId,
      });
    studentAToken = stuARes.body.token;

    const stuList = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentAToken}`);
    studentAId = stuList.body.students[0].id;

    // Seed two unresolved error journal entries for studentA to test F19 difficulty alert sync
    for (let i = 1; i <= 2; i += 1) {
      await request(app)
        .post(`/api/students/${studentAId}/error-journal`)
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          subject: 'Mathematics',
          title: `Sign inversion error #${i}`,
          category: 'conceptual',
          whatHappened: 'Dropped negative sign across equality.',
          rootCause: 'Rushed transposing step.',
          correctionStrategy: 'Rewrite inverse operation explicitly.',
        });
    }
  });

  it('Phase 5: enforces cross-institution isolation and runs curriculum, assignments, live polls, alerts, and inventory workflows', async () => {
    // Cross-institution suite read blocked -> 403
    const crossSuite = await request(app)
      .get(`/api/institutional/suite?institutionId=${instAId}`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossSuite.status).toBe(403);

    const suiteA = await request(app)
      .get('/api/institutional/suite')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(suiteA.status).toBe(200);
    expect(suiteA.body.outcomes.length).toBeGreaterThan(0);
    expect(suiteA.body.difficultyAlerts.some((a: { studentId: string }) => a.studentId === studentAId)).toBe(true);

    // F61 Toggle curriculum coverage
    const firstOutcomeId = suiteA.body.outcomes[0].id;
    const covRes = await request(app)
      .patch(`/api/institutional/outcomes/${firstOutcomeId}/coverage`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ covered: true, evidenceNote: 'Completed lab & practice assessment' });
    expect(covRes.status).toBe(200);
    expect(covRes.body.outcomes[0].covered).toBe(true);

    // F65 Assignment create -> student submit -> cross-school submission check 403 -> teacher grade
    const assignRes = await request(app)
      .post('/api/institutional/assignments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        title: 'Quadratic Factorisation Set',
        subject: 'Mathematics',
        curriculum: 'CBC',
        dueDate: '2026-12-15',
        instructions: 'Show complete intermediate algebraic steps.',
      });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.assignments[0].id;

    const submitRes = await request(app)
      .post(`/api/institutional/assignments/${assignmentId}/submit`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        studentId: studentAId,
        submissionText: 'x^2 - 5x + 6 = (x - 2)(x - 3), therefore x = 2 or x = 3.',
      });
    expect(submitRes.status).toBe(201);

    const crossSubs = await request(app)
      .get(`/api/institutional/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossSubs.status).toBe(403);

    const subsRes = await request(app)
      .get(`/api/institutional/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(subsRes.status).toBe(200);
    expect(subsRes.body.submissions).toHaveLength(1);
    const submissionId = subsRes.body.submissions[0].id;

    const gradeRes = await request(app)
      .patch(`/api/institutional/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ scorePct: 92, educatorFeedback: 'Clear factorisation steps verified.' });
    expect(gradeRes.status).toBe(200);

    // F63 Live classroom poll create -> vote -> close
    const pollCreate = await request(app)
      .post('/api/institutional/polls')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        questionPrompt: 'Which algebraic method needs more worked examples?',
        options: ['Completing the Square', 'Factoring', 'Graphing'],
      });
    expect(pollCreate.status).toBe(201);
    const pollId = pollCreate.body.livePolls[0].id;

    const voteRes = await request(app)
      .post(`/api/institutional/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ selectedIndex: 0 });
    expect(voteRes.status).toBe(200);
    expect(voteRes.body.livePolls[0].tallies[0]).toBe(1);

    const closeRes = await request(app)
      .patch(`/api/institutional/polls/${pollId}/close`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({});
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.livePolls[0].isActive).toBe(false);

    // F19 Update difficulty alert status
    const alertId = suiteA.body.difficultyAlerts[0].id;
    const alertUpd = await request(app)
      .patch(`/api/institutional/difficulty-alerts/${alertId}`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        interventionStatus: 'supported',
        educatorActionNote: 'Conducted 15-minute inverse operations clinic.',
      });
    expect(alertUpd.status).toBe(200);
    expect(alertUpd.body.difficultyAlerts[0].interventionStatus).toBe('supported');

    // F68 Inventory item create & book
    const invCreate = await request(app)
      .post('/api/institutional/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        itemName: 'Vernier Caliper Kits',
        category: 'lab_kit',
        quantityTotal: 5,
        locationNote: 'Physics Prep Room B',
      });
    expect(invCreate.status).toBe(201);
    const itemId = invCreate.body.schoolResources[0].id;

    const bookRes = await request(app)
      .post(`/api/institutional/resources/${itemId}/book`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ bookingDate: '2026-12-10', purpose: 'Grade 10 Measurement Practical' });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.schoolResources[0].quantityAvailable).toBe(4);
    expect(instBId).not.toBe(instAId);
  });

  it('Phase 6: runs longitudinal timeline, exam readiness, cognitive puzzles, transfer, challenges, curiosity save, and privacy toggle', async () => {
    const gmInit = await request(app)
      .get(`/api/students/${studentAId}/growth-mastery`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(gmInit.status).toBe(200);
    expect(gmInit.body.examReadiness.length).toBeGreaterThan(0);
    expect(gmInit.body.timeline.length).toBeGreaterThan(0);

    // F16 Cognitive puzzle
    const firstPuzzle = gmInit.body.cognitivePuzzleBank[0];
    const puzRes = await request(app)
      .post(`/api/students/${studentAId}/growth-mastery/puzzles`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ puzzleKey: firstPuzzle.key, answer: '64', strategyNote: 'Differences or cubes pattern' });
    expect(puzRes.status).toBe(201);
    expect(puzRes.body.cognitiveRuns).toHaveLength(1);

    // F15 Transfer assessment
    const transRes = await request(app)
      .post(`/api/students/${studentAId}/growth-mastery/transfer`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        sourceConcept: 'Proportional Ratios',
        newContextScenario: 'Scaling school garden fertilizer ratios for 4x plot area',
        studentResponse: 'Multiply both nutrient masses by factor 4 to preserve concentration ratio.',
      });
    expect(transRes.status).toBe(201);
    expect(transRes.body.transferAssessments[0].transferScorePct).toBeGreaterThan(0);

    // F81 Personal challenge + daily check-in
    const chalCreate = await request(app)
      .post(`/api/students/${studentAId}/growth-mastery/challenges`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ title: '7-Day Active Recall Sprint', targetDays: 7, reflectionPrompt: 'What concept clicked today?' });
    expect(chalCreate.status).toBe(201);
    const chalId = chalCreate.body.personalChallenges[0].id;

    const chalCheckin = await request(app)
      .post(`/api/students/${studentAId}/growth-mastery/challenges/${chalId}/checkin`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latestReflection: 'Derived completing the square from geometry.' });
    expect(chalCheckin.status).toBe(200);
    expect(chalCheckin.body.personalChallenges[0].completedDays).toBe(1);

    // F82 Curiosity brief 1-click save into Knowledge Library
    const firstBriefId = gmInit.body.curiosityBriefs[0].id;
    const saveBrief = await request(app)
      .post(`/api/students/${studentAId}/growth-mastery/curiosity/${firstBriefId}/save`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({});
    expect(saveBrief.status).toBe(201);

    const labsCheck = await request(app)
      .get(`/api/students/${studentAId}/learning-labs`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(labsCheck.status).toBe(200);
    expect(labsCheck.body.notes.length).toBeGreaterThanOrEqual(1);

    // F84 Celebration privacy opt-in toggle
    const privRes = await request(app)
      .patch(`/api/students/${studentAId}/growth-mastery/celebration-privacy`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ public: true });
    expect(privRes.status).toBe(200);
    expect(privRes.body.celebrationPrivacyPublic).toBe(true);
  });

  it('Phase 7: locks developer ecosystem to Platform Owner MFA, tests partner API keys, SSRF blocks, flags, A/B experiments, incidents & data quality', async () => {
    // Non-owner blocked from /api/developer/ecosystem -> 403
    const forbiddenEco = await request(app)
      .get('/api/developer/ecosystem')
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(forbiddenEco.status).toBe(403);

    const devEco = await request(app)
      .get('/api/developer/ecosystem')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(devEco.status).toBe(200);
    expect(devEco.body.dataQuality.sqliteIntegrity).toBe('ok');

    // F93 API Key mint -> sandbox access -> revoke -> 401
    const mintRes = await request(app)
      .post('/api/developer/ecosystem/api-keys')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ label: 'National Scholarship Portal Partner', scopes: ['sandbox:read'] });
    expect(mintRes.status).toBe(201);
    const rawKey = mintRes.body.rawKey as string;
    expect(rawKey.startsWith('sk_prw_')).toBe(true);
    const keyId = mintRes.body.ecosystem.apiKeys[0].id;

    const sandboxOk = await request(app)
      .get('/api/v1/sandbox/status')
      .set('Authorization', `Bearer ${rawKey}`);
    expect(sandboxOk.status).toBe(200);
    expect(sandboxOk.body.authenticated).toBe(true);

    const revokeRes = await request(app)
      .delete(`/api/developer/ecosystem/api-keys/${keyId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    expect(revokeRes.status).toBe(200);

    const sandboxAfterRevoke = await request(app)
      .get('/api/v1/sandbox/status')
      .set('Authorization', `Bearer ${rawKey}`);
    expect(sandboxAfterRevoke.status).toBe(401);

    // F92 SSRF rejection
    const ssrfRes = await request(app)
      .post('/api/developer/ecosystem/integrations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        institutionId: instAId,
        institutionName: 'School Alpha',
        providerType: 'lti_1_3',
        endpointUrl: 'http://127.0.0.1:9000/internal',
        status: 'unconfigured_needs_credentials',
        setupInstructions: 'Test',
      });
    expect(ssrfRes.status).toBe(400);

    // F95 & F96 Feature flags + A/B experiments + public evaluation
    const flagRes = await request(app)
      .put('/api/developer/ecosystem/feature-flags/adaptive_hints_v2')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        description: 'Progressive Socratic hint reveal',
        enabled: true,
        rolloutPercentage: 100,
        targetInstitutions: [instAId],
      });
    expect(flagRes.status).toBe(200);

    const evalRes = await request(app)
      .get('/api/feature-flags/evaluate')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.flags.adaptive_hints_v2).toBe(true);

    const expRes = await request(app)
      .post('/api/developer/ecosystem/experiments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        experimentKey: 'socratic_vs_worked',
        title: 'Socratic Prompt vs Worked Step Comparison',
        linkedFlagKey: 'adaptive_hints_v2',
        variantA: 'Worked Example First',
        variantB: 'Socratic Hint First',
        ethicalGuardrailNote: 'Both groups retain complete answer explanations after attempt.',
      });
    expect(expRes.status).toBe(201);

    // F98 Incident open -> public status visible -> resolve
    const incOpen = await request(app)
      .post('/api/developer/ecosystem/incidents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Scheduled Audio Transcription Maintenance',
        severity: 'minor',
        publicSummary: 'Speech-to-text batch processing is queued for 10 minutes.',
      });
    expect(incOpen.status).toBe(201);
    const incId = incOpen.body.incidents[0].id;

    const pubDuring = await request(app).get('/api/public/status');
    expect(pubDuring.status).toBe(200);
    expect(pubDuring.body.activeIncidents.some((i: { id: string }) => i.id === incId)).toBe(true);

    const incResolve = await request(app)
      .patch(`/api/developer/ecosystem/incidents/${incId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'resolved' });
    expect(incResolve.status).toBe(200);

    const pubAfter = await request(app).get('/api/public/status');
    expect(pubAfter.body.activeIncidents.some((i: { id: string }) => i.id === incId)).toBe(false);
  });
});
