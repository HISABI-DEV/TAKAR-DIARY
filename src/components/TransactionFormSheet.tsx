import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronRight,
  Hash,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  COLLEGE_FEE_CATEGORIES,
  PAYMENT_METHODS,
  type CategoryRecord,
  type PaymentMethod,
  type TransactionRecord,
  type TransactionType,
} from '../types';
import {
  createCategory,
  createTransactionWithReceipt,
  updateTransactionWithReceipt,
  uploadReceiptAttachment,
} from '../services/firestoreService';
import {
  compressImageToDataUrl,
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  formatBDTInBanglaWords,
  generateUniqueIds,
  getDhakaNow,
  toMinorUnits,
} from '../utils/formatters';
import { parseAutoTransactionText } from '../utils/smartTxParser';
import { ActionSheet } from './ActionSheet';
import { CalendarActionSheet } from './CalendarActionSheet';
import { useDialpadField } from './NumericDialpad';
import { PaymentMethodBadge } from './PaymentMethodBadge';

export type TransactionEntryMode = 'manual' | 'auto';

interface TransactionFormSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  initialType: TransactionType;
  initialMode?: TransactionEntryMode;
  editingTx?: TransactionRecord | null;
  categories: CategoryRecord[];
  isOnline: boolean;
  onQueueOffline: (payload: {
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
  }) => void;
  onSuccess: (
    message: string,
    receiptId?: string,
    savedTx?: {
      transactionType: TransactionType;
      categoryName: string;
      transactionDate: string;
      amountMinor: number;
    }
  ) => void;
}

const AUTO_EXAMPLES = [
  'আজ বিকাশে ২৫০ টাকা খাবার খরচ',
  'টিউশনি থেকে ৩০০০ টাকা পেলাম নগদ টাকা',
  'কলেজ ফি ১৫০০ টাকা দিলাম সিরিয়াল CF-104',
  'গতকাল রিকশা ভাড়া ৬০ টাকা',
];

export const TransactionFormSheet: React.FC<TransactionFormSheetProps> = ({
  isOpen,
  onClose,
  userId,
  initialType,
  initialMode = 'manual',
  editingTx,
  categories,
  isOnline,
  onQueueOffline,
  onSuccess,
}) => {
  const [entryMode, setEntryMode] = useState<TransactionEntryMode>(initialMode);
  const [autoText, setAutoText] = useState('');
  const [autoTypeOverride, setAutoTypeOverride] = useState<TransactionType | null>(null);

  const [txType, setTxType] = useState<TransactionType>(initialType);
  const [amountInput, setAmountInput] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedCategoryName, setSelectedCategoryName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('নগদ টাকা');
  const [txDate, setTxDate] = useState('');
  const [txTime, setTxTime] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [externalPaymentTxId, setExternalPaymentTxId] = useState('');
  const [collegeReceiptSerial, setCollegeReceiptSerial] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const amountDial = useDialpadField({
    id: 'tx-form-amount',
    label: txType === 'income' ? 'আয়ের পরিমাণ (৳)' : 'ব্যয়ের পরিমাণ (৳)',
    value: amountInput,
    mode: 'decimal',
    onChange: setAmountInput,
  });

  const serialDial = useDialpadField({
    id: 'tx-form-college-serial',
    label: 'কলেজ রসিদ সিরিয়াল নম্বর',
    value: collegeReceiptSerial,
    mode: 'alphanumeric',
    maxLength: 64,
    onChange: setCollegeReceiptSerial,
  });

  // Nested Sliding Action Sheets
  const [showCategorySheet, setShowCategorySheet] = useState(false);
  const [showPaymentSheet, setShowPaymentSheet] = useState(false);
  const [showCalendarSheet, setShowCalendarSheet] = useState(false);
  const [showConfirmSheet, setShowConfirmSheet] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCat, setAddingCat] = useState(false);

  const filteredCategories = useMemo(
    () =>
      categories.filter(
        (c) => c.categoryType === txType && c.status === 'active'
      ),
    [categories, txType]
  );

  const parsedAuto = useMemo(() => {
    if (!autoText.trim()) return null;
    const base = parseAutoTransactionText(autoText, categories, initialType);
    if (!autoTypeOverride || autoTypeOverride === base.transactionType) return base;
    const matchingCat =
      categories.find(
        (c) =>
          c.categoryType === autoTypeOverride &&
          c.status === 'active' &&
          c.categoryName.includes('অন্যান্য')
      ) ??
      categories.find((c) => c.categoryType === autoTypeOverride && c.status === 'active');
    return {
      ...base,
      transactionType: autoTypeOverride,
      categoryId: matchingCat?.categoryId ?? 'cat_general',
      categoryName:
        matchingCat?.categoryName ?? (autoTypeOverride === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য'),
    };
  }, [autoText, categories, initialType, autoTypeOverride]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setAutoText('');
    setAutoTypeOverride(null);
    if (editingTx) {
      setEntryMode('manual');
      setTxType(editingTx.transactionType);
      setAmountInput(String(editingTx.amountMinor / 100));
      setSelectedCategoryId(editingTx.categoryId);
      setSelectedCategoryName(editingTx.categoryName);
      setPaymentMethod(editingTx.paymentMethod);
      setTxDate(editingTx.transactionDate);
      setTxTime(editingTx.transactionTime);
      setDescription(editingTx.description);
      setNote(editingTx.note);
      setExternalPaymentTxId(editingTx.externalPaymentTxId);
      setCollegeReceiptSerial(editingTx.collegeReceiptSerial ?? '');
      setAttachmentPreview(editingTx.attachmentUrl);
      setAttachmentFile(null);
    } else {
      setEntryMode(initialMode);
      const now = getDhakaNow();
      setTxType(initialType);
      setAmountInput('');
      setPaymentMethod('নগদ টাকা');
      setTxDate(now.date);
      setTxTime(now.time);
      setDescription('');
      setNote('');
      setExternalPaymentTxId('');
      setCollegeReceiptSerial('');
      setAttachmentPreview('');
      setAttachmentFile(null);

      const firstCat = categories.find(
        (c) => c.categoryType === initialType && c.status === 'active'
      );
      setSelectedCategoryId(firstCat?.categoryId ?? 'cat_general');
      setSelectedCategoryName(
        firstCat?.categoryName ?? (initialType === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য')
      );
    }
  }, [isOpen, initialType, initialMode, editingTx, categories]);

  const handleTypeSwitch = (nextType: TransactionType) => {
    setTxType(nextType);
    const firstCat = categories.find(
      (c) => c.categoryType === nextType && c.status === 'active'
    );
    setSelectedCategoryId(firstCat?.categoryId ?? 'cat_general');
    setSelectedCategoryName(
      firstCat?.categoryName ?? (nextType === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য')
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setAttachmentFile(file);
      setAttachmentPreview(compressed);
    } catch {
      setErrorMsg('রসিদের ছবি সংযুক্ত করা যায়নি।');
    }
  };

  const handleCreateCustomCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setAddingCat(true);
    try {
      const id = await createCategory({
        userId,
        categoryName: trimmed,
        categoryType: txType,
        icon: 'Tag',
      });
      setSelectedCategoryId(id);
      setSelectedCategoryName(trimmed);
      setNewCategoryName('');
      setShowCategorySheet(false);
    } catch {
      setErrorMsg('নতুন ক্যাটাগরি যোগ করা যায়নি।');
    } finally {
      setAddingCat(false);
    }
  };

  const handlePreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const minor = toMinorUnits(amountInput);
    if (minor <= 0) {
      setErrorMsg('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    if (!selectedCategoryName.trim()) {
      setErrorMsg('অনুগ্রহ করে একটি ক্যাটাগরি নির্বাচন করুন।');
      return;
    }
    setShowConfirmSheet(true);
  };

  const handleApplyParsedToManual = () => {
    if (!parsedAuto) return;
    setTxType(parsedAuto.transactionType);
    setAmountInput(parsedAuto.amountInput);
    setSelectedCategoryId(parsedAuto.categoryId);
    setSelectedCategoryName(parsedAuto.categoryName);
    setPaymentMethod(parsedAuto.paymentMethod);
    setTxDate(parsedAuto.transactionDate);
    setTxTime(parsedAuto.transactionTime);
    setDescription(parsedAuto.description);
    setCollegeReceiptSerial(parsedAuto.collegeReceiptSerial);
    setExternalPaymentTxId(parsedAuto.externalPaymentTxId);
    setErrorMsg('');
    setEntryMode('manual');
  };

  const handleAutoCreateReceipt = async () => {
    setErrorMsg('');
    if (!parsedAuto || parsedAuto.amountMinor <= 0) {
      setErrorMsg('অনুগ্রহ করে টাকার পরিমাণসহ আপনার আয় বা ব্যয় কথায় লিখুন। যেমন: "আজ বিকাশে ২৫০ টাকা খাবার খরচ"');
      return;
    }

    setSaving(true);
    try {
      const savedMeta = {
        transactionType: parsedAuto.transactionType,
        categoryName: parsedAuto.categoryName,
        transactionDate: parsedAuto.transactionDate,
        amountMinor: parsedAuto.amountMinor,
      };

      if (!isOnline) {
        const ids = generateUniqueIds(parsedAuto.transactionDate);
        onQueueOffline({
          idempotencyKey: ids.transactionId,
          userId,
          payload: {
            transactionType: parsedAuto.transactionType,
            amountMinor: parsedAuto.amountMinor,
            categoryId: parsedAuto.categoryId || 'cat_general',
            categoryName: parsedAuto.categoryName,
            paymentMethod: parsedAuto.paymentMethod,
            description: parsedAuto.description,
            note: 'অটোমেটিক টেক্সট থেকে তৈরি',
            transactionDate: parsedAuto.transactionDate,
            transactionTime: parsedAuto.transactionTime,
            externalPaymentTxId: parsedAuto.externalPaymentTxId,
            attachmentUrl: '',
            collegeFeeId: '',
            collegeReceiptSerial: parsedAuto.collegeReceiptSerial,
          },
        });
        onClose();
        onSuccess('ইন্টারনেট না থাকায় অটো হিসাবটি PENDING হিসেবে সংরক্ষিত হয়েছে।', undefined, savedMeta);
        return;
      }

      const result = await createTransactionWithReceipt({
        userId,
        transactionType: parsedAuto.transactionType,
        amountMinor: parsedAuto.amountMinor,
        categoryId: parsedAuto.categoryId || 'cat_general',
        categoryName: parsedAuto.categoryName,
        paymentMethod: parsedAuto.paymentMethod,
        description: parsedAuto.description,
        note: 'অটোমেটিক টেক্সট থেকে তৈরি',
        transactionDate: parsedAuto.transactionDate,
        transactionTime: parsedAuto.transactionTime,
        externalPaymentTxId: parsedAuto.externalPaymentTxId,
        attachmentUrl: '',
        collegeReceiptSerial: parsedAuto.collegeReceiptSerial,
      });

      onClose();
      onSuccess(
        'অটোমেটিক রসিদ তৈরি ও সংরক্ষণ সম্পন্ন হয়েছে!',
        result.receiptId,
        savedMeta
      );
    } catch {
      setErrorMsg('অটোমেটিক রসিদ তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalSave = async () => {
    setShowConfirmSheet(false);
    setSaving(true);
    setErrorMsg('');
    const minor = toMinorUnits(amountInput);
    const savedMeta = {
      transactionType: txType,
      categoryName: selectedCategoryName,
      transactionDate: txDate,
      amountMinor: minor,
    };

    try {
      if (!isOnline && !editingTx) {
        const ids = generateUniqueIds(txDate);
        onQueueOffline({
          idempotencyKey: ids.transactionId,
          userId,
          payload: {
            transactionType: txType,
            amountMinor: minor,
            categoryId: selectedCategoryId || 'cat_general',
            categoryName: selectedCategoryName,
            paymentMethod,
            description,
            note,
            transactionDate: txDate,
            transactionTime: txTime,
            externalPaymentTxId,
            attachmentUrl: '',
            collegeFeeId: '',
            collegeReceiptSerial: collegeReceiptSerial.trim(),
          },
        });
        onClose();
        onSuccess('ইন্টারনেট না থাকায় হিসাবটি PENDING হিসেবে সংরক্ষিত হয়েছে।', undefined, savedMeta);
        return;
      }

      let finalAttachmentUrl = editingTx?.attachmentUrl ?? '';
      if (attachmentFile) {
        finalAttachmentUrl = await uploadReceiptAttachment(
          userId,
          attachmentFile,
          attachmentPreview
        );
      }

      if (editingTx) {
        await updateTransactionWithReceipt(editingTx, {
          transactionType: txType,
          amountMinor: minor,
          categoryId: selectedCategoryId || editingTx.categoryId,
          categoryName: selectedCategoryName,
          paymentMethod,
          description,
          note,
          transactionDate: txDate,
          transactionTime: txTime,
          externalPaymentTxId,
          attachmentUrl: finalAttachmentUrl,
          collegeReceiptSerial: collegeReceiptSerial.trim(),
        });
        onClose();
        onSuccess('লেনদেন সফলভাবে হালনাগাদ হয়েছে।', editingTx.receiptId, savedMeta);
      } else {
        const result = await createTransactionWithReceipt({
          userId,
          transactionType: txType,
          amountMinor: minor,
          categoryId: selectedCategoryId || 'cat_general',
          categoryName: selectedCategoryName,
          paymentMethod,
          description,
          note,
          transactionDate: txDate,
          transactionTime: txTime,
          externalPaymentTxId,
          attachmentUrl: finalAttachmentUrl,
          collegeReceiptSerial: collegeReceiptSerial.trim(),
        });
        onClose();
        onSuccess(
          txType === 'income'
            ? 'আয় সফলভাবে যুক্ত হয়েছে এবং রসিদ তৈরি হয়েছে।'
            : 'ব্যয় সংরক্ষিত হয়েছে এবং রসিদ তৈরি হয়েছে।',
          result.receiptId,
          savedMeta
        );
      }
    } catch {
      setErrorMsg('লেনদেন সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setSaving(false);
    }
  };

  const isMfs = paymentMethod === 'বিকাশ' || paymentMethod === 'নগদ' || paymentMethod === 'রকেট';
  const isCollegeFeeRelated =
    Boolean(editingTx?.collegeFeeId) ||
    Boolean(editingTx?.collegeReceiptSerial) ||
    selectedCategoryName === 'কলেজ ফি' ||
    (COLLEGE_FEE_CATEGORIES as readonly string[]).includes(selectedCategoryName);
  const manualMinor = toMinorUnits(amountInput);

  return (
    <>
      <ActionSheet
        isOpen={isOpen}
        onClose={onClose}
        title={
          editingTx
            ? 'লেনদেন সম্পাদনা করুন'
            : entryMode === 'auto'
            ? 'অটোমেটিক রসিদ তৈরি'
            : txType === 'income'
            ? 'নতুন আয় যুক্ত করুন'
            : 'নতুন ব্যয় যুক্ত করুন'
        }
        subtitle={
          entryMode === 'auto' && !editingTx
            ? 'শুধু কথায় লিখে দিন — স্বয়ংক্রিয়ভাবে রসিদ তৈরি হবে'
            : 'প্রতিটি লেনদেনের জন্য স্বয়ংক্রিয়ভাবে ডিজিটাল রসিদ তৈরি হবে'
        }
        footer={
          entryMode === 'auto' && !editingTx ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!parsedAuto || saving}
                onClick={handleApplyParsedToManual}
                className="min-h-[46px] px-3 rounded-[18px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>ম্যানুয়ালে সম্পাদনা</span>
              </button>
              <button
                type="button"
                disabled={!parsedAuto || parsedAuto.amountMinor <= 0 || saving}
                onClick={() => void handleAutoCreateReceipt()}
                className="min-h-[48px] px-3 rounded-[18px] sky-white-gradient text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-55"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{saving ? 'রসিদ তৈরি হচ্ছে...' : 'অটো রসিদ তৈরি করুন'}</span>
              </button>
            </div>
          ) : (
            <button
              type="submit"
              form="transaction-entry-form"
              disabled={saving}
              className="w-full min-h-[50px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}</span>
            </button>
          )
        }
      >
        {/* Dual Entry System Switch: Manual vs Automatic */}
        {!editingTx && (
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[18px] bg-[#F0F9FF]/90 border border-[#BAE6FD]">
            <button
              type="button"
              onClick={() => {
                setEntryMode('manual');
                setErrorMsg('');
              }}
              className={`min-h-[42px] px-2 rounded-[14px] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                entryMode === 'manual'
                  ? 'sky-white-gradient text-white shadow-sm'
                  : 'text-[#0369A1] hover:bg-white/60'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>ম্যানুয়াল সিস্টেম</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryMode('auto');
                setErrorMsg('');
              }}
              className={`min-h-[42px] px-2 rounded-[14px] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                entryMode === 'auto'
                  ? 'sky-white-gradient text-white shadow-sm'
                  : 'text-[#0369A1] hover:bg-white/60'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>অটোমেটিক সিস্টেম</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-[18px] bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#E11D48] font-semibold">
            {errorMsg}
          </div>
        )}

        {entryMode === 'auto' && !editingTx ? (
          <div className="space-y-4">
            <div className="champagne-sheen rounded-[20px] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0369A1] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>কথায় লিখে আপনার আয় বা ব্যয় বলুন</span>
                </label>
              </div>
              <textarea
                rows={3}
                value={autoText}
                onChange={(e) => {
                  setAutoText(e.target.value);
                  setAutoTypeOverride(null);
                  setErrorMsg('');
                }}
                placeholder="যেমন: আজ বিকাশে ৩৫০ টাকা খাবার খরচ বা টিউশনি থেকে ৪০০০ টাকা পেলাম..."
                maxLength={300}
                className="w-full p-3.5 rounded-[16px] bg-white/90 border border-[#BAE6FD] text-sm font-medium text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                টাকার পরিমাণ, আয়/ব্যয়, মাধ্যম (বিকাশ/নগদ/রকেট/ব্যাংক/ক্যাশ), তারিখ ও কলেজ রসিদ সিরিয়াল লিখলে অটোমেটিক ধরে নেবে।
              </p>
            </div>

            {/* Quick Example Prompts */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#64748B]">নমুনা উদাহরণ (ট্যাপ করে দেখুন)</p>
              <div className="flex flex-col gap-1.5">
                {AUTO_EXAMPLES.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setAutoText(sample);
                      setAutoTypeOverride(null);
                      setErrorMsg('');
                    }}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-[14px] bg-white/80 border border-[#E2E8F0] hover:border-[#38BDF8] text-left text-xs font-semibold text-[#0F172A] transition-colors"
                  >
                    &ldquo;{sample}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            {/* Live Parsed Preview */}
            {parsedAuto && (
              <div className="glass-card rounded-[20px] p-4 space-y-3 border border-[#BAE6FD]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0369A1]">স্বয়ংক্রিয় বিশ্লেষণ প্রিভিউ</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAutoTypeOverride(
                        parsedAuto.transactionType === 'income' ? 'expense' : 'income'
                      )
                    }
                    className={`min-h-[30px] px-2.5 rounded-[10px] text-[11px] font-bold ${
                      parsedAuto.transactionType === 'income'
                        ? 'bg-[#D1FAE5] text-[#065F46]'
                        : 'bg-[#FFE4E6] text-[#9F1239]'
                    }`}
                  >
                    {parsedAuto.transactionType === 'income' ? 'আয় (বদলাতে ট্যাপ)' : 'ব্যয় (বদলাতে ট্যাপ)'}
                  </button>
                </div>

                {parsedAuto.warnings.length > 0 && (
                  <div className="rounded-[14px] bg-[#FEF3C7] border border-[#FDE68A] px-3 py-2 flex items-start gap-2 text-xs text-[#92400E] font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{parsedAuto.warnings[0]}</span>
                  </div>
                )}

                <div
                  className={`rounded-[16px] p-3.5 text-center space-y-1 ${
                    parsedAuto.transactionType === 'income' ? 'card-3d-income' : 'card-3d-expense'
                  }`}
                >
                  <p className="text-xs font-bold text-[#64748B]">শনাক্তকৃত পরিমাণ</p>
                  <p
                    className={`text-2xl font-extrabold tabular-nums ${
                      parsedAuto.transactionType === 'income' ? 'text-[#064E3B]' : 'text-[#881337]'
                    }`}
                  >
                    {parsedAuto.amountMinor > 0 ? formatBDT(parsedAuto.amountMinor) : '৳ ০'}
                  </p>
                  {parsedAuto.amountMinor > 0 && (
                    <p className="text-[11px] font-semibold text-[#334155]">
                      কথায়: {formatBDTInBanglaWords(parsedAuto.amountMinor)}
                    </p>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-[#64748B] shrink-0">ক্যাটাগরি</span>
                    <span className="font-bold text-[#0F172A] text-right min-w-0 truncate">
                      {parsedAuto.categoryName}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-[#64748B] shrink-0">পেমেন্ট মাধ্যম</span>
                    <PaymentMethodBadge method={parsedAuto.paymentMethod} size="sm" />
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[#64748B] shrink-0">তারিখ ও সময়</span>
                    <span className="font-semibold text-[#0F172A] text-right min-w-0">
                      {formatBanglaDate(parsedAuto.transactionDate)} · {formatBanglaTime(parsedAuto.transactionTime)}
                    </span>
                  </div>
                  {parsedAuto.collegeReceiptSerial && (
                    <div className="flex justify-between gap-3">
                      <span className="text-[#64748B] shrink-0">কলেজ সিরিয়াল</span>
                      <span className="font-extrabold text-[#0284C7] tabular-nums">
                        #{parsedAuto.collegeReceiptSerial}
                      </span>
                    </div>
                  )}
                  <div className="pt-1.5 border-t border-[#E2E8F0]/70">
                    <span className="text-[#64748B]">বিবরণ: </span>
                    <span className="font-semibold text-[#0F172A] break-words">
                      {parsedAuto.description}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
        <form id="transaction-entry-form" onSubmit={handlePreSubmit} className="space-y-4">
          {/* Income / Expense Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[18px] bg-white/65 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`min-h-[42px] rounded-[14px] text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                txType === 'income'
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <span className="w-5 h-5 rounded-md bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/add-wallet_47cc2a34.png"
                  alt="আয়"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>আয়</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`min-h-[42px] rounded-[14px] text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                txType === 'expense'
                  ? 'bg-[#F43F5E] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <span className="w-5 h-5 rounded-md bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/cash-withdrawal_1c61cffe.png"
                  alt="ব্যয়"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>ব্যয়</span>
            </button>
          </div>

          {/* Amount Input */}
          <div className="champagne-sheen rounded-[20px] p-4 space-y-1.5">
            <label className="block text-xs font-bold text-[#64748B]">
              {txType === 'income' ? 'কত টাকা পেয়েছেন?' : 'টাকার পরিমাণ'}
            </label>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold text-[#0284C7]">৳</span>
              <input
                type="text"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="টাকার পরিমাণ লিখুন"
                {...amountDial.inputProps}
                className="w-full bg-transparent text-3xl font-bold text-[#0F172A] tabular-nums placeholder:text-[#94A3B8] focus:outline-none"
              />
            </div>
            {manualMinor > 0 && (
              <p className="text-[11px] font-semibold text-[#0369A1] leading-snug pt-1 border-t border-[#BAE6FD]/60">
                কথায়: {formatBDTInBanglaWords(manualMinor)}
              </p>
            )}
          </div>

          {/* Category Picker Trigger */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              {txType === 'income' ? 'আয়ের উৎস নির্বাচন' : 'খরচের ক্যাটাগরি'}
            </label>
            <button
              type="button"
              onClick={() => setShowCategorySheet(true)}
              className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] flex items-center justify-between gap-3 hover:border-[#38BDF8]/70 transition-colors"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[#0F172A]">
                <img
                  src={
                    txType === 'income'
                      ? '/assets/aistudio/add-wallet_47cc2a34.png'
                      : '/assets/aistudio/shopping-discount_7588c486.png'
                  }
                  alt="ক্যাটাগরি"
                  className="w-5 h-5 object-contain shrink-0"
                />
                <span>{selectedCategoryName || 'ক্যাটাগরি নির্বাচন করুন'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#0284C7]" />
            </button>
          </div>

          {/* Date & Time Picker Trigger */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              লেনদেনের তারিখ ও সময়
            </label>
            <button
              type="button"
              onClick={() => setShowCalendarSheet(true)}
              className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] flex items-center justify-between gap-3 hover:border-[#38BDF8]/70 transition-colors"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[#0F172A] text-left">
                <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
                <span>
                  {formatBanglaDate(txDate)} · {formatBanglaTime(txTime)}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#0284C7] shrink-0" />
            </button>
          </div>

          {/* Payment Method Trigger */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              পেমেন্ট মাধ্যম
            </label>
            <button
              type="button"
              onClick={() => setShowPaymentSheet(true)}
              className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] flex items-center justify-between gap-3 hover:border-[#38BDF8]/70 transition-colors"
            >
              <PaymentMethodBadge method={paymentMethod} size="sm" />
              <ChevronRight className="w-4 h-4 text-[#0284C7]" />
            </button>
          </div>

          {/* External MFS Transaction ID */}
          {isMfs && (
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                {paymentMethod} TRANSACTION ID (ঐচ্ছিক)
              </label>
              <input
                type="text"
                value={externalPaymentTxId}
                onChange={(e) => setExternalPaymentTxId(e.target.value)}
                placeholder="পেমেন্ট TRANSACTION ID লিখুন"
                maxLength={100}
                className="w-full min-h-[48px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
          )}

          {/* Optional College Receipt Serial */}
          {isCollegeFeeRelated && (
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                কলেজ রসিদ সিরিয়াল নম্বর (ঐচ্ছিক)
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={64}
                  value={collegeReceiptSerial}
                  onChange={(e) => setCollegeReceiptSerial(e.target.value)}
                  placeholder="যেমন: CF-2026-0145"
                  {...serialDial.inputProps}
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              বিস্তারিত বিবরণ
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                txType === 'income' ? 'আয়ের বিবরণ লিখুন' : 'ব্যয়ের বিবরণ লিখুন'
              }
              maxLength={300}
              className="w-full min-h-[48px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          {/* Note */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">নোট (ঐচ্ছিক)</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="অতিরিক্ত নোট লিখুন"
              maxLength={500}
              className="w-full p-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          {/* Receipt Attachment Upload (for Expenses or Income) */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              রসিদ সংযুক্ত করুন (ঐচ্ছিক ছবি)
            </label>
            <label className="w-full min-h-[48px] px-4 rounded-[18px] bg-white/60 border border-dashed border-[#CBD5E1] flex items-center justify-between gap-3 cursor-pointer hover:bg-white/85 transition-colors">
              <span className="flex items-center gap-2 text-xs font-semibold text-[#0284C7]">
                <Paperclip className="w-4 h-4" />
                <span>{attachmentFile ? attachmentFile.name : 'ছবি বা কাগজের রসিদ সংযুক্ত করুন'}</span>
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>
            {attachmentPreview && (
              <div className="mt-2 rounded-[18px] overflow-hidden border border-[#E2E8F0] max-h-40">
                <img
                  src={attachmentPreview}
                  alt="সংযুক্ত রসিদ"
                  className="w-full h-36 object-cover"
                />
              </div>
            )}
          </div>
        </form>
        )}
      </ActionSheet>

      {/* Nested Category Selection Sheet (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={showCategorySheet}
        onClose={() => setShowCategorySheet(false)}
        title={txType === 'income' ? 'আয়ের উৎস নির্বাচন' : 'খরচের ক্যাটাগরি নির্বাচন'}
        subtitle="উপর-নিচে স্ক্রল করে ক্যাটাগরি বেছে নিন"
        zIndexClass="z-[60]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[46dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {filteredCategories.map((cat) => {
            const active = cat.categoryName === selectedCategoryName;
            return (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => {
                  setSelectedCategoryId(cat.categoryId);
                  setSelectedCategoryName(cat.categoryName);
                  setShowCategorySheet(false);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 py-2.5 rounded-[18px] border text-left text-sm font-semibold flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-sm'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="truncate">{cat.categoryName}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>

        {/* Inline Custom Category Creation */}
        <div className="glass-soft rounded-[20px] p-4 space-y-2.5 mt-3">
          <p className="text-xs font-bold text-[#0284C7]">নতুন কাস্টম ক্যাটাগরি তৈরি করুন</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="নতুন ক্যাটাগরির নাম লিখুন"
              maxLength={60}
              className="flex-1 min-h-[44px] px-3.5 rounded-[14px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <button
              type="button"
              disabled={addingCat || !newCategoryName.trim()}
              onClick={() => void handleCreateCustomCategory()}
              className="min-h-[44px] px-4 rounded-[14px] sky-white-gradient text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              যুক্ত করুন
            </button>
          </div>
        </div>
      </ActionSheet>

      {/* Nested Payment Method Sheet (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={showPaymentSheet}
        onClose={() => setShowPaymentSheet(false)}
        title="পেমেন্ট মাধ্যম নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে পেমেন্ট মাধ্যম ট্যাপ করুন"
        zIndexClass="z-[60]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {PAYMENT_METHODS.map((method) => {
            const active = method === paymentMethod;
            return (
              <button
                key={method}
                type="button"
                onClick={() => {
                  setPaymentMethod(method);
                  setShowPaymentSheet(false);
                }}
                className={`snap-center shrink-0 w-full min-h-[54px] px-4 rounded-[18px] border flex items-center justify-between gap-3 transition-all ${
                  active
                    ? 'bg-[#E0F2FE]/85 border-[#38BDF8]/80 shadow-xs'
                    : 'bg-white/85 border-[#E2E8F0] hover:border-[#38BDF8]/70'
                }`}
              >
                <PaymentMethodBadge method={method} size="md" />
                {active && (
                  <span className="w-6 h-6 rounded-full sky-white-gradient text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Nested Custom Bangla Calendar & Time Sheet */}
      <CalendarActionSheet
        isOpen={showCalendarSheet}
        onClose={() => setShowCalendarSheet(false)}
        selectedDate={txDate}
        selectedTime={txTime}
        includeTime={true}
        onConfirm={(d, t) => {
          setTxDate(d);
          setTxTime(t);
        }}
      />

      {/* Confirmation Action Sheet before Save */}
      <ActionSheet
        isOpen={showConfirmSheet}
        onClose={() => setShowConfirmSheet(false)}
        title="হিসাব নিশ্চিত করুন"
        subtitle="সংরক্ষণ করার আগে তথ্যগুলো যাচাই করে নিন"
        zIndexClass="z-[70]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setShowConfirmSheet(false)}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
            >
              পরিবর্তন করুন
            </button>
            <button
              type="button"
              onClick={() => void handleFinalSave()}
              className="min-h-[46px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <span className="w-5 h-5 rounded-md bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/bill_f6b5d773.png"
                  alt="রসিদ"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>নিশ্চিত সংরক্ষণ</span>
            </button>
          </div>
        }
      >
        <div className="champagne-sheen rounded-[20px] p-4 space-y-2.5 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-[#64748B] shrink-0">ধরন</span>
            <span className="font-bold text-[#0F172A]">
              {txType === 'income' ? 'আয়' : 'ব্যয়'}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#64748B] shrink-0">পরিমাণ</span>
            <span className="font-bold text-lg text-[#0284C7] tabular-nums">
              {manualMinor > 0 ? formatBDT(manualMinor) : `৳ ${amountInput}`}
            </span>
          </div>
          {manualMinor > 0 && (
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-[#64748B] shrink-0">কথায়</span>
              <span className="font-semibold text-[#334155] text-right min-w-0 break-words">
                {formatBDTInBanglaWords(manualMinor)}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <span className="text-[#64748B] shrink-0">ক্যাটাগরি</span>
            <span className="font-semibold text-[#0F172A] text-right min-w-0 truncate">
              {selectedCategoryName}
            </span>
          </div>
          <div className="flex justify-between items-center gap-3">
            <span className="text-[#64748B] shrink-0">পেমেন্ট মাধ্যম</span>
            <PaymentMethodBadge method={paymentMethod} size="sm" />
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#64748B] shrink-0">তারিখ ও সময়</span>
            <span className="font-semibold text-[#0F172A] text-right min-w-0">
              {formatBanglaDate(txDate)} · {formatBanglaTime(txTime)}
            </span>
          </div>
          {collegeReceiptSerial.trim() && (
            <div className="flex justify-between gap-3">
              <span className="text-[#64748B] shrink-0">কলেজ রসিদ সিরিয়াল</span>
              <span className="font-bold text-[#0284C7] tabular-nums text-right min-w-0 break-all">
                #{collegeReceiptSerial.trim()}
              </span>
            </div>
          )}
        </div>
      </ActionSheet>
    </>
  );
};
