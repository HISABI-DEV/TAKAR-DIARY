import React from 'react';
import { AlertOctagon, AlertTriangle, ArrowRight, ShieldAlert } from 'lucide-react';
import type { BudgetRecord } from '../types';
import { formatBDT, toBanglaDigits } from '../utils/formatters';
import { ActionSheet } from './ActionSheet';

export interface BudgetAlertItem {
  budget: BudgetRecord;
  spent: number;
  pct: number;
}

interface BudgetAlertSheetProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: BudgetAlertItem[];
  onManageBudgets: () => void;
}

export const BudgetAlertSheet: React.FC<BudgetAlertSheetProps> = ({
  isOpen,
  onClose,
  alerts,
  onManageBudgets,
}) => {
  if (alerts.length === 0) return null;

  const exceededCount = alerts.filter((a) => a.pct >= 100).length;
  const hasExceeded = exceededCount > 0;

  return (
    <ActionSheet
      isOpen={isOpen}
      onClose={onClose}
      title={hasExceeded ? 'মাসিক বাজেটের সীমা অতিক্রম করেছে!' : 'মাসিক বাজেট সতর্কতা'}
      subtitle={
        hasExceeded
          ? `${toBanglaDigits(exceededCount)}টি বাজেট নির্ধারিত সীমা ছাড়িয়ে গেছে`
          : `${toBanglaDigits(alerts.length)}টি বাজেট সতর্ক সীমায় পৌঁছেছে`
      }
      zIndexClass="z-[85]"
      footer={
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onManageBudgets();
            }}
            className="min-h-[46px] px-4 rounded-[18px] sky-white-gradient text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
          >
            <span>বাজেট দেখুন ও সমন্বয় করুন</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#0F172A] font-bold text-xs sm:text-sm"
          >
            ঠিক আছে, বুঝেছি
          </button>
        </div>
      }
    >
      {/* Hero Alert Banner */}
      <div
        className={`rounded-[22px] p-4 flex items-start gap-3 border ${
          hasExceeded
            ? 'bg-[#FFF1F2] border-[#FECDD3] text-[#881337]'
            : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
        }`}
      >
        <div
          className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 ${
            hasExceeded ? 'bg-[#FFE4E6] text-[#E11D48]' : 'bg-[#FEF3C7] text-[#D97706]'
          }`}
        >
          {hasExceeded ? (
            <AlertOctagon className="w-6 h-6" />
          ) : (
            <AlertTriangle className="w-6 h-6" />
          )}
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-extrabold">
            {hasExceeded
              ? 'খরচ নির্ধারিত মাসিক বাজেট ছাড়িয়ে গেছে!'
              : 'আপনার মাসিক ব্যয় সতর্ক সীমায় পৌঁছেছে!'}
          </p>
          <p className="text-xs leading-relaxed opacity-90">
            {hasExceeded
              ? 'অপ্রয়োজনীয় ব্যয় নিয়ন্ত্রণে রাখতে নিচের খাতগুলো পর্যালোচনা করুন অথবা প্রয়োজনে বাজেট সীমা সমন্বয় করুন।'
              : 'বাজেট অতিক্রম করা এড়াতে বাকি দিনের খরচ সাবধানে পরিকল্পনা করুন।'}
          </p>
        </div>
      </div>

      {/* Breached / Warned Budgets List */}
      <div className="space-y-3">
        {alerts.map(({ budget, spent, pct }) => {
          const isOver = pct >= 100;
          const overMinor = Math.max(0, spent - budget.limitMinor);
          const remainingMinor = Math.max(0, budget.limitMinor - spent);
          const barColor = isOver ? '#F43F5E' : '#F59E0B';
          const title =
            budget.scope === 'overall' ? 'মোট মাসিক বাজেট' : budget.categoryName;

          return (
            <div
              key={budget.budgetId}
              className="glass-card rounded-[20px] p-4 space-y-2.5 border"
              style={{
                borderColor: isOver ? '#FECDD3' : '#FDE68A',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ShieldAlert
                      className="w-4 h-4 shrink-0"
                      style={{ color: isOver ? '#E11D48' : '#D97706' }}
                    />
                    <h3 className="text-sm font-bold text-[#0F172A] truncate">{title}</h3>
                  </div>
                  <p className="text-xs font-semibold mt-0.5 tabular-nums" style={{ color: isOver ? '#BE123C' : '#B45309' }}>
                    {isOver
                      ? `অতিরিক্ত খরচ: ${formatBDT(overMinor)}`
                      : `বাকি সীমা: ${formatBDT(remainingMinor)}`}
                  </p>
                </div>
                <span
                  className="text-sm font-extrabold tabular-nums shrink-0"
                  style={{ color: isOver ? '#E11D48' : '#D97706' }}
                >
                  {toBanglaDigits(pct)}%
                </span>
              </div>

              <div className="h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, pct)}%`,
                    backgroundColor: barColor,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] tabular-nums">
                <span>মোট খরচ: {formatBDT(spent)}</span>
                <span>নির্ধারিত সীমা: {formatBDT(budget.limitMinor)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </ActionSheet>
  );
};
