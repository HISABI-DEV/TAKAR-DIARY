import React, { useEffect } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { X } from 'lucide-react';
import { useDialpad } from './NumericDialpad';

interface ActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
}

export const ActionSheet: React.FC<ActionSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-xl',
  zIndexClass = 'z-50',
}) => {
  const dialpad = useDialpad();
  const dialpadOpen = Boolean(dialpad?.isOpen);
  // Support Android Back Button (popstate) and Escape key
  useEffect(() => {
    if (!isOpen) return;

    const historyTag = { takarSheetOpen: true, t: Date.now() };
    window.history.pushState(historyTag, '');

    const handlePopState = () => {
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 600) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Blurred Frosted Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0F172A]/20 backdrop-blur-md"
          />

          {/* Sliding Sheet Panel */}
          <motion.div
            initial={{ y: '100%', opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.4 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320, mass: 0.85 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className={`relative w-full ${maxWidthClass} max-h-[92dvh] flex flex-col rounded-t-[24px] sm:rounded-[24px] bg-white/82 backdrop-blur-2xl backdrop-saturate-180 border border-white/85 shadow-[0_8px_32px_rgba(31,38,135,0.10)] overflow-hidden`}
          >
            {/* Drag Handle */}
            <div className="pt-3 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing">
              <div className="w-11 h-1.5 rounded-full bg-[#64748B]/30" />
            </div>

            {/* Sheet Header */}
            <div className="px-5 pb-3.5 pt-1 flex items-center justify-between gap-3 border-b border-white/80 shrink-0">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[#0F172A] truncate">{title}</h2>
                {subtitle && <p className="text-xs text-[#64748B] truncate mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="min-h-[44px] min-w-[44px] rounded-[18px] bg-white/75 hover:bg-white border border-white/90 text-[#0F172A] flex items-center justify-center transition-colors shrink-0 shadow-xs"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div
              className={`flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4 transition-[padding] duration-200 ${
                dialpadOpen ? 'pb-[310px]' : ''
              }`}
            >
              {children}
            </div>

            {/* Sticky Footer */}
            {footer && (
              <div className="px-5 py-3.5 pb-safe border-t border-white/80 bg-white/75 backdrop-blur-md shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
