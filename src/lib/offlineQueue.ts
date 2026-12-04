import type { PendingOfflineTransaction } from '../types';

const STORAGE_KEY_PREFIX = 'takar_diary_offline_queue_v1_';

function getStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function loadOfflineQueue(userId: string): PendingOfflineTransaction[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(userId: string, items: PendingOfflineTransaction[]): void {
  if (!userId) return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function enqueueOfflineTransaction(
  userId: string,
  item: PendingOfflineTransaction
): PendingOfflineTransaction[] {
  const current = loadOfflineQueue(userId);
  if (current.some((existing) => existing.idempotencyKey === item.idempotencyKey)) {
    return current;
  }
  const updated = [item, ...current];
  saveOfflineQueue(userId, updated);
  return updated;
}

export function removeOfflineTransaction(
  userId: string,
  idempotencyKey: string
): PendingOfflineTransaction[] {
  const current = loadOfflineQueue(userId);
  const updated = current.filter((item) => item.idempotencyKey !== idempotencyKey);
  saveOfflineQueue(userId, updated);
  return updated;
}

export function markOfflineTransactionStatus(
  userId: string,
  idempotencyKey: string,
  status: PendingOfflineTransaction['status'],
  errorMessage?: string
): PendingOfflineTransaction[] {
  const current = loadOfflineQueue(userId);
  const updated = current.map((item) =>
    item.idempotencyKey === idempotencyKey ? { ...item, status, errorMessage } : item
  );
  saveOfflineQueue(userId, updated);
  return updated;
}
