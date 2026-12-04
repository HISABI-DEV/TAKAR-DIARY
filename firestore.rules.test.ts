/**
 * Phase 0 Security Verification Test Specification (Dirty Dozen)
 * Run with Firebase Emulator Suite (`firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"`).
 */
import assert from 'node:assert/strict';

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-user profile read', collection: 'users/user_b', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unscoped transaction list query', collection: 'transactions', op: 'list', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Private auth hash read', collection: 'privateAuth/user_a', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Identity spoofing on create', collection: 'transactions/tx_spoof', op: 'create', payload: { userId: 'user_b' }, expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field injection', collection: 'transactions/tx_ghost', op: 'create', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID poisoning 1500-char doc ID', collection: `transactions/${'a'.repeat(1500)}`, op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Negative amountMinor', collection: 'transactions/tx_neg', op: 'create', payload: { amountMinor: -100 }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Timestamp spoofing', collection: 'transactions/tx_time', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Immutable owner change on update', collection: 'transactions/tx_1', op: 'update', payload: { userId: 'user_b' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'College fee accounting mismatch', collection: 'collegeFees/fee_bad', op: 'create', payload: { totalAmountMinor: 500000, paidAmountMinor: 200000, remainingDueMinor: 100000 }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Audit log deletion', collection: 'auditLogs/log_1', op: 'delete', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Phone index enumeration', collection: 'phoneIndex', op: 'list', expected: 'PERMISSION_DENIED' },
] as const;

assert.equal(DIRTY_DOZEN_CASES.length, 12);
