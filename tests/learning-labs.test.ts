import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import type {
  AcademicRecord,
  DiagnosticAttempt,
  ErrorJournalEntry,
  LearningTopicSeed,
  SpacedRepetitionCard,
} from '../src/types/prowessify.ts';

const tmpDbPath = path.join(os.tmpdir(), `prowessify-labs-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-learning-labs-secret-key-min-32-chars!';

let app: Express;
let intel: typeof import('../server/learningIntel.ts');

beforeAll(async () => {
  intel = await import('../server/learningIntel.ts');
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

describe('Phase 1 Learning Intelligence Engines (Unit Tests)', () => {
  it('computes SM-2 intervals, ease factor clamping [1.3, 3.0], and lapse resets', () => {
    const baseNow = new Date('2026-06-01T08:00:00.000Z');

    // First good review -> 1 day
    const r1 = intel.computeSm2Schedule(
      { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 },
      'good',
      baseNow
    );
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);
    expect(r1.easeFactor).toBe(2.5);
    expect(r1.nextReviewAt).toBe('2026-06-02T08:00:00.000Z');

    // Second good review -> 6 days
    const r2 = intel.computeSm2Schedule(r1, 'good', baseNow);
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(6);

    // Third easy review -> scaled + bonus and clamped <= 3.0
    const r3 = intel.computeSm2Schedule(
      { easeFactor: 2.95, intervalDays: 10, repetitions: 2, lapses: 0 },
      'easy',
      baseNow
    );
    expect(r3.repetitions).toBe(3);
    expect(r3.easeFactor).toBe(3.0);
    expect(r3.intervalDays).toBeGreaterThan(30);

    // Impossible rating -> resets repetitions & intervalDays=1, increments lapses, clamps >= 1.3
    const lapsed = intel.computeSm2Schedule(
      { easeFactor: 1.4, intervalDays: 20, repetitions: 4, lapses: 1 },
      'impossible',
      baseNow
    );
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.lapses).toBe(2);
    expect(lapsed.easeFactor).toBe(1.3);
  });

  it('computes metacognitive calibration buckets and summary metrics', () => {
    expect(intel.computeCalibrationBucket('high', false)).toBe('Overconfident');
    expect(intel.computeCalibrationBucket('low', true)).toBe('Underconfident');
    expect(intel.computeCalibrationBucket('high', true)).toBe('Well-Calibrated');
    expect(intel.computeCalibrationBucket('medium', false)).toBe('Well-Calibrated');

    const attempts: DiagnosticAttempt[] = [
      {
        id: 'd1',
        studentId: 's1',
        topicKey: 't1',
        topicTitle: 'Topic 1',
        subject: 'Math',
        curriculum: 'CBC',
        selectedOptionIndex: 0,
        isCorrect: true,
        confidenceLevel: 'high',
        calibrationBucket: 'Well-Calibrated',
        explanation: '',
        createdAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 'd2',
        studentId: 's1',
        topicKey: 't2',
        topicTitle: 'Topic 2',
        subject: 'Math',
        curriculum: 'CBC',
        selectedOptionIndex: 2,
        isCorrect: false,
        confidenceLevel: 'high',
        calibrationBucket: 'Overconfident',
        explanation: '',
        createdAt: '2026-06-01T00:01:00Z',
      },
      {
        id: 'd3',
        studentId: 's1',
        topicKey: 't3',
        topicTitle: 'Topic 3',
        subject: 'Physics',
        curriculum: 'CBC',
        selectedOptionIndex: 1,
        isCorrect: true,
        confidenceLevel: 'low',
        calibrationBucket: 'Underconfident',
        explanation: '',
        createdAt: '2026-06-01T00:02:00Z',
      },
    ];

    const summary = intel.computeCalibrationSummary(attempts);
    expect(summary.totalAttempts).toBe(3);
    expect(summary.accuracyPct).toBe(67);
    expect(summary.wellCalibratedCount).toBe(1);
    expect(summary.overconfidentCount).toBe(1);
    expect(summary.underconfidentCount).toBe(1);
    expect(summary.calibrationScorePct).toBe(33);
  });

  it('propagates Confirmed Prerequisite Gap and Possible Gap across topic graph with explanations', () => {
    const topics: LearningTopicSeed[] = [
      {
        topicKey: 'prereq-unverified',
        title: 'Unverified Foundation',
        subject: 'Chemistry',
        curriculum: 'CBC',
        gradeBand: 'Grade 9',
        orderIndex: 1,
        estimatedMinutes: 20,
        summary: 'Base',
        prerequisiteKeys: [],
        diagnosticPrompt: 'Q1',
        diagnosticOptions: ['A', 'B'],
        correctOptionIndex: 0,
        diagnosticExplanation: 'A is right',
      },
      {
        topicKey: 'prereq-weak',
        title: 'Linear Basics',
        subject: 'Mathematics',
        curriculum: 'CBC',
        gradeBand: 'Grade 9',
        orderIndex: 2,
        estimatedMinutes: 20,
        summary: 'Base',
        prerequisiteKeys: [],
        diagnosticPrompt: 'Q2',
        diagnosticOptions: ['A', 'B'],
        correctOptionIndex: 0,
        diagnosticExplanation: 'A is right',
      },
      {
        topicKey: 'downstream-chem',
        title: 'Stoichiometry',
        subject: 'Chemistry',
        curriculum: 'CBC',
        gradeBand: 'Grade 10',
        orderIndex: 3,
        estimatedMinutes: 30,
        summary: 'Adv',
        prerequisiteKeys: ['prereq-unverified'],
        diagnosticPrompt: 'Q3',
        diagnosticOptions: ['A', 'B'],
        correctOptionIndex: 0,
        diagnosticExplanation: 'A is right',
      },
      {
        topicKey: 'downstream-math',
        title: 'Quadratics',
        subject: 'Mathematics',
        curriculum: 'CBC',
        gradeBand: 'Grade 10',
        orderIndex: 4,
        estimatedMinutes: 30,
        summary: 'Adv',
        prerequisiteKeys: ['prereq-weak'],
        diagnosticPrompt: 'Q4',
        diagnosticOptions: ['A', 'B'],
        correctOptionIndex: 0,
        diagnosticExplanation: 'A is right',
      },
      {
        topicKey: 'strong-bio',
        title: 'Cell Transport',
        subject: 'Biology',
        curriculum: 'CBC',
        gradeBand: 'Grade 10',
        orderIndex: 5,
        estimatedMinutes: 25,
        summary: 'Strong',
        prerequisiteKeys: [],
        diagnosticPrompt: 'Q5',
        diagnosticOptions: ['A', 'B'],
        correctOptionIndex: 0,
        diagnosticExplanation: 'A is right',
      },
    ];

    const academics: AcademicRecord[] = [
      {
        id: 'ac1',
        studentId: 's1',
        studentOwnerUid: 'u1',
        authorizedUids: ['u1'],
        subject: 'Chemistry',
        title: 'Chem Quiz',
        assessmentType: 'Quiz',
        curriculumSystem: 'CBC',
        competencyBand: 'Approaching Expectations',
        score: 52,
        maxScore: 100,
        percentage: 52,
        term: 'Term 1',
        recordedAt: '2026-05-01',
        enteredByUid: 'u1',
        enteredByRole: 'student',
        verifiedByTeacher: false,
        teacherNotes: '',
      },
      {
        id: 'ac2',
        studentId: 's1',
        studentOwnerUid: 'u1',
        authorizedUids: ['u1'],
        subject: 'Mathematics',
        title: 'Math Test',
        assessmentType: 'Exam',
        curriculumSystem: 'CBC',
        competencyBand: 'Approaching Expectations',
        score: 55,
        maxScore: 100,
        percentage: 55,
        term: 'Term 1',
        recordedAt: '2026-05-02',
        enteredByUid: 'u1',
        enteredByRole: 'student',
        verifiedByTeacher: false,
        teacherNotes: '',
      },
    ];

    const diagnostics: DiagnosticAttempt[] = [
      {
        id: 'dg1',
        studentId: 's1',
        topicKey: 'strong-bio',
        topicTitle: 'Cell Transport',
        subject: 'Biology',
        curriculum: 'CBC',
        selectedOptionIndex: 0,
        isCorrect: true,
        confidenceLevel: 'high',
        calibrationBucket: 'Well-Calibrated',
        explanation: 'Right',
        createdAt: '2026-05-03T00:00:00Z',
      },
    ];

    const cards: SpacedRepetitionCard[] = [
      {
        id: 'c1',
        studentId: 's1',
        studentOwnerUid: 'u1',
        subject: 'Biology',
        curriculum: 'CBC',
        topicKey: 'strong-bio',
        front: 'Osmosis?',
        back: 'Water movement',
        hint: '',
        tags: [],
        easeFactor: 2.5,
        intervalDays: 14,
        repetitions: 3,
        lapses: 0,
        nextReviewAt: '2026-06-15T00:00:00Z',
        reviewHistoryCount: 3,
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-10T00:00:00Z',
      },
    ];

    // Note: prereq-unverified shares 'Chemistry' subject so let's keep a separate Biology/Physics edge or verify classification:
    // Give prereq-unverified subject 'General Lab' so it has 0 direct evidence, while downstream-chem has Chemistry avg 52%.
    topics[0].subject = 'General Lab';

    const pathSnapshot = intel.evaluateLearningPath({
      topics,
      progressOverrides: new Map(),
      academics,
      diagnostics,
      cards,
      errorJournal: [],
    });

    const unverifiedPrereq = pathSnapshot.topics.find((t) => t.topicKey === 'prereq-unverified')!;
    const weakPrereq = pathSnapshot.topics.find((t) => t.topicKey === 'prereq-weak')!;
    const strongBio = pathSnapshot.topics.find((t) => t.topicKey === 'strong-bio')!;

    expect(unverifiedPrereq.classification).toBe('Possible Gap');
    expect(unverifiedPrereq.recommendationReason).toContain('diagnostic check');
    expect(weakPrereq.classification).toBe('Confirmed Prerequisite Gap');
    expect(strongBio.classification).toBe('Strong');
    expect(pathSnapshot.recommendedNext[0].classification).toBe('Confirmed Prerequisite Gap');
  });

  it('aggregates recurring error categories and top subjects', () => {
    const entries: ErrorJournalEntry[] = [
      {
        id: 'e1',
        studentId: 's1',
        studentOwnerUid: 'u1',
        subject: 'Mathematics',
        title: 'Sign flip error',
        category: 'calculation',
        whatHappened: 'Dropped negative sign',
        rootCause: 'Rushed step',
        correctionStrategy: 'Check signs line by line',
        resolved: false,
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
      {
        id: 'e2',
        studentId: 's1',
        studentOwnerUid: 'u1',
        subject: 'Physics',
        title: 'Velocity vs Speed',
        category: 'conceptual',
        whatHappened: 'Used distance instead of displacement',
        rootCause: 'Confused scalar vs vector',
        correctionStrategy: 'Draw direction arrow first',
        resolved: true,
        createdAt: '2026-05-02T00:00:00Z',
        updatedAt: '2026-05-02T00:00:00Z',
      },
      {
        id: 'e3',
        studentId: 's1',
        studentOwnerUid: 'u1',
        subject: 'Mathematics',
        title: 'Arithmetic slip',
        category: 'calculation',
        whatHappened: '3*4 written as 7',
        rootCause: 'Mental fatigue',
        correctionStrategy: 'Verify factors',
        resolved: false,
        createdAt: '2026-05-03T00:00:00Z',
        updatedAt: '2026-05-03T00:00:00Z',
      },
    ];

    const patterns = intel.computeErrorPatterns(entries);
    expect(patterns).toHaveLength(2);
    expect(patterns[0]).toEqual({
      category: 'calculation',
      count: 2,
      unresolvedCount: 2,
      topSubjects: ['Mathematics'],
    });
    expect(patterns[1]).toEqual({
      category: 'conceptual',
      count: 1,
      unresolvedCount: 0,
      topSubjects: ['Physics'],
    });
  });
});

describe('Phase 1 Learning Labs API Integration & RBAC Tests', () => {
  let ownerToken = '';
  let studentAToken = '';
  let studentAId = '';
  let studentALinkCode = '';
  let studentBToken = '';
  let verifiedTeacherToken = '';
  let teacherUid = '';

  let note1Id = '';
  let note2Id = '';
  let convertedCardId = '';
  let errorEntryId = '';

  beforeAll(async () => {
    // Bootstrap platform owner to verify educator account
    const bootRes = await request(app)
      .post('/api/developer/bootstrap')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'ephraimwondors@gmail.com',
        password: 'OwnerPass!2026',
        mfaPin: '654321',
      });
    ownerToken = bootRes.body.token;

    // Register Student A
    const regA = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'amina.labs@student.test',
        password: 'Password!2026',
        displayName: 'Amina Labs',
        category: 'student',
      });
    studentAToken = regA.body.token;
    const listA = await request(app)
      .get('/api/students')
      .set('Authorization', `Bearer ${studentAToken}`);
    studentAId = listA.body.students[0].id;
    studentALinkCode = listA.body.students[0].linkCode;

    // Register Student B (for cross-student isolation tests)
    const regB = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'other.labs@student.test',
        password: 'Password!2026',
        displayName: 'Other Student',
        category: 'student',
      });
    studentBToken = regB.body.token;

    // Register Teacher, link to Student A, and verify teacher via platform owner
    const regT = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'prowessify')
      .send({
        email: 'verified.teacher@school.test',
        password: 'Password!2026',
        displayName: 'Ms. Njeri',
        category: 'teacher',
      });
    verifiedTeacherToken = regT.body.token;
    teacherUid = regT.body.user.uid;

    await request(app)
      .post('/api/students/link')
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ code: studentALinkCode, linkAs: 'teacher' });

    await request(app)
      .patch(`/api/developer/users/${teacherUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });
  });

  it('requires authentication and enforces cross-student isolation on Learning Labs routes', async () => {
    const unauth = await request(app).get(`/api/students/${studentAId}/learning-labs`);
    expect(unauth.status).toBe(401);

    const crossRead = await request(app)
      .get(`/api/students/${studentAId}/learning-labs`)
      .set('Authorization', `Bearer ${studentBToken}`);
    expect(crossRead.status).toBe(403);

    const crossWrite = await request(app)
      .post(`/api/students/${studentAId}/knowledge-notes`)
      .set('Authorization', `Bearer ${studentBToken}`)
      .send({
        title: 'Injected Note',
        subject: 'Math',
        contentMarkdown: 'Should fail',
      });
    expect(crossWrite.status).toBe(403);
  });

  it('creates linked Knowledge Library notes with bidirectional backlinks, exports Markdown/JSON, and converts notes to flashcards', async () => {
    const n1Res = await request(app)
      .post(`/api/students/${studentAId}/knowledge-notes`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        title: 'Osmosis Gradient',
        subject: 'Biology',
        curriculum: 'CBC',
        topicKey: 'bio-cell-transport',
        summary: 'Water diffuses across semi-permeable membrane.',
        contentMarkdown: 'Osmosis moves water from high to low water potential.',
        tags: ['biology', 'cells'],
      });
    expect(n1Res.status).toBe(201);
    note1Id = n1Res.body.note.id;

    const n2Res = await request(app)
      .post(`/api/students/${studentAId}/knowledge-notes`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        title: 'Turgor Pressure in Plants',
        subject: 'Biology',
        curriculum: 'CBC',
        contentMarkdown: 'Related to osmosis inside plant vacuoles.',
        tags: ['biology'],
        linkedNoteIds: [note1Id],
      });
    expect(n2Res.status).toBe(201);
    note2Id = n2Res.body.note.id;

    // Verify bidirectional backlink appears on both notes
    const note1After = n2Res.body.notes.find((n: { id: string }) => n.id === note1Id);
    const note2After = n2Res.body.notes.find((n: { id: string }) => n.id === note2Id);
    expect(note1After.linkedNoteIds).toContain(note2Id);
    expect(note2After.linkedNoteIds).toContain(note1Id);

    // Export Markdown & JSON
    const mdRes = await request(app)
      .get(`/api/students/${studentAId}/knowledge-notes/export?format=markdown`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers['content-type']).toContain('text/markdown');
    expect(mdRes.text).toContain('# Osmosis Gradient');
    expect(mdRes.text).toContain('Connected Concepts');

    const jsonRes = await request(app)
      .get(`/api/students/${studentAId}/knowledge-notes/export?format=json`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.noteCount).toBe(2);

    // 1-click note -> flashcard conversion
    const convRes = await request(app)
      .post(`/api/students/${studentAId}/knowledge-notes/${note1Id}/to-flashcard`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({});
    expect(convRes.status).toBe(201);
    expect(convRes.body.card.sourceNoteId).toBe(note1Id);
    expect(convRes.body.card.easeFactor).toBe(2.5);
    convertedCardId = convRes.body.card.id;
  });

  it('updates SM-2 card schedules and retention analytics across ratings', async () => {
    const rev1 = await request(app)
      .post(`/api/students/${studentAId}/flashcards/${convertedCardId}/review`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ rating: 'easy' });
    expect(rev1.status).toBe(200);
    expect(rev1.body.card.repetitions).toBe(1);
    expect(rev1.body.card.intervalDays).toBe(1);
    expect(rev1.body.card.easeFactor).toBe(2.6);

    const rev2 = await request(app)
      .post(`/api/students/${studentAId}/flashcards/${convertedCardId}/review`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ rating: 'good' });
    expect(rev2.status).toBe(200);
    expect(rev2.body.card.repetitions).toBe(2);
    expect(rev2.body.card.intervalDays).toBe(6);

    const revBad = await request(app)
      .post(`/api/students/${studentAId}/flashcards/${convertedCardId}/review`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ rating: 'impossible' });
    expect(revBad.status).toBe(200);
    expect(revBad.body.card.repetitions).toBe(0);
    expect(revBad.body.card.lapses).toBe(1);
    expect(revBad.body.retentionAnalytics.totalReviews).toBe(3);
  });

  it('submits diagnostic checks with calibration, enforces educatorNote RBAC, and tracks error journal resolution', async () => {
    // Submit wrong diagnostic answer with high confidence on math-number-sense
    const diagRes = await request(app)
      .post(`/api/students/${studentAId}/diagnostics/math-number-sense/submit`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        selectedOptionIndex: 0, // correct is 1 ("100 ml")
        confidenceLevel: 'high',
      });
    expect(diagRes.status).toBe(201);
    expect(diagRes.body.attempt.isCorrect).toBe(false);
    expect(diagRes.body.attempt.calibrationBucket).toBe('Overconfident');
    expect(diagRes.body.calibrationSummary.overconfidentCount).toBe(1);

    const mathSenseTopic = diagRes.body.learningPath.topics.find(
      (t: { topicKey: string }) => t.topicKey === 'math-number-sense'
    );
    expect(mathSenseTopic.classification).toBe('Confirmed Prerequisite Gap');

    // Student can pin priority
    const pinRes = await request(app)
      .patch(`/api/students/${studentAId}/learning-path/math-number-sense`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ studentPinned: true, priorityRank: 5 });
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.learningPath.recommendedNext[0].topicKey).toBe('math-number-sense');

    // Student CANNOT write educatorNote
    const forgedEducatorNote = await request(app)
      .patch(`/api/students/${studentAId}/learning-path/math-number-sense`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ educatorNote: 'Forged teacher note' });
    expect(forgedEducatorNote.status).toBe(403);

    // Verified linked teacher CAN write educatorNote
    const validEducatorNote = await request(app)
      .patch(`/api/students/${studentAId}/learning-path/math-number-sense`)
      .set('Authorization', `Bearer ${verifiedTeacherToken}`)
      .send({ educatorNote: 'Practice 3 ratio word problems before linear equations.' });
    expect(validEducatorNote.status).toBe(200);
    const updatedTopic = validEducatorNote.body.learningPath.topics.find(
      (t: { topicKey: string }) => t.topicKey === 'math-number-sense'
    );
    expect(updatedTopic.educatorNote).toContain('Practice 3 ratio word problems');

    // Error Journal create + resolve + delete lifecycle
    const errCreate = await request(app)
      .post(`/api/students/${studentAId}/error-journal`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        subject: 'Mathematics',
        topicKey: 'math-number-sense',
        title: 'Divided by 5 instead of total ratio parts 7',
        category: 'misread',
        whatHappened: 'Used 2/5 of 350 ml instead of 2/7.',
        rootCause: 'Skipped summing ratio parts.',
        correctionStrategy: 'Always write total parts first before computing fraction.',
      });
    expect(errCreate.status).toBe(201);
    errorEntryId = errCreate.body.entry.id;
    expect(errCreate.body.errorPatterns[0].category).toBe('misread');
    expect(errCreate.body.errorPatterns[0].unresolvedCount).toBe(1);

    const errResolve = await request(app)
      .patch(`/api/students/${studentAId}/error-journal/${errorEntryId}`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ resolved: true });
    expect(errResolve.status).toBe(200);
    expect(errResolve.body.entry.resolved).toBe(true);
    expect(errResolve.body.errorPatterns[0].unresolvedCount).toBe(0);

    const errDel = await request(app)
      .delete(`/api/students/${studentAId}/error-journal/${errorEntryId}`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(errDel.status).toBe(200);
  });
});
