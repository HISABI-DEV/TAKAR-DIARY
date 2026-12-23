import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Hash,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  COLLEGE_FEE_CATEGORIES,
  PAYMENT_METHODS,
  type CollegeFeeRecord,
  type PaymentMethod,
  type ReceiptRecord,
  type TransactionRecord,
} from '../types';
import {
  createCollegeFee,
  deleteCollegeFee,
  payCollegeFeePartial,
} from '../services/firestoreService';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  getDhakaNow,
  toBanglaDigits,
  toMinorUnits,
} from '../utils/formatters';
import { ActionSheet } from './ActionSheet';
import { CalendarActionSheet } from './CalendarActionSheet';
import { useDialpadField } from './NumericDialpad';
import { PaymentMethodBadge } from './PaymentMethodBadge';

interface CollegeFeesViewProps {
  userId: string;
  collegeFees: CollegeFeeRecord[];
  transactions: TransactionRecord[];
  receipts: ReceiptRecord[];
  onOpenReceipt: (receipt: ReceiptRecord, tx?: TransactionRecord) => void;
  onExpenseAdded?: (expense: {
    categoryName: string;
    transactionDate: string;
    amountMinor: number;
  }) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const CollegeFeesView: React.FC<CollegeFeesViewProps> = ({
  userId,
  collegeFees,
  transactions,
  receipts,
  onOpenReceipt,
  onExpenseAdded,
  onNotify,
}) => {
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [selectedFee, setSelectedFee] = useState<CollegeFeeRecord | null>(null);
  const [payTargetFee, setPayTargetFee] = useState<CollegeFeeRecord | null>(null);
  const [deleteTargetFee, setDeleteTargetFee] = useState<CollegeFeeRecord | null>(null);
  const [deletingFee, setDeletingFee] = useState(false);
  const [feeSearchQuery, setFeeSearchQuery] = useState('');

  // Add Fee Form State
  const [feeCategory, setFeeCategory] = useState<string>(COLLEGE_FEE_CATEGORIES[1]);
  const [feeName, setFeeName] = useState('');
  const [semester, setSemester] = useState('১ম সেমিস্টার');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [initialPaidInput, setInitialPaidInput] = useState('');
  const [dueDate, setDueDate] = useState(() => getDhakaNow().date);
  const [initialPayDate, setInitialPayDate] = useState(() => getDhakaNow().date);
  const [initialPayTime, setInitialPayTime] = useState(() => getDhakaNow().time);
  const [hasPickedInitialPayDate, setHasPickedInitialPayDate] = useState(false);
  const [description, setDescription] = useState('');
  const [addMethod, setAddMethod] = useState<PaymentMethod>('নগদ টাকা');
  const [addExtTxId, setAddExtTxId] = useState('');
  const [addCollegeSerial, setAddCollegeSerial] = useState('');
  const [showAddCalendar, setShowAddCalendar] = useState(false);
  const [showInitialPayCalendar, setShowInitialPayCalendar] = useState(false);
  const [showSemesterSheet, setShowSemesterSheet] = useState(false);
  const [savingAdd, setSavingAdd] = useState(false);

  // Partial Payment Form State
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('বিকাশ');
  const [payDate, setPayDate] = useState(() => getDhakaNow().date);
  const [payTime, setPayTime] = useState(() => getDhakaNow().time);
  const [payExtTxId, setPayExtTxId] = useState('');
  const [payCollegeSerial, setPayCollegeSerial] = useState('');
  const [payNote, setPayNote] = useState('');
  const [showPayCalendar, setShowPayCalendar] = useState(false);
  const [showPayConfirm, setShowPayConfirm] = useState(false);
  const [savingPay, setSavingPay] = useState(false);

  // Custom Dialpad Bindings
  const totalAmountDial = useDialpadField({
    id: 'college-total-amount',
    label: 'মোট নির্ধারিত টাকা (৳)',
    value: totalAmountInput,
    onChange: setTotalAmountInput,
    mode: 'decimal',
    fallbackInputMode: 'decimal',
  });

  const initialPaidDial = useDialpadField({
    id: 'college-initial-paid',
    label: 'ইতিমধ্যে পরিশোধিত (৳)',
    value: initialPaidInput,
    onChange: setInitialPaidInput,
    mode: 'decimal',
    fallbackInputMode: 'decimal',
  });

  const addSerialDial = useDialpadField({
    id: 'college-add-serial',
    label: 'কলেজ রসিদ সিরিয়াল',
    value: addCollegeSerial,
    onChange: setAddCollegeSerial,
    mode: 'alphanumeric',
    maxLength: 64,
    fallbackInputMode: 'text',
  });

  const payAmountDial = useDialpadField({
    id: 'college-pay-amount',
    label: 'পরিশোধের পরিমাণ (৳)',
    value: payAmountInput,
    onChange: setPayAmountInput,
    mode: 'decimal',
    fallbackInputMode: 'decimal',
  });

  const paySerialDial = useDialpadField({
    id: 'college-pay-serial',
    label: 'কলেজ রসিদ সিরিয়াল',
    value: payCollegeSerial,
    onChange: setPayCollegeSerial,
    mode: 'alphanumeric',
    maxLength: 64,
    fallbackInputMode: 'text',
  });

  const summary = useMemo(() => {
    let total = 0;
    let paid = 0;
    let due = 0;
    let nextDueDate: string | null = null;
    for (const f of collegeFees) {
      total += f.totalAmountMinor;
      paid += f.paidAmountMinor;
      due += f.remainingDueMinor;
      if (f.remainingDueMinor > 0 && (!nextDueDate || f.dueDate < nextDueDate)) {
        nextDueDate = f.dueDate;
      }
    }
    return { total, paid, due, nextDueDate };
  }, [collegeFees]);

  const serialsByFeeId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const fee of collegeFees) {
      const list: string[] = [];
      if (fee.collegeReceiptSerial) list.push(fee.collegeReceiptSerial);
      for (const tx of transactions) {
        if (tx.collegeFeeId === fee.feeId && tx.collegeReceiptSerial) {
          if (!list.includes(tx.collegeReceiptSerial)) {
            list.push(tx.collegeReceiptSerial);
          }
        }
      }
      map.set(fee.feeId, list);
    }
    return map;
  }, [collegeFees, transactions]);

  const filteredFees = useMemo(() => {
    const q = feeSearchQuery.trim().toLowerCase();
    if (!q) return collegeFees;
    return collegeFees.filter((fee) => {
      const feeSerials = serialsByFeeId.get(fee.feeId) ?? [];
      const linkedTxTokens = transactions
        .filter((t) => t.collegeFeeId === fee.feeId)
        .flatMap((t) => [t.receiptNumber, t.collegeReceiptSerial ?? '', t.externalPaymentTxId]);
      const hay = [
        fee.feeName,
        fee.feeCategory,
        fee.semester,
        fee.description,
        fee.collegeReceiptSerial ?? '',
        ...feeSerials,
        ...linkedTxTokens,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [collegeFees, feeSearchQuery, serialsByFeeId, transactions]);

  const linkedTransactions = useMemo(() => {
    if (!selectedFee) return [];
    return transactions.filter((t) => t.collegeFeeId === selectedFee.feeId);
  }, [selectedFee, transactions]);

  const handleOpenAdd = () => {
    const now = getDhakaNow();
    setFeeCategory(COLLEGE_FEE_CATEGORIES[1]);
    setFeeName('');
    setSemester('১ম সেমিস্টার');
    setTotalAmountInput('');
    setInitialPaidInput('');
    setDueDate(now.date);
    setInitialPayDate(now.date);
    setInitialPayTime(now.time);
    setHasPickedInitialPayDate(false);
    setDescription('');
    setAddMethod('নগদ টাকা');
    setAddExtTxId('');
    setAddCollegeSerial('');
    setShowAddSheet(true);
  };

  const handleCreateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalMinor = toMinorUnits(totalAmountInput);
    const paidMinor = initialPaidInput.trim() ? toMinorUnits(initialPaidInput) : 0;
    if (totalMinor <= 0) {
      onNotify('সঠিক মোট নির্ধারিত টাকার পরিমাণ দিন।', 'error');
      return;
    }
    if (paidMinor > totalMinor) {
      onNotify('পরিশোধিত টাকা মোট ফির চেয়ে বেশি হতে পারবে না।', 'error');
      return;
    }

    setSavingAdd(true);
    try {
      const now = getDhakaNow();
      const effectiveTxDate =
        !hasPickedInitialPayDate && paidMinor === totalMinor && dueDate !== now.date
          ? dueDate
          : initialPayDate;
      await createCollegeFee({
        userId,
        feeName: feeName.trim() || feeCategory,
        feeCategory,
        semester: semester.trim() || '১ম সেমিস্টার',
        totalAmountMinor: totalMinor,
        initialPaidMinor: paidMinor,
        dueDate,
        description,
        paymentMethod: addMethod,
        transactionDate: effectiveTxDate,
        transactionTime: initialPayTime,
        externalPaymentTxId: addExtTxId,
        collegeReceiptSerial: addCollegeSerial,
      });
      setShowAddSheet(false);
      onNotify('কলেজ ফি সফলভাবে যুক্ত হয়েছে!', 'success');
      if (paidMinor > 0) {
        onExpenseAdded?.({
          categoryName: feeCategory,
          transactionDate: effectiveTxDate,
          amountMinor: paidMinor,
        });
      }
    } catch {
      onNotify('কলেজ ফি সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSavingAdd(false);
    }
  };

  const handleStartPartialPay = (fee: CollegeFeeRecord) => {
    const now = getDhakaNow();
    setPayTargetFee(fee);
    setPayAmountInput(String(fee.remainingDueMinor / 100));
    setPayMethod('বিকাশ');
    setPayDate(now.date);
    setPayTime(now.time);
    setPayExtTxId('');
    setPayCollegeSerial('');
    setPayNote('');
  };

  const handleConfirmPartialPay = async () => {
    if (!payTargetFee) return;
    const payMinor = toMinorUnits(payAmountInput);
    if (payMinor <= 0 || payMinor > payTargetFee.remainingDueMinor) {
      onNotify('বকেয়ার সমান বা কম সঠিক পরিমাণ লিখুন।', 'error');
      return;
    }

    setShowPayConfirm(false);
    setSavingPay(true);
    try {
      const result = await payCollegeFeePartial({
        fee: payTargetFee,
        paymentAmountMinor: payMinor,
        paymentMethod: payMethod,
        transactionDate: payDate,
        transactionTime: payTime,
        externalPaymentTxId: payExtTxId,
        collegeReceiptSerial: payCollegeSerial,
        note: payNote,
      });
      setPayTargetFee(null);
      setSelectedFee(null);
      onNotify(`ফি পরিশোধ সফল হয়েছে! রসিদ: ${result.receiptNumber}`, 'success');
      onExpenseAdded?.({
        categoryName: payTargetFee.feeCategory,
        transactionDate: payDate,
        amountMinor: payMinor,
      });
    } catch {
      onNotify('ফি পরিশোধ সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeleteFee = async () => {
    if (!deleteTargetFee || deletingFee) return;
    setDeletingFee(true);
    try {
      await deleteCollegeFee(deleteTargetFee);
      setDeleteTargetFee(null);
      setSelectedFee(null);
      onNotify('কলেজ ফি তালিকা থেকে মুছে ফেলা হয়েছে।', 'success');
    } catch {
      onNotify('মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeletingFee(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shadow-xs shrink-0">
            <img
              src="/assets/aistudio/scholarship_50a42429.png"
              alt="কলেজের হিসাব ও ফি"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] truncate">
              কলেজের হিসাব ও ফি
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5 leading-snug">
              আংশিক পরিশোধ, বকেয়া ট্র্যাকিং ও প্রতিটি কিস্তির আলাদা রসিদ
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[44px] px-4 rounded-[18px] sky-white-gradient text-white text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-[0.98] transition-transform whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>নতুন ফি যুক্ত করুন</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="min-w-0 card-3d-sky rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-[#075985] font-bold">
            <img
              src="/assets/aistudio/bill__1__9ec39f9f.png"
              alt="মোট নির্ধারিত ফি"
              className="w-4 h-4 object-contain shrink-0"
            />
            <span className="truncate">মোট নির্ধারিত ফি</span>
          </div>
          <p className="text-base sm:text-xl font-extrabold text-[#0C4A6E] tabular-nums mt-1 break-words">
            {formatBDT(summary.total)}
          </p>
        </div>
        <div className="min-w-0 rounded-[20px] card-3d-income p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <p className="text-xs text-[#065F46] font-bold truncate">মোট পরিশোধিত</p>
          <p className="text-base sm:text-xl font-extrabold text-[#064E3B] tabular-nums mt-1 break-words">
            {formatBDT(summary.paid)}
          </p>
        </div>
        <div className="min-w-0 rounded-[20px] card-3d-expense p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <p className="text-xs text-[#9F1239] font-bold truncate">মোট বকেয়া</p>
          <p className="text-base sm:text-xl font-extrabold text-[#881337] tabular-nums mt-1 break-words">
            {formatBDT(summary.due)}
          </p>
        </div>
        <div className="min-w-0 card-3d-neutral rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
          <p className="text-xs text-[#334155] font-bold truncate">পরবর্তী শেষ তারিখ</p>
          <p className="text-sm sm:text-base font-extrabold text-[#0369A1] mt-1">
            {summary.nextDueDate ? formatBanglaDate(summary.nextDueDate) : 'বকেয়া নেই'}
          </p>
        </div>
      </div>

      {/* Search by Fee Name or College Receipt Serial */}
      {collegeFees.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#0284C7] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={feeSearchQuery}
            onChange={(e) => setFeeSearchQuery(e.target.value)}
            placeholder="ফি-এর নাম, রসিদ নম্বর বা কলেজ সিরিয়াল নম্বর দিয়ে খুঁজুন..."
            className="w-full min-h-[48px] pl-11 pr-10 rounded-[18px] glass-card text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
          {feeSearchQuery && (
            <button
              type="button"
              onClick={() => setFeeSearchQuery('')}
              aria-label="সার্চ মুছুন"
              className="min-h-[40px] min-w-[40px] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#0284C7]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Fee Cards List */}
      {collegeFees.length === 0 ? (
        <div className="glass-card rounded-[24px] p-10 text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-[18px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-2 flex items-center justify-center shadow-xs">
            <img
              src="/assets/aistudio/scholarship_50a42429.png"
              alt="কলেজ ফি"
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-base font-bold text-[#0F172A]">এখনো কোনো কলেজ ফি যুক্ত করা হয়নি</p>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            ভর্তি ফি, সেমিস্টার ফি, ফরম ফিলআপ বা পরীক্ষার ফি যোগ করে কিস্তিতে পরিশোধ ও বকেয়ার হিসাব রাখুন।
          </p>
        </div>
      ) : filteredFees.length === 0 ? (
        <div className="glass-card rounded-[24px] p-8 text-center space-y-2">
          <p className="text-sm font-bold text-[#0F172A]">
            &ldquo;{feeSearchQuery}&rdquo; দিয়ে কোনো কলেজ ফি বা রসিদ সিরিয়াল মেলেনি
          </p>
          <p className="text-xs text-[#64748B]">
            অন্য সিরিয়াল নম্বর বা ফি-এর নাম লিখে আবার চেষ্টা করুন।
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredFees.map((fee) => {
            const pct = Math.min(
              100,
              Math.round((fee.paidAmountMinor / Math.max(1, fee.totalAmountMinor)) * 100)
            );
            const statusText =
              fee.status === 'paid'
                ? 'পরিশোধিত'
                : fee.status === 'partial'
                ? 'আংশিক পরিশোধিত'
                : 'বকেয়া';
            const statusColor =
              fee.status === 'paid'
                ? 'text-[#10B981]'
                : fee.status === 'partial'
                ? 'text-[#0284C7]'
                : 'text-[#F43F5E]';
            const feeSerials = serialsByFeeId.get(fee.feeId) ?? [];

            return (
              <div
                key={fee.feeId}
                className="glass-card rounded-[24px] p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#64748B]">
                        {fee.feeCategory} · {fee.semester}
                      </p>
                      <h2 className="text-lg font-bold text-[#0F172A] truncate mt-0.5">
                        {fee.feeName}
                      </h2>
                    </div>
                    <span className={`text-xs font-bold shrink-0 ${statusColor}`}>
                      {statusText}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="w-full h-2.5 rounded-full bg-slate-200/75 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          fee.status === 'paid' ? 'bg-[#10B981]' : 'sky-white-gradient'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs tabular-nums">
                      <span className="text-[#10B981] font-semibold">
                        পরিশোধ: {formatBDT(fee.paidAmountMinor)}
                      </span>
                      <span className="text-[#F43F5E] font-bold">
                        বাকি: {formatBDT(fee.remainingDueMinor)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-[#64748B] pt-1">
                    <span className="tabular-nums">মোট: {formatBDT(fee.totalAmountMinor)}</span>
                    <span>শেষ তারিখ: {formatBanglaDate(fee.dueDate)}</span>
                  </div>

                  {feeSerials.length > 0 && (
                    <p className="text-[11px] font-bold text-[#0284C7] tabular-nums truncate">
                      রসিদ সিরিয়াল: {feeSerials.map((s) => `#${s}`).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 pt-1">
                  {fee.remainingDueMinor > 0 && (
                    <button
                      type="button"
                      onClick={() => handleStartPartialPay(fee)}
                      className="min-w-[130px] flex-1 min-h-[44px] px-3 rounded-[18px] sky-white-gradient text-white text-xs font-bold active:scale-[0.98] transition-transform whitespace-nowrap"
                    >
                      টাকা পরিশোধ করুন
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedFee(fee)}
                    className="min-w-[130px] flex-1 min-h-[44px] px-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] text-xs font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <span>বিস্তারিত ও কিস্তি</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add College Fee Action Sheet */}
      <ActionSheet
        isOpen={showAddSheet}
        onClose={() => setShowAddSheet(false)}
        title="নতুন কলেজ ফি যুক্ত করুন"
        subtitle="ডিপ্লোমা ইঞ্জিনিয়ারিং সেমিস্টার ও পরীক্ষার ফি"
        footer={
          <button
            type="submit"
            form="add-college-fee-form"
            disabled={savingAdd}
            className="w-full min-h-[50px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>{savingAdd ? 'সংরক্ষণ হচ্ছে...' : 'ফি সংরক্ষণ করুন'}</span>
          </button>
        }
      >
        <form id="add-college-fee-form" onSubmit={(e) => void handleCreateFee(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">ফি-এর ধরন</label>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              {COLLEGE_FEE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFeeCategory(cat)}
                  className={`snap-start shrink-0 w-full min-h-[44px] px-3.5 rounded-[14px] text-xs font-bold border flex items-center justify-between gap-2 text-left transition-all ${
                    feeCategory === cat
                      ? 'sky-white-gradient text-white border-transparent shadow-xs'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                  }`}
                >
                  <span className="truncate">{cat}</span>
                  {feeCategory === cat && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">ফি-এর নাম</label>
              <input
                type="text"
                value={feeName}
                onChange={(e) => setFeeName(e.target.value)}
                placeholder="ফি-এর নাম লিখুন"
                maxLength={120}
                className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">সেমিস্টার</label>
              <button
                type="button"
                onClick={() => setShowSemesterSheet(true)}
                className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:border-[#38BDF8]/70 text-sm font-semibold text-[#0F172A] flex items-center justify-between gap-2 transition-colors"
              >
                <span className="truncate">{semester}</span>
                <ChevronDown className="w-4 h-4 text-[#0284C7] shrink-0" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                মোট নির্ধারিত টাকা (৳)
              </label>
              <input
                {...totalAmountDial.inputProps}
                type="text"
                required
                value={totalAmountInput}
                onChange={(e) => setTotalAmountInput(e.target.value)}
                placeholder="মোট টাকার পরিমাণ লিখুন"
                className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                ইতিমধ্যে পরিশোধিত (৳)
              </label>
              <input
                {...initialPaidDial.inputProps}
                type="text"
                value={initialPaidInput}
                onChange={(e) => setInitialPaidInput(e.target.value)}
                placeholder="পরিশোধিত টাকা লিখুন"
                className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              কলেজ রসিদ / মেইন সিটের সিরিয়াল নম্বর (ঐচ্ছিক)
            </label>
            <div className="relative">
              <Hash className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                {...addSerialDial.inputProps}
                type="text"
                maxLength={64}
                value={addCollegeSerial}
                onChange={(e) => setAddCollegeSerial(e.target.value)}
                placeholder="কলেজের মূল সিট বা রসিদের সিরিয়াল নম্বর লিখুন"
                className="w-full min-h-[46px] pl-10 pr-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
          </div>

          {toMinorUnits(initialPaidInput) > 0 && (
            <div className="glass-soft rounded-[20px] p-3.5 space-y-3">

              <div>
                <p className="text-xs font-bold text-[#0284C7] mb-1.5">
                  প্রাথমিক পরিশোধের তারিখ ও সময় (রশিদে যুক্ত হবে)
                </p>
                <button
                  type="button"
                  onClick={() => setShowInitialPayCalendar(true)}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 flex items-center justify-between text-xs font-semibold text-[#0F172A] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
                    <span className="truncate">
                      {formatBanglaDate(initialPayDate)} · {formatBanglaTime(initialPayTime)}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#0284C7] shrink-0" />
                </button>
              </div>

              <div>
                <p className="text-xs font-bold text-[#0284C7] mb-1.5">প্রাথমিক পরিশোধের পেমেন্ট মাধ্যম</p>
                <div
                  onPointerDownCapture={(e) => e.stopPropagation()}
                  className="flex flex-col gap-1.5 max-h-[185px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAddMethod(m)}
                      className={`snap-start shrink-0 w-full min-h-[44px] px-3.5 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 ${
                        addMethod === m
                          ? 'bg-[#E0F2FE]/85 border-[#38BDF8] shadow-xs'
                          : 'bg-white/85 border-[#E2E8F0]'
                      }`}
                    >
                      <PaymentMethodBadge method={m} size="sm" />
                      {addMethod === m && <Check className="w-4 h-4 text-[#0284C7] shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
              {(addMethod === 'বিকাশ' || addMethod === 'নগদ' || addMethod === 'রকেট') && (
                <input
                  type="text"
                  value={addExtTxId}
                  onChange={(e) => setAddExtTxId(e.target.value)}
                  placeholder="পেমেন্ট TRANSACTION ID (ঐচ্ছিক)"
                  className="w-full min-h-[42px] px-3 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-xs text-[#0F172A] placeholder:text-[#94A3B8]"
                />
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              নির্ধারিত শেষ তারিখ
            </label>
            <button
              type="button"
              onClick={() => setShowAddCalendar(true)}
              className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] flex items-center justify-between text-sm font-semibold text-[#0F172A]"
            >
              <span className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0284C7]" />
                {formatBanglaDate(dueDate)}
              </span>
              <ChevronRight className="w-4 h-4 text-[#0284C7]" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">বিস্তারিত বিবরণ</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="ফি সম্পর্কিত নোট লিখুন"
              maxLength={400}
              className="w-full p-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>
        </form>
      </ActionSheet>

      <CalendarActionSheet
        isOpen={showAddCalendar}
        onClose={() => setShowAddCalendar(false)}
        selectedDate={dueDate}
        selectedTime="12:00"
        includeTime={false}
        title="ফি পরিশোধের শেষ তারিখ"
        zIndexClass="z-[70]"
        onConfirm={(d) => {
          setDueDate(d);
          const totalMinor = toMinorUnits(totalAmountInput);
          const paidMinor = initialPaidInput.trim() ? toMinorUnits(initialPaidInput) : 0;
          if (!hasPickedInitialPayDate && totalMinor > 0 && paidMinor >= totalMinor) {
            setInitialPayDate(d);
          }
        }}
      />

      <CalendarActionSheet
        isOpen={showInitialPayCalendar}
        onClose={() => setShowInitialPayCalendar(false)}
        selectedDate={initialPayDate}
        selectedTime={initialPayTime}
        includeTime={true}
        title="প্রাথমিক পরিশোধের তারিখ ও সময়"
        zIndexClass="z-[70]"
        onConfirm={(d, t) => {
          setInitialPayDate(d);
          setInitialPayTime(t);
          setHasPickedInitialPayDate(true);
        }}
      />

      {/* Semester Selection Sliding Action Sheet (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={showSemesterSheet}
        onClose={() => setShowSemesterSheet(false)}
        title="সেমিস্টার নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে সেমিস্টার বেছে নিন"
        zIndexClass="z-[70]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {[
            '১ম সেমিস্টার',
            '২য় সেমিস্টার',
            '৩য় সেমিস্টার',
            '৪র্থ সেমিস্টার',
            '৫ম সেমিস্টার',
            '৬ষ্ঠ সেমিস্টার',
            '৭ম সেমিস্টার',
            '৮ম সেমিস্টার',
          ].map((s) => {
            const active = semester === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSemester(s);
                  setShowSemesterSheet(false);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-sm'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span>{s}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Partial Payment Sheet */}
      <ActionSheet
        isOpen={!!payTargetFee}
        onClose={() => setPayTargetFee(null)}
        title="কলেজ ফি পরিশোধ"
        subtitle={
          payTargetFee
            ? `${payTargetFee.feeName} · বাকি: ${formatBDT(payTargetFee.remainingDueMinor)}`
            : undefined
        }
        zIndexClass="z-[60]"
        footer={
          <button
            type="button"
            disabled={savingPay}
            onClick={() => setShowPayConfirm(true)}
            className="w-full min-h-[50px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
          >
            {savingPay ? 'পরিশোধ সংরক্ষণ হচ্ছে...' : 'পরিশোধ নিশ্চিত করুন'}
          </button>
        }
      >
        {payTargetFee && (
          <div className="space-y-4">
            <div className="champagne-sheen rounded-[20px] p-4">
              <label className="block text-xs font-bold text-[#64748B] mb-1">
                কত টাকা পরিশোধ করছেন? (সর্বোচ্চ {formatBDT(payTargetFee.remainingDueMinor)})
              </label>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-[#0284C7]">৳</span>
                <input
                  {...payAmountDial.inputProps}
                  type="text"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full bg-transparent text-3xl font-bold text-[#0F172A] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                কলেজ রসিদ সিরিয়াল নম্বর (ঐচ্ছিক)
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  {...paySerialDial.inputProps}
                  type="text"
                  maxLength={64}
                  value={payCollegeSerial}
                  onChange={(e) => setPayCollegeSerial(e.target.value)}
                  placeholder="কলেজ থেকে পাওয়া রসিদের সিরিয়াল নম্বর"
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <p className="text-[11px] text-[#64748B] mt-1">
                কাগজের রসিদের সিরিয়াল নম্বর দিলে পরে সহজেই মিলিয়ে খুঁজতে পারবেন
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">পেমেন্ট মাধ্যম</label>
              <div
                onPointerDownCapture={(e) => e.stopPropagation()}
                className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
              >
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`snap-start shrink-0 w-full min-h-[46px] px-3.5 rounded-[14px] border flex items-center justify-between gap-2 ${
                      payMethod === m
                        ? 'bg-[#E0F2FE]/85 border-[#38BDF8] shadow-xs'
                        : 'bg-white/85 border-[#E2E8F0]'
                    }`}
                  >
                    <PaymentMethodBadge method={m} size="sm" />
                    {payMethod === m && <Check className="w-4 h-4 text-[#0284C7] shrink-0" />}
                  </button>
                ))}
              </div>
            </div>

            {(payMethod === 'বিকাশ' || payMethod === 'নগদ' || payMethod === 'রকেট') && (
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  {payMethod} TRANSACTION ID (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={payExtTxId}
                  onChange={(e) => setPayExtTxId(e.target.value)}
                  placeholder="পেমেন্ট TRANSACTION ID লিখুন"
                  className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                পরিশোধের তারিখ ও সময়
              </label>
              <button
                type="button"
                onClick={() => setShowPayCalendar(true)}
                className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] flex items-center justify-between text-sm font-semibold text-[#0F172A]"
              >
                <span>
                  {formatBanglaDate(payDate)} · {formatBanglaTime(payTime)}
                </span>
                <Calendar className="w-4 h-4 text-[#0284C7]" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">নোট (ঐচ্ছিক)</label>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="নোট লিখুন"
                className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>
          </div>
        )}
      </ActionSheet>

      <CalendarActionSheet
        isOpen={showPayCalendar}
        onClose={() => setShowPayCalendar(false)}
        selectedDate={payDate}
        selectedTime={payTime}
        includeTime={true}
        zIndexClass="z-[70]"
        onConfirm={(d, t) => {
          setPayDate(d);
          setPayTime(t);
        }}
      />

      {/* Partial Payment Confirm Sheet */}
      <ActionSheet
        isOpen={showPayConfirm}
        onClose={() => setShowPayConfirm(false)}
        title="ফি পরিশোধ নিশ্চিত করুন"
        zIndexClass="z-[70]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setShowPayConfirm(false)}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
            >
              বাতিল
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmPartialPay()}
              className="min-h-[46px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
            >
              হ্যাঁ, পরিশোধ করুন
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#0F172A] leading-relaxed">
          <strong>{payTargetFee?.feeName}</strong> বাবদ{' '}
          <strong className="text-[#0284C7] tabular-nums">৳ {payAmountInput}</strong> পরিশোধ করা
          হবে। এটি একটি আলাদা ব্যয় লেনদেন এবং ডিজিটাল রসিদ হিসেবে সংরক্ষিত হবে।
        </p>
      </ActionSheet>

      {/* Fee Detail & Linked Partial Payments Sheet */}
      <ActionSheet
        isOpen={!!selectedFee}
        onClose={() => setSelectedFee(null)}
        title={selectedFee?.feeName ?? 'কলেজ ফি'}
        subtitle={selectedFee ? `${selectedFee.feeCategory} · ${selectedFee.semester}` : undefined}
        footer={
          selectedFee && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              {selectedFee.remainingDueMinor > 0 && (
                <button
                  type="button"
                  onClick={() => handleStartPartialPay(selectedFee)}
                  className="flex-1 min-w-[160px] min-h-[46px] px-3 rounded-[18px] sky-white-gradient text-white font-bold text-xs whitespace-nowrap"
                >
                  নতুন কিস্তি পরিশোধ করুন
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteTargetFee(selectedFee)}
                className="min-h-[46px] px-4 rounded-[18px] bg-[#FFF1F2] text-[#F43F5E] border border-[#FECDD3] font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>মুছুন</span>
              </button>
            </div>
          )
        }
      >
        {selectedFee && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 text-center">
              <div className="col-span-2 sm:col-span-1 min-w-0 card-3d-sky rounded-[18px] p-2.5 sm:p-3">
                <p className="text-[11px] text-[#075985] font-bold">মোট</p>
                <p className="text-sm font-extrabold text-[#0C4A6E] tabular-nums mt-0.5 break-words">{formatBDT(selectedFee.totalAmountMinor)}</p>
              </div>
              <div className="min-w-0 rounded-[18px] card-3d-income p-2.5 sm:p-3">
                <p className="text-[11px] text-[#065F46] font-bold">পরিশোধ</p>
                <p className="text-xs sm:text-sm font-extrabold text-[#064E3B] tabular-nums mt-0.5 break-words">
                  {formatBDT(selectedFee.paidAmountMinor)}
                </p>
              </div>
              <div className="min-w-0 rounded-[18px] card-3d-expense p-2.5 sm:p-3">
                <p className="text-[11px] text-[#9F1239] font-bold">বাকি</p>
                <p className="text-xs sm:text-sm font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                  {formatBDT(selectedFee.remainingDueMinor)}
                </p>
              </div>
            </div>

            {selectedFee.collegeReceiptSerial && (
              <div className="rounded-[18px] bg-[#F0F9FF] border border-[#BAE6FD] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0369A1] shrink-0">কলেজ রসিদ সিরিয়াল নম্বর</span>
                <span className="font-extrabold text-[#0284C7] tabular-nums break-all text-right min-w-0">
                  #{selectedFee.collegeReceiptSerial}
                </span>
              </div>
            )}

            {selectedFee.description && (
              <div className="glass-soft rounded-[18px] p-3.5 text-xs text-[#0F172A]">
                {selectedFee.description}
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <img
                  src="/assets/aistudio/transaction-history_58d27f80.png"
                  alt="ইতিহাস"
                  className="w-4 h-4 object-contain"
                />
                <span>
                  এই ফি-এর লেনদেন ও কিস্তির ইতিহাস ({toBanglaDigits(linkedTransactions.length)})
                </span>
              </h3>
              {linkedTransactions.length === 0 ? (
                <p className="text-xs text-[#64748B] py-3">এখনো কোনো কিস্তি পরিশোধ করা হয়নি।</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0]/75 glass-card rounded-[18px]">
                  {linkedTransactions.map((tx) => {
                    const foundReceipt = receipts.find((r) => r.receiptId === tx.receiptId);
                    return (
                      <div
                        key={tx.transactionId}
                        className="p-3.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PaymentMethodBadge method={tx.paymentMethod} size="sm" showLabel={false} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0F172A] tabular-nums">
                              {formatBDT(tx.amountMinor)}
                            </p>
                            <p className="text-[11px] text-[#64748B] truncate">
                              {formatBanglaDate(tx.transactionDate)} · {tx.receiptNumber}
                            </p>
                            {tx.collegeReceiptSerial && (
                              <p className="text-[11px] font-bold text-[#0284C7] tabular-nums truncate">
                                কলেজ সিরিয়াল: #{tx.collegeReceiptSerial}
                              </p>
                            )}
                          </div>
                        </div>
                        {foundReceipt && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(foundReceipt, tx)}
                            className="min-h-[40px] px-3 rounded-[14px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] text-xs font-bold flex items-center gap-1.5 shrink-0"
                          >
                            <img
                              src="/assets/aistudio/bill_f6b5d773.png"
                              alt="রসিদ"
                              className="w-4 h-4 object-contain shrink-0"
                            />
                            <span>রসিদ</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </ActionSheet>

      {/* Delete Fee Confirmation */}
      <ActionSheet
        isOpen={!!deleteTargetFee}
        onClose={() => {
          if (!deletingFee) setDeleteTargetFee(null);
        }}
        title="ফি মুছে ফেলতে চান?"
        zIndexClass="z-[70]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={deletingFee}
              onClick={() => setDeleteTargetFee(null)}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm disabled:opacity-60"
            >
              বাতিল
            </button>
            <button
              type="button"
              disabled={deletingFee}
              onClick={() => void handleDeleteFee()}
              className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm disabled:opacity-60"
            >
              {deletingFee ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছুন'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#64748B]">
          আপনি <strong>{deleteTargetFee?.feeName}</strong> এন্ট্রিটি মুছে ফেলছেন। পূর্বে পরিশোধিত মূল লেনদেন ও রসিদ ইতিহাসে সংরক্ষিত থাকবে।
        </p>
      </ActionSheet>
    </div>
  );
};
