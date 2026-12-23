import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  ImageUp,
  QrCode,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ReceiptRecord, TransactionRecord, UserProfile } from '../types';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
} from '../utils/formatters';
import {
  verifyReceiptInput,
  type ReceiptVerificationResult,
} from '../utils/receiptQr';
import { ActionSheet } from './ActionSheet';

interface ReceiptVerifySheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  receipts: ReceiptRecord[];
  transactions: TransactionRecord[];
  profile: UserProfile | null;
  onOpenReceipt: (receipt: ReceiptRecord, tx?: TransactionRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export const ReceiptVerifySheet: React.FC<ReceiptVerifySheetProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  receipts,
  transactions,
  profile,
  onOpenReceipt,
  onNotify,
}) => {
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [result, setResult] = useState<ReceiptVerificationResult | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setQueryInput(initialQuery);
    if (initialQuery.trim()) {
      setChecking(true);
      void verifyReceiptInput(initialQuery, receipts, transactions).then((res) => {
        setResult(res);
        setChecking(false);
      });
    } else {
      setResult(null);
    }
  }, [isOpen, initialQuery, receipts, transactions]);

  const runVerification = async (val: string) => {
    setQueryInput(val);
    setChecking(true);
    try {
      const res = await verifyReceiptInput(val, receipts, transactions);
      setResult(res);
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(queryInput);
  };

  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    if (!DetectorCtor) {
      onNotify(
        'আপনার ব্রাউজারে সরাসরি ছবি থেকে QR স্ক্যান সমর্থিত নয়। অনুগ্রহ করে রসিদ নম্বর লিখুন।',
        'error'
      );
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const detector = new DetectorCtor({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      bitmap.close?.();

      const rawValue = codes[0]?.rawValue?.trim();
      if (!rawValue) {
        onNotify('ছবিতে কোনো স্পষ্ট QR কোড পাওয়া যায়নি।', 'error');
        return;
      }
      await runVerification(rawValue);
      onNotify('QR কোড স্ক্যান সম্পন্ন হয়েছে!', 'success');
    } catch {
      onNotify('QR কোড ছবি পড়া যায়নি।', 'error');
    }
  };

  const recentReceipts = receipts.slice(0, 4);

  return (
    <ActionSheet
      isOpen={isOpen}
      onClose={onClose}
      title="রসিদ ও QR যাচাইকরণ"
      subtitle="রসিদ নম্বর, লেনদেন আইডি অথবা QR কোড যাচাই করুন"
      zIndexClass="z-[75]"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="রসিদ নম্বর, কলেজ সিরিয়াল বা QR কোড লিখুন"
            className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="submit"
            disabled={checking}
            className="min-h-[46px] px-3 rounded-[16px] sky-white-gradient text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{checking ? 'যাচাই হচ্ছে...' : 'যাচাই করুন'}</span>
          </button>

          <label className="min-h-[46px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
            <ImageUp className="w-4 h-4 shrink-0" />
            <span>QR ছবি আপলোড</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleQrImageUpload(e)}
              className="hidden"
            />
          </label>
        </div>
      </form>

      {/* Verification Result Card */}
      {result && (
        <div
          className={`rounded-[22px] p-4 sm:p-5 space-y-3 ${
            result.matched
              ? 'card-3d-income'
              : result.tampered
              ? 'card-3d-expense'
              : 'glass-card'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.matched ? (
              <CheckCircle2 className="w-6 h-6 text-[#059669] shrink-0 mt-0.5" />
            ) : result.tampered ? (
              <AlertTriangle className="w-6 h-6 text-[#E11D48] shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-6 h-6 text-[#64748B] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-extrabold text-[#0F172A]">
                {result.matched
                  ? 'যাচাইকৃত আসল রসিদ'
                  : result.tampered
                  ? 'তথ্যে গরমিল পাওয়া গেছে'
                  : 'রসিদ পাওয়া যায়নি'}
              </h3>
              <p className="text-xs text-[#334155] leading-relaxed">{result.reason}</p>
            </div>
          </div>

          {result.receipt && (
            <div className="rounded-[16px] bg-white/85 border border-white/95 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">রসিদ নম্বর</span>
                <span className="font-bold tabular-nums text-[#0284C7] text-right min-w-0 break-all">
                  {result.receipt.receiptNumber}
                </span>
              </div>
              {(result.receipt.collegeReceiptSerial || result.transaction?.collegeReceiptSerial) && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">কলেজ রসিদ সিরিয়াল</span>
                  <span className="font-extrabold tabular-nums text-[#0369A1] text-right min-w-0 break-all">
                    #{result.receipt.collegeReceiptSerial || result.transaction?.collegeReceiptSerial}
                  </span>
                </div>
              )}
              {result.verifyCode && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">ভেরিফিকেশন কোড</span>
                  <span className="font-extrabold tabular-nums text-[#059669] text-right min-w-0 break-all">
                    {result.verifyCode}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">টাকার পরিমাণ</span>
                <span className="font-extrabold tabular-nums text-[#0F172A] text-right min-w-0">
                  {formatBDT(result.receipt.amountMinor)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">ক্যাটাগরি</span>
                <span className="font-bold text-[#0F172A] text-right min-w-0 break-words">
                  {result.receipt.categoryName}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B] shrink-0">তারিখ ও সময়</span>
                <span className="font-semibold text-[#0F172A] text-right min-w-0">
                  {formatBanglaDate(result.receipt.transactionDate)} ·{' '}
                  {formatBanglaTime(result.receipt.transactionTime)}
                </span>
              </div>
              {profile?.fullName && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] shrink-0">অ্যাকাউন্টধারী</span>
                  <span className="font-semibold text-[#0F172A] text-right min-w-0 break-words">
                    {profile.fullName}
                  </span>
                </div>
              )}

              {result.matched && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReceipt(result.receipt!, result.transaction);
                  }}
                  className="w-full min-h-[42px] mt-1 rounded-[14px] sky-white-gradient text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>মূল ডিজিটাল রসিদ দেখুন</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Verification Shortcuts */}
      {recentReceipts.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#64748B] flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-[#0284C7]" />
            <span>দ্রুত যাচাই করতে সাম্প্রতিক রসিদ ট্যাপ করুন</span>
          </p>
          <div className="divide-y divide-[#E2E8F0]/75 glass-card rounded-[20px]">
            {recentReceipts.map((r) => (
              <button
                key={r.receiptId}
                type="button"
                onClick={() => void runVerification(r.receiptNumber)}
                className="w-full p-3 hover:bg-white/65 flex items-center justify-between gap-3 text-left text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A] truncate">{r.receiptNumber}</p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {r.categoryName} · {formatBanglaDate(r.transactionDate)}
                  </p>
                </div>
                <span className="font-bold tabular-nums text-[#0284C7] shrink-0">
                  {formatBDT(r.amountMinor)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </ActionSheet>
  );
};
