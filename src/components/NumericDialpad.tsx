import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Delete, Keyboard } from 'lucide-react';

export type DialpadMode = 'digits' | 'decimal' | 'password' | 'alphanumeric';

export interface DialpadTargetConfig {
  id: string;
  label: string;
  value: string;
  mode: DialpadMode;
  masked?: boolean;
  maxLength?: number;
  onChange: (next: string) => void;
  onDone?: () => void;
  onSwitchToSystemKeyboard?: () => void;
  inputEl?: HTMLInputElement | null;
}

interface DialpadContextValue {
  activeId: string | null;
  isOpen: boolean;
  openDialpad: (config: DialpadTargetConfig) => void;
  syncFieldValue: (id: string, value: string, masked?: boolean) => void;
  closeDialpad: () => void;
}

const DialpadContext = createContext<DialpadContextValue | null>(null);

const KEY_ROWS: Array<Array<{ digit: string; letters?: string }>> = [
  [
    { digit: '1' },
    { digit: '2', letters: 'ABC' },
    { digit: '3', letters: 'DEF' },
  ],
  [
    { digit: '4', letters: 'GHI' },
    { digit: '5', letters: 'JKL' },
    { digit: '6', letters: 'MNO' },
  ],
  [
    { digit: '7', letters: 'PQRS' },
    { digit: '8', letters: 'TUV' },
    { digit: '9', letters: 'WXYZ' },
  ],
];

export const DialpadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTarget, setActiveTarget] = useState<DialpadTargetConfig | null>(null);
  const [liveValue, setLiveValue] = useState('');
  const latestValueRef = useRef('');
  const activeTargetRef = useRef<DialpadTargetConfig | null>(null);
  const dialpadContainerRef = useRef<HTMLDivElement>(null);
  const repeatTimerRef = useRef<number | null>(null);
  const repeatIntervalRef = useRef<number | null>(null);
  const backspaceHandledByPointerRef = useRef(false);

  const stopBackspaceRepeat = useCallback(() => {
    if (repeatTimerRef.current !== null) {
      window.clearTimeout(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      window.clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  }, []);

  const closeDialpad = useCallback(() => {
    stopBackspaceRepeat();
    backspaceHandledByPointerRef.current = false;
    activeTargetRef.current?.inputEl?.blur();
    activeTargetRef.current = null;
    setActiveTarget(null);
  }, [stopBackspaceRepeat]);

  const openDialpad = useCallback(
    (config: DialpadTargetConfig) => {
      stopBackspaceRepeat();
      activeTargetRef.current = config;
      latestValueRef.current = config.value;
      setLiveValue(config.value);
      setActiveTarget(config);

      if (config.inputEl) {
        window.setTimeout(() => {
          config.inputEl?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }, 80);
      }
    },
    [stopBackspaceRepeat]
  );

  const syncFieldValue = useCallback((id: string, value: string, masked?: boolean) => {
    if (!activeTargetRef.current || activeTargetRef.current.id !== id) return;
    latestValueRef.current = value;
    setLiveValue(value);
    if (typeof masked === 'boolean' && activeTargetRef.current.masked !== masked) {
      const updated = { ...activeTargetRef.current, value, masked };
      activeTargetRef.current = updated;
      setActiveTarget(updated);
    }
  }, []);

  // Close dialpad automatically if user focuses a non-dialpad text input/textarea
  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (dialpadContainerRef.current?.contains(target)) return;
      if (target.dataset?.dialpadField === 'true') return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        closeDialpad();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeTargetRef.current) {
        closeDialpad();
      }
    };

    const handleFormSubmit = () => {
      if (activeTargetRef.current) {
        closeDialpad();
      }
    };

    const handleDocumentClick = (e: MouseEvent) => {
      if (!activeTargetRef.current) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (dialpadContainerRef.current?.contains(target)) return;
      if (target.closest('[data-dialpad-field="true"]')) return;
      if (target.closest('[data-dialpad-keep="true"]')) return;
      if (target.closest('button, a, [role="button"]')) {
        closeDialpad();
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('submit', handleFormSubmit, true);
    document.addEventListener('click', handleDocumentClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('submit', handleFormSubmit, true);
      document.removeEventListener('click', handleDocumentClick);
      window.removeEventListener('keydown', handleKeyDown);
      stopBackspaceRepeat();
    };
  }, [closeDialpad, stopBackspaceRepeat]);

  const applyChar = useCallback((char: string) => {
    const target = activeTargetRef.current;
    if (!target) return;

    let current = latestValueRef.current;
    if (target.mode === 'decimal') {
      if (char === '.') {
        if (current.includes('.')) return;
        current = current.length === 0 ? '0.' : `${current}.`;
      } else {
        const dotIdx = current.indexOf('.');
        if (dotIdx !== -1 && current.length - dotIdx > 2) return;
        current = `${current}${char}`;
      }
    } else if (target.mode === 'digits') {
      if (!/^\d$/.test(char)) return;
      current = `${current}${char}`;
    } else {
      if (char === '.') return;
      current = `${current}${char}`;
    }

    if (target.maxLength && current.length > target.maxLength) {
      current = current.slice(0, target.maxLength);
    }

    latestValueRef.current = current;
    setLiveValue(current);
    target.onChange(current);
  }, []);

  const applyBackspace = useCallback(() => {
    const target = activeTargetRef.current;
    if (!target) return;
    const current = latestValueRef.current;
    if (!current) return;
    const next = current.slice(0, -1);
    latestValueRef.current = next;
    setLiveValue(next);
    target.onChange(next);
  }, []);

  const startBackspaceHold = useCallback(() => {
    backspaceHandledByPointerRef.current = true;
    applyBackspace();
    stopBackspaceRepeat();
    repeatTimerRef.current = window.setTimeout(() => {
      repeatIntervalRef.current = window.setInterval(() => {
        applyBackspace();
      }, 65);
    }, 380);
  }, [applyBackspace, stopBackspaceRepeat]);

  const handleSwitchSystemKeyboard = () => {
    const target = activeTargetRef.current;
    closeDialpad();
    target?.onSwitchToSystemKeyboard?.();
  };

  const contextValue = useMemo<DialpadContextValue>(
    () => ({
      activeId: activeTarget?.id ?? null,
      isOpen: Boolean(activeTarget),
      openDialpad,
      syncFieldValue,
      closeDialpad,
    }),
    [activeTarget, openDialpad, syncFieldValue, closeDialpad]
  );

  const previewText = useMemo(() => {
    if (!activeTarget) return '';
    if (!liveValue) return 'খালি';
    if (activeTarget.masked) {
      return '•'.repeat(Math.min(liveValue.length, 16));
    }
    return liveValue;
  }, [activeTarget, liveValue]);

  return (
    <DialpadContext.Provider value={contextValue}>
      {children}

      <AnimatePresence>
        {activeTarget && (
          <motion.div
            ref={dialpadContainerRef}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360, mass: 0.8 }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.preventDefault()}
            role="region"
            aria-label="ডিজিটাল ডায়ালপ্যাড"
            className="fixed bottom-0 inset-x-0 z-[100] bg-[#EEF2F7]/96 backdrop-blur-2xl border-t border-white shadow-[0_-10px_32px_rgba(15,23,42,0.12)] pb-safe select-none"
          >
            <div className="max-w-md mx-auto px-2.5 pt-2 pb-2.5 space-y-2">
              {/* Top Bar: Field Preview + "কিবোর্ড বন্ধ করুন" matching screenshot */}
              <div className="flex items-center justify-between gap-2 px-1.5 min-h-[32px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold text-[#475569] truncate">
                    {activeTarget.label}:
                  </span>
                  <span className="text-xs font-extrabold text-[#0F172A] tabular-nums truncate max-w-[140px]">
                    {previewText}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeTarget.onDone && (
                    <button
                      type="button"
                      onClick={() => {
                        const cb = activeTarget.onDone;
                        closeDialpad();
                        cb?.();
                      }}
                      className="min-h-[30px] px-2.5 rounded-[10px] sky-white-gradient text-white text-[11px] font-bold flex items-center gap-1 shadow-xs active:scale-[0.97]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>সম্পন্ন</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeDialpad}
                    className="min-h-[32px] px-2 rounded-[10px] text-[#0284C7] hover:bg-white/75 active:scale-[0.97] text-xs sm:text-[13px] font-bold flex items-center gap-1.5 transition-all"
                  >
                    <span>কিবোর্ড বন্ধ করুন</span>
                    <Keyboard className="w-4 h-4 text-[#0284C7] shrink-0" />
                  </button>
                </div>
              </div>

              {/* 3x4 Key Matrix (Matching User Screenshot Layout) */}
              <div className="grid grid-cols-3 gap-2">
                {KEY_ROWS.flat().map((item) => (
                  <button
                    key={item.digit}
                    type="button"
                    onClick={() => applyChar(item.digit)}
                    className="h-[52px] sm:h-[56px] rounded-[13px] bg-white hover:bg-[#F8FAFC] active:bg-[#E0F2FE] active:scale-[0.97] shadow-[0_1px_2px_rgba(15,23,42,0.08)] border border-white flex flex-col items-center justify-center transition-all touch-manipulation"
                  >
                    <span className="text-[22px] sm:text-[24px] leading-none font-bold text-[#0F172A] tabular-nums">
                      {item.digit}
                    </span>
                    {item.letters && (
                      <span className="text-[9px] leading-none tracking-[0.12em] font-bold text-[#64748B] mt-1">
                        {item.letters}
                      </span>
                    )}
                  </button>
                ))}

                {/* Bottom Left Key */}
                {activeTarget.mode === 'decimal' ? (
                  <button
                    type="button"
                    onClick={() => applyChar('.')}
                    aria-label="দশমিক"
                    className="h-[52px] sm:h-[56px] rounded-[13px] bg-white/85 hover:bg-white active:bg-[#E0F2FE] active:scale-[0.97] shadow-[0_1px_2px_rgba(15,23,42,0.06)] border border-white flex items-center justify-center text-2xl font-extrabold text-[#0F172A] transition-all touch-manipulation"
                  >
                    .
                  </button>
                ) : activeTarget.mode === 'password' || activeTarget.mode === 'alphanumeric' ? (
                  <button
                    type="button"
                    onClick={handleSwitchSystemKeyboard}
                    aria-label="অক্ষর কিবোর্ড খুলুন"
                    className="h-[52px] sm:h-[56px] rounded-[13px] bg-white/80 hover:bg-white active:bg-[#E0F2FE] active:scale-[0.97] shadow-[0_1px_2px_rgba(15,23,42,0.06)] border border-white flex flex-col items-center justify-center gap-0.5 text-[#0284C7] transition-all touch-manipulation"
                  >
                    <span className="text-xs font-extrabold tracking-wider">ABC</span>
                    <span className="text-[9px] font-semibold text-[#64748B]">কিবোর্ড</span>
                  </button>
                ) : (
                  <div aria-hidden="true" className="h-[52px] sm:h-[56px]" />
                )}

                {/* Zero Key */}
                <button
                  type="button"
                  onClick={() => applyChar('0')}
                  className="h-[52px] sm:h-[56px] rounded-[13px] bg-white hover:bg-[#F8FAFC] active:bg-[#E0F2FE] active:scale-[0.97] shadow-[0_1px_2px_rgba(15,23,42,0.08)] border border-white flex items-center justify-center text-[22px] sm:text-[24px] font-bold text-[#0F172A] tabular-nums transition-all touch-manipulation"
                >
                  0
                </button>

                {/* Backspace Key */}
                <button
                  type="button"
                  onPointerDown={startBackspaceHold}
                  onPointerUp={() => {
                    stopBackspaceRepeat();
                    window.setTimeout(() => {
                      backspaceHandledByPointerRef.current = false;
                    }, 80);
                  }}
                  onPointerLeave={() => {
                    stopBackspaceRepeat();
                    backspaceHandledByPointerRef.current = false;
                  }}
                  onPointerCancel={() => {
                    stopBackspaceRepeat();
                    backspaceHandledByPointerRef.current = false;
                  }}
                  onClick={() => {
                    if (backspaceHandledByPointerRef.current) {
                      backspaceHandledByPointerRef.current = false;
                      return;
                    }
                    applyBackspace();
                  }}
                  aria-label="মুছুন"
                  className="h-[52px] sm:h-[56px] rounded-[13px] bg-white hover:bg-[#FFF1F2] active:bg-[#FFE4E6] active:scale-[0.97] shadow-[0_1px_2px_rgba(15,23,42,0.08)] border border-white flex items-center justify-center text-[#0F172A] transition-all touch-manipulation"
                >
                  <Delete className="w-6 h-6 stroke-[1.75]" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </DialpadContext.Provider>
  );
};

interface UseDialpadFieldOptions {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  mode: DialpadMode;
  masked?: boolean;
  maxLength?: number;
  fallbackInputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  onDone?: () => void;
}

export function useDialpad() {
  return useContext(DialpadContext);
}

export function useDialpadField(options: UseDialpadFieldOptions) {
  const ctx = useContext(DialpadContext);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [useSystemKeyboard, setUseSystemKeyboard] = useState(false);

  const {
    id,
    label,
    value,
    onChange,
    mode,
    masked = false,
    maxLength,
    fallbackInputMode = 'text',
    onDone,
  } = options;

  useEffect(() => {
    ctx?.syncFieldValue(id, value, masked);
  }, [ctx, id, value, masked]);

  const activateDialpad = useCallback(() => {
    if (!ctx || useSystemKeyboard) return;
    ctx.openDialpad({
      id,
      label,
      value,
      mode,
      masked,
      maxLength,
      onChange,
      onDone,
      inputEl: inputRef.current,
      onSwitchToSystemKeyboard: () => {
        setUseSystemKeyboard(true);
        window.setTimeout(() => {
          inputRef.current?.focus();
        }, 40);
      },
    });
  }, [ctx, useSystemKeyboard, id, label, value, mode, masked, maxLength, onChange, onDone]);

  const isActive = ctx?.activeId === id;

  return {
    isActive,
    useSystemKeyboard,
    openDialpad: activateDialpad,
    inputProps: {
      ref: inputRef,
      'data-dialpad-field': 'true',
      inputMode: useSystemKeyboard ? fallbackInputMode : ('none' as const),
      onFocus: () => {
        if (!useSystemKeyboard) {
          activateDialpad();
        }
      },
      onClick: () => {
        if (!useSystemKeyboard && ctx?.activeId !== id) {
          activateDialpad();
        }
      },
      onBlur: () => {
        if (useSystemKeyboard) {
          setUseSystemKeyboard(false);
        }
      },
    },
  };
}
