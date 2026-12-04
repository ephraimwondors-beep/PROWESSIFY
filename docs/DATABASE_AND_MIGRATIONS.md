# Prowessify Database & Migrations Guide

## Overview
Prowessify currently persists application state in an embedded **SQLite** database managed via Node's built-in `node:sqlite` (`DatabaseSync`) module in `/server/db.ts`.

- **Default directory (`DATA_DIR`)**: `./data`
- **Default database path (`DATABASE_PATH`)**: `<DATA_DIR>/prowessify.db`
- **Default backup directory (`DB_BACKUP_DIR`)**: `<DATA_DIR>/backups`
- **Test / custom override**: Set `DATABASE_PATH` in `.env` (or per-process inside `os.tmpdir()` during Vitest test isolation). `server/db.ts` actively rejects placing `DATABASE_PATH` directly in the repository root or inside tracked source directories (`src/`, `server/`, `public/`, etc.) so database artifacts cannot accidentally enter Git.
- **Journal & integrity settings**:
  - `PRAGMA journal_mode = WAL;` for concurrent read safety during request handling and backups.
  - `PRAGMA busy_timeout = 5000;` to avoid transient lock errors under concurrent requests.
  - `PRAGMA foreign_keys = ON;` enforced on every connection with `ON DELETE CASCADE` on student-owned child tables (`academics`, `extracurriculars`, `goals`, `portfolio_items`, `messages`, `feedback`, `ai_reports`, `daily_habits`, `career_milestones`, `goal_streak_checkins`, `student_skills`, `growth_newsletters`, `parental_consents`, `link_codes`, `focus_sessions`).

## Storage Growth Protection & WAL Maintenance
- **Separation from Git**: Runtime `.db`, `-wal`, `-shm`, `-journal`, and `backups/` files reside outside tracked source paths and are blocked by `.gitignore` and `scripts/repo-hygiene.ts`.
- **Automatic Startup WAL Check**: If `-wal` exceeds 64 MB at boot, `server/db.ts` automatically issues a non-blocking `PRAGMA wal_checkpoint(PASSIVE)`.
- **Developer Console Monitoring**: `/api/developer/db-health` and the **System Config** tab report active `.db`, `-wal`, and `-shm` sizes, backup counts, soft warning threshold (`DB_WARNING_THRESHOLD_MB`, default `512` MB), and manual `Checkpoint WAL (TRUNCATE)` / `Create Verified Backup` triggers without enforcing destructive hard size limits that could discard user data.

## Ephemeral vs Persistent Hosting Caveat
- Running Prowessify with `./data/prowessify.db` on **ephemeral container platforms** (without a mounted persistent volume) means user records and uploaded metadata stored inside the container filesystem **will reset upon container replacement or redeployment**.
- For durable single-node production hosting, mount a persistent disk/volume (for example `/var/lib/prowessify`) and set:
  ```env
  DATA_DIR="/var/lib/prowessify"
  DATABASE_PATH="/var/lib/prowessify/prowessify.db"
  DB_BACKUP_DIR="/var/lib/prowessify/backups"
  ```
- For multi-instance horizontal scaling, migrate to an external managed relational database (PostgreSQL) as outlined below.

## Core Tables & Governance Entities
1. **Identity & Institutions**: `users` (including `token_version` and `deleted_at` soft-erasure), `institutions`, `system_config`, `audit_logs`, `password_reset_requests`, `auth_sessions`, `auth_events`.
2. **Learner Records & Consent**: `students`, `link_codes` (expirable/revocable `PRW-XXXXXXXX` codes with bounded `max_uses`), `parental_consents` (append-only consent ledger tracking `granted`, `withdrawn`, version, and method).
3. **Academic & Holistic Portfolio**: `academics`, `extracurriculars`, `goals`, `goal_streak_checkins`, `daily_habits`, `career_milestones`, `student_skills`, `portfolio_items`, `focus_sessions`, `growth_newsletters`.
4. **Community & Advisory**: `study_circles`, `study_circle_members`, `peer_mentorship_posts`, `student_spotlights`, `student_spotlight_applause`, `global_challenges`, `global_challenge_entries`, `messages`, `feedback`, `ai_reports` (with `review_status`, `data_sufficiency`, `limitations_json`, `input_summary_json`), `resources`, `roadmap_votes`.
5. **Security & Release Infrastructure**: `revoked_tokens` (HMAC JWT revocation list by `jti`), `rate_limit_buckets` (database-backed brute-force & lockout state), `app_releases`, `client_telemetry_pings`.

## Schema Evolution & Idempotent Migrations
- `/server/db.ts` initializes missing tables using `CREATE TABLE IF NOT EXISTS ...` and indexed queries (`CREATE INDEX IF NOT EXISTS ...`).
- Backward-compatible column upgrades use `ensureColumn(table, column, definition)` which inspects `PRAGMA table_info(<table>)` before executing `ALTER TABLE`.
- Always add new columns with safe defaults via `ensureColumn()` so existing `prowessify.db` files upgrade cleanly without manual intervention.

## Backups & Integrity Verification
Prowessify provides an automated backup and integrity script at `/scripts/backup-db.ts`:

```bash
# Verify schema tables & run SQLite PRAGMA integrity_check
npm run backup:db -- --verify

# Checkpoint WAL and create a consistent online snapshot via SQLite VACUUM INTO and verify it
npm run backup:db -- --checkpoint
```

Snapshots are written to `DB_BACKUP_DIR` (`<DATA_DIR>/backups/prowessify-backup-<timestamp>.db` or `--output <path>`).

## Production & Multi-Instance Postgres Migration Path
SQLite in WAL mode handles single-node deployments cleanly, while multi-instance horizontal scaling requires a shared client/server database (such as PostgreSQL):
1. Replace `DatabaseSync` queries in `/server/db.ts` and `/server.ts` with parameterized `pg` / `postgres` queries (`$1, $2, ...`).
2. Move `CREATE TABLE IF NOT EXISTS` statements and `ensureColumn` checks into numbered SQL migration files (e.g., Drizzle Kit or `node-pg-migrate`).
3. Keep `rate_limit_buckets` and `revoked_tokens` in PostgreSQL (or Redis) so session revocation and lockouts remain consistent across instances.
4. Preserve all `ON DELETE CASCADE` foreign keys and append-only `parental_consents` / `audit_logs` semantics.
