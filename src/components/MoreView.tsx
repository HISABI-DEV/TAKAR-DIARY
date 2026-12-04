import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  HandCoins,
  KeyRound,
  LogOut,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Target,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  createCategory,
  deleteAllUserFirestoreData,
  logPasswordChanged,
  restoreValidatedBackup,
  toggleCategoryArchive,
  updateUserProfile,
  updateUserSettings,
} from '../services/firestoreService';
import type {
  AuditLogRecord,
  BudgetRecord,
  CategoryRecord,
  CollegeFeeRecord,
  LoanRecord,
  ReceiptRecord,
  TransactionRecord,
  TransactionType,
  UserProfile,
  UserSettings,
} from '../types';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  formatFirestoreTimestampDhaka,
  normalizeBDPhone,
  phoneToInternalEmail,
  sha256Hex,
  toBanglaDigits,
  toMinorUnits,
} from '../utils/formatters';
import { exportBackupJSON, exportTransactionsCSV } from '../utils/pdfExport';
import { ActionSheet } from './ActionSheet';
import { PaymentMethodBadge } from './PaymentMethodBadge';
import { PWAInstallButton } from './PWAInstallButton';

interface MoreViewProps {
  userId: string;
  profile: UserProfile | null;
  settings: UserSettings | null;
  transactions: TransactionRecord[];
  collegeFees: CollegeFeeRecord[];
  budgets: BudgetRecord[];
  loans: LoanRecord[];
  receipts: ReceiptRecord[];
  categories: CategoryRecord[];
  auditLogs: AuditLogRecord[];
  onOpenReceipt: (receipt: ReceiptRecord, tx?: TransactionRecord) => void;
  onOpenBudgetSheet: () => void;
  onOpenLoansSheet: () => void;
  onOpenVerifyReceipt: (initialQuery?: string) => void;
  onLogout: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  initialSubSheet?: 'settings' | null;
}

type MoreSheet =
  | null
  | 'profile'
  | 'receipts'
  | 'categories'
  | 'audit'
  | 'backup'
  | 'settings'
  | 'about'
  | 'logout'
  | 'deleteAccount';

export const MoreView: React.FC<MoreViewProps> = ({
  userId,
  profile,
  settings,
  transactions,
  collegeFees,
  budgets,
  loans,
  receipts,
  categories,
  auditLogs,
  onOpenReceipt,
  onOpenBudgetSheet,
  onOpenLoansSheet,
  onOpenVerifyReceipt,
  onLogout,
  onNotify,
  initialSubSheet = null,
}) => {
  const [activeSheet, setActiveSheet] = useState<MoreSheet>(initialSubSheet);

  // Profile edit state
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [institutionName, setInstitutionName] = useState(profile?.institutionName ?? '');
  const [openingInput, setOpeningInput] = useState(
    String((profile?.openingBalanceMinor ?? 0) / 100)
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Receipt search state
  const [receiptQuery, setReceiptQuery] = useState('');

  // Category creation state
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('expense');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  // PIN lock state
  const [pinInput, setPinInput] = useState('');
  const [pinEnabled, setPinEnabled] = useState(settings?.pinLockEnabled ?? false);
  const [notifEnabled, setNotifEnabled] = useState(settings?.notificationsEnabled ?? true);

  // Multi-step Delete Account state
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Restore state
  const [restoring, setRestoring] = useState(false);

  const openSheet = (sheet: MoreSheet) => {
    if (sheet === 'profile') {
      setFullName(profile?.fullName ?? '');
      setInstitutionName(profile?.institutionName ?? '');
      setOpeningInput(String((profile?.openingBalanceMinor ?? 0) / 100));
    }
    if (sheet === 'settings') {
      setPinEnabled(settings?.pinLockEnabled ?? false);
      setNotifEnabled(settings?.notificationsEnabled ?? true);
      setPinInput('');
    }
    if (sheet === 'deleteAccount') {
      setDeleteStep(1);
      setDeletePassword('');
      setDeleteConfirmText('');
    }
    setActiveSheet(sheet);
  };

  const filteredReceipts = useMemo(() => {
    const q = receiptQuery.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter((r) =>
      [
        r.receiptNumber,
        r.transactionId,
        r.categoryName,
        r.paymentMethod,
        r.transactionDate,
        r.externalPaymentTxId,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [receipts, receiptQuery]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2 || institutionName.trim().length < 2) {
      onNotify('নাম ও প্রতিষ্ঠানের নাম সঠিকভাবে লিখুন।', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const openingMinor = openingInput.trim() ? toMinorUnits(openingInput) : 0;
      await updateUserProfile(userId, {
        fullName: fullName.trim(),
        institutionName: institutionName.trim(),
        openingBalanceMinor: openingMinor,
        avatarUrl: profile?.avatarUrl ?? '',
      });
      setActiveSheet(null);
      onNotify('প্রোফাইল সফলভাবে হালনাগাদ হয়েছে!', 'success');
    } catch {
      onNotify('প্রোফাইল সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await createCategory({
        userId,
        categoryName: catName.trim(),
        categoryType: catType,
        icon: 'Tag',
      });
      setCatName('');
      onNotify('নতুন ক্যাটাগরি যুক্ত হয়েছে!', 'success');
    } catch {
      onNotify('ক্যাটাগরি যুক্ত করা যায়নি।', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6 || newPassword !== confirmNewPassword) {
      onNotify('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষর ও দুটি মিল থাকতে হবে।', 'error');
      return;
    }
    const user = auth.currentUser;
    const normalizedPhone = profile?.phoneNumber ? normalizeBDPhone(profile.phoneNumber) : null;
    const authIdentifier = user?.email ?? (normalizedPhone ? phoneToInternalEmail(normalizedPhone) : null);
    if (!user || !authIdentifier) {
      onNotify('সেশন খুঁজে পাওয়া যায়নি। পুনরায় লগইন করুন।', 'error');
      return;
    }

    setChangingPass(true);
    try {
      const credential = EmailAuthProvider.credential(authIdentifier, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);
      await logPasswordChanged(userId);

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!', 'success');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        onNotify('বর্তমান পাসওয়ার্ড সঠিক নয়।', 'error');
      } else {
        onNotify('পাসওয়ার্ড পরিবর্তন করা যায়নি।', 'error');
      }
    } finally {
      setChangingPass(false);
    }
  };

  const handleSaveSettings = async () => {
    try {
      let nextPinHash = settings?.pinHash ?? '';
      if (pinEnabled && pinInput.trim()) {
        if (!/^\d{4}$/.test(pinInput.trim())) {
          onNotify('APP LOCK PIN অবশ্যই ৪ সংখ্যার হতে হবে।', 'error');
          return;
        }
        nextPinHash = await sha256Hex(`${userId}:${pinInput.trim()}`);
      }
      if (pinEnabled && !nextPinHash) {
        onNotify('PIN লক চালু করতে ৪ সংখ্যার নতুন PIN দিন।', 'error');
        return;
      }
      if (!pinEnabled) {
        nextPinHash = '';
      }

      await updateUserSettings(userId, {
        openingBalanceMinor: profile?.openingBalanceMinor ?? 0,
        notificationsEnabled: notifEnabled,
        dueReminderDays: settings?.dueReminderDays ?? 3,
        pinLockEnabled: pinEnabled,
        pinHash: nextPinHash,
      });
      onNotify('সেটিংস সংরক্ষিত হয়েছে!', 'success');
      setActiveSheet(null);
    } catch {
      onNotify('সেটিংস সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const txIds = new Set(transactions.map((t) => t.transactionId));
      const feeIds = new Set(collegeFees.map((f) => f.feeId));
      const result = await restoreValidatedBackup(userId, parsed, txIds, feeIds);
      onNotify(
        `পুনরুদ্ধার সম্পন্ন: ${toBanglaDigits(result.importedTransactions)}টি লেনদেন, ${toBanglaDigits(
          result.importedFees
        )}টি ফি যুক্ত হয়েছে (ডুপ্লিকেট বাদ: ${toBanglaDigits(result.skippedDuplicates)})।`,
        'success'
      );
    } catch {
      onNotify('ব্যাকআপ ফাইলটি সঠিক নয় বা পুনরুদ্ধার করা যায়নি।', 'error');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  const handleDeleteAccountFinal = async () => {
    if (deleteConfirmText.trim() !== 'DELETE') {
      onNotify('নিশ্চিত করতে বক্সে বড় হাতের অক্ষরে DELETE লিখুন।', 'error');
      return;
    }
    const user = auth.currentUser;
    const normalizedPhone = profile?.phoneNumber ? normalizeBDPhone(profile.phoneNumber) : null;
    const authIdentifier = user?.email ?? (normalizedPhone ? phoneToInternalEmail(normalizedPhone) : null);
    if (!user || !authIdentifier) {
      onNotify('সেশন খুঁজে পাওয়া যায়নি। পুনরায় লগইন করুন।', 'error');
      return;
    }

    setDeletingAccount(true);
    try {
      const credential = EmailAuthProvider.credential(authIdentifier, deletePassword);
      await reauthenticateWithCredential(user, credential);
      await deleteAllUserFirestoreData(userId);
      await deleteUser(user);
      onNotify('অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলা হয়েছে।', 'success');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        onNotify('সঠিক পাসওয়ার্ড না দিলে অ্যাকাউন্ট মুছে ফেলা যাবে না।', 'error');
      } else {
        onNotify('অ্যাকাউন্ট মুছে ফেলা যায়নি।', 'error');
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const menuItems: Array<{
    id: MoreSheet;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    danger?: boolean;
  }> = [
    {
      id: 'profile',
      label: 'প্রোফাইল ও প্রারম্ভিক ব্যালেন্স',
      subtitle: `${profile?.fullName ?? ''} · ${profile?.phoneNumber ?? ''}`,
      icon: <User className="w-5 h-5" />,
    },
    {
      id: 'receipts',
      label: 'রসিদ ও রসিদের ইতিহাস',
      subtitle: `মোট ${toBanglaDigits(receipts.length)}টি ডিজিটাল রসিদ খুঁজুন`,
      icon: (
        <img
          src="/assets/aistudio/bill_f6b5d773.png"
          alt="রসিদ"
          className="w-6 h-6 object-contain"
        />
      ),
    },
    {
      id: 'categories',
      label: 'ক্যাটাগরি ব্যবস্থাপনা',
      subtitle: 'আয় ও ব্যয়ের কাস্টম খাত পরিচালনা',
      icon: (
        <img
          src="/assets/aistudio/shopping-discount_7588c486.png"
          alt="ক্যাটাগরি"
          className="w-6 h-6 object-contain"
        />
      ),
    },
    {
      id: 'audit',
      label: 'আমার হিসাব ও অডিট হিস্ট্রি',
      subtitle: 'সাম্প্রতিক গুরুত্বপূর্ণ পরিবর্তনের রেকর্ড',
      icon: (
        <img
          src="/assets/aistudio/transaction-history_58d27f80.png"
          alt="অডিট হিস্ট্রি"
          className="w-6 h-6 object-contain"
        />
      ),
    },
    {
      id: 'backup',
      label: 'ডেটা ব্যাকআপ ও EXPORT',
      subtitle: 'JSON ব্যাকআপ, RESTORE এবং CSV ডাউনলোড',
      icon: <Database className="w-5 h-5" />,
    },
    {
      id: 'settings',
      label: 'সেটিংস ও নিরাপত্তা',
      subtitle: 'পাসওয়ার্ড পরিবর্তন, APP PIN LOCK, নোটিফিকেশন',
      icon: (
        <img
          src="/assets/aistudio/insurance_872c4445.png"
          alt="নিরাপত্তা"
          className="w-6 h-6 object-contain"
        />
      ),
    },
    {
      id: 'about',
      label: 'অ্যাপ সম্পর্কে',
      subtitle: 'টাকার ডায়েরি · TAKAR DIARY PWA',
      icon: (
        <img
          src="/assets/aistudio/information-button_a1382a02.png"
          alt="অ্যাপ সম্পর্কে"
          className="w-6 h-6 object-contain"
        />
      ),
    },
  ];

  const openLoansCount = useMemo(
    () => loans.filter((l) => l.remainingAmountMinor > 0).length,
    [loans]
  );

  const quickFeatureItems = [
    {
      key: 'budgets',
      label: 'মাসিক বাজেট ও সতর্কতা',
      subtitle: `মোট ${toBanglaDigits(budgets.length)}টি মাসিক বাজেট নির্ধারিত`,
      icon: <Target className="w-5 h-5" />,
      onClick: onOpenBudgetSheet,
    },
    {
      key: 'loans',
      label: 'ধার ও পাওনার খাতা',
      subtitle:
        openLoansCount > 0
          ? `${toBanglaDigits(openLoansCount)}টি চলমান ধার বা পাওনা রয়েছে`
          : 'কাউকে ধার দেওয়া বা নেওয়ার হিসাব লিখুন',
      icon: <HandCoins className="w-5 h-5" />,
      onClick: onOpenLoansSheet,
    },
    {
      key: 'verify-qr',
      label: 'রসিদ ও QR যাচাইকরণ',
      subtitle: 'রসিদ নম্বর বা QR কোড দিয়ে আসল রসিদ যাচাই করুন',
      icon: <QrCode className="w-5 h-5" />,
      onClick: () => onOpenVerifyReceipt(''),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-2 flex items-center justify-center shadow-xs shrink-0">
          <img
            src="/assets/aistudio/more_041c990e.png"
            alt="আরও অপশন"
            className="w-full h-full object-contain"
          />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">আরও অপশন</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            বাজেট, ধার-পাওনা, QR রসিদ যাচাই এবং অ্যাকাউন্ট সেটিংস
          </p>
        </div>
      </div>

      {/* PWA Install Callout */}
      <PWAInstallButton />

      {/* Smart Finance Tools */}
      <div className="glass-card rounded-[24px] divide-y divide-[#E2E8F0]/75 overflow-hidden">
        {quickFeatureItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className="w-full px-5 py-4 hover:bg-white/65 transition-colors flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 text-[#0284C7] flex items-center justify-center shrink-0 shadow-xs">
                {item.icon}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">{item.label}</p>
                <p className="text-xs text-[#64748B] truncate mt-0.5">{item.subtitle}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#0284C7] shrink-0" />
          </button>
        ))}
      </div>

      {/* Menu List */}
      <div className="glass-card rounded-[24px] divide-y divide-[#E2E8F0]/75 overflow-hidden">
        {menuItems.map((item) => (
          <button
            key={String(item.id)}
            type="button"
            onClick={() => openSheet(item.id)}
            className="w-full px-5 py-4 hover:bg-white/65 transition-colors flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 text-[#0284C7] flex items-center justify-center shrink-0 shadow-xs">
                {item.icon}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">{item.label}</p>
                <p className="text-xs text-[#64748B] truncate mt-0.5">{item.subtitle}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#0284C7] shrink-0" />
          </button>
        ))}

        {/* Logout Row */}
        <button
          type="button"
          onClick={() => openSheet('logout')}
          className="w-full px-5 py-4 hover:bg-[#FFF1F2]/80 transition-colors flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-[14px] bg-[#FFF1F2] text-[#F43F5E] flex items-center justify-center shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#F43F5E]">লগআউট করুন</p>
              <p className="text-xs text-[#64748B] mt-0.5">সেশন থেকে নিরাপদে বের হয়ে যান</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#F43F5E] shrink-0" />
        </button>
      </div>

      {/* 1. Profile Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'profile'}
        onClose={() => setActiveSheet(null)}
        title="প্রোফাইল ও প্রারম্ভিক ব্যালেন্স"
        footer={
          <button
            type="submit"
            form="profile-edit-form"
            disabled={savingProfile}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
          >
            {savingProfile ? 'সংরক্ষণ হচ্ছে...' : 'তথ্য সংরক্ষণ করুন'}
          </button>
        }
      >
        <form id="profile-edit-form" onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
          <div className="champagne-sheen rounded-[20px] p-4 text-xs space-y-1">
            <p className="text-[#64748B]">নিবন্ধিত ফোন নম্বর</p>
            <p className="text-base font-bold text-[#0F172A] tabular-nums">
              {profile?.phoneNumber}
            </p>
            <p className="text-[11px] text-[#64748B]">
              অ্যাকাউন্ট তৈরি: {formatFirestoreTimestampDhaka(profile?.createdAt)}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">পূর্ণ নাম</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">প্রতিষ্ঠানের নাম</label>
            <input
              type="text"
              required
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              প্রারম্ভিক ব্যালেন্স (৳)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={openingInput}
              onChange={(e) => setOpeningInput(e.target.value)}
              placeholder="প্রারম্ভিক ব্যালেন্স লিখুন"
              className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>
        </form>
      </ActionSheet>

      {/* 2. Receipts Search & Archive Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'receipts'}
        onClose={() => setActiveSheet(null)}
        title="ডিজিটাল রসিদ আর্কাইভ"
        subtitle="তারিখ, লেনদেন আইডি, রসিদ নম্বর বা পেমেন্ট মাধ্যমে খুঁজুন"
        footer={
          <button
            type="button"
            onClick={() => {
              setActiveSheet(null);
              onOpenVerifyReceipt('');
            }}
            className="w-full min-h-[46px] rounded-[18px] sky-white-gradient text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2"
          >
            <QrCode className="w-4 h-4" />
            <span>QR কোড বা রসিদ যাচাই করুন</span>
          </button>
        }
      >
        <div className="relative">
          <Search className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={receiptQuery}
            onChange={(e) => setReceiptQuery(e.target.value)}
            placeholder="রসিদ নম্বর, ক্যাটাগরি বা তারিখ লিখুন..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
        </div>

        {filteredReceipts.length === 0 ? (
          <p className="text-xs text-[#64748B] text-center py-8">কোনো রসিদ পাওয়া যায়নি।</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]/75 glass-card rounded-[20px]">
            {filteredReceipts.map((r) => {
              const linkedTx = transactions.find((t) => t.transactionId === r.transactionId);
              return (
                <button
                  key={r.receiptId}
                  type="button"
                  onClick={() => onOpenReceipt(r, linkedTx)}
                  className="w-full p-3.5 hover:bg-white/65 flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PaymentMethodBadge method={r.paymentMethod} size="sm" showLabel={false} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">
                        {r.receiptNumber} · {r.categoryName}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {formatBanglaDate(r.transactionDate)} · {formatBanglaTime(r.transactionTime)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold tabular-nums shrink-0 ${
                      r.receiptType === 'income' ? 'text-[#10B981]' : 'text-[#F43F5E]'
                    }`}
                  >
                    {formatBDT(r.amountMinor)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </ActionSheet>

      {/* 3. Category Management Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'categories'}
        onClose={() => setActiveSheet(null)}
        title="ক্যাটাগরি ব্যবস্থাপনা"
      >
        <form onSubmit={(e) => void handleAddCategory(e)} className="glass-soft rounded-[20px] p-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setCatType(t)}
                className={`min-h-[38px] rounded-[14px] text-xs font-bold ${
                  catType === t ? 'sky-white-gradient text-white' : 'bg-white/80 text-[#64748B]'
                }`}
              >
                {t === 'income' ? 'আয়ের খাত' : 'ব্যয়ের খাত'}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="নতুন ক্যাটাগরির নাম লিখুন"
              maxLength={60}
              className="flex-1 min-h-[44px] px-3.5 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-[14px] sky-white-gradient text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              যুক্ত
            </button>
          </div>
        </form>

        <div className="divide-y divide-[#E2E8F0]/75 glass-card rounded-[20px]">
          {categories.map((cat) => (
            <div key={cat.categoryId} className="p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">{cat.categoryName}</p>
                <p className="text-[11px] text-[#64748B]">
                  {cat.categoryType === 'income' ? 'আয়' : 'ব্যয়'} ·{' '}
                  {cat.status === 'active' ? 'সক্রিয়' : 'আর্কাইভ করা'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void toggleCategoryArchive(
                    cat.categoryId,
                    cat.status === 'active' ? 'archived' : 'active'
                  )
                }
                className="min-h-[36px] px-3 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] text-xs font-bold flex items-center gap-1"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{cat.status === 'active' ? 'আর্কাইভ' : 'সক্রিয়'}</span>
              </button>
            </div>
          ))}
        </div>
      </ActionSheet>

      {/* 4. Audit History Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'audit'}
        onClose={() => setActiveSheet(null)}
        title="আমার হিসাব ও অডিট হিস্ট্রি"
        subtitle="সব গুরুত্বপূর্ণ লেনদেন ও পরিবর্তনের নির্ভুল রেকর্ড"
      >
        {auditLogs.length === 0 ? (
          <p className="text-xs text-[#64748B] text-center py-8">এখনো কোনো ইতিহাস তৈরি হয়নি।</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]/75 glass-card rounded-[20px]">
            {auditLogs.map((log) => (
              <div key={log.logId} className="p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#0F172A]">{log.summary}</p>
                <p className="text-[11px] text-[#64748B]">
                  {log.action.toUpperCase()} · {formatFirestoreTimestampDhaka(log.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </ActionSheet>

      {/* 5. Backup & Data Export Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'backup'}
        onClose={() => setActiveSheet(null)}
        title="ডেটা ব্যাকআপ ও রিকভারি"
        subtitle="আপনার হিসাব নিরাপদে সংরক্ষণ ও পুনরুদ্ধার করুন"
      >
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              exportBackupJSON({ profile, transactions, collegeFees, budgets, loans });
              onNotify('JSON ব্যাকআপ ফাইল ডাউনলোড হয়েছে!', 'success');
            }}
            className="w-full min-h-[50px] px-4 rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>সম্পূর্ণ ব্যাকআপ ডাউনলোড</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportTransactionsCSV(
                transactions,
                `takar-diary-all-${new Date().toISOString().slice(0, 10)}.csv`
              );
              onNotify('CSV এক্সপোর্ট সম্পন্ন হয়েছে!', 'success');
            }}
            className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-sm flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>সব লেনদেন EXPORT</span>
          </button>

          <label className="w-full min-h-[50px] px-4 rounded-[18px] border border-dashed border-[#CBD5E1] bg-white/65 text-[#0F172A] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer hover:bg-white/90">
            <Upload className="w-4 h-4 text-[#0284C7]" />
            <span>{restoring ? 'পুনরুদ্ধার হচ্ছে...' : 'ব্যাকআপ থেকে RESTORE করুন'}</span>
            <input
              type="file"
              accept="application/json,.json"
              disabled={restoring}
              onChange={(e) => void handleRestoreFile(e)}
              className="hidden"
            />
          </label>
        </div>
      </ActionSheet>

      {/* 6. Settings & Security Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'settings'}
        onClose={() => setActiveSheet(null)}
        title="সেটিংস ও নিরাপত্তা"
        footer={
          <button
            type="button"
            onClick={() => void handleSaveSettings()}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
          >
            সেটিংস সংরক্ষণ করুন
          </button>
        }
      >
        <div className="space-y-5">
          {/* App Lock & Notifications */}
          <div className="glass-card rounded-[20px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-[#0284C7]" />
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">বকেয়া ফি নোটিফিকেশন</p>
                  <p className="text-[11px] text-[#64748B]">আসন্ন কলেজ ফি-এর রিমাইন্ডার</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notifEnabled}
                onChange={(e) => setNotifEnabled(e.target.checked)}
                className="w-5 h-5 accent-[#0284C7]"
              />
            </div>

            <div className="pt-2 border-t border-[#E2E8F0]/75 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="w-4 h-4 text-[#0284C7]" />
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">৪ সংখ্যার APP LOCK PIN</p>
                    <p className="text-[11px] text-[#64748B]">অ্যাপ খোলার সময় নিরাপত্তা PIN</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={pinEnabled}
                  onChange={(e) => setPinEnabled(e.target.checked)}
                  className="w-5 h-5 accent-[#0284C7]"
                />
              </div>
              {pinEnabled && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={settings?.pinHash ? 'নতুন PIN দিন (পরিবর্তন করতে)' : '৪ সংখ্যার PIN লিখুন'}
                  className="w-full min-h-[44px] px-4 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] tabular-nums placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              )}
            </div>
          </div>

          {/* Change Password Form */}
          <form onSubmit={(e) => void handleChangePassword(e)} className="glass-card rounded-[20px] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">পাসওয়ার্ড পরিবর্তন করুন</h3>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="আপনার বর্তমান পাসওয়ার্ড দিন"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="আপনার নতুন পাসওয়ার্ড দিন"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <input
              type="password"
              required
              minLength={6}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="নতুন পাসওয়ার্ড পুনরায় লিখুন"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <button
              type="submit"
              disabled={changingPass}
              className="w-full min-h-[44px] rounded-[14px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-xs"
            >
              {changingPass ? 'আপডেট হচ্ছে...' : 'পাসওয়ার্ড পরিবর্তন করুন'}
            </button>
          </form>

          {/* Delete Account Entry */}
          <button
            type="button"
            onClick={() => openSheet('deleteAccount')}
            className="w-full min-h-[46px] rounded-[18px] bg-[#FFF1F2] border border-[#FECDD3] text-[#F43F5E] font-bold text-xs flex items-center justify-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            <span>অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলুন</span>
          </button>
        </div>
      </ActionSheet>

      {/* 7. About App Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'about'}
        onClose={() => setActiveSheet(null)}
        title="টাকার ডায়েরি সম্পর্কে"
      >
        <div className="space-y-4">
          <div className="glass-card rounded-[20px] p-5 text-center space-y-3">
            <img
              src="/assets/logo.png"
              alt="টাকার ডায়েরি"
              className="w-28 h-20 object-contain mx-auto"
            />
            <h3 className="text-lg font-bold text-[#0F172A]">টাকার ডায়েরি — TAKAR DIARY</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              ডিপ্লোমা ইঞ্জিনিয়ারিং শিক্ষার্থীদের জন্য নির্মিত ব্যক্তিগত আর্থিক হিসাব, কলেজ ফি ও ডিজিটাল রসিদ ব্যবস্থাপনা অ্যাপ।
            </p>
          </div>

          <div className="glass-soft rounded-[20px] p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src="/assets/aistudio/support_83f1ed2f.png"
                alt="শিক্ষার্থী সহায়তা"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-[#0F172A]">শিক্ষার্থী সহায়তা ও তথ্য সুরক্ষা</p>
              <p className="text-[#64748B] leading-relaxed">
                নিয়মিত ডেটা ব্যাকআপ ও রসিদ সংরক্ষণের মাধ্যমে আপনার সব লেনদেন নিরাপদ রাখুন।
              </p>
            </div>
          </div>
        </div>
      </ActionSheet>

      {/* 8. Logout Confirmation Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'logout'}
        onClose={() => setActiveSheet(null)}
        title="লগআউট করতে চান?"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
            >
              থাকুন
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm"
            >
              হ্যাঁ, লগআউট
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#64748B]">
          লগআউট করলেও আপনার সমস্ত লেনদেন, রসিদ এবং কলেজের হিসাব CLOUD FIRESTORE-এ সুরক্ষিত থাকবে।
        </p>
      </ActionSheet>

      {/* 9. Multi-step Account Deletion Sheet */}
      <ActionSheet
        isOpen={activeSheet === 'deleteAccount'}
        onClose={() => setActiveSheet(null)}
        title="অ্যাকাউন্ট মুছে ফেলার নিশ্চিতকরণ"
        subtitle={`ধাপ ${toBanglaDigits(deleteStep)} / ২`}
        zIndexClass="z-[70]"
      >
        {deleteStep === 1 ? (
          <div className="space-y-4">
            <div className="rounded-[18px] bg-[#FFF1F2] border border-[#FECDD3] p-4 flex items-start gap-2.5 text-xs text-[#E11D48]">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <p className="leading-relaxed">
                সতর্কতা: অ্যাকাউন্ট মুছে ফেললে আপনার সমস্ত আয়-ব্যয়ের হিসাব, কলেজের ফি এবং ডিজিটাল রসিদ স্থায়ীভাবে মুছে যাবে। প্রয়োজনে আগে JSON ব্যাকআপ ডাউনলোড করে নিন।
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                onClick={() => setDeleteStep(2)}
                className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm"
              >
                পরবর্তী ধাপ
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                আপনার পাসওয়ার্ড দিন
              </label>
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="আপনার পাসওয়ার্ড দিন"
                className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                নিশ্চিত করতে <strong>DELETE</strong> লিখুন
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
            <button
              type="button"
              disabled={deletingAccount}
              onClick={() => void handleDeleteAccountFinal()}
              className="w-full min-h-[48px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm disabled:opacity-60"
            >
              {deletingAccount ? 'মুছে ফেলা হচ্ছে...' : 'স্থায়ীভাবে অ্যাকাউন্ট মুছে ফেলুন'}
            </button>
          </div>
        )}
      </ActionSheet>
    </div>
  );
};
