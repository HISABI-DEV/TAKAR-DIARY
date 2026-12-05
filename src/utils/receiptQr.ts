import QRCode from 'qrcode';
import type { ReceiptRecord, TransactionRecord } from '../types';
import { sha256Hex } from './formatters';

export interface ParsedReceiptQr {
  isStructuredQr: boolean;
  receiptNumber?: string;
  transactionId?: string;
  amountMinor?: number;
  transactionDate?: string;
  receiptType?: string;
  verifyCode?: string;
  rawTrimmed: string;
}

export interface ReceiptVerificationResult {
  matched: boolean;
  tampered: boolean;
  receipt?: ReceiptRecord;
  transaction?: TransactionRecord;
  verifyCode?: string;
  reason: string;
}

export async function computeReceiptVerifyCode(receipt: {
  receiptNumber: string;
  transactionId: string;
  amountMinor: number;
  transactionDate: string;
}): Promise<string> {
  const digest = await sha256Hex(
    `takar-diary:${receipt.receiptNumber}:${receipt.transactionId}:${Math.round(receipt.amountMinor)}:${receipt.transactionDate}`
  );
  return digest.slice(0, 8).toUpperCase();
}

export function buildReceiptQrPayload(receipt: ReceiptRecord, verifyCode: string): string {
  return [
    'TD1',
    receipt.receiptNumber,
    receipt.transactionId,
    Math.round(receipt.amountMinor),
    receipt.transactionDate,
    receipt.receiptType,
    verifyCode,
  ].join('|');
}

export async function generateReceiptQrDataUrl(receipt: ReceiptRecord): Promise<{
  qrDataUrl: string;
  verifyCode: string;
  payload: string;
}> {
  const verifyCode = await computeReceiptVerifyCode(receipt);
  const payload = buildReceiptQrPayload(receipt, verifyCode);
  const qrDataUrl = await QRCode.toDataURL(payload, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
  return { qrDataUrl, verifyCode, payload };
}

export function parseReceiptLookupInput(raw: string): ParsedReceiptQr {
  const trimmed = raw.trim();
  if (trimmed.startsWith('TD1|')) {
    const parts = trimmed.split('|');
    if (parts.length >= 7) {
      const parsedAmount = Number(parts[3]);
      return {
        isStructuredQr: true,
        receiptNumber: parts[1]?.trim(),
        transactionId: parts[2]?.trim(),
        amountMinor: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
        transactionDate: parts[4]?.trim(),
        receiptType: parts[5]?.trim(),
        verifyCode: parts[6]?.trim().toUpperCase(),
        rawTrimmed: trimmed,
      };
    }
  }
  return {
    isStructuredQr: false,
    rawTrimmed: trimmed,
  };
}

export async function verifyReceiptInput(
  rawInput: string,
  receipts: ReceiptRecord[],
  transactions: TransactionRecord[]
): Promise<ReceiptVerificationResult> {
  const parsed = parseReceiptLookupInput(rawInput);
  if (!parsed.rawTrimmed) {
    return {
      matched: false,
      tampered: false,
      reason: 'যাচাই করতে রসিদ নম্বর, লেনদেন আইডি অথবা QR কোডের তথ্য দিন।',
    };
  }

  let foundReceipt: ReceiptRecord | undefined;

  if (parsed.isStructuredQr) {
    foundReceipt = receipts.find(
      (r) =>
        r.receiptNumber.toLowerCase() === (parsed.receiptNumber ?? '').toLowerCase() ||
        r.transactionId.toLowerCase() === (parsed.transactionId ?? '').toLowerCase()
    );
  } else {
    const q = parsed.rawTrimmed.toLowerCase();
    foundReceipt = receipts.find(
      (r) =>
        r.receiptNumber.toLowerCase() === q ||
        r.transactionId.toLowerCase() === q ||
        r.receiptId.toLowerCase() === q ||
        (r.collegeReceiptSerial && r.collegeReceiptSerial.toLowerCase() === q) ||
        (r.externalPaymentTxId && r.externalPaymentTxId.toLowerCase() === q)
    );
  }

  // Fallback check against transactions if receipt doc isn't synced yet
  if (!foundReceipt) {
    const q = (parsed.receiptNumber || parsed.transactionId || parsed.rawTrimmed).toLowerCase();
    const txMatch = transactions.find(
      (t) =>
        t.receiptNumber.toLowerCase() === q ||
        t.transactionId.toLowerCase() === q ||
        t.receiptId.toLowerCase() === q ||
        (t.collegeReceiptSerial && t.collegeReceiptSerial.toLowerCase() === q)
    );
    if (txMatch) {
      foundReceipt = {
        receiptId: txMatch.receiptId,
        transactionId: txMatch.transactionId,
        userId: txMatch.userId,
        receiptNumber: txMatch.receiptNumber,
        receiptType: txMatch.transactionType,
        amountMinor: txMatch.amountMinor,
        categoryName: txMatch.categoryName,
        paymentMethod: txMatch.paymentMethod,
        transactionDate: txMatch.transactionDate,
        transactionTime: txMatch.transactionTime,
        description: txMatch.description,
        externalPaymentTxId: txMatch.externalPaymentTxId,
        receiptFileUrl: txMatch.attachmentUrl,
        collegeReceiptSerial: txMatch.collegeReceiptSerial ?? '',
        generatedAt: txMatch.createdAt,
      };
    }
  }

  if (!foundReceipt) {
    return {
      matched: false,
      tampered: false,
      reason: 'আপনার অ্যাকাউন্টের রেকর্ডে এই রসিদ বা QR কোডের কোনো তথ্য পাওয়া যায়নি।',
    };
  }

  const expectedCode = await computeReceiptVerifyCode(foundReceipt);
  const linkedTx = transactions.find((t) => t.transactionId === foundReceipt.transactionId);

  if (parsed.isStructuredQr) {
    const codeMismatch = parsed.verifyCode !== expectedCode;
    const amountMismatch =
      typeof parsed.amountMinor === 'number' &&
      Math.round(parsed.amountMinor) !== Math.round(foundReceipt.amountMinor);
    const dateMismatch =
      parsed.transactionDate && parsed.transactionDate !== foundReceipt.transactionDate;

    if (codeMismatch || amountMismatch || dateMismatch) {
      return {
        matched: false,
        tampered: true,
        receipt: foundReceipt,
        transaction: linkedTx,
        verifyCode: expectedCode,
        reason: 'সতর্কতা: QR কোডের তথ্যের সাথে সংরক্ষিত রসিদের পরিমাণ বা তারিখ মিলছে না।',
      };
    }
  }

  return {
    matched: true,
    tampered: false,
    receipt: foundReceipt,
    transaction: linkedTx,
    verifyCode: expectedCode,
    reason: 'রসিদটি সফলভাবে যাচাই হয়েছে এবং আপনার সংরক্ষিত হিসাবের সাথে শতভাগ মিলেছে।',
  };
}
