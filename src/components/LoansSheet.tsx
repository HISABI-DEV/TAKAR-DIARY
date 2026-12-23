import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  HandCoins,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import {
  createLoanRecord,
  deleteLoanRecord,
  settleLoanPartial,
} from '../services/firestoreService';
import {
  PAYMENT_METHODS,
  type LoanRecord,
  type LoanType,
  type PaymentMethod,
} from '../types';
import {
  formatBanglaDate,
  formatBDT,
  getDhakaNow,
  toBanglaDigits,
  toMinorUnits,
} from '../utils/formatters';
import { ActionSheet } from './ActionSheet';
import { CalendarActionSheet } from './CalendarActionSheet';
import { useDialpadField } from './NumericDialpad';
import { PaymentMethodBadge } from './PaymentMethodBadge';

interface LoansSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  loans: LoanRecord[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onReceiptCreated?: (receiptId: string) => void;
}

type LoanFilter = 'all' | 'lent' | 'borrowed' | 'settled';

export const LoansSheet: React.FC<LoansSheetProps> = ({
  isOpen,
  onClose,
  userId,
  loans,
  onNotify,
  onReceiptCreated,
}) => {
  const dhakaNow = useMemo(() => getDhakaNow(), []);
  const [filter, setFilter] = useState<LoanFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Loan Sheet State
  const [addOpen, setAddOpen] = useState(false);
  const [loanType, setLoanType] = useState<LoanType>('lent');
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [loanDate, setLoanDate] = useState(() => dhakaNow.date);
  const [loanTime, setLoanTime] = useState(() => dhakaNow.time);
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [recordInLedger, setRecordInLedger] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('নগদ টাকা');
  const [savingAdd, setSavingAdd] = useState(false);

  // Calendar / Payment Pickers
  const [calendarTarget, setCalendarTarget] = useState<
    null | 'loanDate' | 'dueDate' | 'settleDate'
  >(null);
  const [methodPickerTarget, setMethodPickerTarget] = useState<null | 'add' | 'settle'>(null);

  // Detail & Settlement State
  const [selectedLoan, setSelectedLoan] = useState<LoanRecord | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmountInput, setSettleAmountInput] = useState('');
  const [settleDate, setSettleDate] = useState(() => dhakaNow.date);
  const [settleTime, setSettleTime] = useState(() => dhakaNow.time);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('নগদ টাকা');
  const [settleRecordInLedger, setSettleRecordInLedger] = useState(true);
  const [settleNote, setSettleNote] = useState('');
  const [savingSettle, setSavingSettle] = useState(false);

  const [deletingLoan, setDeletingLoan] = useState<LoanRecord | null>(null);
  const [deletingLoanInFlight, setDeletingLoanInFlight] = useState(false);

  const phoneDial = useDialpadField({
    id: 'loan-person-phone',
    label: 'ফোন নম্বর',
    value: personPhone,
    mode: 'digits',
    maxLength: 20,
    fallbackInputMode: 'tel',
    onChange: setPersonPhone,
  });

  const loanAmountDial = useDialpadField({
    id: 'loan-total-amount',
    label: 'টাকার পরিমাণ (৳)',
    value: amountInput,
    mode: 'decimal',
    onChange: setAmountInput,
  });

  const settleAmountDial = useDialpadField({
    id: 'loan-settle-amount',
    label: 'পরিশোধ/আদায় (৳)',
    value: settleAmountInput,
    mode: 'decimal',
    onChange: setSettleAmountInput,
  });

  const summary = useMemo(() => {
    let receivableMinor = 0; // পাওনা (lent remaining)
    let payableMinor = 0; // দেনা (borrowed remaining)
    let openLentCount = 0;
    let openBorrowedCount = 0;

    for (const l of loans) {
      if (l.remainingAmountMinor <= 0) continue;
      if (l.loanType === 'lent') {
        receivableMinor += l.remainingAmountMinor;
        openLentCount += 1;
      } else {
        payableMinor += l.remainingAmountMinor;
        openBorrowedCount += 1;
      }
    }
    return { receivableMinor, payableMinor, openLentCount, openBorrowedCount };
  }, [loans]);

  const filteredLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loans.filter((l) => {
      if (filter === 'lent' && (l.loanType !== 'lent' || l.status === 'settled')) return false;
      if (filter === 'borrowed' && (l.loanType !== 'borrowed' || l.status === 'settled'))
        return false;
      if (filter === 'settled' && l.status !== 'settled') return false;
      if (q) {
        return `${l.personName} ${l.personPhone} ${l.note}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [loans, filter, searchQuery]);

  const openAddSheet = () => {
    const now = getDhakaNow();
    setLoanType('lent');
    setPersonName('');
    setPersonPhone('');
    setAmountInput('');
    setLoanDate(now.date);
    setLoanTime(now.time);
    setDueDate('');
    setNote('');
    setRecordInLedger(true);
    setPaymentMethod('নগদ টাকা');
    setAddOpen(true);
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const minor = toMinorUnits(amountInput);
    if (!personName.trim() || minor <= 0) {
      onNotify('ব্যক্তির নাম এবং সঠিক টাকার পরিমাণ লিখুন।', 'error');
      return;
    }

    setSavingAdd(true);
    try {
      const res = await createLoanRecord({
        userId,
        loanType,
        personName: personName.trim(),
        personPhone: personPhone.trim(),
        totalAmountMinor: minor,
        loanDate,
        loanTime,
        dueDate,
        note: note.trim(),
        recordInLedger,
        paymentMethod,
      });
      setAddOpen(false);
      onNotify(
        loanType === 'lent'
          ? 'ধার দেওয়ার হিসাব সংরক্ষিত হয়েছে!'
          : 'ধার নেওয়ার হিসাব সংরক্ষিত হয়েছে!',
        'success'
      );
      if (res.receiptId && onReceiptCreated) {
        onReceiptCreated(res.receiptId);
      }
    } catch {
      onNotify('হিসাব সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSavingAdd(false);
    }
  };

  const openSettleSheet = (loan: LoanRecord) => {
    const now = getDhakaNow();
    setSettleAmountInput(String(loan.remainingAmountMinor / 100));
    setSettleDate(now.date);
    setSettleTime(now.time);
    setSettleMethod('নগদ টাকা');
    setSettleRecordInLedger(true);
    setSettleNote('');
    setSettleOpen(true);
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    const minor = toMinorUnits(settleAmountInput);
    if (minor <= 0 || minor > selectedLoan.remainingAmountMinor) {
      onNotify('বাকি টাকার সমান বা কম সঠিক পরিমাণ দিন।', 'error');
      return;
    }

    setSavingSettle(true);
    try {
      const res = await settleLoanPartial({
        loan: selectedLoan,
        settleAmountMinor: minor,
        transactionDate: settleDate,
        transactionTime: settleTime,
        paymentMethod: settleMethod,
        recordInLedger: settleRecordInLedger,
        note: settleNote.trim(),
      });
      setSettleOpen(false);
      setSelectedLoan(null);
      onNotify(
        selectedLoan.loanType === 'borrowed'
          ? 'ধার পরিশোধ সফলভাবে সংরক্ষিত হয়েছে!'
          : 'পাওনা টাকা আদায় সংরক্ষিত হয়েছে!',
        'success'
      );
      if (res.receiptId && onReceiptCreated) {
        onReceiptCreated(res.receiptId);
      }
    } catch {
      onNotify('পরিশোধ আপডেট করা যায়নি।', 'error');
    } finally {
      setSavingSettle(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingLoan || deletingLoanInFlight) return;
    setDeletingLoanInFlight(true);
    try {
      await deleteLoanRecord(deletingLoan);
      setDeletingLoan(null);
      setSelectedLoan(null);
      onNotify('ধার ও পাওনার হিসাব মুছে ফেলা হয়েছে।', 'success');
    } catch {
      onNotify('হিসাব মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeletingLoanInFlight(false);
    }
  };

  return (
    <>
      <ActionSheet
        isOpen={isOpen}
        onClose={onClose}
        title="ধার ও পাওনার খাতা"
        subtitle="বন্ধু বা পরিচিতজনের সাথে ধার দেওয়া-নেওয়ার নির্ভুল হিসাব"
        footer={
          <button
            type="button"
            onClick={openAddSheet}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন ধার বা পাওনা লিখুন</span>
          </button>
        }
      >
        {/* Top 3D Summary Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 card-3d-income rounded-[20px] p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] text-[#065F46] font-bold truncate">মোট পাওনা</span>
              <ArrowDownLeft className="w-4 h-4 text-[#059669] shrink-0" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-[#064E3B] tabular-nums mt-1 break-words">
              {formatBDT(summary.receivableMinor)}
            </p>
            <p className="text-[10px] text-[#065F46]/80 mt-0.5 tabular-nums">
              বাকি আছে {toBanglaDigits(summary.openLentCount)} জনের কাছে
            </p>
          </div>

          <div className="min-w-0 card-3d-expense rounded-[20px] p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] text-[#9F1239] font-bold truncate">মোট দেনা</span>
              <ArrowUpRight className="w-4 h-4 text-[#E11D48] shrink-0" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-[#881337] tabular-nums mt-1 break-words">
              {formatBDT(summary.payableMinor)}
            </p>
            <p className="text-[10px] text-[#9F1239]/80 mt-0.5 tabular-nums">
              পরিশোধ বাকি {toBanglaDigits(summary.openBorrowedCount)} জনের
            </p>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="নাম বা ফোন নম্বর দিয়ে খুঁজুন..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-[16px] bg-white/70 border border-[#E2E8F0]">
            {(
              [
                { id: 'all', label: 'সব' },
                { id: 'lent', label: 'পাওনা' },
                { id: 'borrowed', label: 'দেনা' },
                { id: 'settled', label: 'শোধিত' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[40px] rounded-[12px] text-xs font-bold transition-all whitespace-nowrap ${
                  filter === tab.id
                    ? 'sky-white-gradient text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Loans List */}
        {filteredLoans.length === 0 ? (
          <div className="glass-soft rounded-[22px] p-7 text-center space-y-2">
            <HandCoins className="w-8 h-8 text-[#0284C7] mx-auto opacity-80" />
            <p className="text-sm font-bold text-[#0F172A]">কোনো ধার বা পাওনার তথ্য নেই</p>
            <p className="text-xs text-[#64748B]">
              কাউকে ধার দিলে বা কারো কাছ থেকে ধার নিলে নিচের বাটন থেকে লিখে রাখুন।
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredLoans.map((loan) => {
              const isLent = loan.loanType === 'lent';
              const isSettled = loan.status === 'settled';
              const pct =
                loan.totalAmountMinor > 0
                  ? Math.round((loan.settledAmountMinor / loan.totalAmountMinor) * 100)
                  : 0;
              const isOverdue = !isSettled && loan.dueDate && loan.dueDate < dhakaNow.date;

              return (
                <button
                  key={loan.loanId}
                  type="button"
                  onClick={() => setSelectedLoan(loan)}
                  className="w-full glass-card rounded-[20px] p-4 text-left space-y-2.5 hover:bg-white/85 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 font-bold text-sm ${
                          isLent
                            ? 'bg-[#D1FAE5] text-[#065F46]'
                            : 'bg-[#FFE4E6] text-[#9F1239]'
                        }`}
                      >
                        {loan.personName.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-bold text-[#0F172A] truncate">
                            {loan.personName}
                          </p>
                          <span
                            className="px-2 py-0.5 rounded-[8px] text-[10px] font-bold shrink-0"
                            style={{
                              backgroundColor: isSettled
                                ? '#E2E8F0'
                                : isLent
                                ? '#D1FAE5'
                                : '#FFE4E6',
                              color: isSettled
                                ? '#475569'
                                : isLent
                                ? '#065F46'
                                : '#9F1239',
                            }}
                          >
                            {isSettled ? 'সম্পূর্ণ শোধিত' : isLent ? 'পাওনা' : 'দেনা'}
                          </span>
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-[8px] text-[10px] font-bold bg-[#FEF3C7] text-[#B45309] shrink-0">
                              মেয়াদ উত্তীর্ণ
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                          তারিখ: {formatBanglaDate(loan.loanDate)}
                          {loan.dueDate ? ` · পরিশোধের তারিখ: ${formatBanglaDate(loan.dueDate)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-extrabold tabular-nums ${
                          isSettled
                            ? 'text-[#64748B]'
                            : isLent
                            ? 'text-[#059669]'
                            : 'text-[#E11D48]'
                        }`}
                      >
                        {formatBDT(isSettled ? loan.totalAmountMinor : loan.remainingAmountMinor)}
                      </p>
                      {!isSettled && loan.settledAmountMinor > 0 && (
                        <p className="text-[10px] text-[#64748B] tabular-nums">
                          মোট {formatBDT(loan.totalAmountMinor)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isLent ? '#10B981' : '#0284C7',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </ActionSheet>

      {/* Add Loan Sliding Sheet */}
      <ActionSheet
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        title="নতুন ধার বা পাওনা"
        subtitle="ধার দেওয়া বা নেওয়ার সম্পূর্ণ তথ্য লিখুন"
        zIndexClass="z-[60]"
        footer={
          <button
            type="submit"
            form="add-loan-form"
            disabled={savingAdd}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm disabled:opacity-60"
          >
            {savingAdd ? 'সংরক্ষণ হচ্ছে...' : 'হিসাব সংরক্ষণ করুন'}
          </button>
        }
      >
        <form id="add-loan-form" onSubmit={(e) => void handleSaveLoan(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-[18px] bg-white/70 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setLoanType('lent')}
              className={`min-h-[44px] rounded-[14px] text-xs font-bold transition-all ${
                loanType === 'lent'
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-[#64748B]'
              }`}
            >
              ধার দিয়েছি
            </button>
            <button
              type="button"
              onClick={() => setLoanType('borrowed')}
              className={`min-h-[44px] rounded-[14px] text-xs font-bold transition-all ${
                loanType === 'borrowed'
                  ? 'bg-[#F43F5E] text-white shadow-sm'
                  : 'text-[#64748B]'
              }`}
            >
              ধার নিয়েছি
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">ব্যক্তির নাম</label>
              <div className="relative">
                <User className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="বন্ধু বা ব্যক্তির নাম"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-[16px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                ফোন নম্বর (ঐচ্ছিক)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  maxLength={20}
                  value={personPhone}
                  onChange={(e) => setPersonPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  {...phoneDial.inputProps}
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-[16px] bg-white/85 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">টাকার পরিমাণ (৳)</label>
            <input
              type="text"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="পরিমাণ লিখুন"
              {...loanAmountDial.inputProps}
              className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-xl font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">লেনদেনের তারিখ</label>
              <button
                type="button"
                onClick={() => setCalendarTarget('loanDate')}
                className="w-full min-h-[46px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] flex items-center justify-between gap-1.5 text-xs font-bold text-[#0F172A]"
              >
                <span className="truncate">{formatBanglaDate(loanDate)}</span>
                <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                পরিশোধের সম্ভাব্য তারিখ
              </label>
              <button
                type="button"
                onClick={() => setCalendarTarget('dueDate')}
                className="w-full min-h-[46px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] flex items-center justify-between gap-1.5 text-xs font-bold text-[#0F172A]"
              >
                <span className="truncate">
                  {dueDate ? formatBanglaDate(dueDate) : 'ঐচ্ছিক তারিখ'}
                </span>
                <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="কারণ বা সংক্ষিপ্ত নোট লিখুন"
              className="w-full min-h-[46px] px-4 rounded-[16px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          {/* Toggle Balance Sync */}
          <div className="glass-soft rounded-[18px] p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#0F172A]">মূল ব্যালেন্সে হিসাব যুক্ত করুন</p>
                <p className="text-[11px] text-[#64748B]">
                  {loanType === 'lent'
                    ? 'ধার দিলে ব্যালেন্স থেকে ব্যয় হিসেবে কমবে ও রসিদ তৈরি হবে'
                    : 'ধার নিলে ব্যালেন্সে আয় হিসেবে যোগ হবে ও রসিদ তৈরি হবে'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={recordInLedger}
                onChange={(e) => setRecordInLedger(e.target.checked)}
                className="w-5 h-5 accent-[#0284C7] shrink-0"
              />
            </label>

            {recordInLedger && (
              <button
                type="button"
                onClick={() => setMethodPickerTarget('add')}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/90 border border-[#E2E8F0] flex items-center justify-between text-xs font-bold text-[#0F172A]"
              >
                <span className="flex items-center gap-2">
                  <span>মাধ্যম:</span>
                  <PaymentMethodBadge method={paymentMethod} size="sm" />
                </span>
                <ChevronDown className="w-4 h-4 text-[#0284C7]" />
              </button>
            )}
          </div>
        </form>
      </ActionSheet>

      {/* Loan Detail Sheet */}
      <ActionSheet
        isOpen={!!selectedLoan}
        onClose={() => setSelectedLoan(null)}
        title={selectedLoan?.personName ?? 'ধারের বিবরণ'}
        subtitle={
          selectedLoan
            ? selectedLoan.loanType === 'lent'
              ? 'ধার দিয়েছি — পাওনার হিসাব'
              : 'ধার নিয়েছি — দেনার হিসাব'
            : ''
        }
        zIndexClass="z-[60]"
        footer={
          selectedLoan && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingLoan(selectedLoan)}
                className="min-h-[46px] px-4 rounded-[18px] bg-[#FFF1F2] text-[#F43F5E] font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>মুছুন</span>
              </button>

              {selectedLoan.remainingAmountMinor > 0 && (
                <button
                  type="button"
                  onClick={() => openSettleSheet(selectedLoan)}
                  className="flex-1 min-w-[160px] min-h-[46px] px-3 rounded-[18px] sky-white-gradient text-white font-bold text-sm whitespace-nowrap"
                >
                  {selectedLoan.loanType === 'lent' ? 'পাওনা আদায় করুন' : 'ধার পরিশোধ করুন'}
                </button>
              )}
            </div>
          )
        }
      >
        {selectedLoan && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="col-span-2 sm:col-span-1 min-w-0 card-3d-sky rounded-[16px] p-3">
                <p className="text-[11px] text-[#075985] font-bold truncate">মোট টাকা</p>
                <p className="text-sm font-extrabold text-[#0C4A6E] tabular-nums mt-0.5 break-words">
                  {formatBDT(selectedLoan.totalAmountMinor)}
                </p>
              </div>
              <div className="min-w-0 card-3d-income rounded-[16px] p-3">
                <p className="text-[11px] text-[#065F46] font-bold truncate">
                  {selectedLoan.loanType === 'lent' ? 'আদায় হয়েছে' : 'পরিশোধিত'}
                </p>
                <p className="text-xs sm:text-sm font-extrabold text-[#064E3B] tabular-nums mt-0.5 break-words">
                  {formatBDT(selectedLoan.settledAmountMinor)}
                </p>
              </div>
              <div className="min-w-0 card-3d-expense rounded-[16px] p-3">
                <p className="text-[11px] text-[#9F1239] font-bold truncate">বাকি</p>
                <p className="text-xs sm:text-sm font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                  {formatBDT(selectedLoan.remainingAmountMinor)}
                </p>
              </div>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">ধরন</span>
                <span className="font-bold text-[#0F172A] text-right min-w-0 break-words">
                  {selectedLoan.loanType === 'lent' ? 'ধার দিয়েছি (পাওনা)' : 'ধার নিয়েছি (দেনা)'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">তারিখ</span>
                <span className="font-bold text-[#0F172A] text-right min-w-0">
                  {formatBanglaDate(selectedLoan.loanDate)}
                </span>
              </div>
              {selectedLoan.dueDate && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">পরিশোধের তারিখ</span>
                  <span className="font-bold text-[#0284C7] text-right min-w-0">
                    {formatBanglaDate(selectedLoan.dueDate)}
                  </span>
                </div>
              )}
              {selectedLoan.personPhone && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">ফোন নম্বর</span>
                  <span className="font-bold tabular-nums text-[#0F172A] text-right min-w-0 break-all">
                    {selectedLoan.personPhone}
                  </span>
                </div>
              )}
              {selectedLoan.note && (
                <div className="pt-2 border-t border-[#E2E8F0]">
                  <p className="text-[#64748B] mb-0.5">নোট</p>
                  <p className="text-[#0F172A] font-medium leading-relaxed break-words">{selectedLoan.note}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </ActionSheet>

      {/* Settlement Sliding ActionSheet */}
      <ActionSheet
        isOpen={settleOpen}
        onClose={() => setSettleOpen(false)}
        title={
          selectedLoan?.loanType === 'lent' ? 'পাওনা টাকা আদায়' : 'ধারের টাকা পরিশোধ'
        }
        subtitle={selectedLoan ? `${selectedLoan.personName} · বাকি ${formatBDT(selectedLoan.remainingAmountMinor)}` : ''}
        zIndexClass="z-[70]"
        footer={
          <button
            type="submit"
            form="settle-loan-form"
            disabled={savingSettle}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm disabled:opacity-60"
          >
            {savingSettle ? 'সংরক্ষণ হচ্ছে...' : 'নিশ্চিত করুন'}
          </button>
        }
      >
        {selectedLoan && (
          <form id="settle-loan-form" onSubmit={(e) => void handleConfirmSettle(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-dialpad-keep="true"
                onClick={() => setSettleAmountInput(String(selectedLoan.remainingAmountMinor / 100))}
                className="min-h-[44px] px-3 rounded-[14px] bg-white/85 border border-[#E2E8F0] text-xs font-bold text-[#0284C7] tabular-nums"
              >
                সম্পূর্ণ ({formatBDT(selectedLoan.remainingAmountMinor)})
              </button>
              <button
                type="button"
                data-dialpad-keep="true"
                onClick={() =>
                  setSettleAmountInput(
                    String(Math.max(1, Math.round(selectedLoan.remainingAmountMinor / 200)))
                  )
                }
                className="min-h-[44px] px-3 rounded-[14px] bg-white/85 border border-[#E2E8F0] text-xs font-bold text-[#0F172A]"
              >
                অর্ধেক পরিমাণ
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                টাকার পরিমাণ (৳)
              </label>
              <input
                type="text"
                required
                value={settleAmountInput}
                onChange={(e) => setSettleAmountInput(e.target.value)}
                {...settleAmountDial.inputProps}
                className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-xl font-bold tabular-nums text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>

            <button
              type="button"
              onClick={() => setCalendarTarget('settleDate')}
              className="w-full min-h-[46px] px-4 rounded-[16px] bg-white/85 border border-[#E2E8F0] flex items-center justify-between text-xs font-bold text-[#0F172A]"
            >
              <span>তারিখ: {formatBanglaDate(settleDate)}</span>
              <Calendar className="w-4 h-4 text-[#0284C7]" />
            </button>

            <div className="glass-soft rounded-[18px] p-3.5 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">মূল ব্যালেন্সে হিসাব যুক্ত করুন</p>
                  <p className="text-[11px] text-[#64748B]">
                    স্বয়ংক্রিয়ভাবে আয় বা ব্যয়ের লেনদেন ও ডিজিটাল রসিদ তৈরি হবে
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settleRecordInLedger}
                  onChange={(e) => setSettleRecordInLedger(e.target.checked)}
                  className="w-5 h-5 accent-[#0284C7] shrink-0"
                />
              </label>

              {settleRecordInLedger && (
                <button
                  type="button"
                  onClick={() => setMethodPickerTarget('settle')}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-white/90 border border-[#E2E8F0] flex items-center justify-between text-xs font-bold text-[#0F172A]"
                >
                  <span className="flex items-center gap-2">
                    <span>মাধ্যম:</span>
                    <PaymentMethodBadge method={settleMethod} size="sm" />
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#0284C7]" />
                </button>
              )}
            </div>

            <input
              type="text"
              maxLength={400}
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              placeholder="পরিশোধের নোট (ঐচ্ছিক)"
              className="w-full min-h-[46px] px-4 rounded-[16px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </form>
        )}
      </ActionSheet>

      {/* Payment Method Sliding Sheet (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={!!methodPickerTarget}
        onClose={() => setMethodPickerTarget(null)}
        title="পেমেন্ট মাধ্যম নির্বাচন"
        subtitle="উপর-নিচে স্ক্রল করে মাধ্যম ট্যাপ করুন"
        zIndexClass="z-[80]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {PAYMENT_METHODS.map((m) => {
            const current = methodPickerTarget === 'add' ? paymentMethod : settleMethod;
            const active = current === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  if (methodPickerTarget === 'add') setPaymentMethod(m);
                  else setSettleMethod(m);
                  setMethodPickerTarget(null);
                }}
                className={`snap-center shrink-0 w-full min-h-[52px] px-4 rounded-[18px] border flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'bg-[#E0F2FE] border-[#0284C7] shadow-xs'
                    : 'bg-white/85 border-[#E2E8F0] hover:border-[#38BDF8]/70'
                }`}
              >
                <PaymentMethodBadge method={m} size="md" />
                {active && <Check className="w-4 h-4 text-[#0284C7] shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Delete Loan Confirmation Sheet */}
      <ActionSheet
        isOpen={!!deletingLoan}
        onClose={() => {
          if (!deletingLoanInFlight) setDeletingLoan(null);
        }}
        title="হিসাব মুছে ফেলবেন?"
        zIndexClass="z-[80]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={deletingLoanInFlight}
              onClick={() => setDeletingLoan(null)}
              className="min-h-[46px] rounded-[18px] bg-white/85 border border-[#E2E8F0] text-[#64748B] font-bold text-sm disabled:opacity-60"
            >
              বাতিল
            </button>
            <button
              type="button"
              disabled={deletingLoanInFlight}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm disabled:opacity-60"
            >
              {deletingLoanInFlight ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছুন'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#64748B]">
          আপনি কি নিশ্চিত যে <strong>{deletingLoan?.personName}</strong>-এর ধার ও পাওনার হিসাবটি মুছে ফেলতে চান? (আগে থেকে মূল ব্যালেন্সে তৈরি লেনদেন অক্ষুণ্ণ থাকবে)
        </p>
      </ActionSheet>

      {/* Calendar Picker Sheet */}
      <CalendarActionSheet
        isOpen={!!calendarTarget}
        onClose={() => setCalendarTarget(null)}
        selectedDate={
          calendarTarget === 'loanDate'
            ? loanDate
            : calendarTarget === 'dueDate'
            ? dueDate || dhakaNow.date
            : settleDate
        }
        selectedTime={calendarTarget === 'settleDate' ? settleTime : loanTime}
        includeTime={calendarTarget !== 'dueDate'}
        title={
          calendarTarget === 'dueDate'
            ? 'পরিশোধের সম্ভাব্য তারিখ'
            : 'তারিখ ও সময় নির্বাচন করুন'
        }
        zIndexClass="z-[80]"
        onConfirm={(d, t) => {
          if (calendarTarget === 'loanDate') {
            setLoanDate(d);
            setLoanTime(t);
          } else if (calendarTarget === 'dueDate') {
            setDueDate(d);
          } else if (calendarTarget === 'settleDate') {
            setSettleDate(d);
            setSettleTime(t);
          }
        }}
      />
    </>
  );
};
