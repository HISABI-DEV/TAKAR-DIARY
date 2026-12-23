import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Printer, Share2, ShieldCheck } from 'lucide-react';
import {
  COLLEGE_FEE_CATEGORIES,
  type ReceiptRecord,
  type TransactionRecord,
  type UserProfile,
} from '../types';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatBDT,
  formatBDTInBanglaWords,
  formatFirestoreTimestampDhaka,
} from '../utils/formatters';
import { exportElementToBanglaPDF } from '../utils/pdfExport';
import { generateReceiptQrDataUrl } from '../utils/receiptQr';
import { ActionSheet } from './ActionSheet';
import { PaymentMethodBadge } from './PaymentMethodBadge';

interface ReceiptViewerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  receipt: ReceiptRecord | null;
  transaction?: TransactionRecord | null;
  profile: UserProfile | null;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onVerifyReceipt?: (qrPayload: string) => void;
}

export const ReceiptViewerSheet: React.FC<ReceiptViewerSheetProps> = ({
  isOpen,
  onClose,
  receipt,
  transaction,
  profile,
  onNotify,
  onVerifyReceipt,
}) => {
  const receiptCardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [qrInfo, setQrInfo] = useState<{
    qrDataUrl: string;
    verifyCode: string;
    payload: string;
  } | null>(null);
  const [copiedQr, setCopiedQr] = useState(false);

  useEffect(() => {
    if (!isOpen || !receipt) {
      setQrInfo(null);
      return;
    }
    let active = true;
    void generateReceiptQrDataUrl(receipt)
      .then((info) => {
        if (active) setQrInfo(info);
      })
      .catch(() => {
        if (active) setQrInfo(null);
      });
    return () => {
      active = false;
    };
  }, [isOpen, receipt]);

  if (!receipt) return null;

  const isIncome = receipt.receiptType === 'income';
  const isCollegeFeeReceipt = Boolean(
    transaction?.collegeFeeId ||
      receipt.categoryName === 'কলেজ ফি' ||
      (COLLEGE_FEE_CATEGORIES as readonly string[]).includes(receipt.categoryName)
  );

  const handleDownloadPDF = async () => {
    if (!receiptCardRef.current) return;
    setExporting(true);
    try {
      await exportElementToBanglaPDF(
        receiptCardRef.current,
        `${receipt.receiptNumber}.pdf`
      );
      onNotify('PDF ডাউনলোড প্রস্তুত ও সম্পন্ন হয়েছে!', 'success');
    } catch {
      onNotify('PDF ডাউনলোড করা যায়নি। অনুগ্রহ করে প্রিন্ট অপশন ব্যবহার করুন।', 'error');
    } finally {
      setExporting(false);
    }
  };

  const collegeSerial =
    receipt.collegeReceiptSerial || transaction?.collegeReceiptSerial || '';
  const amountInWords = formatBDTInBanglaWords(receipt.amountMinor);

  const handleShare = async () => {
    const shareText = [
      `টাকার ডায়েরি — ${isIncome ? 'INCOME RECEIPT' : 'EXPENSE RECEIPT'}`,
      `রসিদ নম্বর: ${receipt.receiptNumber}`,
      ...(collegeSerial ? [`কলেজ রসিদ সিরিয়াল: ${collegeSerial}`] : []),
      `TRANSACTION ID: ${receipt.transactionId}`,
      `পরিমাণ: ${formatBDT(receipt.amountMinor)}`,
      `কথায়: ${amountInWords}`,
      `ক্যাটাগরি: ${receipt.categoryName}`,
      `মাধ্যম: ${receipt.paymentMethod}`,
      `তারিখ: ${formatBanglaDate(receipt.transactionDate)} · ${formatBanglaTime(receipt.transactionTime)}`,
      `ব্যবহারকারী: ${profile?.fullName ?? ''}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `রসিদ ${receipt.receiptNumber}`,
          text: shareText,
        });
        return;
      } catch {
        // User cancelled or share unavailable
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      onNotify('রসিদের তথ্য কপি করা হয়েছে!', 'success');
    } catch {
      onNotify('শেয়ার করা যায়নি।', 'error');
    }
  };

  return (
    <ActionSheet
      isOpen={isOpen}
      onClose={onClose}
      title={
        isCollegeFeeReceipt
          ? 'কলেজ ফি ডিজিটাল রসিদ'
          : isIncome
          ? 'আয়ের ডিজিটাল রসিদ'
          : 'ব্যয়ের ডিজিটাল রসিদ'
      }
      subtitle={`RECEIPT NO: ${receipt.receiptNumber}`}
      zIndexClass="z-[70]"
      footer={
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadPDF()}
            className="col-span-2 sm:col-span-1 min-w-0 min-h-[46px] px-3 rounded-[18px] sky-white-gradient text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{exporting ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-w-0 min-h-[46px] px-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>শেয়ার করুন</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-w-0 min-h-[46px] px-3 rounded-[18px] bg-white/80 border border-[#E2E8F0] hover:bg-white text-[#0284C7] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>প্রিন্ট করুন</span>
          </button>
        </div>
      }
    >
      {/* Printable & Exportable iOS Light Mode Receipt (Explicit hex colors for 100% safe html-to-image + ShohidShafkatSamir rendering) */}
      <div
        ref={receiptCardRef}
        className="printable-receipt rounded-[24px] p-5 sm:p-6 space-y-5"
        style={{
          backgroundColor: '#FFFFFF',
          border: '1.5px solid #E2E8F0',
          color: '#0F172A',
          boxShadow: '0 8px 32px rgba(31, 38, 135, 0.06)',
        }}
      >
        {/* Top Receipt Header */}
        {isCollegeFeeReceipt ? (
          <div
            className="text-center pb-4 space-y-2"
            style={{ borderBottom: '1px dashed #CBD5E1' }}
          >
            <img
              src="/assets/aistudio/sovapoti-images1_45427e45.png"
              alt="দক্ষিণবঙ্গ পলিটেকনিক ইনস্টিটিউট"
              className="w-20 h-20 object-contain mx-auto rounded-full p-1"
              style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0' }}
            />
            <div className="space-y-0.5">
              <h3 className="text-base sm:text-lg font-bold leading-snug" style={{ color: '#0F172A' }}>
                দক্ষিণবঙ্গ পলিটেকনিক ইনস্টিটিউট ভোলা সদর, ভোলা ।
              </h3>
              <p className="text-[11px] leading-snug" style={{ color: '#64748B' }}>
                ঠিকানা: বীরশ্রেষ্ঠ মোস্তফা কামাল বাস স্ট্যান্ড সংলগ্ন ভোলা সদর ভোলা ।
              </p>
            </div>
            <div
              className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              style={{ color: '#64748B' }}
            >
              <span className="font-semibold" style={{ color: '#0284C7' }}>
                কলেজ ফি পরিশোধ রসিদ
              </span>
              <span className="font-bold" style={{ color: '#F43F5E' }}>
                টাকা প্রদানের ব্যক্তিগত রেকর্ড
              </span>
            </div>
          </div>
        ) : (
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-4"
            style={{ borderBottom: '1px dashed #CBD5E1' }}
          >
            <div className="flex items-center gap-3">
              <img
                src="/assets/logo.png"
                alt="টাকার ডায়েরি"
                className="w-16 h-11 object-contain rounded-[14px] p-1"
                style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}
              />
              <div>
                <h3 className="text-lg font-bold" style={{ color: '#0F172A' }}>
                  টাকার ডায়েরি
                </h3>
                <p className="text-[11px] font-semibold" style={{ color: '#0284C7' }}>
                  TAKAR DIARY · {isIncome ? 'INCOME RECEIPT' : 'EXPENSE RECEIPT'}
                </p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[11px]" style={{ color: '#64748B' }}>
                রসিদের ধরন
              </p>
              <p
                className="text-xs font-bold"
                style={{ color: isIncome ? '#10B981' : '#F43F5E' }}
              >
                {isIncome ? 'টাকা গ্রহণের প্রমাণ' : 'টাকা প্রদানের ব্যক্তিগত রেকর্ড'}
              </p>
            </div>
          </div>
        )}

        {/* Amount Hero Strip */}
        <div
          className="rounded-[18px] p-4 text-center space-y-1.5"
          style={{
            background: isIncome
              ? 'linear-gradient(135deg, #ECFDF5 0%, #FFFFFF 100%)'
              : 'linear-gradient(135deg, #FFF1F2 0%, #FFFFFF 100%)',
            border: isIncome ? '1px solid #A7F3D0' : '1px solid #FECDD3',
          }}
        >
          <p className="text-xs font-semibold" style={{ color: '#64748B' }}>
            মোট টাকার পরিমাণ
          </p>
          <p
            className="text-3xl font-bold tabular-nums"
            style={{ color: isIncome ? '#10B981' : '#F43F5E' }}
          >
            {formatBDT(receipt.amountMinor)}
          </p>
          <p
            className="text-xs font-semibold leading-relaxed px-2 pt-1"
            style={{
              color: '#334155',
              borderTop: '1px dashed rgba(148, 163, 184, 0.35)',
            }}
          >
            <span style={{ color: '#64748B' }}>কথায়: </span>
            {amountInWords}
          </p>
          <p className="text-xs font-bold" style={{ color: '#0F172A' }}>
            {receipt.categoryName}
          </p>
        </div>

        {/* Structured Details Table */}
        <div className="space-y-2.5 text-xs">
          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>শিক্ষার্থীর নাম</span>
            <span className="font-bold text-right min-w-0 break-words" style={{ color: '#0F172A' }}>
              {profile?.fullName ?? 'শিক্ষার্থী'}
            </span>
          </div>

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>প্রতিষ্ঠান</span>
            <span className="font-semibold text-right min-w-0 break-words" style={{ color: '#0F172A' }}>
              {profile?.institutionName ?? ''}
            </span>
          </div>

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>RECEIPT NUMBER</span>
            <span className="font-bold tabular-nums text-right min-w-0 break-all" style={{ color: '#0284C7' }}>
              {receipt.receiptNumber}
            </span>
          </div>

          {collegeSerial && (
            <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
              <span className="shrink-0" style={{ color: '#64748B' }}>কলেজ রসিদ সিরিয়াল</span>
              <span className="font-extrabold tabular-nums text-right min-w-0 break-all" style={{ color: '#0369A1' }}>
                #{collegeSerial}
              </span>
            </div>
          )}

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>TRANSACTION ID</span>
            <span className="font-semibold tabular-nums text-right break-all min-w-0" style={{ color: '#0F172A' }}>
              {receipt.transactionId}
            </span>
          </div>

          <div
            className="flex justify-between items-center gap-3 py-1"
            style={{ borderBottom: '1px solid #F1F5F9' }}
          >
            <span className="shrink-0" style={{ color: '#64748B' }}>পেমেন্ট মাধ্যম</span>
            <PaymentMethodBadge method={receipt.paymentMethod} size="sm" />
          </div>

          {receipt.externalPaymentTxId && (
            <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
              <span className="shrink-0" style={{ color: '#64748B' }}>EXTERNAL PAYMENT TX ID</span>
              <span className="font-bold tabular-nums text-right break-all min-w-0" style={{ color: '#0F172A' }}>
                {receipt.externalPaymentTxId}
              </span>
            </div>
          )}

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>লেনদেনের তারিখ ও সময়</span>
            <span className="font-semibold text-right min-w-0 break-words" style={{ color: '#0F172A' }}>
              {formatBanglaDate(receipt.transactionDate)} · {formatBanglaTime(receipt.transactionTime)}
            </span>
          </div>

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>হিসাব তৈরির সময়</span>
            <span className="font-medium text-right min-w-0 break-words" style={{ color: '#0F172A' }}>
              {formatFirestoreTimestampDhaka(transaction?.createdAt ?? receipt.generatedAt)}
            </span>
          </div>

          <div className="flex justify-between gap-3 py-1" style={{ borderBottom: '1px solid #F1F5F9' }}>
            <span className="shrink-0" style={{ color: '#64748B' }}>রসিদ তৈরি হয়েছে</span>
            <span className="font-medium text-right min-w-0 break-words" style={{ color: '#0F172A' }}>
              {formatFirestoreTimestampDhaka(receipt.generatedAt)}
            </span>
          </div>

          {receipt.description && (
            <div className="pt-1">
              <p className="text-[11px]" style={{ color: '#64748B' }}>
                বিবরণ
              </p>
              <p className="text-xs font-medium mt-0.5 leading-relaxed" style={{ color: '#0F172A' }}>
                {receipt.description}
              </p>
            </div>
          )}
        </div>

        {/* QR Verification Block (Safe pure hex styles for html-to-image PDF & print) */}
        {qrInfo && (
          <div
            className="rounded-[16px] p-3 flex items-center justify-between gap-3"
            style={{
              backgroundColor: '#F0F9FF',
              border: '1px solid #BAE6FD',
            }}
          >
            <div className="min-w-0 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#0369A1' }}>
                QR ভেরিফিকেশন কোড
              </p>
              <p className="text-sm font-extrabold tabular-nums" style={{ color: '#0F172A' }}>
                {qrInfo.verifyCode}
              </p>
              <p className="text-[10px] leading-snug" style={{ color: '#475569' }}>
                টাকার ডায়েরি অ্যাপে QR স্ক্যান করে বা রসিদ নম্বর দিয়ে আসল রসিদ যাচাই করা যাবে।
              </p>
            </div>
            <img
              src={qrInfo.qrDataUrl}
              alt="রসিদ QR কোড"
              className="w-20 h-20 rounded-[10px] shrink-0 object-contain"
              style={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #E2E8F0',
                padding: '4px',
              }}
            />
          </div>
        )}

        {/* Mandatory Disclaimer */}
        <div
          className="rounded-[14px] p-3 flex items-start gap-2 text-[11px] leading-relaxed"
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            color: '#64748B',
          }}
        >
          <img
            src="/assets/aistudio/insurance_872c4445.png"
            alt="সতর্কীকরণ"
            className="w-4 h-4 shrink-0 mt-0.5 object-contain"
          />
          <p>
            সতর্কীকরণ: এটি টাকার ডায়েরি ব্যবহারকারীর ব্যক্তিগত হিসাব সংরক্ষণের জন্য তৈরি ডিজিটাল রসিদ; এটি কোনো ব্যাংক বা মোবাইল ফিন্যান্সিয়াল সার্ভিসের অফিসিয়াল রসিদ নয়।
          </p>
        </div>
      </div>

      {/* Interactive QR Verification Controls (Not included in PDF/print) */}
      {qrInfo && (
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(qrInfo.payload).then(() => {
                setCopiedQr(true);
                onNotify('QR ভেরিফিকেশন কোড কপি হয়েছে!', 'success');
                setTimeout(() => setCopiedQr(false), 2000);
              });
            }}
            className="min-h-[42px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#0F172A] font-bold text-xs flex items-center justify-center gap-1.5"
          >
            {copiedQr ? (
              <Check className="w-3.5 h-3.5 text-[#10B981]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#0284C7]" />
            )}
            <span>{copiedQr ? 'কপি হয়েছে' : 'QR কোড কপি'}</span>
          </button>

          {onVerifyReceipt && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onVerifyReceipt(qrInfo.payload);
              }}
              className="min-h-[42px] px-3 rounded-[16px] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] text-[#065F46] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>রসিদ যাচাই করুন</span>
            </button>
          )}
        </div>
      )}
    </ActionSheet>
  );
};
