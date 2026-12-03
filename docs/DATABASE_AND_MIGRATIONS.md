# Prowessify Database & Migrations Guide

## Overview
Prowessify currently persists application state in an embedded **SQLite** database managed via Node's built-in `node:sqlite` (`DatabaseSync`) module in `/server/db.ts`.

- **Default path**: `data/prowessify.db`
- **Test / custom override**: Set `DATABASE_PATH` in `.env` (or per-process during Vitest test isolation).
- **Journal & integrity settings**:
  - `PRAGMA journal_mode = WAL;` for concurrent read safety during request handling and backups.
  - `PRAGMA foreign_keys = ON;` enforced on every connection with `ON DELETE CASCADE` on student-owned child tables (`academics`, `extracurriculars`, `goals`, `portfolio_items`, `messages`, `feedback`, `ai_reports`, `daily_habits`, `career_milestones`, `goal_streak_checkins`, `student_skills`, `growth_newsletters`, `parental_consents`, `link_codes`, `focus_sessions`).

## Core Tables & Governance Entities
1. **Identity & Institutions**: `users` (including `token_version` and `deleted_at` soft-erasure), `institutions`, `system_config`, `audit_logs`, `password_reset_requests`.
2. **Learner Records & Consent**: `students`, `link_codes` (expirable/revocable `PRW-XXXXXXXX` codes with bounded `max_uses`), `parental_consents` (append-only consent ledger tracking `granted`, `withdrawn`, version, and method).
3. **Academic & Holistic Portfolio**: `academics`, `extracurriculars`, `goals`, `goal_streak_checkins`, `daily_habits`, `career_milestones`, `student_skills`, `portfolio_items`, `focus_sessions`, `growth_newsletters`.
4. **Community & Advisory**: `study_circles`, `study_circle_members`, `peer_mentorship_posts`, `student_spotlights`, `student_spotlight_applause`, `global_challenges`, `global_challenge_entries`, `messages`, `feedback`, `ai_reports` (with `review_status`, `data_sufficiency`, `limitations_json`, `input_summary_json`), `resources`, `roadmap_votes`.
5. **Security Infrastructure**: `revoked_tokens` (HMAC JWT revocation list by `jti`), `rate_limit_buckets` (database-backed brute-force & lockout state).

## Schema Evolution & Idempotent Migrations
- `/server/db.ts` initializes missing tables using `CREATE TABLE IF NOT EXISTS ...` and indexed queries (`CREATE INDEX IF NOT EXISTS ...`).
- Backward-compatible column upgrades use `ensureColumn(table, column, definition)` which inspects `PRAGMA table_info(<table>)` before executing `ALTER TABLE`.
- Always add new columns with safe defaults via `ensureColumn()` so existing `data/prowessify.db` files upgrade cleanly without manual intervention.

## Backups & Integrity Verification
Prowessify provides an automated backup and integrity script at `/scripts/backup-db.ts`:

```bash
# Verify schema tables & run SQLite PRAGMA integrity_check
npm run backup:db -- --verify

# Create a consistent online snapshot via SQLite VACUUM INTO and verify it
npm run backup:db
```

Snapshots are written to `data/backups/prowessify-backup-<timestamp>.db` (or `--output <path>`).

## Production & Multi-Instance Postgres Migration Path
SQLite in WAL mode handles single-node deployments cleanly, while multi-instance horizontal scaling requires a shared client/server database (such as PostgreSQL):
1. Replace `DatabaseSync` queries in `/server/db.ts` and `/server.ts` with parameterized `pg` / `postgres` queries (`$1, $2, ...`).
2. Move `CREATE TABLE IF NOT EXISTS` statements and `ensureColumn` checks into numbered SQL migration files (e.g., Drizzle Kit or `node-pg-migrate`).
3. Keep `rate_limit_buckets` and `revoked_tokens` in PostgreSQL (or Redis) so session revocation and lockouts remain consistent across instances.
4. Preserve all `ON DELETE CASCADE` foreign keys and append-only `parental_consents` / `audit_logs` semantics.
