/**
 * Phase 0 Adversarial Security Rule Verification Suite (Dirty Dozen)
 * Run against Firebase Rules Unit Testing Emulator when available.
 */
export const dirtyDozenPayloads = [
  {
    name: '01. Self-Admin Escalation',
    path: 'users/attacker_uid',
    op: 'create',
    payload: { uid: 'attacker_uid', email: 'attacker@example.com', displayName: 'Attacker', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Role Mutation on Update',
    path: 'users/student_uid',
    op: 'update',
    payload: { role: 'teacher' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Shadow Ghost Field Injection',
    path: 'students/stu_1',
    op: 'create',
    payload: { ownerUid: 'student_uid', fullName: 'Alex', gradeLevel: '10', isVerifiedBySystem: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. PII Blanket List Scrape on Users',
    path: 'users',
    op: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Unverified Email Spoofing',
    path: 'institutions/inst_1',
    op: 'create',
    auth: { uid: 'spoof', email: 'ephraimwondors@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Document ID Poisoning',
    path: `students/${'x'.repeat(200)}`,
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Unauthorized Parent Link Bypass',
    path: 'students/stu_1',
    op: 'update',
    payload: { linkedParentUids: ['rogue_uid'], lastLinkCodeUsed: 'WRONG-CODE' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Orphan Academic Record',
    path: 'students/nonexistent_stu/academics/rec_1',
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Identity Spoofing on Academic Record',
    path: 'students/stu_1/academics/rec_1',
    op: 'create',
    payload: { enteredByUid: 'teacher_uid', enteredByRole: 'teacher' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Student Self-Verification Bypass',
    path: 'students/stu_1/academics/rec_1',
    op: 'create',
    payload: { enteredByRole: 'student', verifiedByTeacher: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Terminal Completed Goal Mutation',
    path: 'students/stu_1/goals/goal_completed',
    op: 'update',
    payload: { status: 'Active', progress: 40 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Client Timestamp Forgery',
    path: 'students/stu_1',
    op: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
