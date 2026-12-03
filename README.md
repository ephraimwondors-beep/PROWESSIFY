# Prowessify

Prowessify is a holistic student development and educational intelligence platform built for schools, guardians, and learners across **CBC**, **8-4-4**, **IGCSE**, **IB**, and national standards. It tracks academic performance alongside practical creativity, extracurricular leadership, daily habits, skills portfolios, career milestones, and educator-reviewed advisory insights.

## Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite 8, Recharts, `canvas-confetti`, `jspdf`, `lucide-react`, plus PWA support (`vite-plugin-pwa`).
- **Backend**: Express (`server.ts`) serving authenticated REST endpoints (`/api/*`), server-side `@google/genai` proxy routes, HTTP-only HMAC session cookies + Bearer tokens, database-backed rate limiting, and Vite middleware in development.
- **Database**: Node built-in `node:sqlite` (`DatabaseSync`) with WAL mode, foreign keys, append-only parental consent ledger, and audit logging.
- **Cross-Platform Packaging**: Capacitor Android (`android/`) and Electron Windows (`electron/`).

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables** (see `.env.example` — never commit `.env` or real secrets):
   - `GEMINI_API_KEY`: Required at runtime for server-side AI advisory endpoints (`/api/ai/*`).
   - `SESSION_SECRET`: Recommended 32+ character secret for signing session tokens (falls back to a persisted secret in `system_config` during local dev).
   - `DATABASE_PATH`: Optional path to SQLite DB (defaults to `data/prowessify.db`).
   - `PORT`: Defaults to `3000`.

3. **Start development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

## Database Backup & Verification

```bash
# Verify schema and SQLite integrity
npm run backup:db -- --verify

# Create an online consistent backup snapshot
npm run backup:db
```

See `/docs/DATABASE_AND_MIGRATIONS.md` for schema details and the PostgreSQL migration path.

## Testing, Typechecking & Linting

```bash
# Run unit and Supertest API integration tests
npm run test

# Run TypeScript check + ESLint
npm run lint

# Build production frontend bundle
npm run build
```

## Cross-Platform Builds (Android & Windows)
- **Android (Capacitor)**: `npm run cap:sync` and `npm run cap:open` (configured in `capacitor.config.ts`).
- **Windows (Electron)**: `npm run win:build` (configured in `electron-builder.json`).

## Governance & Important Operational Caveats
- **Platform Owner Console (`/developer`)**: Separated from general user login; initialized once via `/api/developer/bootstrap` with a password and PIN-based MFA gate (`/api/developer/verify-mfa`). Because the current second factor uses a knowledge-based PIN rather than TOTP/WebAuthn hardware tokens, upgrading to TOTP or WebAuthn is recommended before internet-wide multi-admin rollout.
- **Data Protection & Guardian Consent**: Prowessify enforces guardian-only consent granting/withdrawal (`parental_consents` ledger), non-clinical advisory language filtering, personal data export (`/api/auth/export-my-data`), and account de-identification (`/api/auth/delete-account`). These technical safeguards align with key principles of the Kenya Data Protection Act, 2019, but formal regulatory compliance requires review and sign-off by qualified privacy/legal counsel.
