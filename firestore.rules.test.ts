/**
 * Security test specification verifying the "Dirty Dozen" adversarial payloads
 * against firestore.rules using @firebase/rules-unit-testing (run in emulator).
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated write to /projects/proj_1', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write to /projects/proj_1', expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing ownerId != auth.uid on create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection (isAdmin: true) on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on /users/{otherUid}/private/info', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped list query on /projects without ownerId == uid', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId mutation on /projects update', expected: 'PERMISSION_DENIED' },
  { name: 'Forged createdAt != request.time on create', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized projectName (>120 chars) or elements (>500)', expected: 'PERMISSION_DENIED' },
  { name: 'Malformed path ID failing ^[a-zA-Z0-9_\\-]+$', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid element type inside elements array', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-tenant delete on /projects/{projectId}', expected: 'PERMISSION_DENIED' },
];
