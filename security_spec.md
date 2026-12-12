# Firestore Security Specification

## 1. Data Invariants
1. All Firestore access requires authentication (`request.auth != null`) and verified email (`request.auth.token.email_verified == true`) for writes.
2. Public user profiles at `/users/{userId}` contain zero PII (no email/phone/address) and are strictly readable/writable only by `request.auth.uid == userId`. List queries on `/users` are forbidden.
3. Private PII (`email`, `provider`) is isolated at `/users/{userId}/private/info` and strictly readable/writable only by the owner (`request.auth.uid == userId`).
4. Floor plan projects at `/projects/{projectId}` belong strictly to `ownerId == request.auth.uid`. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. Every document ID path variable is bounded (`size() <= 128`) and matches `^[a-zA-Z0-9_\\-]+$`. Every string and array is strictly bounded.
6. All `list` queries on `/projects` enforce `resource.data.ownerId == request.auth.uid` in the rule itself.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read/write to `/projects/proj_1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) attempting create on `/projects/proj_1` -> `PERMISSION_DENIED`
3. Identity spoofing: User A setting `ownerId: "userB"` on project create -> `PERMISSION_DENIED`
4. Shadow field injection: Adding `isAdmin: true` or `role: "admin"` to `/users/{uid}` -> `PERMISSION_DENIED`
5. PII scraping: User A attempting `get` on `/users/userB/private/info` -> `PERMISSION_DENIED`
6. Blanket list scraping: User A running unfiltered `list` on `/projects` -> `PERMISSION_DENIED`
7. Owner hijacking on update: User A changing `ownerId` on existing project -> `PERMISSION_DENIED`
8. Timestamp forgery: Client setting `createdAt` to a past/future timestamp instead of `request.time` -> `PERMISSION_DENIED`
9. Resource poisoning: Injecting `projectName` > 120 chars or > 500 elements -> `PERMISSION_DENIED`
10. ID poisoning: Writing to `/projects/invalid$id!with*badchars` or >128 char doc ID -> `PERMISSION_DENIED`
11. Type poisoning: Sending `elements: ["not_a_map"]` or `unit: "invalid"` -> `PERMISSION_DENIED`
12. Cross-tenant delete: User A deleting User B's `/projects/{projectId}` -> `PERMISSION_DENIED`
