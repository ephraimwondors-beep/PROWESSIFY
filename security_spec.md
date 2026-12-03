# PROWESSIFY Firestore Security Specification

## 1. Data Architecture & Invariants

- **Master Source of Truth**: All educational, user PII, role, verification, institution, parental consent, session revocation, and audit data live in PROWESSIFY's authoritative SQLite database verified server-side via Firebase Admin ID token validation.
- **Firestore Minimal Surface**:
  1. `/test/connection`: Read-only health check probe (`get` only on document ID `connection`, zero client writes).
  2. `/userIdentityMirror/{uid}`: Strictly owner-scoped non-PII UI preferences mirror (`uid`, `themeMode`, `preferredLanguage`, `onboardingCompleted`, `createdAt`, `updatedAt`).
- **Core Invariants**:
  1. Default-deny catch-all (`match /{document=**}`) blocks any unmapped path.
  2. Writes to `/userIdentityMirror/{uid}` require `request.auth != null`, `request.auth.token.email_verified == true` (or verified phone provider sign-in without unverified email spoofing), and `request.auth.uid == uid`.
  3. `uid` and `createdAt` are immutable after creation; timestamps MUST equal `request.time`.
  4. Shadow fields (`role`, `isAdmin`, `accountStatus`, `email`, `phone`, `permissions`) are unconditionally rejected via strict `keys().hasAll(...)` / `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
  5. Path IDs are validated via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated Write**: Creating `/userIdentityMirror/userA` with `request.auth == null`.
2. **Unverified Email Write**: Authenticated with `email_verified: false` writing `/userIdentityMirror/userA`.
3. **Cross-Tenant Identity Spoof**: Authenticated as `userB` writing `/userIdentityMirror/userA` with `uid: "userA"`.
4. **Mismatched Internal UID**: Authenticated as `userA` writing `/userIdentityMirror/userA` with `uid: "userB"`.
5. **Privilege Escalation Shadow Field (Create)**: Including `role: "platform_owner"` or `isAdmin: true` in `/userIdentityMirror/userA`.
6. **Privilege Escalation Shadow Field (Update)**: Updating `/userIdentityMirror/userA` adding `verificationStatus: "verified"`.
7. **Immortal Field Mutation**: Updating `createdAt` or `uid` on `/userIdentityMirror/userA`.
8. **Backdated Timestamp Spoofing**: Setting `createdAt` or `updatedAt` to a client timestamp instead of `request.time`.
9. **Resource Poisoning String**: Passing a 2,000-char string into `themeMode` or `uid`.
10. **Invalid Enum Injection**: Setting `preferredLanguage: "de"` or `themeMode: "neon"`.
11. **Arbitrary Probe Write**: Writing to `/test/connection` or `/test/anything`.
12. **Blanket Collection Listing**: Running `list` on `/userIdentityMirror` without constraining `uid == request.auth.uid`.
