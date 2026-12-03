import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import type { GoogleGenAI } from '@google/genai';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-studios-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-phase1-studios-secret-key-min-32!';

let app: Express;
let studios: typeof import('../server/phase1Studios.ts');
let setAiClientFactoryForTesting: (factory: (() => GoogleGenAI) | null) => void;
let capturedPrompts: string[] = [];

beforeAll(async () => {
  const aiMod = await import('../server/ai.ts');
  setAiClientFactoryForTesting = aiMod.setAiClientFactoryForTesting;
  studios = await import('../server/phase1Studios.ts');

  const mod = await import('../server.ts');
  app = await mod.createApp({ enableVite: false });
});

beforeEach(() => {
  capturedPrompts = [];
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

describe('Phase 1 Studios (F12 Critical Thinking & F13 Problem-Solving Unit Tests)', () => {
  it('evaluates critical thinking assumptions, evidence critique, and balanced conclusion without clinical/IQ claims', () => {
    const scenario = studios.CRITICAL_THINKING_SCENARIOS[0];
    const strong = studios.evaluateCriticalThinkingResponse({
      scenario,
      identifiedAssumption:
        'The claim assumes that other school resources, teacher quality, and student baseline remained equal during that year.',
      evidenceEvaluation:
        'Six schools is a very small sample without a control group to compare against, so correlation does not prove causation given attendance and textbook variables.',
      justifiedConclusion:
        'Solar lighting likely helped evening study, alongside other improvements, so we should compare with a control cohort before concluding sole cause.',
    });
    expect(strong.rubricScorePct).toBeGreaterThanOrEqual(90);
    expect(strong.reasoningStrengths.length).toBeGreaterThanOrEqual(2);

    const weak = studios.evaluateCriticalThinkingResponse({
      scenario,
      identifiedAssumption: 'Solar lights work.',
      evidenceEvaluation: 'It went up 14 percent.',
      justifiedConclusion: 'Yes it works.',
    });
    expect(weak.rubricScorePct).toBeLessThan(strong.rubricScorePct);
    expect(weak.improvementAreas.length).toBeGreaterThanOrEqual(2);
  });

  it('rewards sound problem-solving strategy independently of minor calculation slips', () => {
    const problem = studios.PROBLEM_SOLVING_SCENARIOS[0];
    const soundStrategySlipExecution = studios.evaluateProblemSolvingResponse({
      problemKey: problem.problemKey,
      scenario: problem,
      problemStatementNotes:
        'Find the maximum number of full seedling trays and leftover money after fixed purchases.',
      availableInfo: 'Budget = 18000, tank = 9600, 4 drip lines at 1400 each, tray = 450.',
      strategySelected: 'Stepwise Budget Subtraction',
      workingSteps:
        'First subtract the mandatory tank cost from total budget, then subtract 4 drip lines, then divide remaining funds by 450.',
      finalOutcome: '5 trays with 550 left',
    } as Parameters<typeof studios.evaluateProblemSolvingResponse>[0]);

    expect(soundStrategySlipExecution.strategyScorePct).toBeGreaterThanOrEqual(85);
    expect(soundStrategySlipExecution.executionScorePct).toBeLessThan(70);
    expect(soundStrategySlipExecution.processFeedback).toContain('Strong problem decomposition');
  });
});

describe('Phase 1 Studios Integration (F04, F05, F12, F13)', () => {
  let ownerToken = '';
  let studentToken = '';
  let otherStudentToken = '';
  let verifiedTeacherToken = '';
  let studentId = '';
  let explanationId = '';
  let questionId = '';
  let criticalSubId = '';
  let problemSubId = '';

  it('enforces auth, consent gate, RBAC isolation, F04 re-explain & follow-up, F05 validation & educator approval, and F12/F13 workflows', async () => {
    const boot = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '778899',
      });
    ownerToken = boot.body.token;

    const stuReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'st.studios@learner.test',
        password: 'Password!2026',
        displayName: 'Amina Studio',
        category: 'student',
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
        email: 'other.studios@learner.test',
        password: 'Password!2026',
        displayName: 'Other Studio Learner',
        category: 'student',
      });
    otherStudentToken = otherReg.body.token;

    // Cross-student isolation -> 403
    const crossGet = await request(app)
      .get(`/api/students/${studentId}/learning-studios`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(crossGet.status).toBe(403);

    // Missing parental consent gate on F04 & F05 -> 412
    const unconsentedExplain = await request(app)
      .post(`/api/students/${studentId}/learning-studios/explain`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ concept: 'Quadratic Vertex', subject: 'Mathematics', complexityLevel: 'intuitive' });
    expect(unconsentedExplain.status).toBe(412);
    expect(unconsentedExplain.body.code).toBe('PARENTAL_CONSENT_REQUIRED');

    const unconsentedQ = await request(app)
      .post(`/api/students/${studentId}/learning-studios/questions/generate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        subject: 'Mathematics',
        topicFocus: 'Linear Equations',
        questionType: 'multiple_choice',
        difficulty: 'standard',
        quantity: 1,
      });
    expect(unconsentedQ.status).toBe(412);

    // Grant parental consent via Platform Owner override
    await request(app)
      .patch(`/api/students/${studentId}/consent`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'granted', consentVersion: 'v2026.1' });

    // Setup verified linked teacher
    const tchReg = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'studios.teacher@school.test',
        password: 'Password!2026',
        displayName: 'Mr. Mwangi',
        category: 'teacher',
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

    // --- F04: Concept Explainer + Alternative Angle + Follow-up ---
    setAiClientFactoryForTesting(() =>
      ({
        models: {
          generateContent: async (args: { contents: string }) => {
            const promptText = String(args.contents);
            capturedPrompts.push(promptText);
            if (promptText.includes('targeted follow-up question')) {
              return {
                text: JSON.stringify({
                  answer: 'Because squaring any real number is zero or positive, the minimum occurs right where the squared bracket vanishes.',
                }),
              };
            }
            return {
              text: JSON.stringify({
                intuitiveExplanation: promptText.includes('COMPLETELY DIFFERENT analogy')
                  ? 'Think of shifting a parabolic satellite dish left or right until its focal point rests directly over the origin.'
                  : 'Think of balancing a symmetric arch so its highest or lowest point sits cleanly at the center.',
                stepByStepBreakdown: [
                  'Group the x-squared and x terms together.',
                  'Halve the linear coefficient and square it.',
                  'Add and subtract that square to keep the equation balanced.',
                ],
                advancedTreatment: 'In general, ax^2 + bx + c = a(x + b/2a)^2 + (c - b^2/4a).',
                visualAnalogy: 'A geometric square missing one small corner tile.',
              }),
            };
          },
        },
      }) as unknown as GoogleGenAI
    );

    const explainRes1 = await request(app)
      .post(`/api/students/${studentId}/learning-studios/explain`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        concept: 'Completing the square',
        subject: 'Mathematics',
        complexityLevel: 'intuitive',
      });
    expect(explainRes1.status).toBe(201);
    expect(explainRes1.body.explanation.attemptNumber).toBe(1);
    explanationId = explainRes1.body.explanation.id;

    // Re-explain ("Still confused") increments attemptNumber and injects prior framing
    const explainRes2 = await request(app)
      .post(`/api/students/${studentId}/learning-studios/explain`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        concept: 'Completing the square',
        subject: 'Mathematics',
        complexityLevel: 'standard',
        priorExplanationId: explanationId,
      });
    expect(explainRes2.status).toBe(201);
    expect(explainRes2.body.explanation.attemptNumber).toBe(2);
    expect(capturedPrompts[1]).toContain('COMPLETELY DIFFERENT analogy');

    const followUpRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/explain/${explanationId}/followup`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ question: 'Why does the squared bracket mark the minimum?' });
    expect(followUpRes.status).toBe(200);
    expect(followUpRes.body.explanation.followUpAnswer).toContain('squared bracket vanishes');

    // --- F05: Question Generator (Structural MC Rejection -> Valid Generation -> Attempt -> Educator Approval) ---
    setAiClientFactoryForTesting(() =>
      ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              questions: [
                {
                  prompt: 'Malformed MC without options',
                  options: ['Only One'],
                  correctAnswer: 'Only One',
                  explanation: 'Invalid MC',
                  markingCriteria: ['1 mark'],
                },
              ],
            }),
          }),
        },
      }) as unknown as GoogleGenAI
    );

    const badMcRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/questions/generate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        subject: 'Mathematics',
        topicFocus: 'Linear Equations',
        questionType: 'multiple_choice',
        difficulty: 'standard',
        quantity: 1,
      });
    expect(badMcRes.status).toBe(502);

    setAiClientFactoryForTesting(() =>
      ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              questions: [
                {
                  prompt: 'Solve for x: 3x - 7 = 11',
                  options: ['x = 4', 'x = 6', 'x = 8', 'x = 18'],
                  correctAnswer: 'x = 6',
                  explanation: 'Add 7 to both sides to get 3x = 18, then divide by 3.',
                  markingCriteria: ['Add 7 correctly', 'Divide by 3 to isolate x'],
                },
              ],
            }),
          }),
        },
      }) as unknown as GoogleGenAI
    );

    const genQRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/questions/generate`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        subject: 'Mathematics',
        topicFocus: 'Linear Equations',
        questionType: 'multiple_choice',
        difficulty: 'standard',
        quantity: 1,
      });
    expect(genQRes.status).toBe(201);
    expect(genQRes.body.questions).toHaveLength(1);
    expect(genQRes.body.questions[0].sourceOrigin).toBe('ai_generated');
    expect(genQRes.body.questions[0].teacherApproved).toBe(false);
    questionId = genQRes.body.questions[0].id;

    // Student submits answer
    const attemptRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/questions/${questionId}/attempt`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ studentAnswer: 'x = 6' });
    expect(attemptRes.status).toBe(201);
    expect(attemptRes.body.attempt.isCorrect).toBe(true);
    expect(attemptRes.body.attempt.selfScorePct).toBe(100);

    // Student cannot self-approve AI practice question
    const stuApprove = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/questions/${questionId}/approve`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ approved: true });
    expect(stuApprove.status).toBe(403);

    // Verified linked teacher approves question
    const tchApprove = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/questions/${questionId}/approve`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ approved: true });
    expect(tchApprove.status).toBe(200);
    expect(tchApprove.body.question.teacherApproved).toBe(true);

    // --- F12: Critical Thinking Assessment + Verified Educator Observation ---
    const ctRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/critical-thinking/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        scenarioKey: 'ct-solar-attendance',
        identifiedAssumption:
          'Assumes teacher allocation, textbooks, and baseline student attendance stayed equal across those schools.',
        evidenceEvaluation:
          'Only six schools were checked without a control group to compare against, confusing correlation with causation.',
        justifiedConclusion:
          'Solar lighting may help evening study alongside other factors, so further controlled study is needed.',
      });
    expect(ctRes.status).toBe(201);
    expect(ctRes.body.submission.rubricScorePct).toBeGreaterThanOrEqual(80);
    criticalSubId = ctRes.body.submission.id;

    const stuCtReview = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/critical-thinking/${criticalSubId}/review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ educatorObservation: 'Self-review' });
    expect(stuCtReview.status).toBe(403);

    const tchCtReview = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/critical-thinking/${criticalSubId}/review`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ educatorObservation: 'Strong recognition of missing control groups.' });
    expect(tchCtReview.status).toBe(200);
    expect(tchCtReview.body.submission.educatorObservation).toBe(
      'Strong recognition of missing control groups.'
    );

    // --- F13: Problem-Solving Studio + Verified Educator Review ---
    const psRes = await request(app)
      .post(`/api/students/${studentId}/learning-studios/problem-solving/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        problemKey: 'ps-school-garden-budget',
        problemStatementNotes:
          'Determine maximum full trays of seedlings and remaining change after fixed purchases.',
        availableInfo: 'Total KES 18000; tank KES 9600; 4 drip lines at 1400; tray at 450.',
        strategySelected: 'Stepwise Budget Subtraction',
        workingSteps:
          'Tank + 4 drip lines = 9600 + 5600 = 15200. Remaining = 18000 - 15200 = 2800. 2800 / 450 = 6 trays with 100 change.',
        finalOutcome: '6 trays and KES 100 remaining',
      });
    expect(psRes.status).toBe(201);
    expect(psRes.body.submission.strategyScorePct).toBe(100);
    expect(psRes.body.submission.executionScorePct).toBe(100);
    problemSubId = psRes.body.submission.id;

    const stuPsReview = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/problem-solving/${problemSubId}/review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ educatorObservation: 'Self' });
    expect(stuPsReview.status).toBe(403);

    const tchPsReview = await request(app)
      .patch(`/api/students/${studentId}/learning-studios/problem-solving/${problemSubId}/review`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ educatorObservation: 'Clean constraint decomposition and unit verification.' });
    expect(tchPsReview.status).toBe(200);
    expect(tchPsReview.body.submission.educatorObservation).toBe(
      'Clean constraint decomposition and unit verification.'
    );

    // Bundle endpoint returns all persisted studio artifacts
    const studioBundle = await request(app)
      .get(`/api/students/${studentId}/learning-studios`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studioBundle.status).toBe(200);
    expect(studioBundle.body.explanations).toHaveLength(2);
    expect(studioBundle.body.questions).toHaveLength(1);
    expect(studioBundle.body.questionAttempts).toHaveLength(1);
    expect(studioBundle.body.criticalSubmissions).toHaveLength(1);
    expect(studioBundle.body.problemSubmissions).toHaveLength(1);
  });
});
