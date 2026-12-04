import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'কিছু একটা সমস্যা হয়েছে। অনুগ্রহ করে পেজটি পুনরায় লোড করুন।';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          readable = 'ডেটাবেজ অনুমতির সমস্যা হয়েছে। অনুগ্রহ করে আবার লগইন করুন।';
        } else {
          readable = parsed.error;
        }
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen pearl-canvas flex items-center justify-center p-6">
          <div className="glass-card max-w-md w-full rounded-[24px] p-7 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-[18px] bg-gradient-to-br from-white to-[#E0F2FE] border border-white/90 text-[#0284C7] flex items-center justify-center shadow-xs">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold text-[#0F172A]">দুঃখিত, একটি ত্রুটি ঘটেছে</h1>
            <p className="text-sm text-[#64748B] leading-relaxed break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[46px] rounded-[18px] sky-white-gradient text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <RotateCcw className="w-4 h-4" />
              আবার চেষ্টা করুন
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
