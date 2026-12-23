import type { CategoryRecord, PaymentMethod, TransactionType } from '../types';
import { getDhakaNow, toEnglishDigits, toMinorUnits } from './formatters';

export interface ParsedAutoTransaction {
  transactionType: TransactionType;
  amountMinor: number;
  amountInput: string;
  categoryId: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  transactionTime: string;
  description: string;
  collegeReceiptSerial: string;
  externalPaymentTxId: string;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

const INCOME_KEYWORDS = [
  'আয়',
  'ইনকাম',
  'পেলাম',
  'পাইছি',
  'পাওয়া',
  'দিয়েছে',
  'দিছে',
  'পাঠিয়েছে',
  'পাঠাইছে',
  'পাঠালো',
  'বেতন',
  'টিউশনি',
  'টিউশন',
  'বৃত্তি',
  'উপবৃত্তি',
  'বোনাস',
  'সালামি',
  'উপহার',
  'লাভ',
  'ফেরত পেলাম',
  'আদায়',
  'আব্বু',
  'আম্মু',
  'বাবা',
  'মা ',
  'ভাইয়া',
  'বড় ভাই',
  'income',
  'received',
  'got',
  'salary',
  'tuition',
  'stipend',
  'scholarship',
  'bonus',
];

const EXPENSE_KEYWORDS = [
  'খরচ',
  'ব্যয়',
  'দিলাম',
  'দিয়েছি',
  'দিছি',
  'কিনলাম',
  'কিনেছি',
  'কিনছি',
  'খেলাম',
  'খেয়েছি',
  'ভাড়া',
  'বিল',
  'ফি',
  'পরিশোধ',
  'জমা',
  'রিচার্জ',
  'ফ্লেক্সি',
  'পাঠালাম',
  'কেনা',
  'বাজার',
  'টিকিট',
  'ডাক্তার',
  'ওষুধ',
  'ফটোকপি',
  'প্রিন্ট',
  'নাস্তা',
  'ভাত',
  'চা',
  'কফি',
  'expense',
  'spent',
  'paid',
  'bought',
  'fee',
  'bill',
  'rent',
  'recharge',
];

const CATEGORY_HINTS: Array<{
  keywords: string[];
  preferredNames: string[];
  suggestedType?: TransactionType;
}> = [
  {
    keywords: [
      'কলেজ',
      'সেমিস্টার',
      'ভর্তি',
      'ফরম',
      'ফর্ম',
      'পরীক্ষা',
      'ল্যাব',
      'সেশন',
      'রেজিস্ট্রেশন',
      'এডমিট',
      'ফি',
      'college',
      'semester',
      'exam fee',
    ],
    preferredNames: ['কলেজ ফি', 'সেমিস্টার ফি', 'পরীক্ষার ফি', 'ভর্তি ফি'],
    suggestedType: 'expense',
  },
  {
    keywords: [
      'রিকশা',
      'অটো',
      'ভ্যান',
      'ইজিবাইক',
      'সিএনজি',
      'বাস',
      'যাতায়াত',
      'গাড়ি',
      'ট্রেন',
      'উবার',
      'পাঠাও',
      'ভাড়া',
      'transport',
      'bus',
      'rickshaw',
    ],
    preferredNames: ['রিকশা ভাড়া', 'বাস ভাড়া', 'যাতায়াত'],
    suggestedType: 'expense',
  },
  {
    keywords: [
      'খাবার',
      'ভাত',
      'নাস্তা',
      'চা',
      'কফি',
      'বিরিয়ানি',
      'হোটেল',
      'রেস্টুরেন্ট',
      'ডাল',
      'মাছ',
      'মাংস',
      'রুটি',
      'সিঙ্গারা',
      'সমুচা',
      'পানি',
      'লাঞ্চ',
      'ডিনার',
      'ব্রেকফাস্ট',
      'মিষ্টি',
      'ফল',
      'বাজার',
      'food',
      'lunch',
      'dinner',
      'snack',
      'meal',
    ],
    preferredNames: ['খাবার'],
    suggestedType: 'expense',
  },
  {
    keywords: [
      'বই',
      'খাতা',
      'কলম',
      'পেন্সিল',
      'নোট',
      'শীট',
      'শিট',
      'ফটোকপি',
      'প্রিন্ট',
      'স্টেশনারি',
      'ক্যালকুলেটর',
      'ব্যাগ',
      'book',
      'pen',
      'print',
      'photocopy',
    ],
    preferredNames: ['শিক্ষা উপকরণ'],
    suggestedType: 'expense',
  },
  {
    keywords: [
      'এমবি',
      'ডাটা',
      'ডেটা',
      'ইন্টারনেট',
      'নেট',
      'ওয়াইফাই',
      'wifi',
      'broadband',
      'internet',
      'gb',
      'mb',
    ],
    preferredNames: ['ইন্টারনেট'],
    suggestedType: 'expense',
  },
  {
    keywords: ['রিচার্জ', 'ফ্লেক্সি', 'ফ্লেক্সিলোড', 'সিম', 'মিনিট', 'টকটাইম', 'recharge'],
    preferredNames: ['মোবাইল রিচার্জ'],
    suggestedType: 'expense',
  },
  {
    keywords: ['ওষুধ', 'ডাক্তার', 'চিকিৎসা', 'ফার্মেসি', 'মেডিসিন', 'হাসপাতাল', 'টেস্ট', 'medicine', 'doctor'],
    preferredNames: ['চিকিৎসা'],
    suggestedType: 'expense',
  },
  {
    keywords: ['হোস্টেল', 'মেস', 'রুম ভাড়া', 'বাসা ভাড়া', 'সিট ভাড়া', 'বিদ্যুৎ', 'গ্যাস', 'hostel', 'mess', 'rent'],
    preferredNames: ['হোস্টেল / মেস'],
    suggestedType: 'expense',
  },
  {
    keywords: ['টিউশনি', 'টিউশন', 'প্রাইভেট', 'ছাত্র', 'পড়ানো', 'tuition'],
    preferredNames: ['টিউশনি'],
    suggestedType: 'income',
  },
  {
    keywords: ['উপবৃত্তি', 'বৃত্তি', 'স্কলারশিপ', 'stipend', 'scholarship'],
    preferredNames: ['উপবৃত্তি'],
    suggestedType: 'income',
  },
  {
    keywords: ['বাবা', 'আব্বু', 'মা', 'আম্মু', 'পরিবার', 'বাসা থেকে', 'ভাই', 'বোনের', 'পারিবারিক', 'family'],
    preferredNames: ['পারিবারিক সহায়তা'],
    suggestedType: 'income',
  },
  {
    keywords: ['ফ্রিল্যান্স', 'ফ্রিল্যান্সিং', 'কাজ', 'প্রজেক্ট', 'ডিজাইন', 'freelance', 'project'],
    preferredNames: ['ফ্রিল্যান্সিং'],
    suggestedType: 'income',
  },
];

const BANGLA_NUMBER_PHRASES: Array<[RegExp, number]> = [
  [/দেড়\s*লক্ষ|দেড়\s*লাখ/i, 150000],
  [/আড়াই\s*লক্ষ|আড়াই\s*লাখ/i, 250000],
  [/দেড়\s*হাজার/i, 1500],
  [/আড়াই\s*হাজার/i, 2500],
  [/সাড়ে\s*তিন\s*হাজার/i, 3500],
  [/সাড়ে\s*চার\s*হাজার/i, 4500],
  [/সাড়ে\s*পাঁচ\s*হাজার/i, 5500],
  [/দেড়\s*শ(?:ত)?/i, 150],
  [/আড়াই\s*শ(?:ত)?/i, 250],
];

const SINGLE_WORDS: Record<string, number> = {
  এক: 1,
  দুই: 2,
  দু: 2,
  তিন: 3,
  চার: 4,
  পাঁচ: 5,
  ছয়: 6,
  সাত: 7,
  আট: 8,
  নয়: 9,
  দশ: 10,
  এগারো: 11,
  বারো: 12,
  তেরো: 13,
  চৌদ্দ: 14,
  পনেরো: 15,
  ষোলো: 16,
  সতেরো: 17,
  আঠারো: 18,
  উনিশ: 19,
  বিশ: 20,
  পঁচিশ: 25,
  ত্রিশ: 30,
  পঁয়ত্রিশ: 35,
  চল্লিশ: 40,
  পঁয়তাল্লিশ: 45,
  পঞ্চাশ: 50,
  ষাট: 60,
  সত্তর: 70,
  পঁচাত্তর: 75,
  আশি: 80,
  নব্বই: 90,
};

function shiftDhakaDate(baseDate: string, deltaDays: number): string {
  const dt = new Date(`${baseDate}T12:00:00+06:00`);
  dt.setDate(dt.getDate() + deltaDays);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function parseBanglaWordAmount(text: string): number {
  for (const [regex, val] of BANGLA_NUMBER_PHRASES) {
    if (regex.test(text)) return val;
  }

  // Compound e.g. "দুই হাজার পাঁচ শত" / "পাঁচশ" / "দশ হাজার" / "পাঁচ শত"
  let total = 0;
  let matched = false;
  let working = text;

  const lakhMatch = working.match(
    /(এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ)\s*(?:লক্ষ|লাখ)/i
  );
  if (lakhMatch) {
    total += (SINGLE_WORDS[lakhMatch[1]] ?? 0) * 100000;
    working = working.replace(lakhMatch[0], ' ');
    matched = true;
  }

  const thousandMatch = working.match(
    /(এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ|এগারো|বারো|তেরো|চৌদ্দ|পনেরো|ষোলো|সতেরো|আঠারো|উনিশ|বিশ|পঁচিশ|ত্রিশ|চল্লিশ|পঞ্চাশ)\s*হাজার/i
  );
  if (thousandMatch) {
    total += (SINGLE_WORDS[thousandMatch[1]] ?? 0) * 1000;
    working = working.replace(thousandMatch[0], ' ');
    matched = true;
  }

  const hundredMatch = working.match(
    /(এক|দুই|দু|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়)\s*(?:শত|শো|শ)(?![া-ৌ])/i
  );
  if (hundredMatch) {
    total += (SINGLE_WORDS[hundredMatch[1]] ?? 0) * 100;
    working = working.replace(hundredMatch[0], ' ');
    matched = true;
  }

  for (const [word, val] of Object.entries(SINGLE_WORDS)) {
    const unitRegex = new RegExp(`(?:^|\\s)${word}(?=\\s*(?:টাকা|tk|bdt|$|\\s))`, 'i');
    if (unitRegex.test(working)) {
      total += val;
      matched = true;
      break;
    }
  }

  return matched ? total : 0;
}

function extractAmount(rawText: string): number {
  const en = toEnglishDigits(rawText);

  // Strip explicit dates & serial/trx tokens so numbers inside dates aren't misread as amounts
  const sanitized = en
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?\b/g, ' ')
    .replace(/(?:সিরিয়াল|serial|sl|trxid|trx|txid)\s*[:#-]?\s*[a-z0-9-]+/gi, ' ');

  // 1. Numeric with multiplier: e.g. "2.5k", "2.5 হাজার", "5 শত"
  const multMatch = sanitized.match(/(\d+(?:,\d+)*(?:\.\d+)?)\s*(k|হাজার|লক্ষ|লাখ|শত|শো)/i);
  if (multMatch) {
    const base = Number(multMatch[1].replace(/,/g, ''));
    const unit = multMatch[2].toLowerCase();
    if (Number.isFinite(base) && base > 0) {
      if (unit === 'k' || unit === 'হাজার') return Math.round(base * 1000 * 100);
      if (unit === 'লক্ষ' || unit === 'লাখ') return Math.round(base * 100000 * 100);
      if (unit === 'শত' || unit === 'শো') return Math.round(base * 100 * 100);
    }
  }

  // 2. Number adjacent to currency word (৳, টাকা, tk, bdt)
  const currencyBefore = sanitized.match(/(?:৳|tk\.?|bdt)\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)/i);
  if (currencyBefore) {
    return toMinorUnits(currencyBefore[1]);
  }
  const currencyAfter = sanitized.match(/(\d+(?:,\d+)*(?:\.\d{1,2})?)\s*(?:৳|টাকা|টাকায়|tk\.?|bdt)/i);
  if (currencyAfter) {
    return toMinorUnits(currencyAfter[1]);
  }

  // 3. Plain Bangla word numbers
  const wordVal = parseBanglaWordAmount(rawText);
  if (wordVal > 0) {
    return Math.round(wordVal * 100);
  }

  // 4. First standalone reasonable number
  const anyNum = sanitized.match(/\b(\d+(?:,\d+)*(?:\.\d{1,2})?)\b/);
  if (anyNum) {
    return toMinorUnits(anyNum[1]);
  }

  return 0;
}

function detectPaymentMethod(textLower: string): PaymentMethod {
  if (/বিকাশ|bkash|b-kash/.test(textLower)) return 'বিকাশ';
  if (/রকেট|rocket/.test(textLower)) return 'রকেট';
  if (/ব্যাংক|bank|কার্ড|card|atm|চেক|cheque/.test(textLower)) return 'ব্যাংক';
  if (/নগদ\s*(টাকা|অর্থ|ক্যাশ)|নগদে\s*(দিলাম|দিছি|নিলাম|পেলাম|কিনলাম|খরচ|পরিশোধ)|ক্যাশ|cash|হাতে\s*টাকা/.test(textLower)) {
    return 'নগদ টাকা';
  }
  if (/নগদ|nagad/.test(textLower)) return 'নগদ';
  return 'নগদ টাকা';
}

function detectDate(rawText: string, todayDhaka: string): string {
  const enLower = toEnglishDigits(rawText).toLowerCase();

  if (/গতকাল|গত\s*কাল|yesterday/.test(enLower)) {
    return shiftDhakaDate(todayDhaka, -1);
  }
  if (/পরশু|গত\s*পরশু/.test(enLower)) {
    return shiftDhakaDate(todayDhaka, -2);
  }

  // YYYY-MM-DD
  const isoMatch = enLower.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${isoMatch[1]}-${m}-${d}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = enLower.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    return `${dmyMatch[3]}-${m}-${d}`;
  }

  return todayDhaka;
}

export function parseAutoTransactionText(
  rawInput: string,
  categories: CategoryRecord[],
  fallbackType: TransactionType = 'expense'
): ParsedAutoTransaction {
  const text = rawInput.trim();
  const lower = text.toLowerCase();
  const now = getDhakaNow();
  const warnings: string[] = [];

  // 1. Score Income vs Expense
  let incomeScore = 0;
  let expenseScore = 0;
  for (const kw of INCOME_KEYWORDS) {
    if (lower.includes(kw)) incomeScore += 1;
  }
  for (const kw of EXPENSE_KEYWORDS) {
    if (lower.includes(kw)) expenseScore += 1;
  }

  // Explicit contextual overrides
  if (/টিউশনি\s*থেকে|বেতন\s*পেলাম|বৃত্তি\s*পেলাম|উপবৃত্তি\s*পেলাম|টাকা\s*পেলাম|বাসা\s*থেকে\s*পাঠ/.test(lower)) {
    incomeScore += 3;
  }
  if (/টিউশনি\s*ফি|কলেজ\s*ফি|সেমিস্টার\s*ফি|পরীক্ষার?\s*ফি|ভাড়া\s*দিলাম|খরচ\s*হয়েছে|খরচ\s*করলাম/.test(lower)) {
    expenseScore += 3;
  }

  let detectedType: TransactionType = fallbackType;
  if (incomeScore > expenseScore) detectedType = 'income';
  else if (expenseScore > incomeScore) detectedType = 'expense';

  // 2. Category match against active user categories first, then hint map
  const activeCats = categories.filter((c) => c.status === 'active');
  let matchedCategory: CategoryRecord | undefined;

  // Direct category name inclusion
  matchedCategory = activeCats.find((c) => lower.includes(c.categoryName.toLowerCase()));

  if (!matchedCategory) {
    for (const hint of CATEGORY_HINTS) {
      if (hint.keywords.some((kw) => lower.includes(kw))) {
        if (incomeScore === expenseScore && hint.suggestedType) {
          detectedType = hint.suggestedType;
        }
        matchedCategory = activeCats.find((c) =>
          hint.preferredNames.some(
            (pref) =>
              c.categoryName === pref ||
              c.categoryName.toLowerCase().includes(pref.toLowerCase())
          )
        );
        if (matchedCategory) {
          detectedType = matchedCategory.categoryType;
          break;
        }
        // Fallback category name if user archived/deleted default
        const fallbackName = hint.preferredNames[0];
        if (fallbackName) {
          matchedCategory = {
            categoryId: 'cat_auto_matched',
            userId: '',
            categoryName: fallbackName,
            categoryType: hint.suggestedType ?? detectedType,
            icon: 'Tag',
            status: 'active',
            createdAt: null,
          };
          break;
        }
      }
    }
  } else {
    detectedType = matchedCategory.categoryType;
  }

  if (!matchedCategory) {
    matchedCategory =
      activeCats.find(
        (c) =>
          c.categoryType === detectedType &&
          c.categoryName.includes('অন্যান্য')
      ) ??
      activeCats.find((c) => c.categoryType === detectedType);
  }

  const categoryId = matchedCategory?.categoryId ?? 'cat_general';
  const categoryName =
    matchedCategory?.categoryName ??
    (detectedType === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য');

  // 3. Amount
  const amountMinor = extractAmount(text);
  const amountInput = amountMinor > 0 ? String(amountMinor / 100) : '';
  if (amountMinor <= 0) {
    warnings.push('টাকার পরিমাণ স্পষ্ট বোঝা যায়নি — সংখ্যায় টাকার পরিমাণ লিখুন।');
  }

  // 4. Payment Method, Date, Time, Serial & External Tx ID
  const paymentMethod = detectPaymentMethod(lower);
  const transactionDate = detectDate(text, now.date);
  const transactionTime = now.time;

  const en = toEnglishDigits(text);
  const serialMatch = en.match(/(?:সিরিয়াল|serial|sl(?:\s*no)?)\s*[:#-]?\s*([A-Za-z0-9-]{2,40})/i);
  const collegeReceiptSerial = serialMatch ? serialMatch[1].trim() : '';

  const txIdMatch = en.match(/(?:trxid|trx|txid|ট্রানজেকশন\s*আইডি)\s*[:#-]?\s*([A-Za-z0-9-]{4,50})/i);
  const externalPaymentTxId = txIdMatch ? txIdMatch[1].trim() : '';

  // 5. Description
  const description = text.length > 160 ? `${text.slice(0, 157)}...` : text;

  const confidence: ParsedAutoTransaction['confidence'] =
    amountMinor > 0 && (incomeScore > 0 || expenseScore > 0 || matchedCategory?.categoryId !== 'cat_general')
      ? 'high'
      : amountMinor > 0
      ? 'medium'
      : 'low';

  return {
    transactionType: detectedType,
    amountMinor,
    amountInput,
    categoryId,
    categoryName,
    paymentMethod,
    transactionDate,
    transactionTime,
    description,
    collegeReceiptSerial,
    externalPaymentTxId,
    confidence,
    warnings,
  };
}
