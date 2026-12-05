import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Edit3,
  Filter,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  type CategoryRecord,
  type CollegeFeeRecord,
  type PaymentMethod,
  type ReceiptRecord,
  type TransactionRecord,
} from '../types';
import { deleteTransactionWithReceipt } from '../services/firestoreService';
import {
  BANGLA_MONTHS,
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  formatFirestoreTimestampDhaka,
  toBanglaDigits,
} from '../utils/formatters';
import { ActionSheet } from './ActionSheet';
import { CalendarActionSheet } from './CalendarActionSheet';
import { PaymentMethodBadge } from './PaymentMethodBadge';

interface TransactionsViewProps {
  transactions: TransactionRecord[];
  receipts: ReceiptRecord[];
  categories: CategoryRecord[];
  collegeFees: CollegeFeeRecord[];
  onEditTransaction: (tx: TransactionRecord) => void;
  onOpenReceipt: (receipt: ReceiptRecord, tx?: TransactionRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type TypeFilter = 'all' | 'income' | 'expense' | 'college';

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  receipts,
  categories,
  collegeFees,
  onEditTransaction,
  onOpenReceipt,
  onNotify,
}) => {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | 'all'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all'); // YYYY-MM or 'all'
  const [selectedDate, setSelectedDate] = useState<string>(''); // YYYY-MM-DD or ''

  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [detailTx, setDetailTx] = useState<TransactionRecord | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<TransactionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => set.add(t.transactionDate.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const uniqueCategoryNames = useMemo(() => {
    const set = new Set<string>();
    categories.forEach((c) => set.add(c.categoryName));
    transactions.forEach((t) => set.add(t.categoryName));
    return Array.from(set);
  }, [categories, transactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter === 'income' && tx.transactionType !== 'income') return false;
      if (typeFilter === 'expense' && tx.transactionType !== 'expense') return false;
      if (typeFilter === 'college' && !tx.collegeFeeId && tx.categoryName !== 'কলেজ ফি') return false;
      if (selectedMethod !== 'all' && tx.paymentMethod !== selectedMethod) return false;
      if (selectedCategory !== 'all' && tx.categoryName !== selectedCategory) return false;
      if (selectedMonth !== 'all' && !tx.transactionDate.startsWith(selectedMonth)) return false;
      if (selectedDate && tx.transactionDate !== selectedDate) return false;

      if (q) {
        const hay = [
          tx.description,
          tx.categoryName,
          tx.note,
          tx.receiptNumber,
          tx.collegeReceiptSerial ?? '',
          tx.transactionId,
          tx.externalPaymentTxId,
          tx.paymentMethod,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    typeFilter,
    selectedMethod,
    selectedCategory,
    selectedMonth,
    selectedDate,
    searchQuery,
  ]);

  const activeFilterCount =
    (selectedMethod !== 'all' ? 1 : 0) +
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedMonth !== 'all' ? 1 : 0) +
    (selectedDate ? 1 : 0);

  const handleResetFilters = () => {
    setSelectedMethod('all');
    setSelectedCategory('all');
    setSelectedMonth('all');
    setSelectedDate('');
    setTypeFilter('all');
    setSearchQuery('');
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTx) return;
    setDeleting(true);
    try {
      const linkedFee = confirmDeleteTx.collegeFeeId
        ? collegeFees.find((f) => f.feeId === confirmDeleteTx.collegeFeeId)
        : undefined;
      await deleteTransactionWithReceipt(confirmDeleteTx, linkedFee);
      setConfirmDeleteTx(null);
      setDetailTx(null);
      onNotify('লেনদেন মুছে ফেলা হয়েছে এবং ব্যালেন্স পুনর্গণনা করা হয়েছে।', 'success');
    } catch {
      onNotify('লেনদেন মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const openLinkedReceipt = (tx: TransactionRecord) => {
    const found = receipts.find((r) => r.receiptId === tx.receiptId);
    const fallbackReceipt: ReceiptRecord = found ?? {
      receiptId: tx.receiptId,
      transactionId: tx.transactionId,
      userId: tx.userId,
      receiptNumber: tx.receiptNumber,
      receiptType: tx.transactionType,
      amountMinor: tx.amountMinor,
      categoryName: tx.categoryName,
      paymentMethod: tx.paymentMethod,
      transactionDate: tx.transactionDate,
      transactionTime: tx.transactionTime,
      description: tx.description,
      externalPaymentTxId: tx.externalPaymentTxId,
      receiptFileUrl: tx.attachmentUrl,
      collegeReceiptSerial: tx.collegeReceiptSerial ?? '',
      generatedAt: tx.createdAt,
    };
    onOpenReceipt(fallbackReceipt, tx);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-2 flex items-center justify-center shadow-xs shrink-0">
            <img
              src="/assets/aistudio/transaction-history_58d27f80.png"
              alt="লেনদেনের ইতিহাস"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">লেনদেনের ইতিহাস</h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              মোট {toBanglaDigits(filtered.length)}টি লেনদেন প্রদর্শিত হচ্ছে
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowFilterSheet(true)}
          className="min-h-[44px] px-4 rounded-[18px] glass-card text-[#0284C7] text-xs font-bold flex items-center gap-2 hover:bg-white/85 transition-colors"
        >
          <Filter className="w-4 h-4" />
          <span>ফিল্টার</span>
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full sky-white-gradient text-white text-[10px] tabular-nums">
              {toBanglaDigits(activeFilterCount)}
            </span>
          )}
        </button>
      </div>

      {/* Type Segmented Controls */}
      <div className="grid grid-cols-4 gap-1 sm:gap-1.5 p-1.5 rounded-[18px] bg-white/60 border border-white/85 backdrop-blur-xl">
        {(
          [
            { id: 'all', label: 'সব' },
            { id: 'income', label: 'আয়' },
            { id: 'expense', label: 'ব্যয়' },
            { id: 'college', label: 'কলেজ ফি' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`min-h-[40px] min-w-0 px-1 rounded-[14px] text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap truncate ${
              typeFilter === tab.id
                ? 'sky-white-gradient text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#0284C7] absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="বিবরণ, ক্যাটাগরি, রসিদ নম্বর বা সিরিয়াল নম্বর খুঁজুন..."
          className="w-full min-h-[48px] pl-11 pr-10 rounded-[18px] glass-card text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
        />
        {(searchQuery || activeFilterCount > 0) && (
          <button
            type="button"
            onClick={handleResetFilters}
            aria-label="ফিল্টার মুছুন"
            className="min-h-[40px] min-w-[40px] absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#0284C7]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Transactions List */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-[24px] p-10 text-center space-y-2">
          <p className="text-base font-bold text-[#0F172A]">কোনো লেনদেন পাওয়া যায়নি</p>
          <p className="text-xs text-[#64748B]">
            অন্য কোনো ক্যাটাগরি বা তারিখ নির্বাচন করে আবার দেখুন।
          </p>
        </div>
      ) : (
        <div className="glass-card rounded-[24px] divide-y divide-[#E2E8F0]/75 overflow-hidden">
          {filtered.map((tx) => {
            const isInc = tx.transactionType === 'income';
            return (
              <button
                key={tx.transactionId}
                type="button"
                onClick={() => setDetailTx(tx)}
                className="w-full px-4 sm:px-5 py-4 hover:bg-white/65 transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PaymentMethodBadge method={tx.paymentMethod} size="md" showLabel={false} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0F172A] truncate">
                      {tx.description || tx.categoryName}
                    </p>
                    <p className="text-xs text-[#64748B] truncate mt-0.5">
                      {tx.categoryName} · {tx.paymentMethod} · {formatBanglaDate(tx.transactionDate)} ·{' '}
                      {formatBanglaTime(tx.transactionTime)}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`text-sm sm:text-base font-bold tabular-nums ${
                      isInc ? 'text-[#10B981]' : 'text-[#F43F5E]'
                    }`}
                  >
                    {isInc ? '+' : '-'} {formatBDT(tx.amountMinor)}
                  </p>
                  <p className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                    {tx.receiptNumber}
                  </p>
                  {tx.collegeReceiptSerial && (
                    <p className="text-[10px] font-bold text-[#0284C7] tabular-nums">
                      সিরিয়াল: #{tx.collegeReceiptSerial}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter Sliding Action Sheet */}
      <ActionSheet
        isOpen={showFilterSheet}
        onClose={() => setShowFilterSheet(false)}
        title="লেনদেন ফিল্টার করুন"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                handleResetFilters();
                setShowFilterSheet(false);
              }}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
            >
              সব রিসেট করুন
            </button>
            <button
              type="button"
              onClick={() => setShowFilterSheet(false)}
              className="min-h-[46px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
            >
              প্রয়োগ করুন
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Specific Date */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              নির্দিষ্ট তারিখ
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowDatePicker(true)}
                className="flex-1 min-h-[46px] px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] flex items-center gap-2"
              >
                <Calendar className="w-4 h-4 text-[#0284C7]" />
                <span>
                  {selectedDate ? formatBanglaDate(selectedDate) : 'তারিখ নির্বাচন করুন'}
                </span>
              </button>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="min-h-[46px] px-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] text-xs font-bold"
                >
                  মুছুন
                </button>
              )}
            </div>
          </div>

          {/* Month/Year (Vertical Scrollable List) */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">মাস ও বছর</label>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-1.5 max-h-[185px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              <button
                type="button"
                onClick={() => setSelectedMonth('all')}
                className={`snap-start shrink-0 w-full min-h-[40px] px-3.5 rounded-[14px] text-xs font-bold border text-left flex items-center justify-between ${
                  selectedMonth === 'all'
                    ? 'sky-white-gradient text-white border-transparent'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                }`}
              >
                <span>সব মাস</span>
              </button>
              {availableMonths.map((ym) => {
                const [y, m] = ym.split('-').map(Number);
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => setSelectedMonth(ym)}
                    className={`snap-start shrink-0 w-full min-h-[40px] px-3.5 rounded-[14px] text-xs font-bold border text-left flex items-center justify-between ${
                      selectedMonth === ym
                        ? 'sky-white-gradient text-white border-transparent'
                        : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                    }`}
                  >
                    <span>
                      {BANGLA_MONTHS[m - 1]} {toBanglaDigits(y)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method (Vertical Scrollable List) */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">পেমেন্ট মাধ্যম</label>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              <button
                type="button"
                onClick={() => setSelectedMethod('all')}
                className={`snap-start shrink-0 w-full min-h-[42px] px-3.5 rounded-[14px] text-xs font-bold border flex items-center justify-between gap-2 ${
                  selectedMethod === 'all'
                    ? 'sky-white-gradient text-white border-transparent'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                }`}
              >
                <span>সব মাধ্যম</span>
                {selectedMethod === 'all' && <Check className="w-4 h-4 shrink-0" />}
              </button>
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMethod(m)}
                  className={`snap-start shrink-0 w-full min-h-[44px] px-3.5 rounded-[14px] text-xs font-bold border flex items-center justify-between gap-2 ${
                    selectedMethod === m
                      ? 'bg-[#E0F2FE]/85 border-[#38BDF8] text-[#0284C7]'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                  }`}
                >
                  <PaymentMethodBadge method={m} size="sm" />
                  {selectedMethod === m && <Check className="w-4 h-4 shrink-0 text-[#0284C7]" />}
                </button>
              ))}
            </div>
          </div>

          {/* Category (Vertical Scrollable List) */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">ক্যাটাগরি</label>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`snap-start shrink-0 w-full min-h-[42px] px-3.5 rounded-[14px] text-xs font-bold border flex items-center justify-between gap-2 ${
                  selectedCategory === 'all'
                    ? 'sky-white-gradient text-white border-transparent'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                }`}
              >
                <span>সব ক্যাটাগরি</span>
                {selectedCategory === 'all' && <Check className="w-4 h-4 shrink-0" />}
              </button>
              {uniqueCategoryNames.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`snap-start shrink-0 w-full min-h-[42px] px-3.5 rounded-[14px] text-xs font-bold border flex items-center justify-between gap-2 ${
                    selectedCategory === cat
                      ? 'sky-white-gradient text-white border-transparent'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                  }`}
                >
                  <span className="truncate">{cat}</span>
                  {selectedCategory === cat && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ActionSheet>

      {/* Date Picker for Filter */}
      <CalendarActionSheet
        isOpen={showDatePicker}
        onClose={() => setShowDatePicker(false)}
        selectedDate={selectedDate}
        selectedTime="12:00"
        includeTime={false}
        title="ফিল্টারের তারিখ নির্বাচন করুন"
        onConfirm={(d) => setSelectedDate(d)}
      />

      {/* Transaction Detail Action Sheet */}
      <ActionSheet
        isOpen={!!detailTx}
        onClose={() => setDetailTx(null)}
        title="লেনদেনের বিস্তারিত"
        subtitle={detailTx ? `RECEIPT: ${detailTx.receiptNumber}` : undefined}
        footer={
          detailTx && (
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => openLinkedReceipt(detailTx)}
                className="min-w-0 min-h-[46px] px-2 sm:px-3 rounded-[18px] sky-white-gradient text-white font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap"
              >
                <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-md bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/bill_f6b5d773.png"
                    alt="রসিদ"
                    className="w-full h-full object-contain"
                  />
                </span>
                <span className="truncate">রসিদ দেখুন</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = detailTx;
                  setDetailTx(null);
                  onEditTransaction(target);
                }}
                className="min-w-0 min-h-[46px] px-2 sm:px-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">সম্পাদনা</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmDeleteTx(detailTx)}
                className="min-w-0 min-h-[46px] px-2 sm:px-3 rounded-[18px] bg-[#FFF1F2] text-[#F43F5E] border border-[#FECDD3] font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">মুছুন</span>
              </button>
            </div>
          )
        }
      >
        {detailTx && (
          <div className="space-y-4">
            <div
              className={`rounded-[20px] p-4 text-center space-y-1 ${
                detailTx.transactionType === 'income' ? 'card-3d-income' : 'card-3d-expense'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  detailTx.transactionType === 'income' ? 'text-[#065F46]' : 'text-[#9F1239]'
                }`}
              >
                {detailTx.transactionType === 'income' ? 'মোট আয়' : 'মোট ব্যয়'}
              </p>
              <p
                className={`text-3xl font-extrabold tabular-nums ${
                  detailTx.transactionType === 'income' ? 'text-[#064E3B]' : 'text-[#881337]'
                }`}
              >
                {formatBDT(detailTx.amountMinor)}
              </p>
              <p className="text-sm font-bold text-[#0F172A]">{detailTx.categoryName}</p>
            </div>

            <div className="glass-card rounded-[20px] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">TRANSACTION ID</span>
                <span className="font-semibold tabular-nums text-[#0F172A] text-right break-all min-w-0">
                  {detailTx.transactionId}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">RECEIPT NUMBER</span>
                <span className="font-bold tabular-nums text-[#0284C7] text-right break-all min-w-0">
                  {detailTx.receiptNumber}
                </span>
              </div>
              {detailTx.collegeReceiptSerial && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">কলেজ রসিদ সিরিয়াল</span>
                  <span className="font-extrabold tabular-nums text-[#0369A1] text-right break-all min-w-0">
                    #{detailTx.collegeReceiptSerial}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center gap-3">
                <span className="text-[#64748B] shrink-0">পেমেন্ট মাধ্যম</span>
                <PaymentMethodBadge method={detailTx.paymentMethod} size="sm" />
              </div>
              {detailTx.externalPaymentTxId && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">EXTERNAL TX ID</span>
                  <span className="font-bold tabular-nums text-[#0F172A] text-right break-all min-w-0">
                    {detailTx.externalPaymentTxId}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">লেনদেনের সময়</span>
                <span className="font-semibold text-[#0F172A] text-right min-w-0">
                  {formatBanglaDate(detailTx.transactionDate)} ·{' '}
                  {formatBanglaTime(detailTx.transactionTime)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">CREATED AT (ASIA/DHAKA)</span>
                <span className="font-medium text-[#0F172A] text-right min-w-0">
                  {formatFirestoreTimestampDhaka(detailTx.createdAt)}
                </span>
              </div>
              {detailTx.description && (
                <div className="pt-2 border-t border-[#E2E8F0]/75">
                  <p className="text-[#64748B]">বিবরণ</p>
                  <p className="font-semibold text-[#0F172A] mt-0.5">{detailTx.description}</p>
                </div>
              )}
              {detailTx.note && (
                <div className="pt-2 border-t border-[#E2E8F0]/75">
                  <p className="text-[#64748B]">নোট</p>
                  <p className="font-medium text-[#0F172A] mt-0.5">{detailTx.note}</p>
                </div>
              )}
              {detailTx.attachmentUrl && (
                <div className="pt-2 border-t border-[#E2E8F0]/75">
                  <p className="text-[#64748B] mb-1.5">সংযুক্ত ছবি / রসিদ</p>
                  <img
                    src={detailTx.attachmentUrl}
                    alt="সংযুক্ত রসিদ"
                    className="w-full max-h-56 object-cover rounded-[14px] border border-[#E2E8F0]"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </ActionSheet>

      {/* Delete Confirmation Action Sheet */}
      <ActionSheet
        isOpen={!!confirmDeleteTx}
        onClose={() => setConfirmDeleteTx(null)}
        title="লেনদেন মুছে ফেলতে চান?"
        subtitle="মুছে ফেললে সংশ্লিষ্ট রসিদটিও মুছে যাবে এবং ব্যালেন্স পুনর্গণনা হবে"
        zIndexClass="z-[70]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setConfirmDeleteTx(null)}
              className="min-h-[46px] rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#64748B] font-bold text-sm"
            >
              বাতিল করুন
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm disabled:opacity-60"
            >
              {deleting ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছে ফেলুন'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#64748B] leading-relaxed">
          আপনি <strong>{confirmDeleteTx?.categoryName}</strong> (
          <span className="tabular-nums font-bold text-[#0F172A]">
            {confirmDeleteTx ? formatBDT(confirmDeleteTx.amountMinor) : ''}
          </span>
          ) লেনদেনটি স্থায়ীভাবে মুছে ফেলতে যাচ্ছেন। এই পরিবর্তনের একটি রেকর্ড অডিট হিস্ট্রিতে সংরক্ষিত থাকবে।
        </p>
      </ActionSheet>
    </div>
  );
};
