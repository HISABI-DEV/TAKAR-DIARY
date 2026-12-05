import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import type {
  BudgetRecord,
  BudgetScope,
  CollegeFeeRecord,
  LoanRecord,
  LoanType,
  PaymentMethod,
  TransactionRecord,
  TransactionType,
} from '../types';
import {
  generateSimpleId,
  generateUniqueIds,
  toDhakaTimestampMs,
} from '../utils/formatters';

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

const DEFAULT_CATEGORIES: Array<{ name: string; type: TransactionType; icon: string }> = [
  { name: 'টিউশনি', type: 'income', icon: 'BookOpen' },
  { name: 'পার্টটাইম কাজ', type: 'income', icon: 'Briefcase' },
  { name: 'পরিবার থেকে প্রাপ্তি', type: 'income', icon: 'HeartHandshake' },
  { name: 'বৃত্তি / উপবৃত্তি', type: 'income', icon: 'GraduationCap' },
  { name: 'উপহার', type: 'income', icon: 'Gift' },
  { name: 'অন্যান্য আয়', type: 'income', icon: 'Wallet' },
  { name: 'খাবার', type: 'expense', icon: 'Utensils' },
  { name: 'যাতায়াত', type: 'expense', icon: 'Navigation' },
  { name: 'রিকশা ভাড়া', type: 'expense', icon: 'Bike' },
  { name: 'বাস ভাড়া', type: 'expense', icon: 'Bus' },
  { name: 'টিউশনির বেতন', type: 'expense', icon: 'Banknote' },
  { name: 'মোবাইল রিচার্জ', type: 'expense', icon: 'Smartphone' },
  { name: 'ইন্টারনেট', type: 'expense', icon: 'Wifi' },
  { name: 'শিক্ষা উপকরণ', type: 'expense', icon: 'PenTool' },
  { name: 'চিকিৎসা', type: 'expense', icon: 'Stethoscope' },
  { name: 'কলেজ ফি', type: 'expense', icon: 'Building2' },
  { name: 'অন্যান্য', type: 'expense', icon: 'Layers' },
];

export async function initializeNewStudentAccount(input: {
  userId: string;
  fullName: string;
  phoneNumber: string;
  institutionName: string;
}): Promise<void> {
  const userRef = doc(db, 'users', input.userId);
  const existing = await getDoc(userRef);
  if (existing.exists()) return;

  const batch = writeBatch(db);
  batch.set(userRef, {
    userId: input.userId,
    fullName: clampStr(input.fullName, 100),
    phoneNumber: input.phoneNumber,
    institutionName: clampStr(input.institutionName, 150),
    openingBalanceMinor: 0,
    avatarUrl: '',
    department: '',
    semester: '',
    shift: '',
    rollNumber: '',
    registrationNumber: '',
    session: '',
    email: '',
    address: '',
    guardianPhone: '',
    bloodGroup: '',
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', input.userId, 'settings', 'preferences'), {
    userId: input.userId,
    currency: 'BDT',
    openingBalanceMinor: 0,
    notificationsEnabled: true,
    dueReminderDays: 3,
    pinLockEnabled: false,
    pinHash: '',
    updatedAt: serverTimestamp(),
  });

  const uidPrefix = input.userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'user';
  DEFAULT_CATEGORIES.forEach((cat, idx) => {
    const categoryId = `cat_${uidPrefix}_${idx + 1}`;
    batch.set(doc(db, 'categories', categoryId), {
      categoryId,
      userId: input.userId,
      categoryName: cat.name,
      categoryType: cat.type,
      icon: cat.icon,
      status: 'active',
      createdAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${input.userId}`);
  }
}

export async function logPasswordChanged(userId: string): Promise<void> {
  const logId = generateSimpleId('log');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      userId,
      entityType: 'profile',
      entityId: userId,
      action: 'update',
      summary: 'অ্যাকাউন্টের পাসওয়ার্ড পরিবর্তন করা হয়েছে',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical audit log failure should not break successful password change
  }
}

async function deleteOwnedCollectionDocs(collectionName: string, userId: string): Promise<void> {
  const snap = await getDocs(query(collection(db, collectionName), where('userId', '==', userId)));
  if (snap.empty) return;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + 400)) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
}

export async function deleteAllUserFirestoreData(userId: string): Promise<void> {
  try {
    await Promise.all([
      deleteOwnedCollectionDocs('transactions', userId),
      deleteOwnedCollectionDocs('collegeFees', userId),
      deleteOwnedCollectionDocs('receipts', userId),
      deleteOwnedCollectionDocs('categories', userId),
      deleteOwnedCollectionDocs('budgets', userId),
      deleteOwnedCollectionDocs('loans', userId),
    ]);

    const settingsRef = doc(db, 'users', userId, 'settings', 'preferences');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      await deleteDoc(settingsRef);
    }

    const userRef = doc(db, 'users', userId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }
}

export interface CreateTransactionInput {
  userId: string;
  transactionType: TransactionType;
  amountMinor: number;
  categoryId: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  description: string;
  note: string;
  transactionDate: string;
  transactionTime: string;
  externalPaymentTxId: string;
  attachmentUrl: string;
  collegeFeeId?: string;
  collegeReceiptSerial?: string;
  fixedIds?: {
    transactionId: string;
    receiptId: string;
    receiptNumber: string;
  };
}

export async function createTransactionWithReceipt(
  input: CreateTransactionInput
): Promise<{ transactionId: string; receiptId: string; receiptNumber: string }> {
  const ids = input.fixedIds ?? generateUniqueIds(input.transactionDate);
  const txTimestamp = toDhakaTimestampMs(input.transactionDate, input.transactionTime);
  const cleanDesc = clampStr(input.description, 300);
  const cleanNote = clampStr(input.note, 500);
  const cleanCatName = clampStr(input.categoryName, 80) || 'অন্যান্য';
  const cleanExtId = clampStr(input.externalPaymentTxId, 100);
  const cleanAttachment = clampStr(input.attachmentUrl, 1000);
  const cleanFeeId = clampStr(input.collegeFeeId ?? '', 128);
  const cleanSerial = clampStr(input.collegeReceiptSerial ?? '', 64);

  const batch = writeBatch(db);
  const txRef = doc(db, 'transactions', ids.transactionId);
  const receiptRef = doc(db, 'receipts', ids.receiptId);
  const logId = generateSimpleId('log');
  const logRef = doc(db, 'auditLogs', logId);

  batch.set(txRef, {
    transactionId: ids.transactionId,
    userId: input.userId,
    transactionType: input.transactionType,
    amountMinor: Math.round(input.amountMinor),
    categoryId: clampStr(input.categoryId, 128) || 'cat_general',
    categoryName: cleanCatName,
    paymentMethod: input.paymentMethod,
    description: cleanDesc,
    note: cleanNote,
    transactionDate: input.transactionDate,
    transactionTime: input.transactionTime,
    transactionTimestamp: txTimestamp,
    receiptId: ids.receiptId,
    receiptNumber: ids.receiptNumber,
    externalPaymentTxId: cleanExtId,
    attachmentUrl: cleanAttachment,
    collegeFeeId: cleanFeeId,
    collegeReceiptSerial: cleanSerial,
    status: 'completed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(receiptRef, {
    receiptId: ids.receiptId,
    transactionId: ids.transactionId,
    userId: input.userId,
    receiptNumber: ids.receiptNumber,
    receiptType: input.transactionType,
    amountMinor: Math.round(input.amountMinor),
    categoryName: cleanCatName,
    paymentMethod: input.paymentMethod,
    transactionDate: input.transactionDate,
    transactionTime: input.transactionTime,
    description: cleanDesc,
    externalPaymentTxId: cleanExtId,
    receiptFileUrl: cleanAttachment,
    collegeReceiptSerial: cleanSerial,
    generatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    logId,
    userId: input.userId,
    entityType: 'transaction',
    entityId: ids.transactionId,
    action: 'create',
    summary: clampStr(
      `${input.transactionType === 'income' ? 'আয়' : 'ব্যয়'} যুক্ত: ${cleanCatName} (৳ ${(input.amountMinor / 100).toFixed(0)})`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return ids;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${ids.transactionId}`);
  }
}

export async function updateTransactionWithReceipt(
  tx: TransactionRecord,
  updates: {
    transactionType: TransactionType;
    amountMinor: number;
    categoryId: string;
    categoryName: string;
    paymentMethod: PaymentMethod;
    description: string;
    note: string;
    transactionDate: string;
    transactionTime: string;
    externalPaymentTxId: string;
    attachmentUrl: string;
    collegeReceiptSerial?: string;
  }
): Promise<void> {
  const txTimestamp = toDhakaTimestampMs(updates.transactionDate, updates.transactionTime);
  const cleanDesc = clampStr(updates.description, 300);
  const cleanNote = clampStr(updates.note, 500);
  const cleanCatName = clampStr(updates.categoryName, 80) || 'অন্যান্য';
  const cleanExtId = clampStr(updates.externalPaymentTxId, 100);
  const cleanAttachment = clampStr(updates.attachmentUrl, 1000);
  const cleanSerial = clampStr(
    updates.collegeReceiptSerial !== undefined
      ? updates.collegeReceiptSerial
      : (tx.collegeReceiptSerial ?? ''),
    64
  );

  const batch = writeBatch(db);
  const txRef = doc(db, 'transactions', tx.transactionId);
  const receiptRef = doc(db, 'receipts', tx.receiptId);
  const logId = generateSimpleId('log');
  const logRef = doc(db, 'auditLogs', logId);

  batch.update(txRef, {
    transactionType: updates.transactionType,
    amountMinor: Math.round(updates.amountMinor),
    categoryId: clampStr(updates.categoryId, 128) || tx.categoryId,
    categoryName: cleanCatName,
    paymentMethod: updates.paymentMethod,
    description: cleanDesc,
    note: cleanNote,
    transactionDate: updates.transactionDate,
    transactionTime: updates.transactionTime,
    transactionTimestamp: txTimestamp,
    externalPaymentTxId: cleanExtId,
    attachmentUrl: cleanAttachment,
    collegeReceiptSerial: cleanSerial,
    status: 'completed',
    updatedAt: serverTimestamp(),
  });

  batch.update(receiptRef, {
    receiptType: updates.transactionType,
    amountMinor: Math.round(updates.amountMinor),
    categoryName: cleanCatName,
    paymentMethod: updates.paymentMethod,
    transactionDate: updates.transactionDate,
    transactionTime: updates.transactionTime,
    description: cleanDesc,
    externalPaymentTxId: cleanExtId,
    receiptFileUrl: cleanAttachment,
    collegeReceiptSerial: cleanSerial,
  });

  batch.set(logRef, {
    logId,
    userId: tx.userId,
    entityType: 'transaction',
    entityId: tx.transactionId,
    action: 'update',
    summary: clampStr(`লেনদেন সম্পাদনা: ${cleanCatName} (${tx.receiptNumber})`, 300),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${tx.transactionId}`);
  }
}

export async function deleteTransactionWithReceipt(
  tx: TransactionRecord,
  linkedFee?: CollegeFeeRecord
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'transactions', tx.transactionId));
  batch.delete(doc(db, 'receipts', tx.receiptId));

  if (linkedFee && tx.collegeFeeId === linkedFee.feeId) {
    const revertedPaid = Math.max(0, linkedFee.paidAmountMinor - tx.amountMinor);
    const revertedDue = Math.max(0, linkedFee.totalAmountMinor - revertedPaid);
    const nextStatus: CollegeFeeRecord['status'] =
      revertedDue === 0 ? 'paid' : revertedPaid > 0 ? 'partial' : 'unpaid';

    batch.update(doc(db, 'collegeFees', linkedFee.feeId), {
      paidAmountMinor: revertedPaid,
      remainingDueMinor: revertedDue,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  }

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: auth.currentUser?.uid ?? tx.userId,
    entityType: 'transaction',
    entityId: tx.transactionId,
    action: 'delete',
    summary: clampStr(`লেনদেন মুছে ফেলা হয়েছে: ${tx.categoryName} (${tx.receiptNumber})`, 300),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${tx.transactionId}`);
  }
}

export async function createCollegeFee(input: {
  userId: string;
  feeName: string;
  feeCategory: string;
  semester: string;
  totalAmountMinor: number;
  initialPaidMinor: number;
  dueDate: string;
  description: string;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  transactionTime: string;
  externalPaymentTxId: string;
  collegeReceiptSerial?: string;
}): Promise<string> {
  const feeId = generateSimpleId('fee');
  const totalMinor = Math.round(input.totalAmountMinor);
  const paidMinor = Math.min(totalMinor, Math.max(0, Math.round(input.initialPaidMinor)));
  const dueMinor = totalMinor - paidMinor;
  const cleanSerial = clampStr(input.collegeReceiptSerial ?? '', 64);
  const status: CollegeFeeRecord['status'] =
    dueMinor === 0 ? 'paid' : paidMinor > 0 ? 'partial' : 'unpaid';

  const batch = writeBatch(db);
  batch.set(doc(db, 'collegeFees', feeId), {
    feeId,
    userId: input.userId,
    feeName: clampStr(input.feeName, 120),
    feeCategory: clampStr(input.feeCategory, 80),
    semester: clampStr(input.semester, 60),
    totalAmountMinor: totalMinor,
    paidAmountMinor: paidMinor,
    remainingDueMinor: dueMinor,
    dueDate: input.dueDate,
    description: clampStr(input.description, 400),
    collegeReceiptSerial: cleanSerial,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (paidMinor > 0) {
    const ids = generateUniqueIds(input.transactionDate);
    const txTimestamp = toDhakaTimestampMs(input.transactionDate, input.transactionTime);
    const desc = clampStr(`${input.feeName} (${input.semester}) - প্রাথমিক পরিশোধ`, 300);

    batch.set(doc(db, 'transactions', ids.transactionId), {
      transactionId: ids.transactionId,
      userId: input.userId,
      transactionType: 'expense',
      amountMinor: paidMinor,
      categoryId: 'cat_college_fee',
      categoryName: clampStr(input.feeCategory, 80) || 'কলেজ ফি',
      paymentMethod: input.paymentMethod,
      description: desc,
      note: clampStr(input.description, 500),
      transactionDate: input.transactionDate,
      transactionTime: input.transactionTime,
      transactionTimestamp: txTimestamp,
      receiptId: ids.receiptId,
      receiptNumber: ids.receiptNumber,
      externalPaymentTxId: clampStr(input.externalPaymentTxId, 100),
      attachmentUrl: '',
      collegeFeeId: feeId,
      collegeReceiptSerial: cleanSerial,
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'receipts', ids.receiptId), {
      receiptId: ids.receiptId,
      transactionId: ids.transactionId,
      userId: input.userId,
      receiptNumber: ids.receiptNumber,
      receiptType: 'expense',
      amountMinor: paidMinor,
      categoryName: clampStr(input.feeCategory, 80) || 'কলেজ ফি',
      paymentMethod: input.paymentMethod,
      transactionDate: input.transactionDate,
      transactionTime: input.transactionTime,
      description: desc,
      externalPaymentTxId: clampStr(input.externalPaymentTxId, 100),
      receiptFileUrl: '',
      collegeReceiptSerial: cleanSerial,
      generatedAt: serverTimestamp(),
    });
  }

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.userId,
    entityType: 'collegeFee',
    entityId: feeId,
    action: 'create',
    summary: clampStr(`কলেজ ফি যুক্ত: ${input.feeName} (${input.semester})`, 300),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return feeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `collegeFees/${feeId}`);
  }
}

export async function payCollegeFeePartial(input: {
  fee: CollegeFeeRecord;
  paymentAmountMinor: number;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  transactionTime: string;
  externalPaymentTxId: string;
  collegeReceiptSerial?: string;
  note: string;
}): Promise<{ transactionId: string; receiptId: string; receiptNumber: string }> {
  const payMinor = Math.min(input.fee.remainingDueMinor, Math.round(input.paymentAmountMinor));
  if (payMinor <= 0) {
    throw new Error('বকেয়ার চেয়ে বেশি বা শূন্য টাকা পরিশোধ করা যাবে না।');
  }

  const newPaid = input.fee.paidAmountMinor + payMinor;
  const newDue = input.fee.totalAmountMinor - newPaid;
  const newStatus: CollegeFeeRecord['status'] =
    newDue === 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
  const cleanSerial = clampStr(input.collegeReceiptSerial ?? '', 64);

  const ids = generateUniqueIds(input.transactionDate);
  const txTimestamp = toDhakaTimestampMs(input.transactionDate, input.transactionTime);
  const desc = clampStr(
    `${input.fee.feeName} (${input.fee.semester}) — আংশিক/পূর্ণ ফি পরিশোধ`,
    300
  );

  const batch = writeBatch(db);

  batch.update(doc(db, 'collegeFees', input.fee.feeId), {
    paidAmountMinor: newPaid,
    remainingDueMinor: newDue,
    status: newStatus,
    ...(cleanSerial ? { collegeReceiptSerial: cleanSerial } : {}),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', ids.transactionId), {
    transactionId: ids.transactionId,
    userId: input.fee.userId,
    transactionType: 'expense',
    amountMinor: payMinor,
    categoryId: 'cat_college_fee',
    categoryName: clampStr(input.fee.feeCategory, 80) || 'কলেজ ফি',
    paymentMethod: input.paymentMethod,
    description: desc,
    note: clampStr(input.note, 500),
    transactionDate: input.transactionDate,
    transactionTime: input.transactionTime,
    transactionTimestamp: txTimestamp,
    receiptId: ids.receiptId,
    receiptNumber: ids.receiptNumber,
    externalPaymentTxId: clampStr(input.externalPaymentTxId, 100),
    attachmentUrl: '',
    collegeFeeId: input.fee.feeId,
    collegeReceiptSerial: cleanSerial,
    status: 'completed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'receipts', ids.receiptId), {
    receiptId: ids.receiptId,
    transactionId: ids.transactionId,
    userId: input.fee.userId,
    receiptNumber: ids.receiptNumber,
    receiptType: 'expense',
    amountMinor: payMinor,
    categoryName: clampStr(input.fee.feeCategory, 80) || 'কলেজ ফি',
    paymentMethod: input.paymentMethod,
    transactionDate: input.transactionDate,
    transactionTime: input.transactionTime,
    description: desc,
    externalPaymentTxId: clampStr(input.externalPaymentTxId, 100),
    receiptFileUrl: '',
    collegeReceiptSerial: cleanSerial,
    generatedAt: serverTimestamp(),
  });

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.fee.userId,
    entityType: 'collegeFee',
    entityId: input.fee.feeId,
    action: 'payment',
    summary: clampStr(
      `ফি পরিশোধ: ${input.fee.feeName} (৳ ${(payMinor / 100).toFixed(0)})`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return ids;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `collegeFees/${input.fee.feeId}`);
  }
}

export async function deleteCollegeFee(fee: CollegeFeeRecord): Promise<void> {
  const actorId = auth.currentUser?.uid ?? fee.userId;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'collegeFees', fee.feeId));
  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: actorId,
    entityType: 'collegeFee',
    entityId: fee.feeId,
    action: 'delete',
    summary: clampStr(`কলেজ ফি মুছে ফেলা হয়েছে: ${fee.feeName || 'ফি'}`, 300),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `collegeFees/${fee.feeId}`);
  }
}

export async function createCategory(input: {
  userId: string;
  categoryName: string;
  categoryType: TransactionType;
  icon: string;
}): Promise<string> {
  const categoryId = generateSimpleId('cat');
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      categoryId,
      userId: input.userId,
      categoryName: clampStr(input.categoryName, 60),
      categoryType: input.categoryType,
      icon: clampStr(input.icon, 40) || 'Tag',
      status: 'active',
      createdAt: serverTimestamp(),
    });
    return categoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${categoryId}`);
  }
}

export async function toggleCategoryArchive(
  categoryId: string,
  nextStatus: 'active' | 'archived'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'categories', categoryId), {
      status: nextStatus,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `categories/${categoryId}`);
  }
}

export async function updateUserProfile(
  userId: string,
  updates: {
    fullName: string;
    institutionName: string;
    openingBalanceMinor: number;
    avatarUrl: string;
    department?: string;
    semester?: string;
    shift?: string;
    rollNumber?: string;
    registrationNumber?: string;
    session?: string;
    email?: string;
    address?: string;
    guardianPhone?: string;
    bloodGroup?: string;
    bio?: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', userId), {
    fullName: clampStr(updates.fullName, 100),
    institutionName: clampStr(updates.institutionName, 150),
    openingBalanceMinor: Math.max(0, Math.round(updates.openingBalanceMinor)),
    avatarUrl: clampStr(updates.avatarUrl, 5000),
    department: clampStr(updates.department ?? '', 100),
    semester: clampStr(updates.semester ?? '', 40),
    shift: clampStr(updates.shift ?? '', 30),
    rollNumber: clampStr(updates.rollNumber ?? '', 40),
    registrationNumber: clampStr(updates.registrationNumber ?? '', 40),
    session: clampStr(updates.session ?? '', 30),
    email: clampStr(updates.email ?? '', 120),
    address: clampStr(updates.address ?? '', 250),
    guardianPhone: clampStr(updates.guardianPhone ?? '', 20),
    bloodGroup: clampStr(updates.bloodGroup ?? '', 15),
    bio: clampStr(updates.bio ?? '', 250),
    updatedAt: serverTimestamp(),
  });

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId,
    entityType: 'profile',
    entityId: userId,
    action: 'update',
    summary: 'ব্যক্তিগত প্রোফাইল ও প্রারম্ভিক ব্যালেন্স হালনাগাদ করা হয়েছে',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function uploadProfileAvatar(
  userId: string,
  file: File,
  fallbackDataUrl: string
): Promise<string> {
  try {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '') || 'avatar.jpg';
    const fileRef = ref(storage, `avatars/${userId}/${Date.now()}_${cleanName}`);
    await uploadBytes(fileRef, file);
    const url = await getDownloadURL(fileRef);
    return url;
  } catch {
    if (fallbackDataUrl.length <= 4800) {
      return fallbackDataUrl;
    }
    throw new Error('ছবির সাইজ বেশি বড় হয়েছে। অনুগ্রহ করে ছোট ছবি নির্বাচন করুন।');
  }
}

export async function updateUserSettings(
  userId: string,
  updates: {
    openingBalanceMinor: number;
    notificationsEnabled: boolean;
    dueReminderDays: number;
    pinLockEnabled: boolean;
    pinHash: string;
  }
): Promise<void> {
  const settingsRef = doc(db, 'users', userId, 'settings', 'preferences');
  try {
    await updateDoc(settingsRef, {
      currency: 'BDT',
      openingBalanceMinor: Math.max(0, Math.round(updates.openingBalanceMinor)),
      notificationsEnabled: updates.notificationsEnabled,
      dueReminderDays: Math.min(60, Math.max(0, Math.round(updates.dueReminderDays))),
      pinLockEnabled: updates.pinLockEnabled,
      pinHash: clampStr(updates.pinHash, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/settings/preferences`);
  }
}

export async function uploadReceiptAttachment(
  userId: string,
  file: File,
  fallbackDataUrl: string
): Promise<string> {
  try {
    const fileRef = ref(storage, `receipts/${userId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`);
    await uploadBytes(fileRef, file);
    const url = await getDownloadURL(fileRef);
    return url;
  } catch {
    // If Firebase Storage bucket permissions are not yet active, fall back cleanly to compressed image URL (<= 1000 chars only if small, otherwise empty)
    if (fallbackDataUrl.length <= 950) {
      return fallbackDataUrl;
    }
    return '';
  }
}

export async function restoreValidatedBackup(
  userId: string,
  rawJson: unknown,
  existingTxIds: Set<string>,
  existingFeeIds: Set<string>
): Promise<{ importedTransactions: number; importedFees: number; skippedDuplicates: number }> {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new Error('অবৈধ ব্যাকআপ ফাইল।');
  }
  const obj = rawJson as { transactions?: unknown[]; collegeFees?: unknown[] };
  const txs = Array.isArray(obj.transactions) ? obj.transactions : [];
  const fees = Array.isArray(obj.collegeFees) ? obj.collegeFees : [];

  let importedTransactions = 0;
  let importedFees = 0;
  let skippedDuplicates = 0;

  for (const item of fees) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<CollegeFeeRecord>;
    if (
      typeof f.feeId !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(f.feeId) ||
      typeof f.feeName !== 'string' ||
      typeof f.totalAmountMinor !== 'number' ||
      f.totalAmountMinor <= 0 ||
      typeof f.dueDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(f.dueDate)
    ) {
      continue;
    }

    if (existingFeeIds.has(f.feeId)) {
      skippedDuplicates += 1;
      continue;
    }
    const existingSnap = await getDoc(doc(db, 'collegeFees', f.feeId));
    if (existingSnap.exists()) {
      skippedDuplicates += 1;
      continue;
    }

    const total = Math.round(f.totalAmountMinor);
    const paid = Math.min(total, Math.max(0, Math.round(f.paidAmountMinor ?? 0)));
    const due = total - paid;

    await setDoc(doc(db, 'collegeFees', f.feeId), {
      feeId: f.feeId,
      userId,
      feeName: clampStr(f.feeName, 120),
      feeCategory: clampStr(f.feeCategory ?? 'অন্যান্য কলেজ ফি', 80),
      semester: clampStr(f.semester ?? '১ম সেমিস্টার', 60),
      totalAmountMinor: total,
      paidAmountMinor: paid,
      remainingDueMinor: due,
      dueDate: f.dueDate,
      description: clampStr(f.description ?? '', 400),
      collegeReceiptSerial: clampStr(f.collegeReceiptSerial ?? '', 64),
      status: due === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    importedFees += 1;
  }

  for (const item of txs) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<TransactionRecord>;
    if (
      typeof t.transactionId !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(t.transactionId) ||
      (t.transactionType !== 'income' && t.transactionType !== 'expense') ||
      typeof t.amountMinor !== 'number' ||
      t.amountMinor <= 0 ||
      typeof t.transactionDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(t.transactionDate) ||
      typeof t.transactionTime !== 'string' ||
      !/^\d{2}:\d{2}$/.test(t.transactionTime)
    ) {
      continue;
    }

    if (existingTxIds.has(t.transactionId)) {
      skippedDuplicates += 1;
      continue;
    }

    const existingSnap = await getDoc(doc(db, 'transactions', t.transactionId));
    if (existingSnap.exists()) {
      skippedDuplicates += 1;
      continue;
    }

    const receiptId =
      typeof t.receiptId === 'string' && /^[a-zA-Z0-9_-]+$/.test(t.receiptId)
        ? t.receiptId
        : generateUniqueIds(t.transactionDate).receiptId;
    const receiptNumber =
      typeof t.receiptNumber === 'string' && t.receiptNumber.length > 0
        ? clampStr(t.receiptNumber, 64)
        : generateUniqueIds(t.transactionDate).receiptNumber;

    await createTransactionWithReceipt({
      userId,
      transactionType: t.transactionType,
      amountMinor: t.amountMinor,
      categoryId: t.categoryId ?? 'cat_general',
      categoryName: t.categoryName ?? 'অন্যান্য',
      paymentMethod: t.paymentMethod ?? 'নগদ টাকা',
      description: t.description ?? '',
      note: t.note ?? '',
      transactionDate: t.transactionDate,
      transactionTime: t.transactionTime,
      externalPaymentTxId: t.externalPaymentTxId ?? '',
      attachmentUrl: t.attachmentUrl ?? '',
      collegeFeeId: t.collegeFeeId ?? '',
      collegeReceiptSerial: t.collegeReceiptSerial ?? '',
      fixedIds: {
        transactionId: t.transactionId,
        receiptId,
        receiptNumber,
      },
    });
    importedTransactions += 1;
  }

  return { importedTransactions, importedFees, skippedDuplicates };
}

// ==================== Monthly Budgets ====================

export async function upsertMonthlyBudget(input: {
  userId: string;
  monthKey: string;
  scope: BudgetScope;
  categoryName: string;
  limitMinor: number;
  alertThresholdPct: number;
  existingBudget?: BudgetRecord | null;
}): Promise<string> {
  const cleanCategory =
    input.scope === 'overall' ? 'সকল ব্যয়' : clampStr(input.categoryName, 80) || 'অন্যান্য';
  const limitMinor = Math.max(100, Math.round(input.limitMinor));
  const alertThresholdPct = Math.min(100, Math.max(50, Math.round(input.alertThresholdPct)));

  if (input.existingBudget) {
    const budgetId = input.existingBudget.budgetId;
    const batch = writeBatch(db);
    batch.update(doc(db, 'budgets', budgetId), {
      categoryName: cleanCategory,
      limitMinor,
      alertThresholdPct,
      updatedAt: serverTimestamp(),
    });
    const logId = generateSimpleId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      logId,
      userId: input.userId,
      entityType: 'budget',
      entityId: budgetId,
      action: 'update',
      summary: clampStr(
        `বাজেট হালনাগাদ (${input.monthKey}): ${cleanCategory} — ৳ ${(limitMinor / 100).toFixed(0)}`,
        300
      ),
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return budgetId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `budgets/${budgetId}`);
    }
  }

  const budgetId = generateSimpleId('bud');
  const batch = writeBatch(db);
  batch.set(doc(db, 'budgets', budgetId), {
    budgetId,
    userId: input.userId,
    monthKey: input.monthKey,
    scope: input.scope,
    categoryName: cleanCategory,
    limitMinor,
    alertThresholdPct,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.userId,
    entityType: 'budget',
    entityId: budgetId,
    action: 'create',
    summary: clampStr(
      `বাজেট নির্ধারণ (${input.monthKey}): ${cleanCategory} — ৳ ${(limitMinor / 100).toFixed(0)}`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return budgetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `budgets/${budgetId}`);
  }
}

export async function copyPreviousMonthBudgets(input: {
  userId: string;
  targetMonthKey: string;
  sourceBudgets: BudgetRecord[];
  existingTargetBudgets: BudgetRecord[];
}): Promise<number> {
  const existingKeys = new Set(
    input.existingTargetBudgets.map((b) =>
      b.scope === 'overall' ? 'overall' : `cat:${b.categoryName}`
    )
  );

  const toCopy = input.sourceBudgets.filter((b) => {
    const key = b.scope === 'overall' ? 'overall' : `cat:${b.categoryName}`;
    return !existingKeys.has(key);
  });

  if (toCopy.length === 0) return 0;

  const batch = writeBatch(db);
  for (const src of toCopy) {
    const budgetId = generateSimpleId('bud');
    batch.set(doc(db, 'budgets', budgetId), {
      budgetId,
      userId: input.userId,
      monthKey: input.targetMonthKey,
      scope: src.scope,
      categoryName: src.categoryName,
      limitMinor: src.limitMinor,
      alertThresholdPct: src.alertThresholdPct,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.userId,
    entityType: 'budget',
    entityId: input.targetMonthKey,
    action: 'create',
    summary: clampStr(
      `আগের মাস থেকে ${toCopy.length}টি বাজেট ${input.targetMonthKey} মাসে কপি করা হয়েছে`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return toCopy.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'budgets');
  }
}

export async function deleteBudgetRecord(budget: BudgetRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'budgets', budget.budgetId));
  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: auth.currentUser?.uid ?? budget.userId,
    entityType: 'budget',
    entityId: budget.budgetId,
    action: 'delete',
    summary: clampStr(`বাজেট মুছে ফেলা হয়েছে (${budget.monthKey}): ${budget.categoryName}`, 300),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `budgets/${budget.budgetId}`);
  }
}

// ==================== Loans & Receivables ====================

export async function createLoanRecord(input: {
  userId: string;
  loanType: LoanType;
  personName: string;
  personPhone: string;
  totalAmountMinor: number;
  loanDate: string;
  loanTime: string;
  dueDate: string;
  note: string;
  recordInLedger: boolean;
  paymentMethod: PaymentMethod;
}): Promise<{ loanId: string; receiptId?: string }> {
  const loanId = generateSimpleId('loan');
  const totalMinor = Math.max(100, Math.round(input.totalAmountMinor));
  const cleanName = clampStr(input.personName, 100);
  const cleanPhone = clampStr(input.personPhone, 20);
  const cleanNote = clampStr(input.note, 400);

  const batch = writeBatch(db);
  batch.set(doc(db, 'loans', loanId), {
    loanId,
    userId: input.userId,
    loanType: input.loanType,
    personName: cleanName,
    personPhone: cleanPhone,
    totalAmountMinor: totalMinor,
    settledAmountMinor: 0,
    remainingAmountMinor: totalMinor,
    loanDate: input.loanDate,
    dueDate: input.dueDate,
    note: cleanNote,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let createdReceiptId: string | undefined;
  if (input.recordInLedger) {
    const ids = generateUniqueIds(input.loanDate);
    createdReceiptId = ids.receiptId;
    const txTimestamp = toDhakaTimestampMs(input.loanDate, input.loanTime);
    const txType: TransactionType = input.loanType === 'borrowed' ? 'income' : 'expense';
    const catName = input.loanType === 'borrowed' ? 'ধার গ্রহণ' : 'ধার প্রদান';
    const desc = clampStr(
      input.loanType === 'borrowed'
        ? `${cleanName}-এর কাছ থেকে ধার গ্রহণ`
        : `${cleanName}-কে ধার প্রদান`,
      300
    );

    batch.set(doc(db, 'transactions', ids.transactionId), {
      transactionId: ids.transactionId,
      userId: input.userId,
      transactionType: txType,
      amountMinor: totalMinor,
      categoryId: 'cat_loan',
      categoryName: catName,
      paymentMethod: input.paymentMethod,
      description: desc,
      note: clampStr(cleanNote, 500),
      transactionDate: input.loanDate,
      transactionTime: input.loanTime,
      transactionTimestamp: txTimestamp,
      receiptId: ids.receiptId,
      receiptNumber: ids.receiptNumber,
      externalPaymentTxId: '',
      attachmentUrl: '',
      collegeFeeId: '',
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'receipts', ids.receiptId), {
      receiptId: ids.receiptId,
      transactionId: ids.transactionId,
      userId: input.userId,
      receiptNumber: ids.receiptNumber,
      receiptType: txType,
      amountMinor: totalMinor,
      categoryName: catName,
      paymentMethod: input.paymentMethod,
      transactionDate: input.loanDate,
      transactionTime: input.loanTime,
      description: desc,
      externalPaymentTxId: '',
      receiptFileUrl: '',
      generatedAt: serverTimestamp(),
    });
  }

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.userId,
    entityType: 'loan',
    entityId: loanId,
    action: 'create',
    summary: clampStr(
      `${input.loanType === 'borrowed' ? 'ধার গ্রহণ' : 'ধার প্রদান'}: ${cleanName} (৳ ${(totalMinor / 100).toFixed(0)})`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { loanId, receiptId: createdReceiptId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `loans/${loanId}`);
  }
}

export async function settleLoanPartial(input: {
  loan: LoanRecord;
  settleAmountMinor: number;
  transactionDate: string;
  transactionTime: string;
  paymentMethod: PaymentMethod;
  recordInLedger: boolean;
  note: string;
}): Promise<{ receiptId?: string }> {
  const settleMinor = Math.min(
    input.loan.remainingAmountMinor,
    Math.round(input.settleAmountMinor)
  );
  if (settleMinor <= 0) {
    throw new Error('বাকি টাকার চেয়ে বেশি বা শূন্য টাকা নির্ধারণ করা যাবে না।');
  }

  const newSettled = input.loan.settledAmountMinor + settleMinor;
  const newRemaining = input.loan.totalAmountMinor - newSettled;
  const newStatus: LoanRecord['status'] =
    newRemaining === 0 ? 'settled' : newSettled > 0 ? 'partial' : 'open';

  const batch = writeBatch(db);
  batch.update(doc(db, 'loans', input.loan.loanId), {
    settledAmountMinor: newSettled,
    remainingAmountMinor: newRemaining,
    status: newStatus,
    updatedAt: serverTimestamp(),
  });

  let createdReceiptId: string | undefined;
  if (input.recordInLedger) {
    const ids = generateUniqueIds(input.transactionDate);
    createdReceiptId = ids.receiptId;
    const txTimestamp = toDhakaTimestampMs(input.transactionDate, input.transactionTime);
    const txType: TransactionType = input.loan.loanType === 'borrowed' ? 'expense' : 'income';
    const catName = input.loan.loanType === 'borrowed' ? 'ধার পরিশোধ' : 'ধার আদায়';
    const desc = clampStr(
      input.loan.loanType === 'borrowed'
        ? `${input.loan.personName}-কে ধারের টাকা পরিশোধ`
        : `${input.loan.personName}-এর কাছ থেকে পাওনা আদায়`,
      300
    );

    batch.set(doc(db, 'transactions', ids.transactionId), {
      transactionId: ids.transactionId,
      userId: input.loan.userId,
      transactionType: txType,
      amountMinor: settleMinor,
      categoryId: 'cat_loan',
      categoryName: catName,
      paymentMethod: input.paymentMethod,
      description: desc,
      note: clampStr(input.note, 500),
      transactionDate: input.transactionDate,
      transactionTime: input.transactionTime,
      transactionTimestamp: txTimestamp,
      receiptId: ids.receiptId,
      receiptNumber: ids.receiptNumber,
      externalPaymentTxId: '',
      attachmentUrl: '',
      collegeFeeId: '',
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'receipts', ids.receiptId), {
      receiptId: ids.receiptId,
      transactionId: ids.transactionId,
      userId: input.loan.userId,
      receiptNumber: ids.receiptNumber,
      receiptType: txType,
      amountMinor: settleMinor,
      categoryName: catName,
      paymentMethod: input.paymentMethod,
      transactionDate: input.transactionDate,
      transactionTime: input.transactionTime,
      description: desc,
      externalPaymentTxId: '',
      receiptFileUrl: '',
      generatedAt: serverTimestamp(),
    });
  }

  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: input.loan.userId,
    entityType: 'loan',
    entityId: input.loan.loanId,
    action: 'payment',
    summary: clampStr(
      `${input.loan.loanType === 'borrowed' ? 'ধার পরিশোধ' : 'পাওনা আদায়'}: ${input.loan.personName} (৳ ${(settleMinor / 100).toFixed(0)})`,
      300
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { receiptId: createdReceiptId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `loans/${input.loan.loanId}`);
  }
}

export async function deleteLoanRecord(loan: LoanRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'loans', loan.loanId));
  const logId = generateSimpleId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    logId,
    userId: auth.currentUser?.uid ?? loan.userId,
    entityType: 'loan',
    entityId: loan.loanId,
    action: 'delete',
    summary: clampStr(`ধারের হিসাব মুছে ফেলা হয়েছে: ${loan.personName}`, 300),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `loans/${loan.loanId}`);
  }
}
