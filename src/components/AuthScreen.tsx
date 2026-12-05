import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Phone,
  User,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { initializeNewStudentAccount } from '../services/firestoreService';
import { normalizeBDPhone, phoneToInternalEmail } from '../utils/formatters';
import { useDialpad, useDialpadField } from './NumericDialpad';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function mapAuthErrorToBangla(err: unknown, mode: 'login' | 'register'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'এই ফোন নম্বর দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে লগইন করুন।';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'ফোন নম্বর অথবা পাসওয়ার্ড সঠিক নয়।';
    case 'auth/weak-password':
      return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    case 'auth/too-many-requests':
      return 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    case 'auth/network-request-failed':
      return 'ইন্টারনেট সংযোগ পাওয়া যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
    case 'auth/operation-not-allowed':
      return 'FIREBASE AUTHENTICATION সক্রিয় করা নেই। অনুগ্রহ করে FIREBASE CONSOLE থেকে সক্রিয় করুন।';
    default:
      return mode === 'login'
        ? 'লগইন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        : 'নিবন্ধন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onNotify }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerDisabled, setProviderDisabled] = useState(false);
  const dialpad = useDialpad();

  const phoneDial = useDialpadField({
    id: 'auth-phone',
    label: 'মোবাইল নম্বর',
    value: phoneNumber,
    mode: 'digits',
    maxLength: 15,
    fallbackInputMode: 'tel',
    onChange: setPhoneNumber,
  });

  const passwordDial = useDialpadField({
    id: 'auth-password',
    label: mode === 'login' ? 'পাসওয়ার্ড' : 'নতুন পাসওয়ার্ড',
    value: password,
    mode: 'password',
    masked: !showPassword,
    maxLength: 128,
    onChange: setPassword,
  });

  const confirmPasswordDial = useDialpadField({
    id: 'auth-confirm-password',
    label: 'পাসওয়ার্ড নিশ্চিত করুন',
    value: confirmPassword,
    mode: 'password',
    masked: !showConfirmPassword,
    maxLength: 128,
    onChange: setConfirmPassword,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setProviderDisabled(false);

    const normalizedPhone = normalizeBDPhone(phoneNumber);
    if (!normalizedPhone) {
      setErrorMsg('সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন।');
      return;
    }

    if (password.length < 6 || password.length > 128) {
      setErrorMsg('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2 || fullName.trim().length > 100) {
        setErrorMsg('অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।');
        return;
      }
      if (institutionName.trim().length < 2 || institutionName.trim().length > 150) {
        setErrorMsg('অনুগ্রহ করে আপনার পলিটেকনিক বা প্রতিষ্ঠানের নাম লিখুন।');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('পাসওয়ার্ড এবং নিশ্চিতকরণ পাসওয়ার্ড মেলেনি।');
        return;
      }
    }

    setSubmitting(true);
    const internalIdentifier = phoneToInternalEmail(normalizedPhone);

    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, internalIdentifier, password);
        onNotify('সফলভাবে লগইন সম্পন্ন হয়েছে!', 'success');
      } else {
        const cred = await createUserWithEmailAndPassword(auth, internalIdentifier, password);
        try {
          await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => {});
          await initializeNewStudentAccount({
            userId: cred.user.uid,
            fullName: fullName.trim(),
            phoneNumber: normalizedPhone,
            institutionName: institutionName.trim(),
          });
        } catch (setupErr) {
          await deleteUser(cred.user).catch(() => {});
          throw setupErr;
        }
        onNotify('অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!', 'success');
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/operation-not-allowed') {
        setProviderDisabled(true);
      }
      setErrorMsg(mapAuthErrorToBangla(err, mode));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`min-h-screen pearl-canvas flex flex-col justify-between px-4 py-6 sm:px-6 lg:px-8 transition-[padding] duration-200 ${
        dialpad?.isOpen ? 'pb-[310px]' : ''
      }`}
    >
      <div className="max-w-5xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Brand Showcase */}
        <div className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left space-y-5">
          <div className="w-36 h-24 sm:w-44 sm:h-28 rounded-[24px] glass-card p-2.5 flex items-center justify-center">
            <img
              src="/assets/logo.png"
              alt="টাকার ডায়েরি লোগো"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="space-y-2 max-w-md">
            <p className="text-xs font-semibold tracking-wider text-[#0284C7]">
              TAKAR DIARY · DIPLOMA STUDENT LEDGER
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A] leading-tight">
              টাকার ডায়েরি
            </h1>
            <p className="text-sm sm:text-base text-[#64748B] leading-relaxed">
              ডিপ্লোমা ইঞ্জিনিয়ারিং শিক্ষার্থীদের ব্যক্তিগত আয়, ব্যয়, কলেজের ফি, বকেয়া ও ডিজিটাল রসিদের সুরক্ষিত খাতা।
            </p>
          </div>

          <div className="hidden lg:grid grid-cols-1 gap-2.5 w-full max-w-md text-xs text-[#64748B]">
            <div className="glass-soft rounded-[18px] px-4 py-3 flex items-center gap-3">
              <span className="w-7 h-7 rounded-[10px] bg-white/95 border border-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                <img
                  src="/assets/aistudio/insurance_872c4445.png"
                  alt="নিরাপদ হিসাব"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>ফোন নম্বর ও পাসওয়ার্ডের মাধ্যমে আলাদা ব্যক্তিগত হিসাব</span>
            </div>
            <div className="glass-soft rounded-[18px] px-4 py-3 flex items-center gap-3">
              <span className="w-7 h-7 rounded-[10px] bg-white/95 border border-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                <img
                  src="/assets/aistudio/scholarship_50a42429.png"
                  alt="কলেজ ফি ট্র্যাকিং"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>সেমিস্টার ও পরীক্ষার ফিসহ আংশিক পরিশোধের নির্ভুল ট্র্যাকিং</span>
            </div>
            <div className="glass-soft rounded-[18px] px-4 py-3 flex items-center gap-3">
              <span className="w-7 h-7 rounded-[10px] bg-white/95 border border-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                <img
                  src="/assets/aistudio/support_83f1ed2f.png"
                  alt="রসিদ ও ব্যাকআপ"
                  className="w-full h-full object-contain"
                />
              </span>
              <span>ডিজিটাল রসিদ, রিপোর্ট ও নিরাপদ ক্লাউড ব্যাকআপ সুবিধা</span>
            </div>
          </div>

          <div className="pt-1">
            <PWAInstallButton />
          </div>
        </div>

        {/* Right Glass Auth Form */}
        <div className="lg:col-span-7 w-full max-w-lg mx-auto">
          <div className="glass-card rounded-[24px] p-6 sm:p-8 space-y-6">
            {/* Mode Switcher Tabs */}
            <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[18px] bg-white/60 border border-white/85">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                className={`min-h-[44px] rounded-[14px] text-sm font-bold transition-all ${
                  mode === 'login'
                    ? 'sky-white-gradient text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                লগইন করুন
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                }}
                className={`min-h-[44px] rounded-[14px] text-sm font-bold transition-all ${
                  mode === 'register'
                    ? 'sky-white-gradient text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                নতুন নিবন্ধন
              </button>
            </div>

            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                {mode === 'login' ? 'আপনার অ্যাকাউন্টে প্রবেশ করুন' : 'নতুন শিক্ষার্থী অ্যাকাউন্ট খুলুন'}
              </h2>
              <p className="text-xs text-[#64748B] mt-1">
                {mode === 'login'
                  ? 'নিবন্ধিত মোবাইল নম্বর এবং পাসওয়ার্ড দিয়ে লগইন করুন'
                  : 'শুধুমাত্র মোবাইল নম্বর ও পাসওয়ার্ড দিয়েই হিসাব শুরু করুন'}
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-[18px] bg-[#FFF1F2] border border-[#FECDD3] p-3.5 flex items-start gap-2.5 text-xs text-[#E11D48]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="font-semibold leading-relaxed">{errorMsg}</p>
                  {providerDisabled && (
                    <div className="text-[11px] bg-white/90 rounded-[14px] p-2.5 border border-[#FECDD3] text-[#0F172A] space-y-1">
                      <p className="font-bold">FIREBASE CONSOLE সেটআপ (১ বার):</p>
                      <p>
                        <strong>Authentication → Sign-in method → Email/Password</strong> চালু করে <strong>Save</strong> করুন।
                      </p>
                      <a
                        href="https://console.firebase.google.com/project/gen-lang-client-0005459701/authentication/providers"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block font-bold text-[#0284C7] underline"
                      >
                        FIREBASE CONSOLE SIGN-IN SETTINGS খুলুন
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">পূর্ণ নাম</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="আপনার পূর্ণ নাম লিখুন"
                      className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/75 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">ফোন নম্বর</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="আপনার মোবাইল নম্বর দিন"
                    {...phoneDial.inputProps}
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/75 border border-[#E2E8F0] text-sm text-[#0F172A] tabular-nums placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">প্রতিষ্ঠানের নাম</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      placeholder="আপনার প্রতিষ্ঠানের নাম লিখুন"
                      className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/75 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  {mode === 'login' ? 'পাসওয়ার্ড' : 'নতুন পাসওয়ার্ড'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'আপনার পাসওয়ার্ড দিন' : 'নতুন পাসওয়ার্ড দিন'}
                    {...passwordDial.inputProps}
                    className="w-full min-h-[48px] pl-10 pr-12 rounded-[18px] bg-white/75 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                  <button
                    type="button"
                    data-dialpad-keep="true"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                    className="min-h-[44px] min-w-[44px] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#0284C7]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    পাসওয়ার্ড নিশ্চিত করুন
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="পাসওয়ার্ড পুনরায় লিখুন"
                      {...confirmPasswordDial.inputProps}
                      className="w-full min-h-[48px] pl-10 pr-12 rounded-[18px] bg-white/75 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                    />
                    <button
                      type="button"
                      data-dialpad-keep="true"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                      className="min-h-[44px] min-w-[44px] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#0284C7]"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? 'অপেক্ষা করুন...'
                    : mode === 'login'
                    ? 'লগইন করুন'
                    : 'অ্যাকাউন্ট তৈরি করুন'}
                </span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setErrorMsg('');
                }}
                className="text-xs font-semibold text-[#0284C7] hover:underline min-h-[36px]"
              >
                {mode === 'login'
                  ? 'নতুন ব্যবহারকারী? এখনই নিবন্ধন করুন'
                  : 'ইতিমধ্যেই অ্যাকাউন্ট আছে? লগইন করুন'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto pt-6 text-center text-[11px] text-[#64748B]">
        <span>টাকার ডায়েরি · TAKAR DIARY</span>
      </footer>
    </div>
  );
};
