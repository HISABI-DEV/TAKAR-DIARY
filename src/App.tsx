import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  RefreshCw,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { ActionSheet } from './components/ActionSheet';
import { AuthScreen } from './components/AuthScreen';
import { BudgetAlertSheet, type BudgetAlertItem } from './components/BudgetAlertSheet';
import { BudgetManagerSheet } from './components/BudgetManagerSheet';
import { CollegeFeesView } from './components/CollegeFeesView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoansSheet } from './components/LoansSheet';
import { MoreView } from './components/MoreView';
import { DialpadProvider, useDialpad, useDialpadField } from './components/NumericDialpad';
import { ProfileView } from './components/ProfileView';
import { ReceiptVerifySheet } from './components/ReceiptVerifySheet';
import { ReceiptViewerSheet } from './components/ReceiptViewerSheet';
import { ReportsView } from './components/ReportsView';
import {
  TransactionFormSheet,
  type TransactionEntryMode,
} from './components/TransactionFormSheet';
import { TransactionsView } from './components/TransactionsView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  enqueueOfflineTransaction,
  loadOfflineQueue,
  markOfflineTransactionStatus,
  removeOfflineTransaction,
} from './lib/offlineQueue';
import { createTransactionWithReceipt } from './services/firestoreService';
import type {
  AppTab,
  AuditLogRecord,
  BudgetRecord,
  CategoryRecord,
  CollegeFeeRecord,
  LoanRecord,
  PendingOfflineTransaction,
  ReceiptRecord,
  TransactionRecord,
  TransactionType,
  UserProfile,
  UserSettings,
} from './types';
import {
  formatBanglaDate,
  formatBDT,
  getDhakaNow,
  sha256Hex,
  toBanglaDigits,
} from './utils/formatters';

function MainApp() {
  const isOnline = useOnlineStatus();
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [collegeFees, setCollegeFees] = useState<CollegeFeeRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [moreInitialSubSheet, setMoreInitialSubSheet] = useState<'settings' | null>(null);

  // Offline Queue State
  const [offlineQueue, setOfflineQueue] = useState<PendingOfflineTransaction[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncingRef = useRef(false);
  const receiptsRef = useRef<ReceiptRecord[]>([]);
  const transactionsRef = useRef<TransactionRecord[]>([]);

  // PIN Lock State
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');

  const pinUnlockDial = useDialpadField({
    id: 'app-pin-unlock',
    label: 'APP LOCK PIN',
    value: pinEntry,
    mode: 'digits',
    masked: true,
    maxLength: 4,
    fallbackInputMode: 'numeric',
    onChange: (val) => setPinEntry(val.replace(/\D/g, '').slice(0, 4)),
  });
  const dialpad = useDialpad();

  // Global Action Sheets
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('expense');
  const [txInitialMode, setTxInitialMode] = useState<TransactionEntryMode>('manual');
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);

  const [viewingReceipt, setViewingReceipt] = useState<ReceiptRecord | null>(null);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<TransactionRecord | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [budgetSheetOpen, setBudgetSheetOpen] = useState(false);
  const [budgetAlertOpen, setBudgetAlertOpen] = useState(false);
  const [customBudgetAlerts, setCustomBudgetAlerts] = useState<BudgetAlertItem[] | null>(null);
  const [loansSheetOpen, setLoansSheetOpen] = useState(false);
  const [verifyReceiptOpen, setVerifyReceiptOpen] = useState(false);
  const [verifyInitialQuery, setVerifyInitialQuery] = useState('');

  const queuedBudgetAlertRef = useRef<BudgetAlertItem[] | null>(null);

  // Toast Notification
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      setPinUnlocked(false);
      if (!user) {
        setProfile(null);
        setSettings(null);
        setTransactions([]);
        setCollegeFees([]);
        setReceipts([]);
        setCategories([]);
        setBudgets([]);
        setLoans([]);
        setAuditLogs([]);
        setDataLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Firestore Real-Time Listeners (strictly after auth is ready)
  useEffect(() => {
    if (!authReady || !authUser) return;
    const uid = authUser.uid;
    setDataLoading(true);
    setOfflineQueue(loadOfflineQueue(uid));

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as UserProfile);
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) setSettings(snap.data() as UserSettings);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/settings/preferences`)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TransactionRecord);
        list.sort((a, b) => b.transactionTimestamp - a.transactionTimestamp);
        setTransactions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubFees = onSnapshot(
      query(collection(db, 'collegeFees'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CollegeFeeRecord);
        list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        setCollegeFees(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'collegeFees')
    );

    const unsubReceipts = onSnapshot(
      query(collection(db, 'receipts'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ReceiptRecord);
        list.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
        setReceipts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'receipts')
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), where('userId', '==', uid)),
      (snap) => {
        setCategories(snap.docs.map((d) => d.data() as CategoryRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
    );

    const unsubBudgets = onSnapshot(
      query(collection(db, 'budgets'), where('userId', '==', uid)),
      (snap) => {
        setBudgets(snap.docs.map((d) => d.data() as BudgetRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'budgets')
    );

    const unsubLoans = onSnapshot(
      query(collection(db, 'loans'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as LoanRecord);
        list.sort((a, b) => b.loanDate.localeCompare(a.loanDate));
        setLoans(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'loans')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AuditLogRecord);
        list.reverse();
        setAuditLogs(list.slice(0, 60));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );

    return () => {
      unsubProfile();
      unsubSettings();
      unsubTx();
      unsubFees();
      unsubReceipts();
      unsubCategories();
      unsubBudgets();
      unsubLoans();
      unsubAudit();
    };
  }, [authReady, authUser]);

  useEffect(() => {
    receiptsRef.current = receipts;
  }, [receipts]);

  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);

  // Idempotent Offline Queue Sync when Online
  const syncPendingQueue = useCallback(async () => {
    if (!authUser || !isOnline || syncingRef.current) return;
    const queue = loadOfflineQueue(authUser.uid);
    if (queue.length === 0) return;

    syncingRef.current = true;
    setSyncingQueue(true);
    let syncedCount = 0;
    try {
      for (const item of queue) {
        try {
          markOfflineTransactionStatus(authUser.uid, item.idempotencyKey, 'syncing');
          const receiptId = item.idempotencyKey.replace(/^tx_/, 'rc_');
          const dateCompact = item.payload.transactionDate.replace(/-/g, '');
          const receiptNumber = `TD-${dateCompact}-${item.idempotencyKey.slice(-6).toUpperCase()}`;

          await createTransactionWithReceipt({
            userId: authUser.uid,
            ...item.payload,
            fixedIds: {
              transactionId: item.idempotencyKey,
              receiptId,
              receiptNumber,
            },
          });
          removeOfflineTransaction(authUser.uid, item.idempotencyKey);
          syncedCount += 1;
        } catch {
          markOfflineTransactionStatus(
            authUser.uid,
            item.idempotencyKey,
            'failed',
            'SYNC ব্যর্থ হয়েছে, পুনরায় চেষ্টা করা হবে'
          );
        }
      }
      setOfflineQueue(loadOfflineQueue(authUser.uid));
      if (syncedCount > 0) {
        notify(`ডেটা SYNC সম্পন্ন হয়েছে (${toBanglaDigits(syncedCount)}টি লেনদেন)!`, 'success');
      }
    } finally {
      syncingRef.current = false;
      setSyncingQueue(false);
    }
  }, [authUser, isOnline, notify]);

  useEffect(() => {
    if (isOnline && authUser) {
      void syncPendingQueue();
    }
  }, [isOnline, authUser, syncPendingQueue]);

  const dhakaDateNow = getDhakaNow().date;
  const activeCurrentMonthKey = dhakaDateNow.slice(0, 7);

  const computeBudgetAlerts = useCallback(
    (extraExpense?: { categoryName: string; transactionDate: string; amountMinor: number }): BudgetAlertItem[] => {
      const monthBudgets = budgets.filter((b) => b.monthKey === activeCurrentMonthKey);
      if (monthBudgets.length === 0) return [];
      let totalMonthExpense = 0;
      const catMap = new Map<string, number>();
      for (const tx of transactions) {
        if (tx.status === 'voided' || tx.transactionType !== 'expense') continue;
        if (!tx.transactionDate.startsWith(activeCurrentMonthKey)) continue;
        totalMonthExpense += tx.amountMinor;
        catMap.set(tx.categoryName, (catMap.get(tx.categoryName) ?? 0) + tx.amountMinor);
      }
      if (
        extraExpense &&
        extraExpense.amountMinor > 0 &&
        extraExpense.transactionDate.startsWith(activeCurrentMonthKey)
      ) {
        totalMonthExpense += extraExpense.amountMinor;
        catMap.set(
          extraExpense.categoryName,
          (catMap.get(extraExpense.categoryName) ?? 0) + extraExpense.amountMinor
        );
      }
      return monthBudgets
        .map((b) => {
          const spent =
            b.scope === 'overall' ? totalMonthExpense : (catMap.get(b.categoryName) ?? 0);
          const pct = b.limitMinor > 0 ? Math.round((spent / b.limitMinor) * 100) : 0;
          return { budget: b, spent, pct };
        })
        .filter((item) => item.pct >= item.budget.alertThresholdPct)
        .sort((a, b) => b.pct - a.pct);
    },
    [budgets, transactions, activeCurrentMonthKey]
  );

  const activeBudgetAlerts = React.useMemo(
    () => computeBudgetAlerts(),
    [computeBudgetAlerts]
  );

  // Show unacknowledged exceeded (>=100%) budget popup alert cleanly without spamming
  useEffect(() => {
    if (!authUser || dataLoading) return;
    if (settings?.notificationsEnabled === false) return;
    if (
      txSheetOpen ||
      viewingReceipt ||
      budgetSheetOpen ||
      loansSheetOpen ||
      verifyReceiptOpen ||
      budgetAlertOpen
    ) {
      return;
    }
    const exceeded = activeBudgetAlerts.filter((a) => a.pct >= 100);
    if (exceeded.length === 0) return;

    const storageKey = `takar_budget_over_ack_${authUser.uid}_${activeCurrentMonthKey}`;
    const signature = exceeded
      .map((a) => `${a.budget.budgetId}:${Math.floor(a.pct / 25) * 25}`)
      .sort()
      .join('|');

    try {
      const prevSig = localStorage.getItem(storageKey);
      if (prevSig === signature) return;
      localStorage.setItem(storageKey, signature);
    } catch {
      // Ignore storage failures
    }

    const timer = setTimeout(() => {
      setCustomBudgetAlerts(null);
      setBudgetAlertOpen(true);
    }, 550);
    return () => clearTimeout(timer);
  }, [
    authUser,
    dataLoading,
    settings?.notificationsEnabled,
    txSheetOpen,
    viewingReceipt,
    budgetSheetOpen,
    loansSheetOpen,
    verifyReceiptOpen,
    budgetAlertOpen,
    activeBudgetAlerts,
    activeCurrentMonthKey,
  ]);

  const handleQueueOffline = (item: {
    idempotencyKey: string;
    userId: string;
    payload: PendingOfflineTransaction['payload'];
  }) => {
    const next = enqueueOfflineTransaction(item.userId, {
      ...item,
      queuedAt: Date.now(),
      status: 'pending',
    });
    setOfflineQueue(next);
  };

  const handleOpenQuickAdd = (
    type: TransactionType,
    mode: TransactionEntryMode = 'manual'
  ) => {
    setEditingTx(null);
    setTxInitialType(type);
    setTxInitialMode(mode);
    setTxSheetOpen(true);
  };

  const handleEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setTxInitialType(tx.transactionType);
    setTxInitialMode('manual');
    setTxSheetOpen(true);
  };

  const handleSelectDashboardTx = (tx: TransactionRecord) => {
    const found = receipts.find((r) => r.receiptId === tx.receiptId);
    const receiptObj: ReceiptRecord = found ?? {
      receiptId: tx.receiptId,
      transactionId: tx.transactionId,
      userId: tx.userId,
      receiptNumber: tx.receiptNumber,
      receiptType: tx.transactionType,
      amountMinor: tx.amountMinor,
      categoryName: tx.categoryName,
      paymentMethod: tx.paymentMethod,
      transactionDate: tx.transactionDate,
      transactionTime: tx.transactionTime,
      description: tx.description,
      externalPaymentTxId: tx.externalPaymentTxId,
      receiptFileUrl: tx.attachmentUrl,
      collegeReceiptSerial: tx.collegeReceiptSerial ?? '',
      generatedAt: tx.createdAt,
    };
    setViewingReceipt(receiptObj);
    setViewingReceiptTx(tx);
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveTab('home');
    notify('নিরাপদে লগআউট সম্পন্ন হয়েছে।', 'success');
  };

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || !settings?.pinHash) return;
    const candidate = await sha256Hex(`${authUser.uid}:${pinEntry.trim()}`);
    if (candidate === settings.pinHash) {
      setPinUnlocked(true);
      setPinEntry('');
      setPinError('');
    } else {
      setPinError('ভুল PIN দিয়েছেন। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }
  };

  // Splash Loading State while checking Firebase Auth
  if (!authReady) {
    return (
      <div className="min-h-screen pearl-canvas flex flex-col items-center justify-center p-6 space-y-4">
        <div className="w-32 h-24 rounded-[22px] glass-card p-3 flex items-center justify-center animate-pulse">
          <img src="/assets/logo.png" alt="টাকার ডায়েরি" className="w-full h-full object-contain" />
        </div>
        <p className="text-sm font-bold text-[#0284C7]">টাকার ডায়েরি লোড হচ্ছে...</p>
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <AuthScreen onNotify={notify} />
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] max-w-sm w-[92%] glass-card rounded-[20px] px-4 py-3 flex items-center gap-2.5 shadow-lg">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-[#F43F5E] shrink-0" />
            )}
            <p className="text-xs font-bold text-[#0F172A]">{toast.msg}</p>
          </div>
        )}
      </>
    );
  }

  // Optional 4-digit PIN Lock Gate
  if (settings?.pinLockEnabled && settings.pinHash && !pinUnlocked) {
    return (
      <div
        className={`min-h-screen pearl-canvas flex items-center justify-center p-6 transition-[padding] duration-200 ${
          dialpad?.isOpen ? 'pb-[310px]' : ''
        }`}
      >
        <form
          onSubmit={(e) => void handlePinUnlock(e)}
          className="glass-card max-w-sm w-full rounded-[24px] p-7 text-center space-y-4"
        >
          <div className="mx-auto w-14 h-14 rounded-[18px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 p-2.5 flex items-center justify-center shadow-xs">
            <img
              src="/assets/aistudio/insurance_872c4445.png"
              alt="নিরাপত্তা লক"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">APP LOCK সক্রিয়</h1>
            <p className="text-xs text-[#64748B] mt-1">
              টাকার ডায়েরি খুলতে আপনার ৪ সংখ্যার PIN দিন
            </p>
          </div>
          {pinError && <p className="text-xs font-bold text-[#F43F5E]">{pinError}</p>}
          <input
            type="password"
            maxLength={4}
            value={pinEntry}
            onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
            {...pinUnlockDial.inputProps}
            className="w-full min-h-[52px] text-center text-2xl tracking-[0.6em] font-bold rounded-[18px] bg-white/80 border border-white/90 text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-[18px] sky-white-gradient text-white font-bold text-sm"
          >
            আনলক করুন
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="text-xs font-semibold text-[#0284C7] hover:underline"
          >
            অন্য অ্যাকাউন্টে লগইন করুন
          </button>
        </form>
      </div>
    );
  }

  const navItems: Array<{ id: AppTab; label: string; renderIcon: (active: boolean) => React.ReactNode }> = [
    {
      id: 'home',
      label: 'হোম',
      renderIcon: (active) => (
        <span
          className={`w-6 h-6 rounded-lg flex items-center justify-center p-0.5 transition-colors ${
            active ? 'bg-white/95 shadow-xs' : 'bg-white/75'
          }`}
        >
          <img
            src="/assets/aistudio/3d-house_4f0620d7.png"
            alt="হোম"
            className="w-full h-full object-contain"
          />
        </span>
      ),
    },
    {
      id: 'transactions',
      label: 'লেনদেন',
      renderIcon: (active) => (
        <span
          className={`w-6 h-6 rounded-lg flex items-center justify-center p-0.5 transition-colors ${
            active ? 'bg-white/95 shadow-xs' : 'bg-white/75'
          }`}
        >
          <img
            src="/assets/aistudio/transaction-history_58d27f80.png"
            alt="লেনদেন"
            className="w-full h-full object-contain"
          />
        </span>
      ),
    },
    {
      id: 'college',
      label: 'কলেজ ফি',
      renderIcon: (active) => (
        <span
          className={`w-6 h-6 rounded-lg flex items-center justify-center p-0.5 transition-colors ${
            active ? 'bg-white/95 shadow-xs' : 'bg-white/75'
          }`}
        >
          <img
            src="/assets/aistudio/scholarship_50a42429.png"
            alt="কলেজ ফি"
            className="w-full h-full object-contain"
          />
        </span>
      ),
    },
    {
      id: 'reports',
      label: 'রিপোর্ট',
      renderIcon: (active) => (
        <span
          className={`w-6 h-6 rounded-lg flex items-center justify-center p-0.5 transition-colors ${
            active ? 'bg-white/95 shadow-xs' : 'bg-white/75'
          }`}
        >
          <img
            src="/assets/aistudio/report_33cbcdde.png"
            alt="রিপোর্ট"
            className="w-full h-full object-contain"
          />
        </span>
      ),
    },
    {
      id: 'more',
      label: 'আরও',
      renderIcon: (active) => (
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center p-0.5 transition-colors ${
            active ? 'bg-white/95 shadow-xs' : 'bg-white/75'
          }`}
        >
          <img
            src="/assets/aistudio/more_041c990e.png"
            alt="আরও"
            className="w-full h-full object-contain"
          />
        </span>
      ),
    },
  ];

  const unpaidFees = collegeFees.filter((f) => f.remainingDueMinor > 0);
  const dhakaNow = getDhakaNow();

  const dueLoans = loans.filter(
    (l) => l.remainingAmountMinor > 0 && l.dueDate && l.dueDate <= dhakaNow.date
  );

  const openReceiptById = (receiptId: string) => {
    setTimeout(() => {
      const found = receiptsRef.current.find((r) => r.receiptId === receiptId);
      if (found) {
        const linkedTx =
          transactionsRef.current.find((t) => t.receiptId === receiptId) ?? null;
        setViewingReceipt(found);
        setViewingReceiptTx(linkedTx);
      }
    }, 400);
  };

  return (
    <div
      className={`min-h-screen pearl-canvas transition-[padding] duration-200 ${
        dialpad?.isOpen ? 'pb-[320px]' : 'pb-28 lg:pb-10'
      }`}
    >
      {/* Desktop Top Navigation Bar */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white/68 backdrop-blur-2xl backdrop-saturate-180 border-b border-white/85 shadow-[0_4px_24px_rgba(31,38,135,0.04)]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 shrink-0"
          >
            <img src="/assets/logo.png" alt="টাকার ডায়েরি" className="w-10 h-7 object-contain" />
            <span className="text-lg font-bold text-[#0F172A] whitespace-nowrap">টাকার ডায়েরি</span>
          </button>

          <nav className="flex items-center gap-6">
            {navItems.map((item) => {
              const active =
                activeTab === item.id || (activeTab === 'profile' && item.id === 'more');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMoreInitialSubSheet(null);
                    setActiveTab(item.id);
                  }}
                  className={`text-sm font-bold whitespace-nowrap transition-colors py-1 border-b-2 ${
                    active
                      ? 'text-[#0284C7] border-[#0EA5E9]'
                      : 'text-[#64748B] border-transparent hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => handleOpenQuickAdd('expense')}
            className="min-h-[40px] px-4 rounded-[18px] sky-white-gradient text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            নতুন হিসাব
          </button>
        </div>
      </header>

      {/* Network & Offline Queue Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3">
          <div className="rounded-[18px] bg-[#F0F9FF]/90 backdrop-blur-xl border border-[#BAE6FD] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#0369A1]">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {!isOnline
                  ? 'অফলাইন মোড — সংরক্ষিত ডেটা দেখানো হচ্ছে। নতুন হিসাব PENDING হিসেবে থাকবে।'
                  : `${toBanglaDigits(offlineQueue.length)}টি অফলাইন হিসাব SYNC বাকি আছে।`}
              </span>
            </div>
            {isOnline && offlineQueue.length > 0 && (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={() => void syncPendingQueue()}
                className="min-h-[34px] px-3 rounded-xl sky-white-gradient text-white font-bold flex items-center gap-1 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                <span>SYNC</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {activeTab === 'home' && (
          <DashboardView
            profile={profile}
            transactions={transactions}
            collegeFees={collegeFees}
            budgets={budgets}
            loans={loans}
            offlineQueue={offlineQueue}
            loading={dataLoading}
            onQuickAdd={handleOpenQuickAdd}
            onNavigate={(tab) => {
              setMoreInitialSubSheet(null);
              setActiveTab(tab);
            }}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenSettings={() => {
              setMoreInitialSubSheet('settings');
              setActiveTab('more');
            }}
            onOpenProfile={() => {
              setMoreInitialSubSheet(null);
              setActiveTab('profile');
            }}
            onOpenBudgetSheet={() => setBudgetSheetOpen(true)}
            onOpenBudgetAlertSheet={() => {
              setCustomBudgetAlerts(null);
              setBudgetAlertOpen(true);
            }}
            onOpenLoansSheet={() => setLoansSheetOpen(true)}
            onSelectTransaction={handleSelectDashboardTx}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsView
            transactions={transactions}
            receipts={receipts}
            categories={categories}
            collegeFees={collegeFees}
            onEditTransaction={handleEditTx}
            onOpenReceipt={(r, tx) => {
              setViewingReceipt(r);
              setViewingReceiptTx(tx ?? null);
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'college' && (
          <CollegeFeesView
            userId={authUser.uid}
            collegeFees={collegeFees}
            transactions={transactions}
            receipts={receipts}
            onOpenReceipt={(r, tx) => {
              setViewingReceipt(r);
              setViewingReceiptTx(tx ?? null);
            }}
            onExpenseAdded={(exp) => {
              if (settings?.notificationsEnabled === false) return;
              const alerts = computeBudgetAlerts(exp);
              if (alerts.length > 0) {
                setCustomBudgetAlerts(alerts);
                setBudgetAlertOpen(true);
              }
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            profile={profile}
            transactions={transactions}
            budgets={budgets}
            onNotify={notify}
          />
        )}

        {activeTab === 'more' && (
          <MoreView
            key={moreInitialSubSheet || 'more-default'}
            userId={authUser.uid}
            profile={profile}
            settings={settings}
            transactions={transactions}
            collegeFees={collegeFees}
            budgets={budgets}
            loans={loans}
            receipts={receipts}
            categories={categories}
            auditLogs={auditLogs}
            onOpenReceipt={(r, tx) => {
              setViewingReceipt(r);
              setViewingReceiptTx(tx ?? null);
            }}
            onOpenProfilePage={() => {
              setMoreInitialSubSheet(null);
              setActiveTab('profile');
            }}
            onOpenBudgetSheet={() => setBudgetSheetOpen(true)}
            onOpenLoansSheet={() => setLoansSheetOpen(true)}
            onOpenVerifyReceipt={(q = '') => {
              setVerifyInitialQuery(q);
              setVerifyReceiptOpen(true);
            }}
            onLogout={handleLogout}
            onNotify={notify}
            initialSubSheet={moreInitialSubSheet}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            userId={authUser.uid}
            profile={profile}
            transactionsCount={transactions.length}
            receiptsCount={receipts.length}
            collegeFeesCount={collegeFees.length}
            onBack={() => {
              setMoreInitialSubSheet(null);
              setActiveTab('more');
            }}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Floating Glass Bottom Navigation */}
      <nav
        aria-label="মূল নেভিগেশন"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-40 rounded-[24px] glass-card px-1.5 py-1.5"
      >
        <div className="grid grid-cols-5 items-center">
          {navItems.map((item) => {
            const active =
              activeTab === item.id || (activeTab === 'profile' && item.id === 'more');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMoreInitialSubSheet(null);
                  setActiveTab(item.id);
                }}
                className={`min-h-[50px] min-w-0 px-0.5 rounded-[18px] flex flex-col items-center justify-center gap-0.5 transition-all ${
                  active
                    ? 'sky-white-gradient text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {item.renderIcon(active)}
                <span className="text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Global Transaction Add/Edit Sliding Action Sheet */}
      <TransactionFormSheet
        isOpen={txSheetOpen}
        onClose={() => {
          setTxSheetOpen(false);
          setEditingTx(null);
        }}
        userId={authUser.uid}
        initialType={txInitialType}
        initialMode={txInitialMode}
        editingTx={editingTx}
        categories={categories}
        isOnline={isOnline}
        onQueueOffline={handleQueueOffline}
        onSuccess={(msg, receiptId, savedTx) => {
          let triggeredAlerts: BudgetAlertItem[] = [];
          if (
            savedTx &&
            savedTx.transactionType === 'expense' &&
            settings?.notificationsEnabled !== false
          ) {
            triggeredAlerts = computeBudgetAlerts({
              categoryName: savedTx.categoryName,
              transactionDate: savedTx.transactionDate,
              amountMinor: savedTx.amountMinor,
            });
          }

          if (triggeredAlerts.length > 0 && triggeredAlerts.some((a) => a.pct >= 100)) {
            notify('⚠️ মাসিক বাজেটের সীমা অতিক্রম করেছে! রসিদ ও সতর্কতা দেখুন।', 'error');
          } else {
            notify(msg, 'success');
          }

          if (receiptId) {
            if (triggeredAlerts.length > 0) {
              queuedBudgetAlertRef.current = triggeredAlerts;
            }
            setTimeout(() => {
              const found = receiptsRef.current.find((r) => r.receiptId === receiptId);
              if (found) {
                const linkedTx =
                  transactionsRef.current.find((t) => t.receiptId === receiptId) ?? null;
                setViewingReceipt(found);
                setViewingReceiptTx(linkedTx);
              } else if (triggeredAlerts.length > 0) {
                queuedBudgetAlertRef.current = null;
                setCustomBudgetAlerts(triggeredAlerts);
                setBudgetAlertOpen(true);
              }
            }, 400);
          } else if (triggeredAlerts.length > 0) {
            setCustomBudgetAlerts(triggeredAlerts);
            setBudgetAlertOpen(true);
          }
        }}
      />

      {/* Global Receipt Viewer Sheet */}
      <ReceiptViewerSheet
        isOpen={!!viewingReceipt}
        onClose={() => {
          setViewingReceipt(null);
          setViewingReceiptTx(null);
          if (queuedBudgetAlertRef.current && queuedBudgetAlertRef.current.length > 0) {
            const pending = queuedBudgetAlertRef.current;
            queuedBudgetAlertRef.current = null;
            setCustomBudgetAlerts(pending);
            setBudgetAlertOpen(true);
          }
        }}
        receipt={viewingReceipt}
        transaction={viewingReceiptTx}
        profile={profile}
        onNotify={notify}
        onVerifyReceipt={(qrPayload) => {
          setVerifyInitialQuery(qrPayload);
          setVerifyReceiptOpen(true);
        }}
      />

      {/* Global Monthly Budget Exceeded / Warning Popup Alert */}
      <BudgetAlertSheet
        isOpen={budgetAlertOpen}
        onClose={() => {
          setBudgetAlertOpen(false);
          setCustomBudgetAlerts(null);
        }}
        alerts={customBudgetAlerts ?? activeBudgetAlerts}
        onManageBudgets={() => setBudgetSheetOpen(true)}
      />

      {/* Global Monthly Budget Manager Sheet */}
      <BudgetManagerSheet
        isOpen={budgetSheetOpen}
        onClose={() => setBudgetSheetOpen(false)}
        userId={authUser.uid}
        budgets={budgets}
        transactions={transactions}
        categories={categories}
        onNotify={notify}
      />

      {/* Global Loans & Receivables Sheet */}
      <LoansSheet
        isOpen={loansSheetOpen}
        onClose={() => setLoansSheetOpen(false)}
        userId={authUser.uid}
        loans={loans}
        onNotify={notify}
        onReceiptCreated={openReceiptById}
      />

      {/* Global Receipt QR Verification Sheet */}
      <ReceiptVerifySheet
        isOpen={verifyReceiptOpen}
        onClose={() => setVerifyReceiptOpen(false)}
        initialQuery={verifyInitialQuery}
        receipts={receipts}
        transactions={transactions}
        profile={profile}
        onOpenReceipt={(r, tx) => {
          setViewingReceipt(r);
          setViewingReceiptTx(tx ?? null);
        }}
        onNotify={notify}
      />

      {/* Notifications Sliding Action Sheet */}
      <ActionSheet
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="নোটিফিকেশন ও রিমাইন্ডার"
        subtitle="বকেয়া ফি, মাসিক বাজেট সতর্কতা ও ধারের সময়সীমা"
      >
        {unpaidFees.length === 0 &&
        activeBudgetAlerts.length === 0 &&
        dueLoans.length === 0 &&
        offlineQueue.length === 0 ? (
          <p className="text-sm text-[#64748B] text-center py-6">
            বর্তমানে কোনো বকেয়া ফি, বাজেট সতর্কতা বা পেন্ডিং রিমাইন্ডার নেই।
          </p>
        ) : (
          <div className="space-y-3">
            {activeBudgetAlerts.map(({ budget, spent, pct }) => (
              <button
                key={budget.budgetId}
                type="button"
                onClick={() => {
                  setNotificationsOpen(false);
                  setBudgetSheetOpen(true);
                }}
                className="w-full glass-card rounded-[20px] p-4 text-left flex items-center justify-between gap-3 border border-[#FDE68A]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F172A] truncate">
                    বাজেট সতর্কতা: {budget.scope === 'overall' ? 'মোট মাসিক ব্যয়' : budget.categoryName}
                  </p>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    খরচ {formatBDT(spent)} / {formatBDT(budget.limitMinor)}
                  </p>
                </div>
                <span
                  className={`text-xs font-extrabold tabular-nums shrink-0 ${
                    pct >= 100 ? 'text-[#F43F5E]' : 'text-[#D97706]'
                  }`}
                >
                  {toBanglaDigits(pct)}%
                </span>
              </button>
            ))}

            {dueLoans.map((l) => (
              <button
                key={l.loanId}
                type="button"
                onClick={() => {
                  setNotificationsOpen(false);
                  setLoansSheetOpen(true);
                }}
                className="w-full glass-card rounded-[20px] p-4 text-left flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F172A] truncate">
                    {l.loanType === 'lent' ? 'পাওনা আদায়' : 'ধার পরিশোধ'}: {l.personName}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    নির্ধারিত তারিখ: {formatBanglaDate(l.dueDate)}
                  </p>
                </div>
                <span
                  className={`text-xs font-extrabold tabular-nums shrink-0 ${
                    l.loanType === 'lent' ? 'text-[#059669]' : 'text-[#F43F5E]'
                  }`}
                >
                  {formatBDT(l.remainingAmountMinor)}
                </span>
              </button>
            ))}

            {unpaidFees.map((f) => (
              <button
                key={f.feeId}
                type="button"
                onClick={() => {
                  setNotificationsOpen(false);
                  setActiveTab('college');
                }}
                className="w-full glass-card rounded-[20px] p-4 text-left flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">{f.feeName}</p>
                  <p className="text-xs text-[#64748B]">
                    শেষ তারিখ: {formatBanglaDate(f.dueDate)}
                  </p>
                </div>
                <span className="text-xs font-bold text-[#F43F5E] tabular-nums">
                  বাকি {formatBDT(f.remainingDueMinor)}
                </span>
              </button>
            ))}

            {offlineQueue.map((q) => (
              <div
                key={q.idempotencyKey}
                className="rounded-[20px] bg-[#F0F9FF] border border-[#BAE6FD] p-4 text-xs"
              >
                <p className="font-bold text-[#0369A1]">
                  PENDING SYNC: {q.payload.categoryName} ({formatBDT(q.payload.amountMinor)})
                </p>
                <p className="text-[#64748B] mt-0.5">
                  ইন্টারনেট সংযোগ পেলেই স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।
                </p>
              </div>
            ))}
          </div>
        )}
      </ActionSheet>

      {/* Global Toast */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[90] max-w-sm w-[92%] glass-card rounded-[20px] px-4 py-3 flex items-center gap-2.5 shadow-xl">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 text-[#F43F5E] shrink-0" />
          )}
          <p className="text-xs font-bold text-[#0F172A]">{toast.msg}</p>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DialpadProvider>
        <MainApp />
      </DialpadProvider>
    </ErrorBoundary>
  );
}
