import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const REQUIRED_TABLES = [
  'users',
  'institutions',
  'students',
  'parental_consents',
  'revoked_tokens',
  'rate_limit_buckets',
  'academics',
  'extracurriculars',
  'goals',
  'student_skills',
  'portfolio_items',
  'ai_reports',
  'audit_logs',
  'system_config',
  'knowledge_notes',
  'spaced_repetition_cards',
  'learning_topics',
  'diagnostic_attempts',
  'error_journal_entries',
  'concept_explanations',
  'generated_questions',
  'question_attempts',
  'critical_thinking_submissions',
  'problem_solving_submissions',
  'real_world_problems',
  'pbl_projects',
  'verified_opportunities',
  'career_reality_profiles',
  'collab_documents',
  'curriculum_outcomes',
  'class_assignments',
  'live_poll_sessions',
  'cognitive_puzzle_runs',
  'feature_flags',
  'ab_experiments',
  'developer_api_keys',
  'system_incidents',
];

function resolveDataDir(): string {
  const raw =
    process.env.DATA_DIR?.trim() || process.env.PROWESSIFY_DATA_DIR?.trim();
  if (raw) {
    return path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(process.cwd(), raw);
  }
  return path.resolve(process.cwd(), 'data');
}

function resolveDbPath(): string {
  const raw = process.env.DATABASE_PATH?.trim();
  if (raw) {
    const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(process.cwd(), raw);
    if (path.dirname(resolved) === path.resolve(process.cwd())) {
      const safeFallback = path.join(resolveDataDir(), 'prowessify.db');
      console.warn(`[backup-db] Unsafe root DATABASE_PATH "${raw}" redirected to "${safeFallback}".`);
      return safeFallback;
    }
    return resolved;
  }
  return path.join(resolveDataDir(), 'prowessify.db');
}

function resolveBackupDir(): string {
  const raw = process.env.DB_BACKUP_DIR?.trim();
  if (raw) {
    return path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(process.cwd(), raw);
  }
  return path.join(resolveDataDir(), 'backups');
}

function verifyDatabaseFile(targetPath: string): { ok: boolean; tables: string[]; integrity: string } {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Database file does not exist: ${targetPath}`);
  }
  const db = new DatabaseSync(targetPath, { readOnly: true });
  try {
    const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    const integrity = String(integrityRow?.integrity_check || '');
    if (integrity.toLowerCase() !== 'ok') {
      throw new Error(`SQLite integrity_check failed for ${targetPath}: ${integrity}`);
    }
    const tableRows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tables = tableRows.map((r) => r.name);
    const missing = REQUIRED_TABLES.filter((t) => !tables.includes(t));
    if (missing.length > 0) {
      throw new Error(`Database ${targetPath} is missing required tables: ${missing.join(', ')}`);
    }
    return { ok: true, tables, integrity };
  } finally {
    db.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const verifyOnly = args.includes('--verify');
  const checkpointFirst = args.includes('--checkpoint');
  const outIdx = args.indexOf('--output');
  const explicitOut = outIdx >= 0 ? args[outIdx + 1] : undefined;

  const sourcePath = resolveDbPath();

  if (verifyOnly) {
    if (!fs.existsSync(sourcePath)) {
      // Bootstrap full schema (core + expansion + release management = 120 tables) on clean checkout
      await import('../server/db.ts');
      const { initializeReleaseManagementSchema } = await import('../server/releaseRoutes.ts');
      initializeReleaseManagementSchema();
    }
    const check = verifyDatabaseFile(sourcePath);
    const walBytes = fs.existsSync(`${sourcePath}-wal`) ? fs.statSync(`${sourcePath}-wal`).size : 0;
    console.log(
      JSON.stringify({
        mode: 'verify',
        databasePath: sourcePath,
        bytes: fs.statSync(sourcePath).size,
        walBytes,
        integrity: check.integrity,
        requiredTablesVerified: REQUIRED_TABLES.length,
        totalTables: check.tables.length,
      })
    );
    return;
  }

  if (!fs.existsSync(sourcePath)) {
    await import('../server/db.ts');
    const { initializeReleaseManagementSchema } = await import('../server/releaseRoutes.ts');
    initializeReleaseManagementSchema();
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = explicitOut
    ? path.resolve(process.cwd(), explicitOut)
    : path.join(resolveBackupDir(), `prowessify-backup-${stamp}.db`);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
  }

  const escapedOut = backupPath.replace(/'/g, "''");
  const sourceDb = new DatabaseSync(sourcePath);
  let checkpointResult: unknown = null;
  try {
    if (checkpointFirst) {
      checkpointResult = sourceDb.prepare('PRAGMA wal_checkpoint(TRUNCATE);').get();
    }
    sourceDb.exec(`VACUUM INTO '${escapedOut}'`);
  } finally {
    sourceDb.close();
  }

  const check = verifyDatabaseFile(backupPath);
  const bytes = fs.statSync(backupPath).size;
  console.log(
    JSON.stringify({
      mode: 'backup',
      sourcePath,
      backupPath,
      bytes,
      checkpointResult,
      integrity: check.integrity,
      requiredTablesVerified: REQUIRED_TABLES.length,
    })
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
