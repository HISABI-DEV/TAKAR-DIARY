import React, { useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  ChevronRight,
  HandCoins,
  Settings,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppTab,
  BudgetRecord,
  CollegeFeeRecord,
  LoanRecord,
  PendingOfflineTransaction,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../types';
import {
  BANGLA_MONTHS,
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  getDhakaNow,
  toBanglaDigits,
} from '../utils/formatters';
import { PaymentMethodBadge } from './PaymentMethodBadge';
import type { TransactionEntryMode } from './TransactionFormSheet';

interface DashboardViewProps {
  profile: UserProfile | null;
  transactions: TransactionRecord[];
  collegeFees: CollegeFeeRecord[];
  budgets: BudgetRecord[];
  loans: LoanRecord[];
  offlineQueue: PendingOfflineTransaction[];
  loading: boolean;
  onQuickAdd: (type: TransactionType, mode?: TransactionEntryMode) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenProfile?: () => void;
  onOpenBudgetSheet: () => void;
  onOpenBudgetAlertSheet: () => void;
  onOpenLoansSheet: () => void;
  onSelectTransaction: (tx: TransactionRecord) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  transactions,
  collegeFees,
  budgets,
  loans,
  offlineQueue,
  loading,
  onQuickAdd,
  onNavigate,
  onOpenNotifications,
  onOpenSettings,
  onOpenProfile,
  onOpenBudgetSheet,
  onOpenBudgetAlertSheet,
  onOpenLoansSheet,
  onSelectTransaction,
}) => {
  const dhakaNow = useMemo(() => getDhakaNow(), []);
  const currentMonthPrefix = dhakaNow.date.slice(0, 7); // YYYY-MM

  const prevMonthPrefix = useMemo(() => {
    const [y, m] = currentMonthPrefix.split('-').map(Number);
    const prevM = m === 1 ? 12 : m - 1;
    const prevY = m === 1 ? y - 1 : y;
    return `${prevY}-${String(prevM).padStart(2, '0')}`;
  }, [currentMonthPrefix]);

  const totals = useMemo(() => {
    const opening = profile?.openingBalanceMinor ?? 0;
    let totalIncome = 0;
    let totalExpense = 0;
    let monthIncome = 0;
    let monthExpense = 0;
    let prevIncome = 0;
    let prevExpense = 0;

    for (const tx of transactions) {
      if (tx.status === 'voided') continue;
      if (tx.transactionType === 'income') {
        totalIncome += tx.amountMinor;
        if (tx.transactionDate.startsWith(currentMonthPrefix)) monthIncome += tx.amountMinor;
        if (tx.transactionDate.startsWith(prevMonthPrefix)) prevIncome += tx.amountMinor;
      } else {
        totalExpense += tx.amountMinor;
        if (tx.transactionDate.startsWith(currentMonthPrefix)) monthExpense += tx.amountMinor;
        if (tx.transactionDate.startsWith(prevMonthPrefix)) prevExpense += tx.amountMinor;
      }
    }

    const currentBalance = opening + totalIncome - totalExpense;
    const monthNet = monthIncome - monthExpense;
    const prevNet = prevIncome - prevExpense;

    return {
      opening,
      totalIncome,
      totalExpense,
      currentBalance,
      monthIncome,
      monthExpense,
      monthNet,
      prevIncome,
      prevExpense,
      prevNet,
    };
  }, [profile, transactions, currentMonthPrefix, prevMonthPrefix]);

  const collegeSummary = useMemo(() => {
    let totalFee = 0;
    let paidFee = 0;
    let dueFee = 0;
    let nextDueDate: string | null = null;

    for (const f of collegeFees) {
      totalFee += f.totalAmountMinor;
      paidFee += f.paidAmountMinor;
      dueFee += f.remainingDueMinor;
      if (f.remainingDueMinor > 0) {
        if (!nextDueDate || f.dueDate < nextDueDate) {
          nextDueDate = f.dueDate;
        }
      }
    }

    return { totalFee, paidFee, dueFee, nextDueDate };
  }, [collegeFees]);

  const chartData = useMemo(() => {
    const [curY, curM] = currentMonthPrefix.split('-').map(Number);
    const items: Array<{ name: string; আয়: number; ব্যয়: number }> = [];
    for (let offset = 3; offset >= 0; offset--) {
      const date = new Date(curY, curM - 1 - offset, 1);
      const prefix = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      let inc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (tx.status === 'voided') continue;
        if (tx.transactionDate.startsWith(prefix)) {
          if (tx.transactionType === 'income') inc += tx.amountMinor / 100;
          else exp += tx.amountMinor / 100;
        }
      }
      items.push({
        name: BANGLA_MONTHS[date.getMonth()].slice(0, 6),
        আয়: Math.round(inc),
        ব্যয়: Math.round(exp),
      });
    }
    return items;
  }, [transactions, currentMonthPrefix]);

  const budgetSummary = useMemo(() => {
    const monthBudgets = budgets.filter((b) => b.monthKey === currentMonthPrefix);
    const overall = monthBudgets.find((b) => b.scope === 'overall') ?? null;

    const catSpend = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status === 'voided' || tx.transactionType !== 'expense') continue;
      if (!tx.transactionDate.startsWith(currentMonthPrefix)) continue;
      catSpend.set(tx.categoryName, (catSpend.get(tx.categoryName) ?? 0) + tx.amountMinor);
    }

    let alertCount = 0;
    let exceededCount = 0;
    for (const b of monthBudgets) {
      const spent =
        b.scope === 'overall' ? totals.monthExpense : (catSpend.get(b.categoryName) ?? 0);
      const pct = b.limitMinor > 0 ? Math.round((spent / b.limitMinor) * 100) : 0;
      if (pct >= b.alertThresholdPct) alertCount += 1;
      if (pct >= 100) exceededCount += 1;
    }

    const overallPct =
      overall && overall.limitMinor > 0
        ? Math.round((totals.monthExpense / overall.limitMinor) * 100)
        : 0;

    return {
      hasBudgets: monthBudgets.length > 0,
      overall,
      overallPct,
      alertCount,
      exceededCount,
    };
  }, [budgets, transactions, currentMonthPrefix, totals.monthExpense]);

  const loanSummary = useMemo(() => {
    let receivableMinor = 0;
    let payableMinor = 0;
    let dueCount = 0;

    for (const l of loans) {
      if (l.remainingAmountMinor <= 0) continue;
      if (l.loanType === 'lent') receivableMinor += l.remainingAmountMinor;
      else payableMinor += l.remainingAmountMinor;
      if (l.dueDate && l.dueDate <= dhakaNow.date) dueCount += 1;
    }

    return { receivableMinor, payableMinor, dueCount };
  }, [loans, dhakaNow.date]);

  const upcomingDueCount = useMemo(
    () =>
      collegeFees.filter((f) => f.remainingDueMinor > 0).length +
      offlineQueue.length +
      budgetSummary.alertCount +
      loanSummary.dueCount,
    [collegeFees, offlineQueue.length, budgetSummary.alertCount, loanSummary.dueCount]
  );

  const recentTransactions = useMemo(() => transactions.slice(0, 6), [transactions]);

  const initials = useMemo(() => {
    const name = profile?.fullName?.trim() || 'শ';
    return name.slice(0, 2);
  }, [profile]);

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-16 rounded-[24px] bg-white/65 border border-white/80" />
        <div className="h-44 rounded-[24px] bg-white/65 border border-white/80" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-14 rounded-[18px] bg-white/65 border border-white/80" />
          <div className="h-14 rounded-[18px] bg-white/65 border border-white/80" />
        </div>
        <div className="h-56 rounded-[24px] bg-white/65 border border-white/80" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* A. Welcome Header */}
      <header className="flex items-center justify-between gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-3 min-w-0 text-left rounded-[18px] hover:opacity-90 active:scale-[0.99] transition-all"
        >
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-[18px] sky-white-gradient text-white font-bold text-base flex items-center justify-center shadow-sm shrink-0 overflow-hidden">
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.fullName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[#64748B] truncate">
              স্বাগতম · {profile?.institutionName || 'ডিপ্লোমা ইঞ্জিনিয়ারিং'}
            </p>
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] truncate">
              {profile?.fullName || 'শিক্ষার্থী'}
            </h1>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="নোটিফিকেশন"
            className="relative min-h-[44px] min-w-[44px] rounded-[18px] glass-card flex items-center justify-center text-[#0284C7] hover:bg-white/85 transition-colors"
          >
            <Bell className="w-5 h-5" />
            {upcomingDueCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F43F5E] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {toBanglaDigits(upcomingDueCount)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="সেটিংস"
            className="min-h-[44px] min-w-[44px] rounded-[18px] glass-card flex items-center justify-center text-[#0284C7] hover:bg-white/85 transition-colors"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Prominent Monthly Budget Exceeded / Warning Banner */}
      {budgetSummary.alertCount > 0 && (
        <button
          type="button"
          onClick={onOpenBudgetAlertSheet}
          className={`w-full rounded-[22px] p-4 flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.99] border ${
            budgetSummary.exceededCount > 0
              ? 'bg-[#FFF1F2]/95 border-[#FDA4AF] text-[#881337] shadow-sm'
              : 'bg-[#FFFBEB]/95 border-[#FCD34D] text-[#92400E] shadow-sm'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                budgetSummary.exceededCount > 0
                  ? 'bg-[#FFE4E6] text-[#E11D48]'
                  : 'bg-[#FEF3C7] text-[#D97706]'
              }`}
            >
              {budgetSummary.exceededCount > 0 ? (
                <AlertOctagon className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold truncate">
                {budgetSummary.exceededCount > 0
                  ? 'মাসিক বাজেটের সীমা অতিক্রম করেছে!'
                  : 'মাসিক বাজেট সতর্ক সীমায় পৌঁছেছে!'}
              </p>
              <p className="text-[11px] font-semibold opacity-90 truncate mt-0.5">
                {budgetSummary.exceededCount > 0
                  ? `${toBanglaDigits(budgetSummary.exceededCount)}টি বাজেট সীমা ছাড়িয়েছে — বিস্তারিত দেখতে ট্যাপ করুন`
                  : `${toBanglaDigits(budgetSummary.alertCount)}টি বাজেটে সতর্কতা — বিস্তারিত দেখতে ট্যাপ করুন`}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 shrink-0 opacity-80" />
        </button>
      )}

      {/* Top Desktop Grid: Total Balance Card + Monthly Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* B. Total Balance Glass Card (Frosted White iOS Glass) */}
        <section className="lg:col-span-5 glass-card rounded-[24px] p-6 text-[#0F172A] flex flex-col justify-between space-y-5 relative overflow-hidden">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#64748B] font-medium">মোট ব্যালেন্স</p>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums text-[#0F172A] mt-1.5">
                {formatBDT(totals.currentBalance)}
              </p>
              {totals.opening > 0 && (
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  প্রারম্ভিক ব্যালেন্স: {formatBDT(totals.opening)}
                </p>
              )}
            </div>
            <img
              src="/assets/logo.png"
              alt="টাকার ডায়েরি"
              className="w-12 h-9 object-contain bg-white/85 border border-white/90 rounded-[14px] p-1 shrink-0"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="min-w-0 rounded-[18px] card-3d-income p-3 sm:p-3.5 transition-transform duration-150 hover:-translate-y-0.5">
              <div className="flex items-center gap-1.5 text-xs text-[#065F46] font-bold">
                <img
                  src="/assets/aistudio/add-wallet_47cc2a34.png"
                  alt="মোট আয়"
                  className="w-4 h-4 object-contain shrink-0"
                />
                <span className="truncate">মোট আয়</span>
              </div>
              <p className="text-base sm:text-lg font-extrabold tabular-nums text-[#064E3B] mt-1 break-words">
                {formatBDT(totals.totalIncome)}
              </p>
            </div>

            <div className="min-w-0 rounded-[18px] card-3d-expense p-3 sm:p-3.5 transition-transform duration-150 hover:-translate-y-0.5">
              <div className="flex items-center gap-1.5 text-xs text-[#9F1239] font-bold">
                <img
                  src="/assets/aistudio/cash-withdrawal_1c61cffe.png"
                  alt="মোট ব্যয়"
                  className="w-4 h-4 object-contain shrink-0"
                />
                <span className="truncate">মোট ব্যয়</span>
              </div>
              <p className="text-base sm:text-lg font-extrabold tabular-nums text-[#881337] mt-1 break-words">
                {formatBDT(totals.totalExpense)}
              </p>
            </div>
          </div>

          {/* D. Quick Actions */}
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => onQuickAdd('income', 'manual')}
                className="min-w-0 min-h-[48px] px-2.5 sm:px-4 rounded-[18px] bg-gradient-to-b from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 border border-[#6EE7B7]/50 shadow-[0_10px_20px_-6px_rgba(5,150,105,0.45),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-3px_0_rgba(6,78,59,0.35)] active:translate-y-0.5 transition-all whitespace-nowrap"
              >
                <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/add-wallet_47cc2a34.png"
                    alt="আয় যোগ"
                    className="w-full h-full object-contain"
                  />
                </span>
                <span className="truncate">আয় যোগ করুন</span>
              </button>

              <button
                type="button"
                onClick={() => onQuickAdd('expense', 'manual')}
                className="min-w-0 min-h-[48px] px-2.5 sm:px-4 rounded-[18px] bg-gradient-to-b from-[#F43F5E] to-[#E11D48] hover:from-[#E11D48] hover:to-[#BE123C] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 border border-[#FDA4AF]/50 shadow-[0_10px_20px_-6px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-3px_0_rgba(136,19,55,0.35)] active:translate-y-0.5 transition-all whitespace-nowrap"
              >
                <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-white/95 p-0.5 flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/cash-withdrawal_1c61cffe.png"
                    alt="ব্যয় যোগ"
                    className="w-full h-full object-contain"
                  />
                </span>
                <span className="truncate">ব্যয় যোগ করুন</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onQuickAdd('expense', 'auto')}
              className="w-full min-h-[44px] px-3.5 rounded-[18px] bg-[#F0F9FF] hover:bg-white border border-[#BAE6FD] text-[#0369A1] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              <Sparkles className="w-4 h-4 text-[#0284C7] shrink-0" />
              <span className="truncate">অটোমেটিক সিস্টেম — লিখেই রসিদ তৈরি করুন</span>
            </button>
          </div>
        </section>

        {/* C. Monthly Overview + Chart */}
        <section className="lg:col-span-7 min-w-0 glass-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">চলতি মাসের হিসাব ও বিশ্লেষণ</h2>
              <p className="text-xs text-[#64748B]">
                {BANGLA_MONTHS[Number(currentMonthPrefix.split('-')[1]) - 1]},{' '}
                {toBanglaDigits(currentMonthPrefix.split('-')[0])}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#64748B]">নিট পরিবর্তন</p>
              <p
                className={`text-sm font-bold tabular-nums flex items-center justify-end gap-1 ${
                  totals.monthNet >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                }`}
              >
                {totals.monthNet >= 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <TrendingDown className="w-4 h-4" />
                )}
                {formatBDT(totals.monthNet)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="min-w-0 rounded-[18px] card-3d-income p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#065F46] font-bold truncate">এই মাসের আয়</p>
              <p className="text-sm sm:text-base font-extrabold text-[#064E3B] tabular-nums mt-0.5 break-words">
                {formatBDT(totals.monthIncome)}
              </p>
            </div>
            <div className="min-w-0 rounded-[18px] card-3d-expense p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#9F1239] font-bold truncate">এই মাসের ব্যয়</p>
              <p className="text-sm sm:text-base font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                {formatBDT(totals.monthExpense)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 min-w-0 rounded-[18px] card-3d-neutral p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#334155] font-bold truncate">আগের মাস (নিট)</p>
              <p className="text-sm sm:text-base font-extrabold text-[#0F172A] tabular-nums mt-0.5 break-words">
                {formatBDT(totals.prevNet)}
              </p>
            </div>
          </div>

          <div className="h-44 w-full min-w-0 pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(100, 116, 139, 0.16)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={45} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(255, 255, 255, 0.94)',
                    borderColor: '#E2E8F0',
                    borderRadius: '16px',
                    fontSize: '12px',
                    color: '#0F172A',
                    boxShadow: '0 8px 24px rgba(31, 38, 135, 0.08)',
                  }}
                />
                <Bar dataKey="আয়" fill="#10B981" radius={[8, 8, 0, 0]} maxBarSize={26} />
                <Bar dataKey="ব্যয়" fill="#F43F5E" radius={[8, 8, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Monthly Budget Quick Bar */}
          <button
            type="button"
            onClick={onOpenBudgetSheet}
            className="w-full rounded-[18px] bg-white/80 border border-white/95 hover:bg-white p-3.5 text-left space-y-2 transition-colors shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Target className="w-4 h-4 text-[#0284C7] shrink-0" />
                <span className="text-xs font-bold text-[#0F172A] truncate">
                  {budgetSummary.overall
                    ? 'চলতি মাসের বাজেট সীমা'
                    : 'মাসিক বাজেট ও সতর্কতা'}
                </span>
                {budgetSummary.alertCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold flex items-center gap-1 shrink-0">
                    <AlertTriangle className="w-2.5 h-2.5" />
                    {toBanglaDigits(budgetSummary.alertCount)}টি সতর্কতা
                  </span>
                )}
              </div>
              <span className="text-[11px] font-bold text-[#0284C7] flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                {budgetSummary.hasBudgets ? 'বিস্তারিত' : 'সেট করুন'}
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>

            {budgetSummary.overall ? (
              <>
                <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, budgetSummary.overallPct)}%`,
                      backgroundColor:
                        budgetSummary.overallPct >= 100
                          ? '#F43F5E'
                          : budgetSummary.overallPct >= budgetSummary.overall.alertThresholdPct
                          ? '#F59E0B'
                          : '#10B981',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#64748B] tabular-nums">
                  <span>
                    খরচ {formatBDT(totals.monthExpense)} / {formatBDT(budgetSummary.overall.limitMinor)}
                  </span>
                  <span className="font-bold text-[#0F172A]">
                    {toBanglaDigits(budgetSummary.overallPct)}% ব্যবহৃত
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-[#64748B]">
                প্রতি মাসের মোট বা খাতভিত্তিক খরচের সীমা নির্ধারণ করে অতিরিক্ত ব্যয় নিয়ন্ত্রণ করুন।
              </p>
            )}
          </button>
        </section>
      </div>

      {/* Bottom Grid: College Fee Overview + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* F. College Fee Overview Card */}
        <section className="lg:col-span-5 glass-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-[18px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shadow-xs shrink-0">
                <img
                  src="/assets/aistudio/scholarship_50a42429.png"
                  alt="কলেজের হিসাব"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">কলেজের হিসাব</h2>
                <p className="text-xs text-[#64748B]">ফি ও বকেয়ার সংক্ষিপ্ত চিত্র</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('college')}
              className="min-h-[38px] px-3 rounded-[14px] bg-white/85 border border-white/90 hover:bg-white text-[#0284C7] text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shadow-xs"
            >
              <span>পরিচালনা</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="col-span-2 sm:col-span-1 min-w-0 card-3d-sky rounded-[18px] p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#075985] font-bold truncate">মোট কলেজ ফি</p>
              <p className="text-sm font-extrabold text-[#0C4A6E] tabular-nums mt-0.5 break-words">
                {formatBDT(collegeSummary.totalFee)}
              </p>
            </div>
            <div className="min-w-0 rounded-[18px] card-3d-income p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#065F46] font-bold truncate">পরিশোধিত</p>
              <p className="text-sm font-extrabold text-[#064E3B] tabular-nums mt-0.5 break-words">
                {formatBDT(collegeSummary.paidFee)}
              </p>
            </div>
            <div className="min-w-0 rounded-[18px] card-3d-expense p-3 transition-transform duration-150 hover:-translate-y-0.5">
              <p className="text-[11px] text-[#9F1239] font-bold truncate">বাকি টাকা</p>
              <p className="text-sm font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                {formatBDT(collegeSummary.dueFee)}
              </p>
            </div>
          </div>

          <div className="rounded-[18px] bg-white/75 border border-white/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#64748B]">আসন্ন বকেয়ার তারিখ</span>
            <span className="font-bold text-[#0284C7]">
              {collegeSummary.nextDueDate
                ? formatBanglaDate(collegeSummary.nextDueDate)
                : 'কোনো বকেয়া নেই'}
            </span>
          </div>

          {/* Loans & Receivables Compact Card */}
          <div className="pt-2 border-t border-white/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 text-[#0284C7] flex items-center justify-center shadow-xs shrink-0">
                  <HandCoins className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F172A] truncate">ধার ও পাওনা</h3>
                  <p className="text-[11px] text-[#64748B] truncate">আলাদা লেনদেনের হিসাব</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenLoansSheet}
                className="min-h-[36px] px-3 rounded-[14px] bg-white/85 border border-white/90 hover:bg-white text-[#0284C7] text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shadow-xs shrink-0"
              >
                <span>খাতা খুলুন</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-[18px] card-3d-income p-3">
                <p className="text-[11px] text-[#065F46] font-bold truncate">মোট পাওনা</p>
                <p className="text-sm font-extrabold text-[#064E3B] tabular-nums mt-0.5 break-words">
                  {formatBDT(loanSummary.receivableMinor)}
                </p>
              </div>
              <div className="min-w-0 rounded-[18px] card-3d-expense p-3">
                <p className="text-[11px] text-[#9F1239] font-bold truncate">মোট দেনা</p>
                <p className="text-sm font-extrabold text-[#881337] tabular-nums mt-0.5 break-words">
                  {formatBDT(loanSummary.payableMinor)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* E. Recent Transactions */}
        <section className="lg:col-span-7 glass-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-[18px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shadow-xs shrink-0">
                <img
                  src="/assets/aistudio/transaction-history_58d27f80.png"
                  alt="সাম্প্রতিক লেনদেন"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">সাম্প্রতিক লেনদেন</h2>
                <p className="text-xs text-[#64748B]">সর্বশেষ সংরক্ষিত আয় ও ব্যয়ের তালিকা</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="min-h-[38px] px-3 rounded-[14px] bg-white/85 border border-white/90 hover:bg-white text-[#0284C7] text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shadow-xs"
            >
              <span>আরও দেখুন</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="rounded-[18px] bg-white/55 border border-dashed border-[#CBD5E1] p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#0F172A]">এখনো কোনো লেনদেন যুক্ত করা হয়নি</p>
              <p className="text-xs text-[#64748B]">
                উপরের <strong>আয় যোগ করুন</strong> অথবা <strong>ব্যয় যোগ করুন</strong> বাটনে চাপ দিয়ে আপনার প্রথম হিসাব লিখুন।
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]/75">
              {recentTransactions.map((tx) => {
                const isInc = tx.transactionType === 'income';
                return (
                  <button
                    key={tx.transactionId}
                    type="button"
                    onClick={() => onSelectTransaction(tx)}
                    className="w-full py-3.5 px-2.5 -mx-2.5 rounded-[18px] hover:bg-white/65 transition-colors flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PaymentMethodBadge method={tx.paymentMethod} size="md" showLabel={false} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0F172A] truncate">
                          {tx.description || tx.categoryName}
                        </p>
                        <p className="text-xs text-[#64748B] truncate mt-0.5">
                          {tx.categoryName} · {formatBanglaDate(tx.transactionDate)} ·{' '}
                          {formatBanglaTime(tx.transactionTime)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          isInc ? 'text-[#10B981]' : 'text-[#F43F5E]'
                        }`}
                      >
                        {isInc ? '+' : '-'} {formatBDT(tx.amountMinor)}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {isInc ? 'আয়' : 'ব্যয়'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
