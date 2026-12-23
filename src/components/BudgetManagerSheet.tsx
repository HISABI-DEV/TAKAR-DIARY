import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  copyPreviousMonthBudgets,
  deleteBudgetRecord,
  upsertMonthlyBudget,
} from '../services/firestoreService';
import type {
  BudgetRecord,
  BudgetScope,
  CategoryRecord,
  TransactionRecord,
} from '../types';
import {
  BANGLA_MONTHS,
  formatBDT,
  getDhakaNow,
  toBanglaDigits,
  toMinorUnits,
} from '../utils/formatters';
import { ActionSheet } from './ActionSheet';
import { useDialpadField } from './NumericDialpad';

interface BudgetManagerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const THRESHOLD_OPTIONS = [70, 80, 90];
const BUDGET_YEAR_OPTIONS = Array.from({ length: 8 }, (_, i) => 2024 + i);

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const name = BANGLA_MONTHS[(m - 1 + 12) % 12] ?? '';
  return `${name}, ${toBanglaDigits(y)}`;
}

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const prevM = m === 1 ? 12 : m - 1;
  const prevY = m === 1 ? y - 1 : y;
  return `${prevY}-${String(prevM).padStart(2, '0')}`;
}

export const BudgetManagerSheet: React.FC<BudgetManagerSheetProps> = ({
  isOpen,
  onClose,
  userId,
  budgets,
  transactions,
  categories,
  onNotify,
}) => {
  const dhakaNow = useMemo(() => getDhakaNow(), []);
  const [selectedMonth, setSelectedMonth] = useState(() => dhakaNow.date.slice(0, 7));

  // Sliding pickers & sub-sheets
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(dhakaNow.date.slice(0, 4)));
  const activeBudgetYearRef = useRef<HTMLButtonElement>(null);
  const activeBudgetMonthRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!monthPickerOpen) return;
    requestAnimationFrame(() => {
      activeBudgetYearRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
      activeBudgetMonthRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    });
  }, [monthPickerOpen]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetRecord | null>(null);
  const [scope, setScope] = useState<BudgetScope>('overall');
  const [categoryName, setCategoryName] = useState('খাবার');
  const [limitInput, setLimitInput] = useState('');
  const [thresholdPct, setThresholdPct] = useState(80);
  const [saving, setSaving] = useState(false);

  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [deletingBudget, setDeletingBudget] = useState<BudgetRecord | null>(null);
  const [deletingBudgetInFlight, setDeletingBudgetInFlight] = useState(false);
  const [copyingPrev, setCopyingPrev] = useState(false);

  const limitDial = useDialpadField({
    id: 'budget-limit-amount',
    label: 'সর্বোচ্চ বাজেট সীমা (৳)',
    value: limitInput,
    mode: 'decimal',
    onChange: setLimitInput,
  });

  const expenseCategoryNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of categories) {
      if (c.categoryType === 'expense' && c.status === 'active') {
        names.add(c.categoryName);
      }
    }
    if (names.size === 0) {
      ['খাবার', 'যাতায়াত', 'কলেজ ফি', 'শিক্ষা উপকরণ', 'অন্যান্য'].forEach((n) => names.add(n));
    }
    return Array.from(names);
  }, [categories]);

  const monthSpend = useMemo(() => {
    let total = 0;
    const byCategory = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status === 'voided' || tx.transactionType !== 'expense') continue;
      if (!tx.transactionDate.startsWith(selectedMonth)) continue;
      total += tx.amountMinor;
      byCategory.set(tx.categoryName, (byCategory.get(tx.categoryName) ?? 0) + tx.amountMinor);
    }
    return { total, byCategory };
  }, [transactions, selectedMonth]);

  const monthBudgets = useMemo(
    () =>
      budgets
        .filter((b) => b.monthKey === selectedMonth)
        .sort((a, b) => {
          if (a.scope !== b.scope) return a.scope === 'overall' ? -1 : 1;
          return a.categoryName.localeCompare(b.categoryName);
        }),
    [budgets, selectedMonth]
  );

  const prevMonthKey = useMemo(() => getPreviousMonthKey(selectedMonth), [selectedMonth]);
  const prevMonthBudgets = useMemo(
    () => budgets.filter((b) => b.monthKey === prevMonthKey),
    [budgets, prevMonthKey]
  );

  const overallBudget = useMemo(
    () => monthBudgets.find((b) => b.scope === 'overall') ?? null,
    [monthBudgets]
  );

  const categoryBudgets = useMemo(
    () => monthBudgets.filter((b) => b.scope === 'category'),
    [monthBudgets]
  );

  const openAddForm = (defaultScope: BudgetScope = 'overall') => {
    setEditingBudget(null);
    setScope(defaultScope);
    setCategoryName(expenseCategoryNames[0] ?? 'খাবার');
    setLimitInput('');
    setThresholdPct(80);
    setFormOpen(true);
  };

  const openEditForm = (budget: BudgetRecord) => {
    setEditingBudget(budget);
    setScope(budget.scope);
    setCategoryName(budget.categoryName);
    setLimitInput(String(budget.limitMinor / 100));
    setThresholdPct(budget.alertThresholdPct);
    setFormOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const minor = toMinorUnits(limitInput);
    if (minor <= 0) {
      onNotify('সঠিক বাজেট সীমা লিখুন।', 'error');
      return;
    }

    // If adding new overall/category budget that already exists for this month, update it seamlessly
    const duplicateExisting =
      editingBudget ??
      monthBudgets.find((b) =>
        scope === 'overall'
          ? b.scope === 'overall'
          : b.scope === 'category' && b.categoryName === categoryName
      ) ??
      null;

    setSaving(true);
    try {
      await upsertMonthlyBudget({
        userId,
        monthKey: selectedMonth,
        scope: duplicateExisting ? duplicateExisting.scope : scope,
        categoryName,
        limitMinor: minor,
        alertThresholdPct: thresholdPct,
        existingBudget: duplicateExisting,
      });
      setFormOpen(false);
      setEditingBudget(null);
      onNotify('মাসিক বাজেট সফলভাবে সংরক্ষিত হয়েছে!', 'success');
    } catch {
      onNotify('বাজেট সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrevious = async () => {
    setCopyingPrev(true);
    try {
      const copied = await copyPreviousMonthBudgets({
        userId,
        targetMonthKey: selectedMonth,
        sourceBudgets: prevMonthBudgets,
        existingTargetBudgets: monthBudgets,
      });
      if (copied === 0) {
        onNotify('আগের মাসের সব বাজেট আগেই এই মাসে যুক্ত রয়েছে।', 'error');
      } else {
        onNotify(`${toBanglaDigits(copied)}টি বাজেট এই মাসে কপি হয়েছে!`, 'success');
      }
    } catch {
      onNotify('বাজেট কপি করা যায়নি।', 'error');
    } finally {
      setCopyingPrev(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBudget || deletingBudgetInFlight) return;
    setDeletingBudgetInFlight(true);
    try {
      await deleteBudgetRecord(deletingBudget);
      setDeletingBudget(null);
      onNotify('বাজেট মুছে ফেলা হয়েছে।', 'success');
    } catch {
      onNotify('বাজেট মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeletingBudgetInFlight(false);
    }
  };

  const renderProgressStatus = (spentMinor: number, budget: BudgetRecord) => {
    const pct = budget.limitMinor > 0 ? Math.round((spentMinor / budget.limitMinor) * 100) : 0;
    const clampedBar = Math.min(100, pct);
    const isOver = pct >= 100;
    const isWarn = !isOver && pct >= budget.alertThresholdPct;

    const barColor = isOver ? '#F43F5E' : isWarn ? '#F59E0B' : '#10B981';
    const badgeText = isOver
      ? 'সীমা অতিক্রম'
      : isWarn
      ? 'সতর্ক সীমা'
      : 'নিরাপদ';

    const remainingMinor = budget.limitMinor - spentMinor;

    return { pct, clampedBar, isOver, isWarn, barColor, badgeText, remainingMinor };
  };

  return (
    <>
      <ActionSheet
        isOpen={isOpen}
        onClose={onClose}
        title="মাসিক বাজেট ও সতর্কতা"
        subtitle="প্রতি মাসের মোট এবং খাতভিত্তিক খরচের সীমা নির্ধারণ করুন"
        footer={
          <button
            type="button"
            onClick={() => openAddForm(overallBudget ? 'category' : 'overall')}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন বাজেট যুক্ত করুন</span>
          </button>
        }
      >
        {/* Month Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setPickerYear(Number(selectedMonth.split('-')[0]));
              setMonthPickerOpen(true);
            }}
            className="min-h-[44px] min-w-0 px-3.5 rounded-[18px] glass-card flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0F172A] hover:bg-white/90"
          >
            <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
            <span className="truncate">{formatMonthTitle(selectedMonth)}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
          </button>

          {prevMonthBudgets.length > 0 && (
            <button
              type="button"
              disabled={copyingPrev}
              onClick={() => void handleCopyPrevious()}
              className="min-h-[42px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#0284C7] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>{copyingPrev ? 'কপি হচ্ছে...' : 'আগের মাস কপি'}</span>
            </button>
          )}
        </div>

        {/* Overall Monthly Budget Card */}
        {overallBudget ? (
          (() => {
            const st = renderProgressStatus(monthSpend.total, overallBudget);
            return (
              <div className="glass-card rounded-[22px] p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-[#0F172A]">মোট মাসিক বাজেট</h3>
                      <span
                        className="px-2 py-0.5 rounded-[8px] text-[10px] font-bold shrink-0"
                        style={{
                          backgroundColor: st.isOver ? '#FFE4E6' : st.isWarn ? '#FEF3C7' : '#D1FAE5',
                          color: st.isOver ? '#BE123C' : st.isWarn ? '#B45309' : '#065F46',
                        }}
                      >
                        {st.badgeText}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                      সতর্ক সংকেত: {toBanglaDigits(overallBudget.alertThresholdPct)}%
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(overallBudget)}
                      aria-label="বাজেট সম্পাদনা"
                      className="min-h-[38px] min-w-[38px] rounded-[12px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] flex items-center justify-center"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingBudget(overallBudget)}
                      aria-label="বাজেট মুছুন"
                      className="min-h-[38px] min-w-[38px] rounded-[12px] bg-[#FFF1F2] text-[#F43F5E] flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="col-span-2 sm:col-span-1 min-w-0 card-3d-sky rounded-[16px] p-3">
                    <p className="text-[11px] text-[#075985] font-bold truncate">মোট সীমা</p>
                    <p className="text-sm font-extrabold text-[#0C4A6E] tabular-nums mt-0.5 break-words">
                      {formatBDT(overallBudget.limitMinor)}
                    </p>
                  </div>
                  <div className="min-w-0 card-3d-expense rounded-[16px] p-3">
                    <p className="text-[11px] text-[#9F1239] font-bold truncate">মোট খরচ</p>
                    <p className="text-xs sm:text-sm font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                      {formatBDT(monthSpend.total)}
                    </p>
                  </div>
                  <div
                    className={`min-w-0 rounded-[16px] p-3 ${
                      st.remainingMinor >= 0 ? 'card-3d-income' : 'card-3d-expense'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-bold truncate ${
                        st.remainingMinor >= 0 ? 'text-[#065F46]' : 'text-[#9F1239]'
                      }`}
                    >
                      {st.remainingMinor >= 0 ? 'অবশিষ্ট' : 'অতিরিক্ত'}
                    </p>
                    <p
                      className={`text-xs sm:text-sm font-extrabold tabular-nums mt-0.5 break-words ${
                        st.remainingMinor >= 0 ? 'text-[#064E3B]' : 'text-[#881337]'
                      }`}
                    >
                      {formatBDT(Math.abs(st.remainingMinor))}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${st.clampedBar}%`, backgroundColor: st.barColor }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-1 text-[11px] font-bold tabular-nums">
                    <span className="text-[#64748B]">ব্যবহৃত: {toBanglaDigits(st.pct)}%</span>
                    <span style={{ color: st.barColor }}>
                      {st.isOver ? 'বাজেট অতিক্রম করেছে!' : st.isWarn ? 'সতর্ক সীমার কাছাকাছি' : 'নিয়ন্ত্রণে আছে'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="champagne-sheen rounded-[22px] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A]">মোট মাসিক বাজেট সেট করা হয়নি</p>
              <p className="text-xs text-[#64748B] mt-0.5">
                এই মাসে এখন পর্যন্ত খরচ হয়েছে {formatBDT(monthSpend.total)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddForm('overall')}
              className="min-h-[42px] px-3.5 rounded-[14px] sky-white-gradient text-white text-xs font-bold shrink-0 whitespace-nowrap"
            >
              সেট করুন
            </button>
          </div>
        )}

        {/* Category Budgets List */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#64748B]">
              খাতভিত্তিক বাজেট ({toBanglaDigits(categoryBudgets.length)}টি)
            </h3>
            <button
              type="button"
              onClick={() => openAddForm('category')}
              className="min-h-[36px] text-xs font-bold text-[#0284C7] hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              খাত যোগ করুন
            </button>
          </div>

          {categoryBudgets.length === 0 ? (
            <div className="glass-soft rounded-[20px] p-5 text-center text-xs text-[#64748B]">
              খাবার, যাতায়াত বা কলেজ খরচের জন্য আলাদা বাজেট যুক্ত করুন।
            </div>
          ) : (
            <div className="space-y-3">
              {categoryBudgets.map((b) => {
                const spent = monthSpend.byCategory.get(b.categoryName) ?? 0;
                const st = renderProgressStatus(spent, b);
                return (
                  <div key={b.budgetId} className="glass-card rounded-[20px] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#0F172A] truncate">
                            {b.categoryName}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-[8px] text-[10px] font-bold flex items-center gap-1 shrink-0"
                            style={{
                              backgroundColor: st.isOver
                                ? '#FFE4E6'
                                : st.isWarn
                                ? '#FEF3C7'
                                : '#D1FAE5',
                              color: st.isOver ? '#BE123C' : st.isWarn ? '#B45309' : '#065F46',
                            }}
                          >
                            {st.isOver || st.isWarn ? (
                              <AlertTriangle className="w-2.5 h-2.5" />
                            ) : (
                              <CheckCircle2 className="w-2.5 h-2.5" />
                            )}
                            {toBanglaDigits(st.pct)}%
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                          খরচ {formatBDT(spent)} / সীমা {formatBDT(b.limitMinor)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(b)}
                          aria-label="সম্পাদনা"
                          className="min-h-[34px] min-w-[34px] rounded-[12px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] flex items-center justify-center"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingBudget(b)}
                          aria-label="মুছুন"
                          className="min-h-[34px] min-w-[34px] rounded-[12px] bg-[#FFF1F2] text-[#F43F5E] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${st.clampedBar}%`, backgroundColor: st.barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ActionSheet>

      {/* Nested Sliding Sheet: Month & Year Selector (Vertical Scrollable Lists) */}
      <ActionSheet
        isOpen={monthPickerOpen}
        onClose={() => setMonthPickerOpen(false)}
        title="মাস ও সাল নির্বাচন"
        subtitle="উপর-নিচে স্ক্রল করে সাল এবং মাস বেছে নিন"
        zIndexClass="z-[60]"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#64748B]">সাল নির্বাচন</p>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-2 max-h-[168px] overflow-y-auto snap-y p-2 rounded-[20px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              {BUDGET_YEAR_OPTIONS.map((yr) => (
                <button
                  key={yr}
                  ref={pickerYear === yr ? activeBudgetYearRef : undefined}
                  type="button"
                  onClick={() => setPickerYear(yr)}
                  className={`snap-center shrink-0 w-full min-h-[44px] px-4 rounded-[16px] border text-sm font-bold tabular-nums flex items-center justify-between transition-all ${
                    pickerYear === yr
                      ? 'sky-white-gradient text-white border-transparent shadow-sm'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                  }`}
                >
                  <span>{toBanglaDigits(yr)}</span>
                  {pickerYear === yr && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#64748B]">মাস নির্বাচন</p>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-2 max-h-[240px] overflow-y-auto snap-y p-2 rounded-[20px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              {BANGLA_MONTHS.map((mName, idx) => {
                const candidate = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                const active = selectedMonth === candidate;
                return (
                  <button
                    key={mName}
                    ref={active ? activeBudgetMonthRef : undefined}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(candidate);
                      setMonthPickerOpen(false);
                    }}
                    className={`snap-center shrink-0 w-full min-h-[46px] px-4 rounded-[16px] border text-sm font-bold flex items-center justify-between gap-2 transition-all ${
                      active
                        ? 'sky-white-gradient text-white border-transparent shadow-sm'
                        : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded-[8px] text-[11px] font-extrabold tabular-nums flex items-center justify-center ${
                          active ? 'bg-white/25 text-white' : 'bg-[#F0F9FF] text-[#0284C7]'
                        }`}
                      >
                        {toBanglaDigits(String(idx + 1).padStart(2, '0'))}
                      </span>
                      <span>{mName}</span>
                    </span>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ActionSheet>

      {/* Nested Sliding Sheet: Add / Edit Budget */}
      <ActionSheet
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingBudget(null);
        }}
        title={editingBudget ? 'বাজেট সম্পাদনা করুন' : 'নতুন বাজেট নির্ধারণ'}
        subtitle={formatMonthTitle(selectedMonth)}
        zIndexClass="z-[60]"
        footer={
          <button
            type="submit"
            form="budget-upsert-form"
            disabled={saving}
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm disabled:opacity-60"
          >
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'বাজেট সংরক্ষণ করুন'}
          </button>
        }
      >
        <form id="budget-upsert-form" onSubmit={(e) => void handleSaveBudget(e)} className="space-y-4">
          {!editingBudget && (
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">বাজেটের ধরন</label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-[18px] bg-white/70 border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setScope('overall')}
                  className={`min-h-[42px] rounded-[14px] text-xs font-bold transition-all ${
                    scope === 'overall' ? 'sky-white-gradient text-white shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  মোট মাসিক বাজেট
                </button>
                <button
                  type="button"
                  onClick={() => setScope('category')}
                  className={`min-h-[42px] rounded-[14px] text-xs font-bold transition-all ${
                    scope === 'category' ? 'sky-white-gradient text-white shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  খাতভিত্তিক বাজেট
                </button>
              </div>
            </div>
          )}

          {scope === 'category' && !editingBudget && (
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">খরচের খাত</label>
              <button
                type="button"
                onClick={() => setCategoryPickerOpen(true)}
                className="w-full min-h-[48px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] flex items-center justify-between text-sm font-bold text-[#0F172A]"
              >
                <span>{categoryName}</span>
                <ChevronDown className="w-4 h-4 text-[#0284C7]" />
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              সর্বোচ্চ বাজেট সীমা (৳)
            </label>
            <input
              type="text"
              required
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder="যেমন: 5000"
              {...limitDial.inputProps}
              className="w-full min-h-[50px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-lg font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              কত শতাংশ খরচ হলে সতর্ক সংকেত দেখাবে?
            </label>
            <div
              onPointerDownCapture={(e) => e.stopPropagation()}
              className="flex flex-col gap-1.5 max-h-[170px] overflow-y-auto snap-y p-2 rounded-[18px] bg-white/60 border border-[#E2E8F0] touch-pan-y"
            >
              {THRESHOLD_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setThresholdPct(pct)}
                  className={`snap-start shrink-0 w-full min-h-[44px] px-4 rounded-[14px] border text-xs font-bold tabular-nums flex items-center justify-between transition-all ${
                    thresholdPct === pct
                      ? 'sky-white-gradient text-white border-transparent shadow-sm'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A]'
                  }`}
                >
                  <span>{toBanglaDigits(pct)}% সতর্ক সীমা</span>
                  {thresholdPct === pct && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </form>
      </ActionSheet>

      {/* Nested Sliding Sheet: Expense Category Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={categoryPickerOpen}
        onClose={() => setCategoryPickerOpen(false)}
        title="খরচের খাত বেছে নিন"
        subtitle="উপর-নিচে স্ক্রল করে খরচের খাত ট্যাপ করুন"
        zIndexClass="z-[70]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {expenseCategoryNames.map((name) => {
            const active = categoryName === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setCategoryName(name);
                  setCategoryPickerOpen(false);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-sm'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="truncate">{name}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Nested Sliding Sheet: Delete Budget Confirmation */}
      <ActionSheet
        isOpen={!!deletingBudget}
        onClose={() => {
          if (!deletingBudgetInFlight) setDeletingBudget(null);
        }}
        title="বাজেট মুছে ফেলবেন?"
        zIndexClass="z-[70]"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={deletingBudgetInFlight}
              onClick={() => setDeletingBudget(null)}
              className="min-h-[46px] rounded-[18px] bg-white/85 border border-[#E2E8F0] text-[#64748B] font-bold text-sm disabled:opacity-60"
            >
              বাতিল
            </button>
            <button
              type="button"
              disabled={deletingBudgetInFlight}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[46px] rounded-[18px] bg-[#F43F5E] text-white font-bold text-sm disabled:opacity-60"
            >
              {deletingBudgetInFlight ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছুন'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-[#64748B]">
          আপনি কি নিশ্চিত যে <strong>{deletingBudget?.categoryName}</strong>-এর{' '}
          {deletingBudget ? formatMonthTitle(deletingBudget.monthKey) : ''} মাসের বাজেট মুছে ফেলতে চান?
        </p>
      </ActionSheet>
    </>
  );
};
