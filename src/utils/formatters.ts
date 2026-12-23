import { Timestamp } from 'firebase/firestore';

const EN_TO_BN: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

const BN_TO_EN: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export const BANGLA_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const BANGLA_WEEKDAYS_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => EN_TO_BN[d] ?? d);
}

export function toEnglishDigits(value: string): string {
  return value.replace(/[০-৯]/g, (d) => BN_TO_EN[d] ?? d);
}

export function normalizeBDPhone(raw: string): string | null {
  const cleaned = toEnglishDigits(raw).replace(/[\s\-()]/g, '');
  let normalized = cleaned;
  if (normalized.startsWith('+880')) {
    normalized = '0' + normalized.slice(4);
  } else if (normalized.startsWith('880')) {
    normalized = '0' + normalized.slice(3);
  }
  if (!/^01[3-9][0-9]{8}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function phoneToInternalEmail(normalizedPhone: string): string {
  return `${normalizedPhone}@phone.takardiary.app`;
}

// Integer Minor Unit (Paisa) conversions — avoids JS floating-point precision loss
export function toMinorUnits(amountInput: string | number): number {
  const normalized = toEnglishDigits(String(amountInput)).replace(/[,৳\s]/g, '').trim();
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100);
}

export function fromMinorUnits(amountMinor: number): number {
  return Math.round(amountMinor) / 100;
}

export function formatBDT(amountMinor: number, options?: { showDecimals?: boolean; banglaDigits?: boolean }): string {
  const bangla = options?.banglaDigits ?? true;
  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(Math.round(amountMinor));
  const major = Math.floor(absMinor / 100);
  const minor = absMinor % 100;

  // Bangladeshi number grouping (e.g., 1,23,456)
  const majorStr = formatIndianGrouping(major);
  const showDecimals = options?.showDecimals ?? minor > 0;
  const combined = showDecimals ? `${majorStr}.${String(minor).padStart(2, '0')}` : majorStr;
  const formatted = `${isNegative ? '-' : ''}৳ ${combined}`;
  return bangla ? toBanglaDigits(formatted) : formatted;
}

function formatIndianGrouping(num: number): string {
  const s = String(num);
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped},${lastThree}`;
}

const BANGLA_0_TO_99: readonly string[] = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আঠাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

function integerToBanglaWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return BANGLA_0_TO_99[0];

  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  let rem = n % 10000000;
  if (crore > 0) {
    parts.push(`${integerToBanglaWords(crore)} কোটি`);
  }

  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakh > 0) {
    parts.push(`${BANGLA_0_TO_99[lakh] ?? integerToBanglaWords(lakh)} লক্ষ`);
  }

  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) {
    parts.push(`${BANGLA_0_TO_99[thousand] ?? integerToBanglaWords(thousand)} হাজার`);
  }

  const hundred = Math.floor(rem / 100);
  rem %= 100;
  if (hundred > 0) {
    parts.push(`${BANGLA_0_TO_99[hundred] ?? integerToBanglaWords(hundred)} শত`);
  }

  if (rem > 0) {
    parts.push(BANGLA_0_TO_99[rem] ?? String(rem));
  }

  return parts.join(' ');
}

export function formatBDTInBanglaWords(amountMinor: number): string {
  if (!Number.isFinite(amountMinor)) return 'শূন্য টাকা মাত্র';
  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(Math.round(amountMinor));
  const major = Math.floor(absMinor / 100);
  const paisa = absMinor % 100;

  const chunks: string[] = [];
  if (major > 0 || paisa === 0) {
    chunks.push(`${integerToBanglaWords(major)} টাকা`);
  }
  if (paisa > 0) {
    chunks.push(`${integerToBanglaWords(paisa)} পয়সা`);
  }

  const result = `${chunks.join(' ')} মাত্র`;
  return isNegative ? `ঋণাত্মক ${result}` : result;
}

export function getDhakaNow(): { date: string; time: string; timestamp: number } {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return {
    date: dateFmt.format(now),
    time: timeFmt.format(now),
    timestamp: now.getTime(),
  };
}

export function toDhakaTimestampMs(dateStr: string, timeStr: string): number {
  const iso = `${dateStr}T${timeStr}:00+06:00`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

export function formatBanglaDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const monthName = BANGLA_MONTHS[(m - 1 + 12) % 12] ?? '';
  return `${toBanglaDigits(d)} ${monthName}, ${toBanglaDigits(y)}`;
}

export function formatBanglaTime(timeStr: string): string {
  if (!/^\d{2}:\d{2}$/.test(timeStr)) return timeStr;
  const [hh, mm] = timeStr.split(':').map(Number);
  const period = hh >= 12 ? 'PM' : 'AM';
  const periodBn =
    hh < 5 ? 'রাত' : hh < 12 ? 'সকাল' : hh < 16 ? 'দুপুর' : hh < 19 ? 'বিকাল' : 'রাত';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${periodBn} ${toBanglaDigits(h12)}:${toBanglaDigits(String(mm).padStart(2, '0'))} ${period}`;
}

export function formatFirestoreTimestampDhaka(ts: unknown): string {
  let dateObj: Date | null = null;
  if (ts instanceof Timestamp) {
    dateObj = ts.toDate();
  } else if (ts && typeof ts === 'object' && 'seconds' in ts) {
    dateObj = new Date((ts as { seconds: number }).seconds * 1000);
  } else if (typeof ts === 'number') {
    dateObj = new Date(ts);
  } else if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) dateObj = new Date(parsed);
  }
  if (!dateObj) return 'সদ্য সংরক্ষিত';

  const dStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);
  const tStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dateObj);

  return `${formatBanglaDate(dStr)} · ${formatBanglaTime(tStr)}`;
}

export function generateUniqueIds(dateStr: string): {
  transactionId: string;
  receiptId: string;
  receiptNumber: string;
} {
  const compactDate = dateStr.replace(/-/g, '');
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  const suffix = rand.slice(0, 6);
  return {
    transactionId: `tx_${compactDate}_${rand.toLowerCase()}`,
    receiptId: `rc_${compactDate}_${rand.toLowerCase()}`,
    receiptNumber: `TD-${compactDate}-${suffix}`,
  };
}

export function generateSimpleId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function compressImageToDataUrl(file: File, maxWidth = 960, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}
