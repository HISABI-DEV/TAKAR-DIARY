import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type {
  BudgetRecord,
  CollegeFeeRecord,
  LoanRecord,
  TransactionRecord,
  UserProfile,
} from '../types';
import { formatBDT } from './formatters';

export async function exportElementToBanglaPDF(
  element: HTMLElement,
  fileName: string
): Promise<Blob> {
  // Wait for ShohidShafkatSamir font to be ready before rasterizing
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const dataUrl = await toPng(element, {
    quality: 1,
    pixelRatio: 3,
    backgroundColor: '#F8FAFC',
    cacheBust: true,
  });

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('রসিদ ছবিতে রূপান্তর করা যায়নি।'));
    img.src = dataUrl;
  });

  const pxWidth = img.width;
  const pxHeight = img.height;
  const pdfWidthMm = 210; // A4 width
  const marginMm = 12;
  const contentWidthMm = pdfWidthMm - marginMm * 2;
  const contentHeightMm = (pxHeight * contentWidthMm) / pxWidth;
  const pdfHeightMm = Math.max(297, contentHeightMm + marginMm * 2);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pdfWidthMm, pdfHeightMm],
  });

  pdf.setFillColor(248, 250, 252);
  pdf.rect(0, 0, pdfWidthMm, pdfHeightMm, 'F');
  pdf.addImage(dataUrl, 'PNG', marginMm, marginMm, contentWidthMm, contentHeightMm);

  pdf.save(fileName);
  return pdf.output('blob');
}

export function exportTransactionsCSV(transactions: TransactionRecord[], fileName: string): void {
  const headers = [
    'Receipt Number',
    'Transaction ID',
    'Type',
    'Category',
    'Amount (BDT)',
    'Payment Method',
    'External Payment TxID',
    'Transaction Date',
    'Transaction Time',
    'Description',
    'Note',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = transactions.map((tx) => [
    tx.receiptNumber,
    tx.transactionId,
    tx.transactionType === 'income' ? 'আয়' : 'ব্যয়',
    tx.categoryName,
    (tx.amountMinor / 100).toFixed(2),
    tx.paymentMethod,
    tx.externalPaymentTxId || '',
    tx.transactionDate,
    tx.transactionTime,
    tx.description || '',
    tx.note || '',
  ]);

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, fileName);
}

export function exportBackupJSON(payload: {
  profile: UserProfile | null;
  transactions: TransactionRecord[];
  collegeFees: CollegeFeeRecord[];
  budgets?: BudgetRecord[];
  loans?: LoanRecord[];
}): void {
  const backup = {
    app: 'TAKAR DIARY',
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: payload.profile
      ? {
          fullName: payload.profile.fullName,
          phoneNumber: payload.profile.phoneNumber,
          institutionName: payload.profile.institutionName,
          openingBalanceMinor: payload.profile.openingBalanceMinor,
        }
      : null,
    summary: {
      totalTransactions: payload.transactions.length,
      totalCollegeFees: payload.collegeFees.length,
      totalBudgets: payload.budgets?.length ?? 0,
      totalLoans: payload.loans?.length ?? 0,
      totalIncomeFormatted: formatBDT(
        payload.transactions
          .filter((t) => t.transactionType === 'income')
          .reduce((acc, t) => acc + t.amountMinor, 0)
      ),
      totalExpenseFormatted: formatBDT(
        payload.transactions
          .filter((t) => t.transactionType === 'expense')
          .reduce((acc, t) => acc + t.amountMinor, 0)
      ),
    },
    transactions: payload.transactions,
    collegeFees: payload.collegeFees,
    budgets: payload.budgets ?? [],
    loans: payload.loans ?? [],
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `takar-diary-backup-${dateTag}.json`);
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
