import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ActionSheet } from './ActionSheet';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'min-h-[40px] px-3 rounded-[18px] glass-card hover:bg-white/85 text-[#0284C7] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0'
            : 'w-full min-h-[46px] px-4 rounded-[18px] sky-white-gradient text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>অ্যাপ ইনস্টল করুন</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'min-h-[40px] px-3 rounded-[18px] glass-card hover:bg-white/85 text-[#0284C7] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0'
              : 'w-full min-h-[46px] px-4 rounded-[18px] glass-card hover:bg-white/85 text-[#0284C7] text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>IPHONE-এ ইনস্টল করুন</span>
        </button>

        <ActionSheet
          isOpen={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="হোম স্ক্রিনে ইনস্টল করুন"
          subtitle="IPHONE / IPAD SAFARI গাইড"
        >
          <div className="glass-card rounded-[20px] p-4 space-y-3 text-sm text-[#0F172A]">
            <p>১. SAFARI ব্রাউজারের নিচে থাকা <strong>SHARE</strong> আইকনে ট্যাপ করুন।</p>
            <p>২. নিচে স্ক্রল করে <strong>ADD TO HOME SCREEN</strong> নির্বাচন করুন।</p>
            <p>৩. উপরের ডানদিকে <strong>ADD</strong> বোতামে ট্যাপ করলেই টাকার ডায়েরি অ্যাপ ইনস্টল হবে।</p>
          </div>
        </ActionSheet>
      </>
    );
  }

  return null;
};
