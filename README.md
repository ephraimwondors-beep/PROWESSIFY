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

4. **Production build & start** (requires Node `>=22.5.0`, pinned in `.nvmrc`):
   ```bash
   npm run build
   npm start
   ```
   `npm start` executes `node server.ts` directly (using Node's native TypeScript execution & `dist/` frontend bundle).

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

## Cross-Platform Builds & Binary Distribution (Android & Windows)
- **Android (Capacitor)**: `npm run cap:sync` and `npm run cap:open` (configured in `capacitor.config.ts`). `android/app/src/main/assets/public/` is generated at sync time and gitignored.
- **Windows (Electron)**: `npm run build:windows` or `npm run win:build` (configured in `electron-builder.json`) builds a standalone x64 Electron installer into `release-win/`. Note that `electron/prowessify-win.nsi` compiles a lightweight (~45 KB) NSIS web-launcher executable (`Prowessify-Windows.exe`) as a fallback; neither binary chunks nor `.apk`/`.exe` artifacts are committed to git.
- **Hosting Installers in Production**: Upload built `Prowessify.apk` and `Prowessify-Windows.exe` binaries to **GitHub Releases** (or an HTTPS CDN) and set `RELEASE_DOWNLOAD_BASE_URL` (for 302 download redirects) or mount a persistent volume at `RELEASE_ARTIFACTS_DIR` (`<DATA_DIR>/downloads` by default).

## Firebase Configuration & Public Key Hygiene
- `firebase-applet-config.json` contains standard **public** Firebase Web SDK configuration (`apiKey`, `authDomain`, `projectId`, `appId`, `firestoreDatabaseId`) used in the browser bundle—these values are not server secrets.
- **Required Cloud Console Hardening**: Before production launch, restrict the browser `apiKey` in **Google Cloud Console → APIs & Services → Credentials** by **HTTP referrers** (your production domain(s) only) and **API restrictions** (Identity Toolkit, Token Service, and Firestore APIs only).
- You may override any client Firebase value per environment using `VITE_FIREBASE_*` environment variables (see `.env.example`) without modifying committed config.

## Governance & Important Operational Caveats
- **Platform Owner Console (`/developer`)**: Separated from general user login; initialized once via `/api/developer/bootstrap` with a password and PIN/TOTP MFA gate (`/api/developer/verify-mfa`). Because legacy PIN-only fallback is knowledge-based, TOTP authenticator enrollment is enforced in Security controls; WebAuthn/passkey hardening is planned for subsequent phases.
- **Data Protection & Guardian Consent**: Prowessify enforces guardian-only consent granting/withdrawal (`parental_consents` ledger), non-clinical advisory language filtering, personal data export (`/api/auth/export-my-data`), and account de-identification (`/api/auth/delete-account`). These technical safeguards align with key principles of the Kenya Data Protection Act, 2019, but formal regulatory compliance requires review and sign-off by qualified privacy/legal counsel.
