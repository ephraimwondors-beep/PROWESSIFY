import type { Express } from "express";
import { clip, db, insertAuditLog, newId, nowIso } from "./db.ts";
import {
  computeCalibrationBucket,
  computeCalibrationSummary,
  computeErrorPatterns,
  computeRetentionAnalytics,
  computeSm2Schedule,
  ensureLearningTopicsSeeded,
  getKnowledgeNotesForStudent,
  getLearningLabsBundle,
  listTopicCatalog,
  mapErrorJournalRow,
  mapSpacedRepetitionCardRow,
} from "./learningIntel.ts";
import {
  canMutateStudentRecords,
  canUserAccessStudent,
  getStudentById,
  isVerifiedEducatorForStudent,
  requireAuth,
  type AuthedRequest,
} from "./security.ts";
import { parseAllowedEnum, parseFiniteNumber, parseStringArray } from "./validation.ts";
import type {
  ConfidenceLevel,
  CurriculumSystem,
  ErrorCategory,
  ReviewRating,
} from "../src/types/prowessify.ts";

const ALLOWED_CURRICULA = new Set<CurriculumSystem>([
  "CBC",
  "8-4-4",
  "IGCSE",
  "IB",
  "National Standard",
]);

const ALLOWED_RATINGS = new Set<ReviewRating>(["easy", "good", "difficult", "impossible"]);
const ALLOWED_CONFIDENCE = new Set<ConfidenceLevel>(["low", "medium", "high"]);
const ALLOWED_ERROR_CATEGORIES = new Set<ErrorCategory>([
  "conceptual",
  "calculation",
  "misread",
  "incomplete_reasoning",
]);

function syncNoteLinks(studentId: string, sourceNoteId: string, rawLinkedIds: unknown): void {
  const candidateIds = Array.from(
    new Set(parseStringArray(rawLinkedIds, 25, 40).filter((id) => id !== sourceNoteId))
  );

  // Clear existing outgoing links for this source note before re-inserting valid same-student targets
  db.prepare(
    "DELETE FROM knowledge_links WHERE student_id = ? AND source_note_id = ?"
  ).run(studentId, sourceNoteId);

  if (candidateIds.length === 0) return;

  const validRows = db
    .prepare("SELECT id FROM knowledge_notes WHERE student_id = ?")
    .all(studentId) as Array<{ id: string }>;
  const validSet = new Set(validRows.map((r) => String(r.id)));
  const insertLink = db.prepare(
    "INSERT OR IGNORE INTO knowledge_links (student_id, source_note_id, target_note_id, created_at) VALUES (?, ?, ?, ?)"
  );
  const now = nowIso();
  for (const targetId of candidateIds) {
    if (validSet.has(targetId)) {
      insertLink.run(studentId, sourceNoteId, targetId, now);
    }
  }
}

export function registerLearningRoutes(app: Express): void {
  ensureLearningTopicsSeeded();

  // Full Learning Labs Bundle (F01, F02, F03, F06, F11, F14, F17)
  app.get("/api/students/:id/learning-labs", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to access this student's Learning Labs." });
    }
    const bundle = getLearningLabsBundle(student);
    return res.json(bundle);
  });

  // --- F03: PERSONAL KNOWLEDGE LIBRARY ---
  app.get("/api/students/:id/knowledge-notes/export", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }

    const notes = getKnowledgeNotesForStudent(student.id);
    const format = String(req.query.format || "json").toLowerCase();
    if (format === "markdown" || format === "md") {
      const noteMap = new Map(notes.map((n) => [n.id, n.title]));
      const mdSections = notes.map((n) => {
        const linkedTitles = n.linkedNoteIds
          .map((lid) => noteMap.get(lid))
          .filter(Boolean)
          .join(", ");
        return [
          `# ${n.title}`,
          `- **Subject**: ${n.subject} (${n.curriculum})`,
          n.tags.length > 0 ? `- **Tags**: ${n.tags.join(", ")}` : "",
          linkedTitles ? `- **Connected Concepts**: ${linkedTitles}` : "",
          n.summary ? `\n> ${n.summary}\n` : "",
          n.contentMarkdown,
          "\n---\n",
        ]
          .filter(Boolean)
          .join("\n");
      });
      const content = `# ${student.fullName} — Personal Knowledge Library\nExported: ${nowIso()}\n\n${mdSections.join("\n")}`;
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="knowledge-library-${student.id}.md"`
      );
      return res.send(content);
    }

    return res.json({
      exportedAt: nowIso(),
      studentId: student.id,
      studentName: student.fullName,
      noteCount: notes.length,
      notes,
    });
  });

  app.post("/api/students/:id/knowledge-notes", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Not authorized to create knowledge notes for this student." });
    }

    const body = req.body ?? {};
    const title = clip(body.title, 140);
    const subject = clip(body.subject, 60);
    const contentMarkdown = clip(body.contentMarkdown, 8000);
    if (!title || !subject || !contentMarkdown) {
      return res.status(400).json({ error: "Title, subject, and note content are required." });
    }

    const curriculum = parseAllowedEnum(body.curriculum, ALLOWED_CURRICULA, student.curriculum);
    const topicKey = clip(body.topicKey, 80);
    const summary = clip(body.summary, 320);
    const tags = parseStringArray(body.tags, 12, 40);
    const id = newId();
    const now = nowIso();

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO knowledge_notes (
          id, student_id, student_owner_uid, title, subject, curriculum,
          topic_key, content_markdown, summary, tags_json, created_by_uid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        student.id,
        student.ownerUid,
        title,
        subject,
        curriculum,
        topicKey,
        contentMarkdown,
        summary,
        JSON.stringify(tags),
        user.uid,
        now,
        now
      );
      syncNoteLinks(student.id, id, body.linkedNoteIds);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    const notes = getKnowledgeNotesForStudent(student.id);
    const created = notes.find((n) => n.id === id);
    return res.status(201).json({ note: created, notes });
  });

  app.patch("/api/students/:id/knowledge-notes/:noteId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Not authorized to update knowledge notes." });
    }

    const existing = db
      .prepare("SELECT * FROM knowledge_notes WHERE id = ? AND student_id = ?")
      .get(req.params.noteId, student.id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: "Knowledge note not found." });

    const body = req.body ?? {};
    const title = body.title !== undefined ? clip(body.title, 140) : String(existing.title);
    const subject = body.subject !== undefined ? clip(body.subject, 60) : String(existing.subject);
    const contentMarkdown =
      body.contentMarkdown !== undefined
        ? clip(body.contentMarkdown, 8000)
        : String(existing.content_markdown);
    if (!title || !subject || !contentMarkdown) {
      return res.status(400).json({ error: "Title, subject, and note content cannot be empty." });
    }
    const curriculum =
      body.curriculum !== undefined
        ? parseAllowedEnum(body.curriculum, ALLOWED_CURRICULA, student.curriculum)
        : (String(existing.curriculum) as CurriculumSystem);
    const summary = body.summary !== undefined ? clip(body.summary, 320) : String(existing.summary || "");
    const topicKey =
      body.topicKey !== undefined ? clip(body.topicKey, 80) : String(existing.topic_key || "");
    const tags =
      body.tags !== undefined
        ? parseStringArray(body.tags, 12, 40)
        : (JSON.parse(String(existing.tags_json || "[]")) as string[]);

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE knowledge_notes
         SET title = ?, subject = ?, curriculum = ?, topic_key = ?,
             content_markdown = ?, summary = ?, tags_json = ?, updated_at = ?
         WHERE id = ? AND student_id = ?`
      ).run(
        title,
        subject,
        curriculum,
        topicKey,
        contentMarkdown,
        summary,
        JSON.stringify(tags),
        nowIso(),
        req.params.noteId,
        student.id
      );
      if (body.linkedNoteIds !== undefined) {
        syncNoteLinks(student.id, req.params.noteId, body.linkedNoteIds);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    const notes = getKnowledgeNotesForStudent(student.id);
    const updated = notes.find((n) => n.id === req.params.noteId);
    return res.json({ note: updated, notes });
  });

  app.delete("/api/students/:id/knowledge-notes/:noteId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM knowledge_notes WHERE id = ? AND student_id = ?").run(
      req.params.noteId,
      student.id
    );
    return res.json({ ok: true, notes: getKnowledgeNotesForStudent(student.id) });
  });

  // 1-Click Note -> Flashcard conversion
  app.post(
    "/api/students/:id/knowledge-notes/:noteId/to-flashcard",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to create flashcards." });
      }

      const noteRow = db
        .prepare("SELECT * FROM knowledge_notes WHERE id = ? AND student_id = ?")
        .get(req.params.noteId, student.id) as Record<string, unknown> | undefined;
      if (!noteRow) return res.status(404).json({ error: "Source knowledge note not found." });

      const body = req.body ?? {};
      const front = clip(body.front, 400) || `Explain: ${String(noteRow.title)}`;
      const back =
        clip(body.back, 1200) ||
        clip(String(noteRow.summary || noteRow.content_markdown), 1200);
      const hint = clip(body.hint, 200);

      const id = newId();
      const now = nowIso();
      db.prepare(
        `INSERT INTO spaced_repetition_cards (
          id, student_id, student_owner_uid, source_note_id, subject, curriculum, topic_key,
          front, back, hint, tags_json, ease_factor, interval_days, repetitions, lapses,
          next_review_at, review_history_count, created_by_uid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2.5, 0, 0, 0, ?, 0, ?, ?, ?)`
      ).run(
        id,
        student.id,
        student.ownerUid,
        String(noteRow.id),
        String(noteRow.subject),
        String(noteRow.curriculum),
        String(noteRow.topic_key || ""),
        front,
        back,
        hint,
        String(noteRow.tags_json || "[]"),
        now,
        user.uid,
        now,
        now
      );

      const createdRow = db
        .prepare("SELECT * FROM spaced_repetition_cards WHERE id = ? AND student_id = ?")
        .get(id, student.id) as Record<string, unknown>;
      const allCards = (
        db
          .prepare(
            "SELECT * FROM spaced_repetition_cards WHERE student_id = ? ORDER BY next_review_at ASC"
          )
          .all(student.id) as Record<string, unknown>[]
      ).map(mapSpacedRepetitionCardRow);

      return res.status(201).json({
        card: mapSpacedRepetitionCardRow(createdRow),
        retentionAnalytics: computeRetentionAnalytics(allCards),
      });
    }
  );

  // --- F02: SPACED REPETITION SM-2 ENGINE ---
  app.post("/api/students/:id/flashcards", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Not authorized to create flashcards." });
    }

    const body = req.body ?? {};
    const front = clip(body.front, 400);
    const back = clip(body.back, 1200);
    const subject = clip(body.subject, 60);
    if (!front || !back || !subject) {
      return res.status(400).json({ error: "Subject, prompt (front), and answer (back) are required." });
    }

    const curriculum = parseAllowedEnum(body.curriculum, ALLOWED_CURRICULA, student.curriculum);
    const topicKey = clip(body.topicKey, 80);
    const sourceNoteId = clip(body.sourceNoteId, 40);
    const hint = clip(body.hint, 200);
    const tags = parseStringArray(body.tags, 10, 40);
    const id = newId();
    const now = nowIso();

    db.prepare(
      `INSERT INTO spaced_repetition_cards (
        id, student_id, student_owner_uid, source_note_id, subject, curriculum, topic_key,
        front, back, hint, tags_json, ease_factor, interval_days, repetitions, lapses,
        next_review_at, review_history_count, created_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2.5, 0, 0, 0, ?, 0, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      sourceNoteId,
      subject,
      curriculum,
      topicKey,
      front,
      back,
      hint,
      JSON.stringify(tags),
      now,
      user.uid,
      now,
      now
    );

    const created = db
      .prepare("SELECT * FROM spaced_repetition_cards WHERE id = ? AND student_id = ?")
      .get(id, student.id) as Record<string, unknown>;
    const allCards = (
      db
        .prepare("SELECT * FROM spaced_repetition_cards WHERE student_id = ? ORDER BY next_review_at ASC")
        .all(student.id) as Record<string, unknown>[]
    ).map(mapSpacedRepetitionCardRow);

    return res.status(201).json({
      card: mapSpacedRepetitionCardRow(created),
      retentionAnalytics: computeRetentionAnalytics(allCards),
    });
  });

  app.post(
    "/api/students/:id/flashcards/:cardId/review",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to submit flashcard reviews." });
      }

      const existing = db
        .prepare("SELECT * FROM spaced_repetition_cards WHERE id = ? AND student_id = ?")
        .get(req.params.cardId, student.id) as Record<string, unknown> | undefined;
      if (!existing) return res.status(404).json({ error: "Flashcard not found." });

      const rawRating = String(req.body?.rating || "").toLowerCase();
      if (!ALLOWED_RATINGS.has(rawRating as ReviewRating)) {
        return res
          .status(400)
          .json({ error: "Rating must be 'easy', 'good', 'difficult', or 'impossible'." });
      }
      const rating = rawRating as ReviewRating;
      const now = nowIso();
      const schedule = computeSm2Schedule(
        {
          easeFactor: Number(existing.ease_factor ?? 2.5),
          intervalDays: Number(existing.interval_days ?? 0),
          repetitions: Number(existing.repetitions ?? 0),
          lapses: Number(existing.lapses ?? 0),
        },
        rating
      );

      db.prepare(
        `UPDATE spaced_repetition_cards
         SET ease_factor = ?, interval_days = ?, repetitions = ?, lapses = ?,
             last_rating = ?, last_reviewed_at = ?, next_review_at = ?,
             review_history_count = COALESCE(review_history_count, 0) + 1, updated_at = ?
         WHERE id = ? AND student_id = ?`
      ).run(
        schedule.easeFactor,
        schedule.intervalDays,
        schedule.repetitions,
        schedule.lapses,
        schedule.lastRating,
        now,
        schedule.nextReviewAt,
        now,
        req.params.cardId,
        student.id
      );

      const updated = db
        .prepare("SELECT * FROM spaced_repetition_cards WHERE id = ? AND student_id = ?")
        .get(req.params.cardId, student.id) as Record<string, unknown>;
      const allCards = (
        db
          .prepare("SELECT * FROM spaced_repetition_cards WHERE student_id = ? ORDER BY next_review_at ASC")
          .all(student.id) as Record<string, unknown>[]
      ).map(mapSpacedRepetitionCardRow);

      return res.json({
        card: mapSpacedRepetitionCardRow(updated),
        retentionAnalytics: computeRetentionAnalytics(allCards),
      });
    }
  );

  app.delete(
    "/api/students/:id/flashcards/:cardId",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Forbidden." });
      }
      db.prepare("DELETE FROM spaced_repetition_cards WHERE id = ? AND student_id = ?").run(
        req.params.cardId,
        student.id
      );
      const allCards = (
        db
          .prepare("SELECT * FROM spaced_repetition_cards WHERE student_id = ? ORDER BY next_review_at ASC")
          .all(student.id) as Record<string, unknown>[]
      ).map(mapSpacedRepetitionCardRow);
      return res.json({ ok: true, retentionAnalytics: computeRetentionAnalytics(allCards) });
    }
  );

  // --- F01 + F06: ADAPTIVE PATH PRIORITIES & VERIFIED EDUCATOR NOTES ---
  app.patch(
    "/api/students/:id/learning-path/:topicKey",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to update learning path." });
      }

      const topicKey = clip(req.params.topicKey, 80);
      const catalog = listTopicCatalog(student.curriculum);
      if (!catalog.some((t) => t.topicKey === topicKey)) {
        return res.status(404).json({ error: "Learning topic not found." });
      }

      const body = req.body ?? {};
      if (body.educatorNote !== undefined && !isVerifiedEducatorForStudent(user, student)) {
        return res.status(403).json({
          error: "Only verified linked educators or institution administrators may add educator guidance notes.",
        });
      }

      const existing = db
        .prepare("SELECT * FROM learning_path_progress WHERE student_id = ? AND topic_key = ?")
        .get(student.id, topicKey) as
        | { priority_rank?: number; student_pinned?: number; educator_note?: string }
        | undefined;

      let priorityRank = Number(existing?.priority_rank ?? 50);
      if (body.priorityRank !== undefined) {
        const rankCheck = parseFiniteNumber(body.priorityRank, {
          fieldName: "Priority rank",
          min: 1,
          max: 100,
          integer: true,
        });
        if (!rankCheck.ok) return res.status(400).json({ error: rankCheck.error });
        priorityRank = rankCheck.value;
      }

      const studentPinned =
        typeof body.studentPinned === "boolean"
          ? body.studentPinned
            ? 1
            : 0
          : Number(existing?.student_pinned ?? 0);

      const educatorNote =
        body.educatorNote !== undefined
          ? clip(body.educatorNote, 500)
          : String(existing?.educator_note || "");

      db.prepare(
        `INSERT INTO learning_path_progress (
          student_id, topic_key, priority_rank, student_pinned, educator_note, updated_by_uid, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, topic_key) DO UPDATE SET
          priority_rank = excluded.priority_rank,
          student_pinned = excluded.student_pinned,
          educator_note = excluded.educator_note,
          updated_by_uid = excluded.updated_by_uid,
          updated_at = excluded.updated_at`
      ).run(student.id, topicKey, priorityRank, studentPinned, educatorNote, user.uid, nowIso());

      if (body.educatorNote !== undefined) {
        insertAuditLog({
          actorUid: user.uid,
          actorEmail: user.email,
          actorRole: user.role,
          action: "LEARNING_PATH_EDUCATOR_NOTE",
          targetType: "student",
          targetId: student.id,
          details: `Educator updated guidance note on topic ${topicKey}`,
        });
      }

      return res.json({ learningPath: getLearningLabsBundle(student).learningPath });
    }
  );

  // --- F11 + F14: DIAGNOSTIC CHECKS & METACOGNITIVE CALIBRATION ---
  app.post(
    "/api/students/:id/diagnostics/:topicKey/submit",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to submit diagnostic checks." });
      }

      const topicKey = clip(req.params.topicKey, 80);
      const topic = listTopicCatalog(student.curriculum).find((t) => t.topicKey === topicKey);
      if (!topic) return res.status(404).json({ error: "Diagnostic topic not found." });

      const body = req.body ?? {};
      const optCheck = parseFiniteNumber(body.selectedOptionIndex, {
        fieldName: "Selected option",
        min: 0,
        max: Math.max(0, topic.diagnosticOptions.length - 1),
        integer: true,
      });
      if (!optCheck.ok) return res.status(400).json({ error: optCheck.error });

      const rawConf = String(body.confidenceLevel || "medium").toLowerCase();
      if (!ALLOWED_CONFIDENCE.has(rawConf as ConfidenceLevel)) {
        return res.status(400).json({ error: "Confidence level must be 'low', 'medium', or 'high'." });
      }
      const confidenceLevel = rawConf as ConfidenceLevel;
      const selectedOptionIndex = optCheck.value;
      const isCorrect = selectedOptionIndex === topic.correctOptionIndex;
      const calibrationBucket = computeCalibrationBucket(confidenceLevel, isCorrect);
      const id = newId();
      const now = nowIso();

      db.prepare(
        `INSERT INTO diagnostic_attempts (
          id, student_id, student_owner_uid, topic_key, topic_title, subject, curriculum,
          selected_option_index, is_correct, confidence_level, calibration_bucket, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        student.id,
        student.ownerUid,
        topic.topicKey,
        topic.title,
        topic.subject,
        student.curriculum,
        selectedOptionIndex,
        isCorrect ? 1 : 0,
        confidenceLevel,
        calibrationBucket,
        now
      );

      const bundle = getLearningLabsBundle(student);
      const attempt = bundle.diagnosticAttempts.find((a) => a.id === id);

      return res.status(201).json({
        attempt,
        calibrationSummary: bundle.calibrationSummary,
        learningPath: bundle.learningPath,
      });
    }
  );

  // --- F17: ERROR ANALYSIS & LEARNING JOURNAL ---
  app.post("/api/students/:id/error-journal", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Not authorized to record error journal entries." });
    }

    const body = req.body ?? {};
    const subject = clip(body.subject, 60);
    const title = clip(body.title, 140);
    const whatHappened = clip(body.whatHappened, 800);
    const correctionStrategy = clip(body.correctionStrategy, 800);
    if (!subject || !title || !whatHappened || !correctionStrategy) {
      return res.status(400).json({
        error: "Subject, title, description of what happened, and correction strategy are required.",
      });
    }

    const rawCat = String(body.category || "conceptual").toLowerCase();
    if (!ALLOWED_ERROR_CATEGORIES.has(rawCat as ErrorCategory)) {
      return res.status(400).json({
        error: "Category must be 'conceptual', 'calculation', 'misread', or 'incomplete_reasoning'.",
      });
    }

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO error_journal_entries (
        id, student_id, student_owner_uid, attempt_id, topic_key, subject, title,
        category, what_happened, root_cause, correction_strategy, resolved,
        created_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      clip(body.attemptId, 40),
      clip(body.topicKey, 80),
      subject,
      title,
      rawCat,
      whatHappened,
      clip(body.rootCause, 500),
      correctionStrategy,
      user.uid,
      now,
      now
    );

    const createdRow = db
      .prepare("SELECT * FROM error_journal_entries WHERE id = ? AND student_id = ?")
      .get(id, student.id) as Record<string, unknown>;
    const allEntries = (
      db
        .prepare("SELECT * FROM error_journal_entries WHERE student_id = ? ORDER BY updated_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map(mapErrorJournalRow);

    return res.status(201).json({
      entry: mapErrorJournalRow(createdRow),
      errorPatterns: computeErrorPatterns(allEntries),
      learningPath: getLearningLabsBundle(student).learningPath,
    });
  });

  app.patch(
    "/api/students/:id/error-journal/:entryId",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to update error journal entries." });
      }

      const existing = db
        .prepare("SELECT * FROM error_journal_entries WHERE id = ? AND student_id = ?")
        .get(req.params.entryId, student.id) as Record<string, unknown> | undefined;
      if (!existing) return res.status(404).json({ error: "Error journal entry not found." });

      const body = req.body ?? {};
      const resolved =
        typeof body.resolved === "boolean"
          ? body.resolved
            ? 1
            : 0
          : Number(existing.resolved ?? 0);
      const correctionStrategy =
        body.correctionStrategy !== undefined
          ? clip(body.correctionStrategy, 800) || String(existing.correction_strategy)
          : String(existing.correction_strategy);
      const rootCause =
        body.rootCause !== undefined ? clip(body.rootCause, 500) : String(existing.root_cause || "");

      db.prepare(
        `UPDATE error_journal_entries
         SET resolved = ?, correction_strategy = ?, root_cause = ?, updated_at = ?
         WHERE id = ? AND student_id = ?`
      ).run(resolved, correctionStrategy, rootCause, nowIso(), req.params.entryId, student.id);

      const updatedRow = db
        .prepare("SELECT * FROM error_journal_entries WHERE id = ? AND student_id = ?")
        .get(req.params.entryId, student.id) as Record<string, unknown>;
      const allEntries = (
        db
          .prepare("SELECT * FROM error_journal_entries WHERE student_id = ? ORDER BY updated_at DESC")
          .all(student.id) as Record<string, unknown>[]
      ).map(mapErrorJournalRow);

      return res.json({
        entry: mapErrorJournalRow(updatedRow),
        errorPatterns: computeErrorPatterns(allEntries),
        learningPath: getLearningLabsBundle(student).learningPath,
      });
    }
  );

  app.delete(
    "/api/students/:id/error-journal/:entryId",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Forbidden." });
      }
      db.prepare("DELETE FROM error_journal_entries WHERE id = ? AND student_id = ?").run(
        req.params.entryId,
        student.id
      );
      const allEntries = (
        db
          .prepare("SELECT * FROM error_journal_entries WHERE student_id = ? ORDER BY updated_at DESC")
          .all(student.id) as Record<string, unknown>[]
      ).map(mapErrorJournalRow);
      return res.json({
        ok: true,
        errorPatterns: computeErrorPatterns(allEntries),
        learningPath: getLearningLabsBundle(student).learningPath,
      });
    }
  );

  // Explicit calibration refresh helper endpoint (used when inspecting attempt history)
  app.get("/api/students/:id/learning-labs/summary", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const bundle = getLearningLabsBundle(student);
    return res.json({
      retentionAnalytics: bundle.retentionAnalytics,
      calibrationSummary: computeCalibrationSummary(bundle.diagnosticAttempts),
      errorPatterns: bundle.errorPatterns,
      learningPathSummary: bundle.learningPath.summary,
    });
  });
}
