import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import type { GoogleGenAI } from '@google/genai';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-p2-4-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-phases-2-to-4-secret-min-32-chars!!';

let app: Express;
let engines: typeof import('../server/expansionEngines.ts');
let setAiClientFactoryForTesting: (factory: (() => GoogleGenAI) | null) => void;

beforeAll(async () => {
  const aiMod = await import('../server/ai.ts');
  setAiClientFactoryForTesting = aiMod.setAiClientFactoryForTesting;
  engines = await import('../server/expansionEngines.ts');
  const mod = await import('../server.ts');
  app = await mod.createApp({ enableVite: false });
});

beforeEach(() => {
  setAiClientFactoryForTesting(null);
});

afterAll(() => {
  setAiClientFactoryForTesting(null);
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }
});

describe('Phases 2-4 Pure Engine Unit Tests', () => {
  it('evaluates step-by-step math derivations (F07) and extracts linear/quadratic graph formula', () => {
    const good = engines.evaluateMathSteps({
      equationOrExpression: '2x + 4 = 10',
      stepsShown: ['2x = 10 - 4', '2x = 6'],
      finalExpression: 'x = 3',
    });
    expect(good.ruleMasteryPct).toBeGreaterThanOrEqual(80);
    expect(good.graphFormula).toBeTruthy();

    const incomplete = engines.evaluateMathSteps({
      equationOrExpression: '2x + 4 = 10',
      stepsShown: [],
      finalExpression: '3',
    });
    expect(incomplete.ruleMasteryPct).toBeLessThan(good.ruleMasteryPct);
  });

  it('computes entrepreneurship KES break-even & monthly net (F25) and financial literacy horizon (F26)', () => {
    const venture = engines.computeEntrepreneurshipMetrics({
      unitPriceKes: 500,
      unitCostKes: 200,
      fixedMonthlyCostKes: 9000,
      projectedMonthlyUnits: 50,
    });
    expect(venture.breakEvenUnits).toBe(30);
    expect(venture.projectedMonthlyNetKes).toBe(6000);

    const finance = engines.computeFinancialLiteracyRun({
      monthlyIncomeKes: 20000,
      needsKes: 10000,
      wantsKes: 4000,
      savingsKes: 6000,
      mobileMoneyFeePct: 1.5,
      annualInterestPct: 8,
      monthsHorizon: 12,
    });
    expect(finance.projectedBalanceKes).toBeGreaterThan(70000);
    expect(finance.healthNote).toBeTruthy();
  });
});

describe('Phases 2-4 End-to-End API, Consent, Safeguarding & RBAC Integration', () => {
  let ownerToken = '';
  let studentToken = '';
  let otherStudentToken = '';
  let parentToken = '';
  let verifiedTeacherToken = '';
  let studentId = '';
  let instId = '';

  it('sets up isolated school, student, guardian, and verified teacher actors', async () => {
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

    const adminReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'admin.p24@school.test',
        password: 'Password!2026',
        displayName: 'Principal P24',
        category: 'school_admin',
        institutionName: 'Kilimani STEM High',
      });
    instId = adminReg.body.user.institutionId;

    const stuReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'amina.p24@learner.test',
        password: 'Password!2026',
        displayName: 'Amina Wanjiku',
        category: 'student',
        institutionId: instId,
      });
    studentToken = stuReg.body.token;

    const stuList = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentToken}`);
    studentId = stuList.body.students[0].id;
    const linkCode = stuList.body.students[0].linkCode;

    const otherReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'stranger.p24@learner.test',
        password: 'Password!2026',
        displayName: 'Stranger Learner',
        category: 'student',
      });
    otherStudentToken = otherReg.body.token;

    const parentReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'guardian.p24@parent.test',
        password: 'Password!2026',
        displayName: 'Wanjiku Guardian',
        category: 'parent',
      });
    parentToken = parentReg.body.token;

    const linkParent = await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ code: linkCode, linkAs: 'parent' });
    expect(linkParent.status).toBe(200);

    const tchReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'teacher.p24@school.test',
        password: 'Password!2026',
        displayName: 'Ms. Njeri',
        category: 'teacher',
        institutionId: instId,
      });
    verifiedTeacherToken = tchReg.body.token;
    await request(app)
      .patch(`/api/developer/users/${tchReg.body.user.uid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });

    await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ code: linkCode, linkAs: 'teacher' });
  });

  it('Phase 2: blocks cross-student access, converts published PBL to portfolio_items, and enforces fieldwork safeguarding gates', async () => {
    const crossGet = await request(app)
      .get(`/api/students/${studentId}/practice-studio`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(crossGet.status).toBe(403);

    // F07 Math Workspace
    const mathRes = await request(app)
      .post(`/api/students/${studentId}/practice-studio/math`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        subject: 'Mathematics',
        topicTitle: 'Linear Equations',
        equationOrExpression: '3x - 6 = 12',
        stepsShown: ['3x = 18', 'x = 18 / 3'],
        finalExpression: 'x = 6',
      });
    expect(mathRes.status).toBe(201);
    expect(mathRes.body.mathSessions).toHaveLength(1);

    // F22 PBL create -> advance to 'published' auto-creates portfolio_items
    const pblCreate = await request(app)
      .post(`/api/students/${studentId}/practice-studio/pbl`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Solar Rainwater Purifier',
        researchNotes: 'Measured turbidity across community collection tanks.',
        skillsTargeted: ['Water Chemistry', 'Prototyping'],
      });
    expect(pblCreate.status).toBe(201);
    const projectId = pblCreate.body.pblProjects[0].id;

    const pblPublish = await request(app)
      .patch(`/api/students/${studentId}/practice-studio/pbl/${projectId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        currentStage: 'published',
        designPlan: 'Dual UV-solar distillation chamber with food-grade basin.',
        prototypeNotes: 'Built 5L prototype yielding 2.2L/hour at midday.',
        testFindings: 'Zero suspended solids detected in clear distillate.',
      });
    expect(pblPublish.status).toBe(200);
    expect(pblPublish.body.pblProjects[0].currentStage).toBe('published');
    expect(pblPublish.body.pblProjects[0].portfolioItemId).toBeTruthy();

    const fullStudentRes = await request(app)
      .get(`/api/students/${studentId}/bundle`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(fullStudentRes.status).toBe(200);
    expect(
      fullStudentRes.body.portfolioItems.some(
        (p: { id: string; title: string }) =>
          p.id === pblPublish.body.pblProjects[0].portfolioItemId && p.title === 'Solar Rainwater Purifier'
      )
    ).toBe(true);

    // F25 Entrepreneurship & F26 Financial Literacy
    const entRes = await request(app)
      .post(`/api/students/${studentId}/practice-studio/entrepreneurship`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        ventureName: 'EcoBriquette Co-op',
        targetProblem: 'High charcoal cost around school perimeter',
        valueProposition: 'Smokeless agricultural waste briquettes',
        unitPriceKes: 350,
        unitCostKes: 150,
        fixedMonthlyCostKes: 6000,
        projectedMonthlyUnits: 50,
        riskNotes: 'Seasonal husk supply variation',
      });
    expect(entRes.status).toBe(201);
    expect(entRes.body.entrepreneurshipPlans[0].breakEvenUnits).toBe(30);

    const finRes = await request(app)
      .post(`/api/students/${studentId}/practice-studio/financial-literacy`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        scenarioName: 'M-Pesa Savings Horizon',
        monthlyIncomeKes: 12000,
        needsKes: 6000,
        wantsKes: 2000,
        savingsKes: 4000,
        mobileMoneyFeePct: 1.5,
        annualInterestPct: 9,
        monthsHorizon: 12,
      });
    expect(finRes.status).toBe(201);
    expect(finRes.body.financialRuns[0].projectedBalanceKes).toBeGreaterThan(45000);

    // F28 Fieldwork Safeguarding Gate: student cannot self-approve guardian or educator
    const fwCreate = await request(app)
      .post(`/api/students/${studentId}/practice-studio/fieldwork`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Nairobi River Macroinvertebrate Survey',
        locationContext: 'Supervised perimeter walkway at Karura stream',
        observationNotes: 'Counted caddisfly larvae across 3 shallow riffles.',
        safetyPlan: 'Accompanied by biology teacher and two guardians; gloves and boots worn.',
      });
    expect(fwCreate.status).toBe(201);
    const fwId = fwCreate.body.fieldworkEntries[0].id;

    const stuApproveGuardian = await request(app)
      .patch(`/api/students/${studentId}/practice-studio/fieldwork/${fwId}/approve`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ kind: 'guardian' });
    expect(stuApproveGuardian.status).toBe(403);

    const stuApproveEdu = await request(app)
      .patch(`/api/students/${studentId}/practice-studio/fieldwork/${fwId}/approve`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ kind: 'educator' });
    expect(stuApproveEdu.status).toBe(403);

    const parentApprove = await request(app)
      .patch(`/api/students/${studentId}/practice-studio/fieldwork/${fwId}/approve`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ kind: 'guardian' });
    expect(parentApprove.status).toBe(200);
    expect(parentApprove.body.fieldworkEntries[0].guardianApproved).toBe(true);

    const eduApprove = await request(app)
      .patch(`/api/students/${studentId}/practice-studio/fieldwork/${fwId}/approve`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ kind: 'educator' });
    expect(eduApprove.status).toBe(200);
    expect(eduApprove.body.fieldworkEntries[0].educatorApproved).toBe(true);
  });

  it('Phase 3: computes skills gaps and enforces guardian-before-institution apprenticeship & mentor gates', async () => {
    const oppRes = await request(app)
      .get(`/api/students/${studentId}/opportunities`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(oppRes.status).toBe(200);
    expect(oppRes.body.opportunities.length).toBeGreaterThan(0);
    expect(Object.keys(oppRes.body.skillsGaps).length).toBeGreaterThan(0);

    const firstOpp = oppRes.body.opportunities[0];
    const trackRes = await request(app)
      .post(`/api/students/${studentId}/opportunities/track`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        opportunityId: firstOpp.id,
        status: 'in_progress',
        readinessNotes: 'Preparing personal essay and science portfolio',
        targetDate: '2026-10-15',
      });
    expect(trackRes.status).toBe(201);
    expect(trackRes.body.applications).toHaveLength(1);

    // F37 Apprenticeship dual gate (Guardian BEFORE Institution)
    const firstApprenticeship = oppRes.body.apprenticeships[0];
    const appApply = await request(app)
      .post(`/api/students/${studentId}/opportunities/apprenticeships/apply`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        listingId: firstApprenticeship.id,
        motivationNote: 'Eager to apply renewable energy telemetry and Python data logging skills.',
      });
    expect(appApply.status).toBe(201);
    const appId = appApply.body.apprenticeshipApplications[0].id;
    expect(appApply.body.apprenticeshipApplications[0].status).toBe('pending_guardian');

    // Institution CANNOT sign off before guardian approval -> 412
    const prematureInst = await request(app)
      .patch(`/api/students/${studentId}/opportunities/apprenticeships/${appId}/approve`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ gate: 'institution' });
    expect(prematureInst.status).toBe(412);

    // Student CANNOT spoof guardian approval -> 403
    const spoofGuardian = await request(app)
      .patch(`/api/students/${studentId}/opportunities/apprenticeships/${appId}/approve`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ gate: 'guardian' });
    expect(spoofGuardian.status).toBe(403);

    // Guardian approves -> Institution approves
    const guardOk = await request(app)
      .patch(`/api/students/${studentId}/opportunities/apprenticeships/${appId}/approve`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ gate: 'guardian' });
    expect(guardOk.status).toBe(200);
    expect(guardOk.body.apprenticeshipApplications[0].status).toBe('pending_institution');

    const instOk = await request(app)
      .patch(`/api/students/${studentId}/opportunities/apprenticeships/${appId}/approve`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ gate: 'institution' });
    expect(instOk.status).toBe(200);
    expect(instOk.body.apprenticeshipApplications[0].status).toBe('approved');

    // F39 Mentor connection guardian gate
    const mentor = oppRes.body.mentors[0];
    const mentorReq = await request(app)
      .post(`/api/students/${studentId}/opportunities/mentors/request`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mentorId: mentor.id, goalTopic: 'University Engineering Portfolio Review' });
    expect(mentorReq.status).toBe(201);
    const connId = mentorReq.body.mentorConnections[0].id;
    expect(mentorReq.body.mentorConnections[0].status).toBe('pending_guardian');

    const mentorApproved = await request(app)
      .patch(`/api/students/${studentId}/opportunities/mentors/${connId}/guardian-approve`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});
    expect(mentorApproved.status).toBe(200);
    expect(mentorApproved.body.mentorConnections[0].status).toBe('active');
  });

  it('Phase 4: manages collab doc revisions, Q&A accepted answers, educator publication review, accessibility prefs, and consent-gated translation', async () => {
    // F41 + F44 Collaborative docs & revision attribution
    const docCreate = await request(app)
      .post(`/api/students/${studentId}/community-equity/docs`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Coastal Mangrove Carbon Notes',
        contentMarkdown: '# Baseline\nInitial transect notes recorded.',
      });
    expect(docCreate.status).toBe(201);
    const docId = docCreate.body.collabDocs[0].id;

    const docEdit = await request(app)
      .patch(`/api/students/${studentId}/community-equity/docs/${docId}`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({
        contentMarkdown: '# Baseline\nInitial transect notes recorded.\n## Method Check\nVerified quadrat sizing.',
        summary: 'Added educator quadrat verification note',
      });
    expect(docEdit.status).toBe(200);
    expect(docEdit.body.collabDocs[0].version).toBe(2);
    expect(docEdit.body.collabDocs[0].revisions).toHaveLength(2);

    // F42 Discussion + Accepted Answer
    const discCreate = await request(app)
      .post(`/api/students/${studentId}/community-equity/discussions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        subject: 'Physics',
        title: 'Why does terminal velocity stabilize?',
        questionBody: 'At what point does air drag equal gravitational force?',
      });
    expect(discCreate.status).toBe(201);
    const discId = discCreate.body.discussions[0].id;

    const replyCreate = await request(app)
      .post(`/api/students/${studentId}/community-equity/discussions/${discId}/replies`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ body: 'When upward aerodynamic drag magnitude equals downward weight, net acceleration reaches zero.' });
    expect(replyCreate.status).toBe(201);
    const replyId = replyCreate.body.discussions[0].replies[0].id;

    const acceptRes = await request(app)
      .patch(`/api/students/${studentId}/community-equity/discussions/${discId}/replies/${replyId}/accept`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.discussions[0].replies[0].isAcceptedAnswer).toBe(true);

    // F45 Publication submission + educator-only review
    const pubRes = await request(app)
      .post(`/api/students/${studentId}/community-equity/publications`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Greywater Filtration via Moringa Seed Powder',
        abstractText: 'Controlled comparison of flocculation efficiency in school lab samples.',
        bodyMarkdown: 'Full experimental write-up with turbidity NTU readings.',
        citations: ['Kenya Water Institute 2025'],
      });
    expect(pubRes.status).toBe(201);
    const pubId = pubRes.body.publications[0].id;

    const stuPubReview = await request(app)
      .patch(`/api/community-equity/publications/${pubId}/review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reviewStatus: 'published', reviewerNotes: 'Self approval attempt' });
    expect(stuPubReview.status).toBe(403);

    const tchPubReview = await request(app)
      .patch(`/api/community-equity/publications/${pubId}/review`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ reviewStatus: 'published', reviewerNotes: 'Methodology and citations verified.' });
    expect(tchPubReview.status).toBe(200);
    expect(tchPubReview.body.reviewStatus).toBe('published');

    // F54 & F55 Accessibility & Low-Bandwidth persistence
    const a11yPut = await request(app)
      .put(`/api/students/${studentId}/community-equity/accessibility`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        fontScale: 1.25,
        reducedMotion: true,
        lowBandwidthMode: true,
        highContrast: true,
        dyslexiaFont: true,
        ttsRate: 1.1,
      });
    expect(a11yPut.status).toBe(200);
    expect(a11yPut.body.accessibilityPrefs.lowBandwidthMode).toBe(true);
    expect(a11yPut.body.accessibilityPrefs.fontScale).toBe(1.25);

    // F51 Parental consent gate (412 before consent -> 201 after consent)
    const blockedTranslate = await request(app)
      .post(`/api/students/${studentId}/community-equity/translate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        sourceText: 'Photosynthesis converts light energy into chemical energy.',
        targetLanguage: 'sw',
      });
    expect(blockedTranslate.status).toBe(412);
    expect(blockedTranslate.body.code).toBe('PARENTAL_CONSENT_REQUIRED');

    await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ status: 'granted', consentVersion: 'v2026.1' });

    setAiClientFactoryForTesting(() =>
      ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              translatedText: 'Usanisinuru hubadilisha nishati ya mwanga kuwa nishati ya kemikali.',
            }),
          }),
        },
      }) as unknown as GoogleGenAI
    );

    const okTranslate = await request(app)
      .post(`/api/students/${studentId}/community-equity/translate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        sourceText: 'Photosynthesis converts light energy into chemical energy.',
        targetLanguage: 'sw',
      });
    expect(okTranslate.status).toBe(201);
    expect(okTranslate.body.translations[0].translatedText).toContain('Usanisinuru');
  });
});
