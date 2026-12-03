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

function resolveDbPath(): string {
  const raw = process.env.DATABASE_PATH?.trim();
  if (raw) {
    return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  }
  return path.resolve(process.cwd(), 'data', 'prowessify.db');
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
  const outIdx = args.indexOf('--output');
  const explicitOut = outIdx >= 0 ? args[outIdx + 1] : undefined;

  const sourcePath = resolveDbPath();

  if (verifyOnly) {
    if (!fs.existsSync(sourcePath)) {
      // Bootstrap schema if verifying on a clean checkout where DB hasn't been opened yet
      await import('../server/db.ts');
    }
    const check = verifyDatabaseFile(sourcePath);
    console.log(
      JSON.stringify({
        mode: 'verify',
        databasePath: sourcePath,
        integrity: check.integrity,
        requiredTablesVerified: REQUIRED_TABLES.length,
        totalTables: check.tables.length,
      })
    );
    return;
  }

  if (!fs.existsSync(sourcePath)) {
    await import('../server/db.ts');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = explicitOut
    ? path.resolve(process.cwd(), explicitOut)
    : path.resolve(process.cwd(), 'data', 'backups', `prowessify-backup-${stamp}.db`);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
  }

  const escapedOut = backupPath.replace(/'/g, "''");
  const sourceDb = new DatabaseSync(sourcePath);
  try {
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
      integrity: check.integrity,
      requiredTablesVerified: REQUIRED_TABLES.length,
    })
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
