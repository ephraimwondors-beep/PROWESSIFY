# Security Summary

Prowessify was hardened across authentication, authorization, guardian consent, AI governance, and database persistence to protect student, parent, and educator records:

- **Account Security & Session Enforcement**:
  - Passwords and Developer Console MFA PINs are hashed with per-credential random salts via `scrypt` and compared using timing-safe equality (`crypto.timingSafeEqual`).
  - Session tokens are signed with HMAC-SHA256, carried in `HttpOnly` cookies (with `SameSite=None; Secure; Partitioned` over HTTPS) or `Authorization: Bearer` headers, and include a unique `jti` plus `tokenVersion`.
  - Signing out revokes the token `jti` in `revoked_tokens`; suspending an account, changing roles, rejecting verification, or resetting a password increments `token_version` so previously issued tokens fail immediately on the next request.
  - Database-backed rate limiting (`rate_limit_buckets`) throttles repeated login, registration, link-code redemption, AI calls, and Developer Console MFA attempts, including lockout windows.
  - State-changing `/api/*` requests require either a `Bearer` token, the custom `X-Requested-With: prowessify` header, or `X-Prowessify-Dev-Token`.

- **Role Isolation, Linking & Parental Consent**:
  - Public registration cannot create `platform_owner` accounts and always initializes student profiles with `parentalConsentVerified: false`.
  - Student Link Codes use `crypto.randomInt` (`PRW-XXXXXXXX`), enforce expiration (`14` days) and usage caps, and support explicit rotation (`POST /api/students/:id/link-code/rotate`) and revocation (`DELETE /api/students/:id/link-code`).
  - Granting or withdrawing consent (`PATCH /api/students/:id/consent`) is restricted to an actively linked `parent` (or `platform_owner`), writes immutable history rows to `parental_consents`, and blocks AI transmission (`412 PARENTAL_CONSENT_REQUIRED`) whenever consent is missing or withdrawn.
  - Institutional staff endpoints enforce same-institution boundaries so verified admins or principals in one school cannot view or modify staff in another.
  - Platform Owner administration under `/developer` is gated by `requireDeveloperAuth`, requiring an active `platform_owner` session with verified MFA (`mfaVerified: true`).

- **AI Prompt & Advisory Safety**:
  - Server-side `/api/ai/*` routes authorize access via `loadAuthorizedStudentContext`, validate allowed model names, sanitize control characters and directive phrases, and wrap student-supplied text inside `<untrusted_student_data>` tags.
  - Non-clinical filtering (`enforceNonClinicalLanguage`) replaces clinical/medical diagnostic terminology with educational support language and attaches an advisory notice requiring educator and guardian review.
  - AI report history rows are stored with `pending_review`, data sufficiency indicators, limitations, and educator-only acceptance/rejection workflow (`PATCH /api/students/:id/ai-reports/:reportId/review`).

- **Storage Protection, Desktop & Mobile Hardening**:
  - Runtime SQLite databases (`DATA_DIR`/`DATABASE_PATH`) and verified backups (`DB_BACKUP_DIR`) are isolated outside tracked source paths (`validateDatabaseStoragePath` blocks root/source-dir database placement), protected by hardened `.gitignore` rules, monitored via `/api/developer/db-health`, and maintained via non-blocking WAL checkpointing (`PRAGMA wal_checkpoint`).
  - Android packaging disables ADB/cloud storage backups (`android:allowBackup="false"`), and Electron's local static server adds `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.

- **Operational & Legal Caveats**:
  - Developer Console supports both scrypt-hashed recovery PINs and encrypted-at-rest RFC 6238 Authenticator App TOTP MFA (`POST /api/developer/mfa/totp/*` or `DEVELOPER_TOTP_SECRET`), though hardware FIDO2/WebAuthn security keys are not yet integrated.
  - Consent ledgers, personal data export (`/api/auth/export-my-data`), and account de-identification (`/api/auth/delete-account`) provide technical safeguards aligned with key Kenya Data Protection Act, 2019 principles, but formal legal compliance requires review by qualified privacy counsel.

## PoC Verification

Automated Vitest unit and Supertest API integration suites exercise all critical controls against isolated temporary SQLite databases (`tests/analytics.test.ts`, `tests/auth-and-security.test.ts`, `tests/consent-and-linking.test.ts`, `tests/ai-engine.test.ts`, and `tests/repo-hygiene.test.ts`):

1. **Authentication, CSRF & Session Invalidation (`tests/auth-and-security.test.ts`)**:
   - Verified missing request verification header on `POST /api/auth/login` is rejected with `403`.
   - Verified Platform Owner bootstrap (`/api/developer/bootstrap`) succeeds once (`201`) and rejects subsequent attempts (`409`), non-owner emails (`403`), and registration attempts using the reserved owner email (`403`).
   - Verified `/api/developer/config` rejects authenticated Platform Owner tokens that have not passed `/api/developer/verify-mfa` (`403`) and succeeds once MFA is verified (`200`).
   - Verified cross-institution staff isolation (`403`) and forced role integrity during registration.
   - Verified `POST /api/auth/logout` revokes active tokens (`401` on reuse), suspending a user immediately blocks an active Bearer token (`403 ACCOUNT_SUSPENDED`), repeated failed logins trigger `429` lockouts, and self-service account deletion de-identifies the user and invalidates sessions (`401`).

2. **Link Code & Parental Consent Controls (`tests/consent-and-linking.test.ts`)**:
   - Verified student profile creation forces `parentalConsentVerified: false` even when a client supplies `true`.
   - Verified Link Code rotation invalidates old codes (`410`), linking enforces role boundaries (`403`), and revoking codes blocks further redemptions (`410`).
   - Verified students, teachers, and unlinked parents receive `403` when attempting to set parental consent, while an actively linked parent can grant and withdraw consent (`parental_consents` history updated) and withdrawal blocks `/api/ai/analyze` (`412 PARENTAL_CONSENT_REQUIRED`).

3. **AI Safety, Filtering & Resilience (`tests/ai-engine.test.ts`)**:
   - Verified hostile prompt-injection strings are stripped of directive markers and enclosed inside `<untrusted_student_data>`.
   - Verified mock AI outputs containing clinical labels are sanitized before reaching clients, unauthorized `studentId` access returns `403`, report saves preserve full history without overwriting, and only verified linked educators can accept/reject AI reports (`403` for students).
   - Verified malformed JSON (`500`) and simulated timeouts (`504`) fail safely without crashing Express.

4. **Database & Analytics Integrity (`tests/analytics.test.ts` & `scripts/backup-db.ts`)**:
   - Verified `computeHolisticMetrics` exposes formula breakdowns, data completeness percentages, confidence ratings, missing dimensions, and term/subject anomaly detection.
   - Verified SQLite integrity and required schema tables via `npm run backup:db -- --verify`.

5. **Repository Hygiene, Storage Guards & TOTP MFA (`tests/repo-hygiene.test.ts` & `scripts/repo-hygiene.ts`)**:
   - Verified `.gitignore` coverage, absence of root/source SQLite artifacts and leaked private secrets via `npm run hygiene:check`.
   - Verified `validateDatabaseStoragePath` blocks root/source-directory SQLite paths, WAL checkpointing & `VACUUM INTO` backups verify `PRAGMA integrity_check = ok`, and RFC 6238 TOTP enrollment + 6-digit `/api/developer/verify-mfa` authentication succeed end-to-end.
