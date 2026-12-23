import React, { useMemo, useRef, useState } from 'react';
import { Calendar, Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BudgetRecord, TransactionRecord, UserProfile } from '../types';
import {
  formatBanglaDate,
  formatBDT,
  getDhakaNow,
  toBanglaDigits,
} from '../utils/formatters';
import { exportElementToBanglaPDF, exportTransactionsCSV } from '../utils/pdfExport';
import { CalendarActionSheet } from './CalendarActionSheet';

interface ReportsViewProps {
  profile: UserProfile | null;
  transactions: TransactionRecord[];
  budgets?: BudgetRecord[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

const PIE_COLORS = [
  '#7DD3FC', // Soft Sky Blue
  '#6EE7B7', // Mint Emerald
  '#FDA4AF', // Blush Rose
  '#C4B5FD', // Lavender Iris
  '#FDE68A', // Pastel Amber
  '#5EEAD4', // Aqua Teal
  '#A5B4FC', // Periwinkle
  '#FDBA74', // Soft Peach
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  profile,
  transactions,
  budgets = [],
  onNotify,
}) => {
  const dhakaNow = useMemo(() => getDhakaNow(), []);
  const [period, setPeriod] = useState<PeriodMode>('monthly');
  const [startDate, setStartDate] = useState(() => `${dhakaNow.date.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(() => dhakaNow.date);
  const [pickingTarget, setPickingTarget] = useState<'start' | 'end' | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const reportAreaRef = useRef<HTMLDivElement>(null);

  const dateRange = useMemo(() => {
    const today = dhakaNow.date;
    if (period === 'daily') return { from: today, to: today };
    if (period === 'weekly') {
      const d = new Date(`${today}T12:00:00+06:00`);
      d.setDate(d.getDate() - 6);
      const from = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
      return { from, to: today };
    }
    if (period === 'monthly') {
      return { from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-31` };
    }
    if (period === 'yearly') {
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    }
    return {
      from: startDate <= endDate ? startDate : endDate,
      to: endDate >= startDate ? endDate : startDate,
    };
  }, [period, dhakaNow.date, startDate, endDate]);

  const scopedTx = useMemo(() => {
    return transactions.filter(
      (t) =>
        t.status !== 'voided' &&
        t.transactionDate >= dateRange.from &&
        t.transactionDate <= dateRange.to
    );
  }, [transactions, dateRange]);

  const metrics = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let collegeExpense = 0;
    let transportExpense = 0;
    let otherExpense = 0;

    const categoryMap = new Map<string, number>();

    for (const tx of scopedTx) {
      if (tx.transactionType === 'income') {
        totalIncome += tx.amountMinor;
      } else {
        totalExpense += tx.amountMinor;
        categoryMap.set(
          tx.categoryName,
          (categoryMap.get(tx.categoryName) ?? 0) + tx.amountMinor
        );

        if (tx.collegeFeeId || tx.categoryName.includes('কলেজ') || tx.categoryName.includes('ফি')) {
          collegeExpense += tx.amountMinor;
        } else if (
          tx.categoryName.includes('যাতায়াত') ||
          tx.categoryName.includes('রিকশা') ||
          tx.categoryName.includes('বাস')
        ) {
          transportExpense += tx.amountMinor;
        } else {
          otherExpense += tx.amountMinor;
        }
      }
    }

    const totalSaved = totalIncome - totalExpense;
    const categoryBreakdown = Array.from(categoryMap.entries())
      .map(([name, minor]) => ({
        name,
        amountMinor: minor,
        value: Math.round(minor / 100),
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);

    return {
      totalIncome,
      totalExpense,
      totalSaved,
      collegeExpense,
      transportExpense,
      otherExpense,
      categoryBreakdown,
    };
  }, [scopedTx]);

  const trendData = useMemo(() => {
    const dayMap = new Map<string, { day: string; আয়: number; ব্যয়: number }>();
    for (const tx of scopedTx) {
      const label = toBanglaDigits(tx.transactionDate.slice(5));
      const existing = dayMap.get(tx.transactionDate) ?? { day: label, আয়: 0, ব্যয়: 0 };
      if (tx.transactionType === 'income') existing.আয় += Math.round(tx.amountMinor / 100);
      else existing.ব্যয় += Math.round(tx.amountMinor / 100);
      dayMap.set(tx.transactionDate, existing);
    }
    return Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [scopedTx]);

  const activeMonthKey = dateRange.from.slice(0, 7);
  const monthBudgetComparison = useMemo(() => {
    const monthBudgets = budgets.filter((b) => b.monthKey === activeMonthKey);
    if (monthBudgets.length === 0) return [];

    let totalMonthExpense = 0;
    const catMap = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status === 'voided' || tx.transactionType !== 'expense') continue;
      if (!tx.transactionDate.startsWith(activeMonthKey)) continue;
      totalMonthExpense += tx.amountMinor;
      catMap.set(tx.categoryName, (catMap.get(tx.categoryName) ?? 0) + tx.amountMinor);
    }

    return monthBudgets.map((b) => {
      const spent =
        b.scope === 'overall' ? totalMonthExpense : (catMap.get(b.categoryName) ?? 0);
      const pct = b.limitMinor > 0 ? Math.round((spent / b.limitMinor) * 100) : 0;
      return {
        budget: b,
        spent,
        pct,
        isOver: pct >= 100,
        isWarn: pct >= b.alertThresholdPct && pct < 100,
      };
    });
  }, [budgets, transactions, activeMonthKey]);

  const handleExportPDF = async () => {
    if (!reportAreaRef.current) return;
    setExportingPdf(true);
    try {
      await exportElementToBanglaPDF(
        reportAreaRef.current,
        `takar-diary-report-${dateRange.from}-to-${dateRange.to}.pdf`
      );
      onNotify('রিপোর্ট PDF ডাউনলোড প্রস্তুত ও সম্পন্ন হয়েছে!', 'success');
    } catch {
      onNotify('PDF ডাউনলোড করা যায়নি।', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shadow-xs shrink-0">
            <img
              src="/assets/aistudio/report_33cbcdde.png"
              alt="রিপোর্ট ও বিশ্লেষণ"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] truncate">রিপোর্ট ও বিশ্লেষণ</h1>
            <p className="text-xs text-[#64748B] mt-0.5 break-words">
              {formatBanglaDate(dateRange.from)} — {formatBanglaDate(dateRange.to)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportTransactionsCSV(
                scopedTx,
                `takar-diary-${dateRange.from}-to-${dateRange.to}.csv`
              );
              onNotify('CSV ফাইল ডাউনলোড হয়েছে!', 'success');
            }}
            className="min-h-[42px] px-3.5 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>CSV EXPORT</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPDF()}
            className="min-h-[42px] px-3.5 rounded-[18px] sky-white-gradient text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{exportingPdf ? 'তৈরি হচ্ছে...' : 'PDF EXPORT'}</span>
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1.5 rounded-[18px] bg-white/60 border border-white/85 backdrop-blur-xl">
        {(
          [
            { id: 'daily', label: 'দৈনিক' },
            { id: 'weekly', label: 'সাপ্তাহিক' },
            { id: 'monthly', label: 'মাসিক' },
            { id: 'yearly', label: 'বার্ষিক' },
            { id: 'custom', label: 'কাস্টম' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPeriod(tab.id)}
            className={`min-h-[40px] min-w-0 px-2 rounded-[14px] text-xs font-bold transition-all whitespace-nowrap ${
              period === tab.id
                ? 'sky-white-gradient text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {period === 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setPickingTarget('start')}
            className="min-w-0 min-h-[46px] px-3.5 sm:px-4 rounded-[18px] glass-card flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A]"
          >
            <span className="truncate">শুরু: {formatBanglaDate(startDate)}</span>
            <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => setPickingTarget('end')}
            className="min-w-0 min-h-[46px] px-3.5 sm:px-4 rounded-[18px] glass-card flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A]"
          >
            <span className="truncate">শেষ: {formatBanglaDate(endDate)}</span>
            <Calendar className="w-4 h-4 text-[#0284C7] shrink-0" />
          </button>
        </div>
      )}

      {/* Printable Report Area */}
      <div ref={reportAreaRef} className="space-y-5 rounded-[24px] p-1" style={{ backgroundColor: '#F8FAFC' }}>
        <div className="glass-card rounded-[24px] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-1.5 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/bill__1__9ec39f9f.png"
                alt="আর্থিক রিপোর্ট"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A] truncate">
                {profile?.fullName || 'শিক্ষার্থী'} — আর্থিক রিপোর্ট
              </p>
              <p className="text-xs text-[#64748B] truncate">{profile?.institutionName}</p>
            </div>
          </div>
          <p className="text-xs font-semibold text-[#0284C7] shrink-0">
            মোট লেনদেন: {toBanglaDigits(scopedTx.length)}টি
          </p>
        </div>

        {/* 6 KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="min-w-0 rounded-[20px] card-3d-income p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <div className="flex items-center gap-1.5 text-xs text-[#065F46] font-bold">
              <img
                src="/assets/aistudio/add-wallet_47cc2a34.png"
                alt="মোট আয়"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="truncate">মোট আয়</span>
            </div>
            <p className="text-base sm:text-xl font-extrabold text-[#064E3B] tabular-nums mt-1 break-words">
              {formatBDT(metrics.totalIncome)}
            </p>
          </div>

          <div className="min-w-0 rounded-[20px] card-3d-expense p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <div className="flex items-center gap-1.5 text-xs text-[#9F1239] font-bold">
              <img
                src="/assets/aistudio/cash-withdrawal_1c61cffe.png"
                alt="মোট ব্যয়"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="truncate">মোট ব্যয়</span>
            </div>
            <p className="text-base sm:text-xl font-extrabold text-[#881337] tabular-nums mt-1 break-words">
              {formatBDT(metrics.totalExpense)}
            </p>
          </div>

          <div className="min-w-0 card-3d-sky rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <p className="text-xs text-[#075985] font-bold truncate">মোট সঞ্চিত অর্থ</p>
            <p
              className={`text-base sm:text-xl font-extrabold tabular-nums mt-1 break-words ${
                metrics.totalSaved >= 0 ? 'text-[#0C4A6E]' : 'text-[#9F1239]'
              }`}
            >
              {formatBDT(metrics.totalSaved)}
            </p>
          </div>

          <div className="min-w-0 card-3d-sky rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <div className="flex items-center gap-1.5 text-xs text-[#075985] font-bold">
              <img
                src="/assets/aistudio/scholarship_50a42429.png"
                alt="কলেজের মোট খরচ"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="truncate">কলেজের মোট খরচ</span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-[#0C4A6E] tabular-nums mt-1 break-words">
              {formatBDT(metrics.collegeExpense)}
            </p>
          </div>

          <div className="min-w-0 card-3d-neutral rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <p className="text-xs text-[#334155] font-bold truncate">যাতায়াত খরচ</p>
            <p className="text-base sm:text-lg font-extrabold text-[#0F172A] tabular-nums mt-1 break-words">
              {formatBDT(metrics.transportExpense)}
            </p>
          </div>

          <div className="min-w-0 card-3d-neutral rounded-[20px] p-3.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5">
            <div className="flex items-center gap-1.5 text-xs text-[#334155] font-bold">
              <img
                src="/assets/aistudio/shopping-discount_7588c486.png"
                alt="অন্যান্য খরচ"
                className="w-4 h-4 object-contain shrink-0"
              />
              <span className="truncate">অন্যান্য খরচ</span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-[#0F172A] tabular-nums mt-1 break-words">
              {formatBDT(metrics.otherExpense)}
            </p>
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 min-w-0 glass-card rounded-[24px] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0F172A]">আয় ও ব্যয়ের তুলনামূলক চিত্র</h2>
            {trendData.length === 0 ? (
              <p className="text-xs text-[#64748B] py-12 text-center">
                নির্বাচিত সময়ে কোনো লেনদেন নেই।
              </p>
            ) : (
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.16)" vertical={false} />
                    <XAxis dataKey="day" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                    <Bar dataKey="আয়" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="ব্যয়" fill="#F43F5E" radius={[6, 6, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 min-w-0 glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0F172A]">খাতভিত্তিক ব্যয় বিভাজন</h2>
              {metrics.categoryBreakdown.length > 0 && (
                <span className="text-[11px] font-semibold text-[#64748B] tabular-nums">
                  {toBanglaDigits(metrics.categoryBreakdown.length)}টি খাত
                </span>
              )}
            </div>
            {metrics.categoryBreakdown.length === 0 ? (
              <p className="text-xs text-[#64748B] py-12 text-center">কোনো ব্যয়ের তথ্য নেই।</p>
            ) : (
              <>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={metrics.categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={42}
                        outerRadius={74}
                        paddingAngle={3}
                        stroke="#FFFFFF"
                        strokeWidth={2.5}
                      >
                        {metrics.categoryBreakdown.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => {
                          const num = Number(value) || 0;
                          const totalMajor = Math.max(1, Math.round(metrics.totalExpense / 100));
                          const sharePct = Math.round((num / totalMajor) * 100);
                          return [
                            `${formatBDT(num * 100)} (${toBanglaDigits(sharePct)}%)`,
                            String(name ?? ''),
                          ];
                        }}
                        contentStyle={{
                          backgroundColor: 'rgba(255, 255, 255, 0.96)',
                          borderColor: '#E2E8F0',
                          borderRadius: '14px',
                          fontSize: '12px',
                          color: '#0F172A',
                          boxShadow: '0 8px 24px rgba(31, 38, 135, 0.08)',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 pt-1">
                  {metrics.categoryBreakdown.map((item, idx) => {
                    const sharePct =
                      metrics.totalExpense > 0
                        ? Math.round((item.amountMinor / metrics.totalExpense) * 100)
                        : 0;
                    return (
                      <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 text-[#0F172A] min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                          />
                          <span className="truncate font-medium">{item.name}</span>
                        </span>
                        <span className="font-bold tabular-nums text-[#0F172A] shrink-0">
                          {formatBDT(item.amountMinor)}{' '}
                          <span className="text-[11px] font-semibold text-[#64748B]">
                            ({toBanglaDigits(sharePct)}%)
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Budget vs Actual Comparison */}
        {monthBudgetComparison.length > 0 && (
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0F172A]">
              মাসিক বাজেট বনাম প্রকৃত খরচ ({toBanglaDigits(activeMonthKey)})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {monthBudgetComparison.map(({ budget, spent, pct, isOver, isWarn }) => (
                <div
                  key={budget.budgetId}
                  className="rounded-[18px] bg-white/80 border border-[#E2E8F0] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#0F172A] truncate">
                      {budget.scope === 'overall' ? 'মোট মাসিক বাজেট' : budget.categoryName}
                    </span>
                    <span
                      className="font-extrabold tabular-nums shrink-0"
                      style={{
                        color: isOver ? '#F43F5E' : isWarn ? '#D97706' : '#059669',
                      }}
                    >
                      {toBanglaDigits(pct)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: isOver ? '#F43F5E' : isWarn ? '#F59E0B' : '#10B981',
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-[#64748B] tabular-nums">
                    <span>খরচ: {formatBDT(spent)}</span>
                    <span>সীমা: {formatBDT(budget.limitMinor)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <CalendarActionSheet
        isOpen={!!pickingTarget}
        onClose={() => setPickingTarget(null)}
        selectedDate={pickingTarget === 'start' ? startDate : endDate}
        selectedTime="12:00"
        includeTime={false}
        title={pickingTarget === 'start' ? 'শুরুর তারিখ নির্বাচন' : 'শেষ তারিখ নির্বাচন'}
        onConfirm={(d) => {
          if (pickingTarget === 'start') setStartDate(d);
          else setEndDate(d);
        }}
      />
    </div>
  );
};
