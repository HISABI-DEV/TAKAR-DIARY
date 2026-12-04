# Takar Diary — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `users`, `users/{userId}/settings`, `transactions`, `collegeFees`, `receipts`, `categories`, and `auditLogs` MUST belong strictly to `request.auth.uid`. No user may read, list, create, update, or delete another user's records.
2. **Server-Only Auth Secrets**: `privateAuth`, `phoneIndex`, and `rateLimits` MUST reject 100% of client SDK reads and writes (`allow read, write: if false;`), accessible exclusively via backend Admin SDK.
3. **Immutable Identity & Creation Timestamps**: `userId`, primary ID fields (`transactionId`, `feeId`, `receiptId`, `categoryId`, `logId`), and `createdAt` / `generatedAt` CANNOT be altered after creation. `createdAt` and `updatedAt` MUST equal `request.time`.
4. **Atomic 1:1 Receipt & Transaction Integrity**: A `receipt` document MUST share `transactionId` and `userId == request.auth.uid`, and `receiptId` cannot be reassigned or duplicated by a client payload.
5. **Financial Integrity**: `amountMinor` and `totalAmountMinor` MUST be strictly positive integers (`> 0`), and `paidAmountMinor + remainingDueMinor == totalAmountMinor` on `collegeFees`.
6. **Terminal State Protection**: Once a `collegeFee` reaches `status == 'paid'` (`remainingDueMinor == 0`), it cannot accept further payment updates unless explicitly corrected via valid remaining math, and `auditLogs` are strictly append-only (no updates or deletes).

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield `PERMISSION_DENIED`)
1. **Cross-User Read (`users/other_uid`)**: Authenticated user A tries `getDoc(doc(db, 'users/user_b'))`.
2. **Unscoped List Scraping (`transactions`)**: Authenticated user A runs `getDocs(collection(db, 'transactions'))` without `where('userId', '==', uid)`.
3. **Private Auth Exfiltration (`privateAuth/user_a`)**: Authenticated user reads `privateAuth` containing password hashes.
4. **Identity Spoofing on Create (`transactions`)**: User A tries to create a transaction with `userId: 'user_b'`.
5. **Shadow / Ghost Field Injection**: User A creates a transaction with extra field `isAdmin: true` or `verifiedByBank: true`.
6. **ID Poisoning (1.5KB Document ID)**: User A creates a transaction with a 1500-character document ID.
7. **Negative / Float Amount Injection**: User A creates a transaction with `amountMinor: -5000` or `amountMinor: 12.5`.
8. **Timestamp Spoofing**: User A creates a transaction with a forged past `createdAt` instead of `request.time`.
9. **Immutable Owner Reassignment on Update**: User A updates their own transaction trying to change `userId` or `createdAt`.
10. **College Fee Accounting Tamper**: User A creates a `collegeFee` where `paidAmountMinor + remainingDueMinor != totalAmountMinor`.
11. **Audit Log Tampering / Deletion**: User A tries to `update` or `delete` an entry in `auditLogs`.
12. **PII / Phone Index Enumeration (`phoneIndex`)**: User A tries to list or get `phoneIndex` documents to harvest student phone numbers.
