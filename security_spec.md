# Security Specification — Dithwa House Payment Management System

## 1. Data Invariants
1. **Strict Staff Gate**: Unauthenticated users and unverified emails (`email_verified != true`) have zero read or write access to any collection.
2. **No Self-Assigned Privileges**: Users cannot create or update their own `/users/{userId}` document with `role: "ADMIN"` unless they are the bootstrapped Admin (`dsmanthai26@gmail.com`) or have a valid Admin-created `/staff_invites/{email}` record matching that exact role.
3. **Immutable Financial Ledger**: Live `payment_transactions` and `bank_deposits` (`isDemo == false`) can never be permanently deleted (`allow delete` rejects live financial records). Edits or cancellations require `ADMIN` role and a mandatory non-empty reason.
4. **Admin Override Enforcement**: Any `payment_transactions` record marked `adminOverrideApproved: true` can only be created or updated by an `ADMIN`.
5. **Relational Integrity**: Every `bank_deposits` and `payment_transactions` creation verifies that the parent `/beneficiaries/{beneficiaryId}` document exists.
6. **Temporal Integrity**: `createdAt` and `updatedAt` fields must equal `request.time`, and `createdAt` / `createdBy` / `recordedBy` remain immutable after creation.
7. **Append-Only Audit Trail**: `audit_logs` records can be created by active staff with `performedByUid == request.auth.uid`, readable only by `ADMIN`, and never updated or deleted.
8. **PII Isolation**: `/users/{userId}` `get` is restricted to `isOwner(userId) || isAdmin()`, and `list` is restricted to `isAdmin()`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `get /beneficiaries/MW-DTH-0001` with `auth == null` -> `PERMISSION_DENIED`.
2. **Self-Privilege Escalation**: Non-admin authenticated user creates `/users/{uid}` with `role: "ADMIN"` without a matching `/staff_invites/{email}` -> `PERMISSION_DENIED`.
3. **Role Tampering on Update**: `DATA_ENTRY` user updates `/users/{uid}` changing `role` from `"DATA_ENTRY"` to `"ADMIN"` -> `PERMISSION_DENIED`.
4. **PII Scraping**: `DATA_ENTRY` user attempts `list /users` -> `PERMISSION_DENIED`.
5. **Unauthorized Transaction Deletion**: `DATA_ENTRY` user or `ADMIN` attempts `delete /payment_transactions/PAY-001` where `isDemo == false` -> `PERMISSION_DENIED`.
6. **Unauthorized Transaction Edit**: `DATA_ENTRY` user attempts `update /payment_transactions/PAY-001` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Authenticated staff creates `/beneficiaries/MW-DTH-0099` with an unlisted ghost field `extraAdminFlag: true` -> `PERMISSION_DENIED`.
8. **Invalid Document ID Poisoning**: Creating `/beneficiaries/invalid$id!with/slash` or 200-char ID -> `PERMISSION_DENIED`.
9. **Orphaned Payment Creation**: Creating `/payment_transactions/PAY-999` referencing non-existent `beneficiaryId: "NOPE-999"` -> `PERMISSION_DENIED`.
10. **Fake Timestamp Injection**: Creating `/payment_transactions/PAY-002` with client-forged `createdAt` != `request.time` -> `PERMISSION_DENIED`.
11. **Data Entry Admin Override Bypass**: `DATA_ENTRY` user creates `/payment_transactions/PAY-003` with `adminOverrideApproved: true` -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Any user (including `ADMIN`) attempts `update` or `delete` on `/audit_logs/LOG-001` -> `PERMISSION_DENIED`.
