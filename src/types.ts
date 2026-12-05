export type TransactionType = 'income' | 'expense';

export type PaymentMethod =
  | 'নগদ টাকা'
  | 'বিকাশ'
  | 'নগদ'
  | 'রকেট'
  | 'ব্যাংক'
  | 'অন্যান্য';

export const PAYMENT_METHODS: PaymentMethod[] = [
  'নগদ টাকা',
  'বিকাশ',
  'নগদ',
  'রকেট',
  'ব্যাংক',
  'অন্যান্য',
];

export const COLLEGE_FEE_CATEGORIES = [
  'ভর্তি ফি',
  'সেমিস্টার ফি',
  'রেজিস্ট্রেশন ফি',
  'পরীক্ষার ফি',
  'ফরম ফিলআপ ফি',
  'ল্যাব ফি',
  'সেশন ফি',
  'অন্যান্য কলেজ ফি',
] as const;

export interface UserProfile {
  userId: string;
  fullName: string;
  phoneNumber: string;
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
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserSettings {
  userId: string;
  currency: 'BDT';
  openingBalanceMinor: number;
  notificationsEnabled: boolean;
  dueReminderDays: number;
  pinLockEnabled: boolean;
  pinHash: string;
  updatedAt: unknown;
}

export interface CategoryRecord {
  categoryId: string;
  userId: string;
  categoryName: string;
  categoryType: TransactionType;
  icon: string;
  status: 'active' | 'archived';
  createdAt: unknown;
}

export interface TransactionRecord {
  transactionId: string;
  userId: string;
  transactionType: TransactionType;
  amountMinor: number;
  categoryId: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  description: string;
  note: string;
  transactionDate: string; // YYYY-MM-DD (Asia/Dhaka)
  transactionTime: string; // HH:mm (Asia/Dhaka)
  transactionTimestamp: number;
  receiptId: string;
  receiptNumber: string;
  externalPaymentTxId: string;
  attachmentUrl: string;
  collegeFeeId: string;
  collegeReceiptSerial?: string;
  status: 'completed' | 'voided';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CollegeFeeRecord {
  feeId: string;
  userId: string;
  feeName: string;
  feeCategory: string;
  semester: string;
  totalAmountMinor: number;
  paidAmountMinor: number;
  remainingDueMinor: number;
  dueDate: string; // YYYY-MM-DD
  description: string;
  collegeReceiptSerial?: string;
  status: 'unpaid' | 'partial' | 'paid';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ReceiptRecord {
  receiptId: string;
  transactionId: string;
  userId: string;
  receiptNumber: string;
  receiptType: TransactionType;
  amountMinor: number;
  categoryName: string;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  transactionTime: string;
  description: string;
  externalPaymentTxId: string;
  receiptFileUrl: string;
  collegeReceiptSerial?: string;
  generatedAt: unknown;
}

export interface AuditLogRecord {
  logId: string;
  userId: string;
  entityType: 'transaction' | 'collegeFee' | 'category' | 'profile' | 'settings' | 'budget' | 'loan';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'payment';
  summary: string;
  createdAt: unknown;
}

export type BudgetScope = 'overall' | 'category';

export interface BudgetRecord {
  budgetId: string;
  userId: string;
  monthKey: string; // YYYY-MM
  scope: BudgetScope;
  categoryName: string; // 'সকল ব্যয়' for overall, or specific categoryName
  limitMinor: number;
  alertThresholdPct: number; // e.g., 80
  createdAt: unknown;
  updatedAt: unknown;
}

export type LoanType = 'borrowed' | 'lent';
export type LoanStatus = 'open' | 'partial' | 'settled';

export interface LoanRecord {
  loanId: string;
  userId: string;
  loanType: LoanType; // 'borrowed' = ধার নিয়েছি, 'lent' = ধার দিয়েছি
  personName: string;
  personPhone: string;
  totalAmountMinor: number;
  settledAmountMinor: number;
  remainingAmountMinor: number;
  loanDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  note: string;
  status: LoanStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PendingOfflineTransaction {
  idempotencyKey: string;
  userId: string;
  payload: {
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
    collegeFeeId: string;
    collegeReceiptSerial?: string;
  };
  queuedAt: number;
  status: 'pending' | 'syncing' | 'failed';
  errorMessage?: string;
}

export type AppTab = 'home' | 'transactions' | 'college' | 'reports' | 'more' | 'profile';
