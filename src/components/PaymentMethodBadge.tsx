import React from 'react';
import { Landmark, Wallet } from 'lucide-react';
import type { PaymentMethod } from '../types';

interface PaymentMethodBadgeProps {
  method: PaymentMethod;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

const PAYMENT_LOGO_MAP: Partial<Record<PaymentMethod, { src: string; alt: string }>> = {
  বিকাশ: { src: '/assets/mfs/bkash.png', alt: 'BKASH' },
  নগদ: { src: '/assets/mfs/nagad.png', alt: 'NAGAD' },
  রকেট: { src: '/assets/mfs/rocket.png', alt: 'ROCKET' },
  'নগদ টাকা': { src: '/assets/aistudio/money_4471e0a0.png', alt: 'নগদ টাকা' },
};

export const PaymentMethodBadge: React.FC<PaymentMethodBadgeProps> = ({
  method,
  size = 'md',
  showLabel = true,
}) => {
  const logo = PAYMENT_LOGO_MAP[method];
  const boxSize =
    size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const iconSize =
    size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <span className="inline-flex items-center gap-2 shrink-0">
      {logo ? (
        <span
          className={`${boxSize} rounded-xl bg-white/95 border border-white/90 p-0.5 flex items-center justify-center overflow-hidden shadow-xs shrink-0`}
        >
          <img
            src={logo.src}
            alt={logo.alt}
            className="w-full h-full object-contain"
            referrerPolicy="no-referrer"
          />
        </span>
      ) : (
        <span
          className={`${boxSize} rounded-xl bg-gradient-to-br from-white to-[#E0F2FE] text-[#0284C7] border border-white/90 flex items-center justify-center shadow-xs shrink-0`}
        >
          {method === 'ব্যাংক' ? (
            <Landmark className={iconSize} />
          ) : (
            <Wallet className={iconSize} />
          )}
        </span>
      )}
      {showLabel && <span className="text-sm font-medium text-[#0F172A] whitespace-nowrap">{method}</span>}
    </span>
  );
};
