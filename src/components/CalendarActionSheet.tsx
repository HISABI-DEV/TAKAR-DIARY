import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { ActionSheet } from './ActionSheet';
import {
  BANGLA_MONTHS,
  BANGLA_WEEKDAYS_SHORT,
  formatBanglaDate,
  formatBanglaTime,
  getDhakaNow,
  toBanglaDigits,
} from '../utils/formatters';

interface CalendarActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string; // YYYY-MM-DD
  selectedTime: string; // HH:mm
  includeTime?: boolean;
  title?: string;
  zIndexClass?: string;
  onConfirm: (date: string, time: string) => void;
}

const YEAR_OPTIONS = Array.from({ length: 16 }, (_, i) => 2020 + i);
const HOUR_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => i);

export const CalendarActionSheet: React.FC<CalendarActionSheetProps> = ({
  isOpen,
  onClose,
  selectedDate,
  selectedTime,
  includeTime = true,
  title = 'তারিখ ও সময় নির্বাচন করুন',
  zIndexClass = 'z-[60]',
  onConfirm,
}) => {
  const dhakaNow = useMemo(() => getDhakaNow(), []);
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : dhakaNow.date;
  const initialTime = /^\d{2}:\d{2}$/.test(selectedTime) ? selectedTime : dhakaNow.time;

  const [draftDate, setDraftDate] = useState(initialDate);
  const [viewYear, setViewYear] = useState(() => Number(initialDate.split('-')[0]));
  const [viewMonth, setViewMonth] = useState(() => Number(initialDate.split('-')[1]) - 1); // 0-11

  const [initH, initM] = initialTime.split(':').map(Number);
  const [hour12, setHour12] = useState(() => (initH % 12 === 0 ? 12 : initH % 12));
  const [minute, setMinute] = useState(() => initM);
  const [ampm, setAmPm] = useState<'AM' | 'PM'>(() => (initH >= 12 ? 'PM' : 'AM'));

  const [pickerMode, setPickerMode] = useState<'month' | 'year' | 'hour' | 'minute' | null>(null);
  const activeMonthRef = useRef<HTMLButtonElement>(null);
  const activeYearRef = useRef<HTMLButtonElement>(null);
  const activeHourRef = useRef<HTMLButtonElement>(null);
  const activeMinuteRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const targetRef =
      pickerMode === 'month'
        ? activeMonthRef
        : pickerMode === 'year'
        ? activeYearRef
        : pickerMode === 'hour'
        ? activeHourRef
        : pickerMode === 'minute'
        ? activeMinuteRef
        : null;
    if (!targetRef) return;
    requestAnimationFrame(() => {
      targetRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    });
  }, [pickerMode]);

  useEffect(() => {
    if (!isOpen) {
      setPickerMode(null);
      return;
    }
    const now = getDhakaNow();
    const nextDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : now.date;
    const nextTime = /^\d{2}:\d{2}$/.test(selectedTime) ? selectedTime : now.time;
    const [y, m] = nextDate.split('-').map(Number);
    const [h, min] = nextTime.split(':').map(Number);

    setDraftDate(nextDate);
    setViewYear(y);
    setViewMonth(m - 1);
    setHour12(h % 12 === 0 ? 12 : h % 12);
    setMinute(min);
    setAmPm(h >= 12 ? 'PM' : 'AM');
    setPickerMode(null);
  }, [isOpen, selectedDate, selectedTime]);

  const computedTime24 = useMemo(() => {
    let h24 = hour12 % 12;
    if (ampm === 'PM') h24 += 12;
    return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }, [hour12, minute, ampm]);

  const calendarDays = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay(); // 0 (Sun) - 6 (Sat)
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, dateStr: `${viewYear}-${mm}-${dd}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePickToday = () => {
    const now = getDhakaNow();
    setDraftDate(now.date);
    const [y, m] = now.date.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    const [h, min] = now.time.split(':').map(Number);
    setHour12(h % 12 === 0 ? 12 : h % 12);
    setMinute(min);
    setAmPm(h >= 12 ? 'PM' : 'AM');
  };

  const handleConfirm = () => {
    onConfirm(draftDate, computedTime24);
    onClose();
  };

  return (
    <>
      <ActionSheet
        isOpen={isOpen}
        onClose={onClose}
        title={title}
        subtitle="ASIA/DHAKA সময় অঞ্চল অনুযায়ী নির্ভুল তারিখ ও সময়"
        zIndexClass={zIndexClass}
        footer={
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handlePickToday}
              className="min-h-[46px] px-3 sm:px-4 rounded-[18px] bg-white/80 border border-[#E2E8F0] text-[#0284C7] font-semibold text-xs sm:text-sm hover:bg-white transition-colors whitespace-nowrap shrink-0"
            >
              আজকের তারিখ
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 min-w-0 min-h-[46px] px-3 rounded-[18px] sky-white-gradient text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 active:scale-[0.98] transition-transform whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>নিশ্চিত করুন</span>
            </button>
          </div>
        }
      >
        {/* Selected Preview Banner */}
        <div className="champagne-sheen rounded-[18px] p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 text-[#0284C7] flex items-center justify-center shrink-0 shadow-xs">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A] truncate">
                {formatBanglaDate(draftDate)}
              </p>
              <p className="text-xs text-[#64748B] tabular-nums">
                {draftDate}
                {includeTime ? ` · ${formatBanglaTime(computedTime24)}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Month & Year Controls (Modern Sliding Action Sheet Triggers) */}
        <div className="glass-card rounded-[20px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="আগের মাস"
              className="min-h-[44px] min-w-[44px] rounded-[14px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                aria-label="মাস নির্বাচন করুন"
                onClick={() => setPickerMode('month')}
                className="min-h-[40px] min-w-0 px-2.5 sm:px-3.5 rounded-[14px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
              >
                <span className="truncate">{BANGLA_MONTHS[viewMonth]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              </button>

              <button
                type="button"
                aria-label="সাল নির্বাচন করুন"
                onClick={() => setPickerMode('year')}
                className="min-h-[40px] px-2.5 sm:px-3.5 rounded-[14px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 text-xs sm:text-sm font-bold text-[#0F172A] tabular-nums flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{toBanglaDigits(viewYear)}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="পরের মাস"
              className="min-h-[44px] min-w-[44px] rounded-[14px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center pt-1">
            {BANGLA_WEEKDAYS_SHORT.map((dayName) => (
              <div key={dayName} className="text-[11px] font-semibold text-[#64748B] py-1">
                {dayName}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-11" />;
              }
              const isSelected = cell.dateStr === draftDate;
              const isToday = cell.dateStr === dhakaNow.date;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setDraftDate(cell.dateStr!)}
                  className={`h-11 rounded-[14px] flex flex-col items-center justify-center transition-all tabular-nums ${
                    isSelected
                      ? 'sky-white-gradient text-white shadow-md scale-[1.03]'
                      : isToday
                      ? 'bg-[#E0F2FE]/85 text-[#0284C7] border border-[#38BDF8]/60 font-bold'
                      : 'hover:bg-white/75 text-[#0F172A]'
                  }`}
                >
                  <span className="text-sm font-bold leading-none">{toBanglaDigits(cell.day)}</span>
                  <span
                    className={`text-[9px] leading-none mt-0.5 ${
                      isSelected ? 'text-white/85' : 'text-[#64748B]'
                    }`}
                  >
                    {cell.day}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time Picker Section */}
        {includeTime && (
          <div className="glass-card rounded-[20px] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <Clock className="w-4 h-4 text-[#0284C7]" />
              <span>সময় নির্বাচন করুন</span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">ঘণ্টা</label>
                <button
                  type="button"
                  onClick={() => setPickerMode('hour')}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 text-sm font-bold text-[#0F172A] tabular-nums flex items-center justify-between"
                >
                  <span>{toBanglaDigits(String(hour12).padStart(2, '0'))}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#0284C7]" />
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">মিনিট</label>
                <button
                  type="button"
                  onClick={() => setPickerMode('minute')}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 text-sm font-bold text-[#0F172A] tabular-nums flex items-center justify-between"
                >
                  <span>{toBanglaDigits(String(minute).padStart(2, '0'))}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#0284C7]" />
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">AM / PM</label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-white/75 border border-[#E2E8F0] min-h-[44px]">
                  {(['AM', 'PM'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAmPm(p)}
                      className={`rounded-[10px] text-xs font-bold transition-colors ${
                        ampm === p
                          ? 'sky-white-gradient text-white shadow-sm'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </ActionSheet>

      {/* Modern Sliding Action Sheet: Month Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={pickerMode === 'month'}
        onClose={() => setPickerMode(null)}
        title="মাস নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে পছন্দের মাস ট্যাপ করুন"
        zIndexClass="z-[90]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {BANGLA_MONTHS.map((mName, idx) => {
            const active = viewMonth === idx;
            return (
              <button
                key={mName}
                ref={active ? activeMonthRef : undefined}
                type="button"
                onClick={() => {
                  setViewMonth(idx);
                  setPickerMode(null);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-md'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-[10px] text-xs font-extrabold tabular-nums flex items-center justify-center ${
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
      </ActionSheet>

      {/* Modern Sliding Action Sheet: Year Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={pickerMode === 'year'}
        onClose={() => setPickerMode(null)}
        title="সাল নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে পছন্দের বছর ট্যাপ করুন"
        zIndexClass="z-[90]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {YEAR_OPTIONS.map((yr) => {
            const active = viewYear === yr;
            return (
              <button
                key={yr}
                ref={active ? activeYearRef : undefined}
                type="button"
                onClick={() => {
                  setViewYear(yr);
                  setPickerMode(null);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold tabular-nums flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-md'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span>{toBanglaDigits(yr)}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Modern Sliding Action Sheet: Hour Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={pickerMode === 'hour'}
        onClose={() => setPickerMode(null)}
        title="ঘণ্টা নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে ঘণ্টা ট্যাপ করুন"
        zIndexClass="z-[90]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {HOUR_OPTIONS.map((h) => {
            const active = hour12 === h;
            return (
              <button
                key={h}
                ref={active ? activeHourRef : undefined}
                type="button"
                onClick={() => {
                  setHour12(h);
                  setPickerMode(null);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold tabular-nums flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-md'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-[10px] text-xs font-extrabold tabular-nums flex items-center justify-center ${
                      active ? 'bg-white/25 text-white' : 'bg-[#F0F9FF] text-[#0284C7]'
                    }`}
                  >
                    {toBanglaDigits(String(h).padStart(2, '0'))}
                  </span>
                  <span>{toBanglaDigits(h)} টা</span>
                </span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Modern Sliding Action Sheet: Minute Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={pickerMode === 'minute'}
        onClose={() => setPickerMode(null)}
        title="মিনিট নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে মিনিট ট্যাপ করুন"
        zIndexClass="z-[90]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
        >
          {MINUTE_OPTIONS.map((m) => {
            const active = minute === m;
            return (
              <button
                key={m}
                ref={active ? activeMinuteRef : undefined}
                type="button"
                onClick={() => {
                  setMinute(m);
                  setPickerMode(null);
                }}
                className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold tabular-nums flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-md'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-[10px] text-xs font-extrabold tabular-nums flex items-center justify-center ${
                      active ? 'bg-white/25 text-white' : 'bg-[#F0F9FF] text-[#0284C7]'
                    }`}
                  >
                    {toBanglaDigits(String(m).padStart(2, '0'))}
                  </span>
                  <span>{toBanglaDigits(String(m).padStart(2, '0'))} মিনিট</span>
                </span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>
    </>
  );
};
