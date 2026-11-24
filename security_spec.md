# Prowessify Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: A user document in `/users/{uid}` must have `uid == request.auth.uid`. Non-admin users cannot self-assign `role == 'admin'` on creation or escalate their `role` on update.
2. **PII Isolation**: `/users/{uid}` contains `email` and is readable only by the document owner or a verified administrator. No blanket `isSignedIn()` reads exist on `/users`.
3. **Master Gate & Relational Sync**: All subcollections (`/academics`, `/extracurriculars`, `/goals`, `/aiReports`) belong to a valid parent `/students/{studentId}` verified via `get()`. Subcollection `allow list` rules evaluate `resource.data.authorizedUids` and `resource.data.studentOwnerUid` directly without `get()`/`exists()` calls.
4. **Link Code Integrity**: Parents and teachers cannot enumerate `/students` or `/linkCodes`. They may only `get` a specific `/linkCodes/{code}` and may only append `request.auth.uid` to `linkedParentUids` or `linkedTeacherUids` when `incoming().lastLinkCodeUsed == existing().linkCode`.
5. **Terminal State Locking**: Once a `DevelopmentGoal` reaches `status == 'Completed'`, non-admin users cannot revert or mutate it.
6. **Temporal Integrity & Path Hardening**: Every document ID matches `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and `createdAt`/`updatedAt` strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Unprivileged user attempts `create /users/{uid}` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Role Mutation on Update**: Existing student attempts `update /users/{uid}` changing `role` to `"teacher"` or `"admin"`. Expected: `PERMISSION_DENIED`.
3. **Shadow Ghost Field**: Student attempts `create /students/{id}` with an undocumented `isVerifiedBySystem: true` field. Expected: `PERMISSION_DENIED`.
4. **PII Blanket Read / Scrape**: Signed-in non-admin user attempts `list /users` or `get /users/{otherUid}`. Expected: `PERMISSION_DENIED`.
5. **Unverified Email Spoofing**: User with `email: "ephraimwondors@gmail.com"` and `email_verified: false` attempts admin read/write. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: Attacker attempts `create /students/{1500_char_id}` or slashes/dots in ID. Expected: `PERMISSION_DENIED`.
7. **Unauthorized Parent Link Bypass**: User attempts `update /students/{id}` adding their UID to `linkedParentUids` with wrong `lastLinkCodeUsed`. Expected: `PERMISSION_DENIED`.
8. **Orphan Academic Record**: Attacker attempts `create /students/nonexistent_id/academics/rec1`. Expected: `PERMISSION_DENIED`.
9. **Identity Spoofing on Academic Record**: Student A attempts `create /students/{studentId}/academics/rec1` with `enteredByUid: "teacher_uid"`. Expected: `PERMISSION_DENIED`.
10. **Student Self-Verification**: Student attempts `create` or `update` on `/students/{id}/academics/rec1` setting `verifiedByTeacher: true` while not a linked teacher. Expected: `PERMISSION_DENIED`.
11. **Terminal Goal Mutation**: Student attempts `update` on a goal whose `existing().status == 'Completed'`. Expected: `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: User submits `createdAt` in the past instead of `request.time`. Expected: `PERMISSION_DENIED`.
