import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  Camera,
  Check,
  ChevronDown,
  Droplet,
  GraduationCap,
  Hash,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import { updateUserProfile, uploadProfileAvatar } from '../services/firestoreService';
import type { UserProfile } from '../types';
import {
  compressImageToDataUrl,
  formatBDT,
  formatFirestoreTimestampDhaka,
  toBanglaDigits,
  toMinorUnits,
} from '../utils/formatters';
import { ActionSheet } from './ActionSheet';
import { useDialpadField } from './NumericDialpad';

interface ProfileViewProps {
  userId: string;
  profile: UserProfile | null;
  transactionsCount: number;
  receiptsCount: number;
  collegeFeesCount: number;
  onBack: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const POLYTECHNIC_DEPARTMENTS = [
  'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি',
  'সিভিল টেকনোলজি',
  'ইলেকট্রিক্যাল টেকনোলজি',
  'ইলেকট্রনিক্স টেকনোলজি',
  'মেকানিক্যাল টেকনোলজি',
  'পাওয়ার টেকনোলজি',
  'আর্কিটেকচার টেকনোলজি',
  'অটোমোবাইল টেকনোলজি',
  'রেফ্রিজারেশন অ্যান্ড এয়ার কন্ডিশনিং',
  'টেক্সটাইল টেকনোলজি',
  'ফুড টেকনোলজি',
  'মেরিন টেকনোলজি',
  'অন্যান্য বিভাগ',
] as const;

const SEMESTERS = [
  '১ম সেমিস্টার',
  '২য় সেমিস্টার',
  '৩য় সেমিস্টার',
  '৪র্থ সেমিস্টার',
  '৫ম সেমিস্টার',
  '৬ষ্ঠ সেমিস্টার',
  '৭ম সেমিস্টার',
  '৮ম সেমিস্টার',
] as const;

const SHIFTS = ['১ম শিফট', '২য় শিফট'] as const;

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] as const;

export const ProfileView: React.FC<ProfileViewProps> = ({
  userId,
  profile,
  transactionsCount,
  receiptsCount,
  collegeFeesCount,
  onBack,
  onNotify,
}) => {
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [institutionName, setInstitutionName] = useState(profile?.institutionName ?? '');
  const [openingInput, setOpeningInput] = useState(
    String((profile?.openingBalanceMinor ?? 0) / 100)
  );
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? '');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [semester, setSemester] = useState(profile?.semester ?? '');
  const [shift, setShift] = useState(profile?.shift ?? '');
  const [rollNumber, setRollNumber] = useState(profile?.rollNumber ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(
    profile?.registrationNumber ?? ''
  );
  const [session, setSession] = useState(profile?.session ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');
  const [guardianPhone, setGuardianPhone] = useState(profile?.guardianPhone ?? '');
  const [bloodGroup, setBloodGroup] = useState(profile?.bloodGroup ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Sliding Action Sheet Pickers
  const [pickerSheet, setPickerSheet] = useState<
    null | 'department' | 'semester' | 'bloodGroup'
  >(null);

  const guardianPhoneDial = useDialpadField({
    id: 'profile-guardian-phone',
    label: 'অভিভাবকের মোবাইল নম্বর',
    value: guardianPhone,
    mode: 'digits',
    maxLength: 20,
    fallbackInputMode: 'tel',
    onChange: setGuardianPhone,
  });

  const openingBalanceDial = useDialpadField({
    id: 'profile-opening-balance',
    label: 'প্রারম্ভিক ব্যালেন্স (৳)',
    value: openingInput,
    mode: 'decimal',
    onChange: setOpeningInput,
  });

  const rollDial = useDialpadField({
    id: 'profile-roll-number',
    label: 'বোর্ড রোল নম্বর',
    value: rollNumber,
    mode: 'alphanumeric',
    maxLength: 40,
    onChange: setRollNumber,
  });

  const regDial = useDialpadField({
    id: 'profile-reg-number',
    label: 'রেজিস্ট্রেশন নম্বর',
    value: registrationNumber,
    mode: 'alphanumeric',
    maxLength: 40,
    onChange: setRegistrationNumber,
  });

  const resetToProfile = (p: UserProfile | null) => {
    setFullName(p?.fullName ?? '');
    setInstitutionName(p?.institutionName ?? '');
    setOpeningInput(String((p?.openingBalanceMinor ?? 0) / 100));
    setAvatarUrl(p?.avatarUrl ?? '');
    setDepartment(p?.department ?? '');
    setSemester(p?.semester ?? '');
    setShift(p?.shift ?? '');
    setRollNumber(p?.rollNumber ?? '');
    setRegistrationNumber(p?.registrationNumber ?? '');
    setSession(p?.session ?? '');
    setEmail(p?.email ?? '');
    setAddress(p?.address ?? '');
    setGuardianPhone(p?.guardianPhone ?? '');
    setBloodGroup(p?.bloodGroup ?? '');
    setBio(p?.bio ?? '');
    setAvatarLoadError(false);
  };

  useEffect(() => {
    resetToProfile(profile);
  }, [profile]);

  const isDirty = useMemo(() => {
    const currentOpening = openingInput.trim() ? toMinorUnits(openingInput) : 0;
    return (
      fullName.trim() !== (profile?.fullName ?? '').trim() ||
      institutionName.trim() !== (profile?.institutionName ?? '').trim() ||
      currentOpening !== (profile?.openingBalanceMinor ?? 0) ||
      avatarUrl !== (profile?.avatarUrl ?? '') ||
      department.trim() !== (profile?.department ?? '').trim() ||
      semester.trim() !== (profile?.semester ?? '').trim() ||
      shift.trim() !== (profile?.shift ?? '').trim() ||
      rollNumber.trim() !== (profile?.rollNumber ?? '').trim() ||
      registrationNumber.trim() !== (profile?.registrationNumber ?? '').trim() ||
      session.trim() !== (profile?.session ?? '').trim() ||
      email.trim() !== (profile?.email ?? '').trim() ||
      address.trim() !== (profile?.address ?? '').trim() ||
      guardianPhone.trim() !== (profile?.guardianPhone ?? '').trim() ||
      bloodGroup.trim() !== (profile?.bloodGroup ?? '').trim() ||
      bio.trim() !== (profile?.bio ?? '').trim()
    );
  }, [
    fullName,
    institutionName,
    openingInput,
    avatarUrl,
    department,
    semester,
    shift,
    rollNumber,
    registrationNumber,
    session,
    email,
    address,
    guardianPhone,
    bloodGroup,
    bio,
    profile,
  ]);

  const completionPct = useMemo(() => {
    const checkpoints = [
      fullName.trim().length >= 2,
      institutionName.trim().length >= 2,
      department.trim().length > 0,
      semester.trim().length > 0,
      rollNumber.trim().length > 0,
      registrationNumber.trim().length > 0,
      session.trim().length > 0,
      email.trim().length > 0,
      address.trim().length > 0,
      guardianPhone.trim().length > 0,
      bloodGroup.trim().length > 0,
      bio.trim().length > 0,
    ];
    const completed = checkpoints.filter(Boolean).length;
    return Math.round((completed / checkpoints.length) * 100);
  }, [
    fullName,
    institutionName,
    department,
    semester,
    rollNumber,
    registrationNumber,
    session,
    email,
    address,
    guardianPhone,
    bloodGroup,
    bio,
  ]);

  const initials = useMemo(() => {
    const trimmed = fullName.trim() || 'শ';
    return trimmed.slice(0, 2);
  }, [fullName]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const compressed = await compressImageToDataUrl(file, 140, 0.62);
      const nextUrl = await uploadProfileAvatar(userId, file, compressed);
      setAvatarUrl(nextUrl);
      setAvatarLoadError(false);
      onNotify('প্রোফাইল ছবি আপলোড হয়েছে — পরিবর্তন স্থায়ী করতে সংরক্ষণ করুন।', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।';
      onNotify(msg, 'error');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      onNotify('অনুগ্রহ করে কমপক্ষে ২ অক্ষরের পূর্ণ নাম লিখুন।', 'error');
      return;
    }
    if (institutionName.trim().length < 2) {
      onNotify('অনুগ্রহ করে কলেজ বা প্রতিষ্ঠানের পূর্ণ নাম লিখুন।', 'error');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      onNotify('সঠিক ফরম্যাটের ইমেইল ঠিকানা লিখুন।', 'error');
      return;
    }

    setSaving(true);
    try {
      const openingMinor = openingInput.trim() ? toMinorUnits(openingInput) : 0;
      await updateUserProfile(userId, {
        fullName: fullName.trim(),
        institutionName: institutionName.trim(),
        openingBalanceMinor: openingMinor,
        avatarUrl,
        department,
        semester,
        shift,
        rollNumber,
        registrationNumber,
        session,
        email,
        address,
        guardianPhone,
        bloodGroup,
        bio,
      });
      onNotify('আপনার সম্পূর্ণ প্রোফাইল সফলভাবে হালনাগাদ হয়েছে!', 'success');
    } catch {
      onNotify('প্রোফাইল সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Page Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1 min-w-[200px]">
          <button
            type="button"
            onClick={onBack}
            aria-label="পেছনে ফিরে যান"
            className="min-h-[44px] min-w-[44px] rounded-[16px] glass-card flex items-center justify-center text-[#0284C7] hover:bg-white/90 active:scale-[0.97] transition-all shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] truncate">
              শিক্ষার্থী প্রোফাইল
            </h1>
            <p className="text-xs text-[#64748B] truncate mt-0.5">
              ব্যক্তিগত তথ্য, ঠিকানা, কলেজের বিবরণ ও প্রারম্ভিক ব্যালেন্স
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {isDirty && (
            <button
              type="button"
              onClick={() => resetToProfile(profile)}
              className="min-h-[44px] px-3 rounded-[16px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#64748B] text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>রিসেট</span>
            </button>
          )}
          <button
            type="submit"
            form="full-profile-edit-form"
            disabled={saving || !isDirty}
            className="min-h-[44px] px-4 rounded-[16px] sky-white-gradient text-white text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-[0.98] transition-all disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ'}</span>
          </button>
        </div>
      </div>

      {/* Hero Student Identity Card */}
      <section className="glass-card rounded-[24px] overflow-hidden">
        <div className="h-24 sm:h-28 w-full sky-white-gradient relative">
          <div
            className="absolute inset-0 opacity-30"
            style={{
              background:
                'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.85) 0%, transparent 55%), radial-gradient(circle at 85% 75%, rgba(209,250,229,0.75) 0%, transparent 55%)',
            }}
          />
        </div>

        <div className="px-5 sm:px-6 pb-6 -mt-12 relative z-10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              {/* Interactive Avatar */}
              <div className="relative shrink-0">
                <div className="w-24 h-24 rounded-[26px] sky-white-gradient border-4 border-white shadow-lg flex items-center justify-center text-white text-2xl font-extrabold overflow-hidden">
                  {avatarUrl && !avatarLoadError ? (
                    <img
                      src={avatarUrl}
                      alt={fullName || 'প্রোফাইল ছবি'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarLoadError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </div>

                <label
                  title="প্রোফাইল ছবি পরিবর্তন করুন"
                  className="absolute -bottom-1 -right-1 w-9 h-9 rounded-[12px] bg-white border border-[#E2E8F0] shadow-md flex items-center justify-center text-[#0284C7] hover:bg-[#F0F9FF] cursor-pointer transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingAvatar}
                    onChange={(e) => void handleAvatarUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="min-w-0 pb-1 space-y-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0F172A] truncate">
                    {fullName.trim() || 'শিক্ষার্থী'}
                  </h2>
                  <BadgeCheck className="w-5 h-5 text-[#0284C7] shrink-0" />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-[#0284C7] truncate">
                  {institutionName.trim() || 'পলিটেকনিক ইনস্টিটিউট'}
                </p>
                <p className="text-xs text-[#64748B] truncate">
                  {[department.trim(), semester.trim(), shift.trim()]
                    .filter(Boolean)
                    .join(' · ') || 'ডিপ্লোমা ইঞ্জিনিয়ারিং শিক্ষার্থী'}
                </p>
              </div>
            </div>

            {avatarUrl && (
              <button
                type="button"
                onClick={() => {
                  setAvatarUrl('');
                  setAvatarLoadError(false);
                }}
                className="self-start sm:self-auto min-h-[40px] px-3 rounded-[14px] bg-[#FFF1F2] border border-[#FECDD3] text-[#F43F5E] text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ছবি সরান</span>
              </button>
            )}
          </div>

          {/* Account Metadata & Profile Completion Progress */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0]/75">
            <div className="text-xs text-[#64748B] space-y-1">
              <p>
                নিবন্ধিত নম্বর:{' '}
                <strong className="text-[#0F172A] tabular-nums">
                  {profile?.phoneNumber || '—'}
                </strong>
              </p>
              <p>
                অ্যাকাউন্ট তৈরি:{' '}
                <span className="text-[#0F172A] font-medium">
                  {formatFirestoreTimestampDhaka(profile?.createdAt)}
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#64748B]">প্রোফাইল তথ্য সম্পূর্ণতা</span>
                <span className="font-extrabold text-[#0284C7] tabular-nums">
                  {toBanglaDigits(completionPct)}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full sky-white-gradient transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3D Activity Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <div className="col-span-2 sm:col-span-1 min-w-0 card-3d-sky rounded-[20px] p-3.5 sm:p-4">
          <p className="text-xs font-bold text-[#075985] truncate">মোট লেনদেন</p>
          <p className="text-xl sm:text-2xl font-extrabold text-[#0C4A6E] tabular-nums mt-1">
            {toBanglaDigits(transactionsCount)}টি
          </p>
        </div>

        <div className="min-w-0 card-3d-income rounded-[20px] p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs font-bold text-[#065F46] truncate">ডিজিটাল রসিদ</p>
          <p className="text-lg sm:text-2xl font-extrabold text-[#064E3B] tabular-nums mt-1">
            {toBanglaDigits(receiptsCount)}টি
          </p>
        </div>

        <div className="min-w-0 card-3d-neutral rounded-[20px] p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs font-bold text-[#334155] truncate">কলেজ ফি এন্ট্রি</p>
          <p className="text-lg sm:text-2xl font-extrabold text-[#0F172A] tabular-nums mt-1">
            {toBanglaDigits(collegeFeesCount)}টি
          </p>
        </div>
      </section>

      {/* Editable Full Profile Form */}
      <form
        id="full-profile-edit-form"
        onSubmit={(e) => void handleSave(e)}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      >
        {/* Left Column: Personal, Address & Emergency Contact */}
        <div className="lg:col-span-7 space-y-5">
          {/* Personal Details Card */}
          <div className="glass-card rounded-[24px] p-5 space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-[#E2E8F0]/75">
              <div className="w-9 h-9 rounded-[12px] bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">ব্যক্তিগত তথ্য ও ঠিকানা</h3>
                <p className="text-[11px] text-[#64748B]">
                  আপনার নাম, ইমেইল, রক্তের গ্রুপ ও বর্তমান ঠিকানা হালনাগাদ করুন
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  পূর্ণ নাম <span className="text-[#F43F5E]">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="আপনার পূর্ণ নাম লিখুন"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    ইমেইল ঠিকানা (ঐচ্ছিক)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      maxLength={120}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="example@email.com"
                      className="w-full min-h-[48px] pl-10 pr-3.5 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    রক্তের গ্রুপ (ঐচ্ছিক)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickerSheet('bloodGroup')}
                    className="w-full min-h-[48px] px-3.5 rounded-[18px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 flex items-center justify-between gap-2 text-sm font-semibold text-[#0F172A] transition-colors"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Droplet className="w-4 h-4 text-[#F43F5E] shrink-0" />
                      <span className={bloodGroup ? 'text-[#0F172A]' : 'text-[#94A3B8]'}>
                        {bloodGroup || 'রক্তের গ্রুপ নির্বাচন করুন'}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-[#0284C7] shrink-0" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  বর্তমান / স্থায়ী ঠিকানা (ঐচ্ছিক)
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-3.5" />
                  <textarea
                    rows={2}
                    maxLength={250}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="গ্রাম/মহল্লা, ডাকঘর, থানা ও জেলার নাম লিখুন"
                    className="w-full pl-10 pr-4 py-3 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  নিজের সম্পর্কে বা লক্ষ্য (ঐচ্ছিক)
                </label>
                <textarea
                  rows={2}
                  maxLength={250}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="যেমন: ডিপ্লোমা ইন কম্পিউটার সায়েন্স শিক্ষার্থী · ২০২৬"
                  className="w-full px-4 py-3 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            </div>
          </div>

          {/* Contact & Financial Balance Card */}
          <div className="glass-card rounded-[24px] p-5 space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-[#E2E8F0]/75">
              <div className="w-9 h-9 rounded-[12px] bg-[#D1FAE5] text-[#059669] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  যোগাযোগ ও প্রারম্ভিক ব্যালেন্স
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  জরুরি যোগাযোগের নম্বর এবং হিসাবের শুরুর টাকার পরিমাণ
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  অভিভাবকের মোবাইল নম্বর (ঐচ্ছিক)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    maxLength={20}
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    {...guardianPhoneDial.inputProps}
                    className="w-full min-h-[48px] pl-10 pr-3.5 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  নিবন্ধিত লগইন মোবাইল নম্বর
                </label>
                <div className="min-h-[48px] px-4 rounded-[18px] bg-slate-100/80 border border-[#E2E8F0] flex items-center justify-between gap-2 text-sm font-bold tabular-nums text-[#475569] min-w-0">
                  <span className="truncate">{profile?.phoneNumber || '—'}</span>
                  <span className="text-[10px] font-semibold text-[#0284C7] shrink-0">ভেরিফাইড</span>
                </div>
              </div>
            </div>

            <div className="champagne-sheen rounded-[20px] p-4 space-y-1.5">
              <label className="block text-xs font-bold text-[#075985]">
                প্রারম্ভিক ব্যালেন্স (৳)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-[#0284C7]">৳</span>
                <input
                  type="text"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  placeholder="0"
                  {...openingBalanceDial.inputProps}
                  className="w-full bg-transparent text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums placeholder:text-[#94A3B8] focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#64748B]">
                অ্যাপ ব্যবহার শুরুর আগে আপনার হাতে বা অ্যাকাউন্টে থাকা মোট টাকা
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Polytechnic / Academic Details + Live Preview Card */}
        <div className="lg:col-span-5 space-y-5">
          <div className="glass-card rounded-[24px] p-5 space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-[#E2E8F0]/75">
              <div className="w-9 h-9 rounded-[12px] bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">কলেজ ও একাডেমিক তথ্য</h3>
                <p className="text-[11px] text-[#64748B]">
                  রসিদ ও অ্যাকাউন্ট পরিচয়ে ব্যবহৃত প্রতিষ্ঠানের তথ্য
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  কলেজ / প্রতিষ্ঠানের নাম <span className="text-[#F43F5E]">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="যেমন: দক্ষিণবঙ্গ পলিটেকনিক ইনস্টিটিউট"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[#0F172A]">
                    বিভাগ / টেকনোলজি (ঐচ্ছিক)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickerSheet('department')}
                    className="text-[11px] font-bold text-[#0284C7] hover:underline"
                  >
                    তালিকা থেকে বাছুন
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={100}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="যেমন: কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি"
                  className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    সেমিস্টার
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickerSheet('semester')}
                    className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/85 border border-[#E2E8F0] hover:border-[#38BDF8]/70 flex items-center justify-between gap-1.5 text-xs sm:text-sm font-semibold text-[#0F172A] transition-colors"
                  >
                    <span className={`truncate ${semester ? 'text-[#0F172A]' : 'text-[#94A3B8]'}`}>
                      {semester || 'নির্বাচন করুন'}
                    </span>
                    <ChevronDown className="w-4 h-4 text-[#0284C7] shrink-0" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">শিফট</label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-[18px] bg-white/75 border border-[#E2E8F0] min-h-[46px]">
                    {SHIFTS.map((s) => {
                      const active = shift === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setShift(active ? '' : s)}
                          className={`rounded-[13px] text-[11px] font-bold transition-all whitespace-nowrap ${
                            active
                              ? 'sky-white-gradient text-white shadow-sm'
                              : 'text-[#64748B] hover:text-[#0F172A]'
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    বোর্ড রোল নম্বর
                  </label>
                  <div className="relative">
                    <Hash className="w-3.5 h-3.5 text-[#0284C7] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      maxLength={40}
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="যেমন: ৬৫৪৩২১"
                      {...rollDial.inputProps}
                      className="w-full min-h-[46px] pl-9 pr-3 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    রেজিস্ট্রেশন নম্বর
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="রেজি. নম্বর"
                    {...regDial.inputProps}
                    className="w-full min-h-[46px] px-3.5 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                  শিক্ষাবর্ষ / সেশন
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={session}
                  onChange={(e) => setSession(e.target.value)}
                  placeholder="যেমন: ২০২৩-২৪"
                  className="w-full min-h-[46px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
            </div>
          </div>

          {/* Live Digital Student Profile Summary Card */}
          <div className="champagne-sheen rounded-[24px] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0369A1]">ডিজিটাল শিক্ষার্থী পরিচয়পত্র প্রিভিউ</p>
              {bloodGroup && (
                <span className="text-xs font-extrabold text-[#E11D48] tabular-nums">
                  রক্ত: {bloodGroup}
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-3 py-1 border-b border-[#BAE6FD]/60">
                <span className="text-[#64748B]">শিক্ষার্থী</span>
                <span className="font-bold text-[#0F172A] text-right truncate">
                  {fullName.trim() || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 py-1 border-b border-[#BAE6FD]/60">
                <span className="text-[#64748B]">প্রতিষ্ঠান</span>
                <span className="font-semibold text-[#0F172A] text-right truncate">
                  {institutionName.trim() || '—'}
                </span>
              </div>
              {(department.trim() || semester.trim()) && (
                <div className="flex justify-between gap-3 py-1 border-b border-[#BAE6FD]/60">
                  <span className="text-[#64748B]">বিভাগ ও পর্ব</span>
                  <span className="font-semibold text-[#0F172A] text-right truncate">
                    {[department.trim(), semester.trim()].filter(Boolean).join(' · ')}
                  </span>
                </div>
              )}
              {(rollNumber.trim() || session.trim()) && (
                <div className="flex justify-between gap-3 py-1 border-b border-[#BAE6FD]/60">
                  <span className="text-[#64748B]">রোল ও সেশন</span>
                  <span className="font-semibold tabular-nums text-[#0F172A] text-right">
                    {[rollNumber.trim() ? `রোল ${rollNumber.trim()}` : '', session.trim()]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              {address.trim() && (
                <div className="flex justify-between gap-3 py-1 border-b border-[#BAE6FD]/60">
                  <span className="text-[#64748B] shrink-0">ঠিকানা</span>
                  <span className="font-medium text-[#0F172A] text-right line-clamp-2">
                    {address.trim()}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-3 pt-1">
                <span className="text-[#64748B]">প্রারম্ভিক ব্যালেন্স</span>
                <span className="font-extrabold text-[#0284C7] tabular-nums">
                  {formatBDT(openingInput.trim() ? toMinorUnits(openingInput) : 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Save Action */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            {isDirty && (
              <button
                type="button"
                onClick={() => resetToProfile(profile)}
                className="min-h-[50px] px-4 rounded-[18px] bg-white/85 border border-[#E2E8F0] hover:bg-white text-[#64748B] font-bold text-xs sm:text-sm whitespace-nowrap shrink-0"
              >
                বাতিল
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-w-[200px] min-h-[50px] px-5 rounded-[18px] sky-white-gradient text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'প্রোফাইল তথ্য সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Sliding Action Sheet: Department Picker */}
      <ActionSheet
        isOpen={pickerSheet === 'department'}
        onClose={() => setPickerSheet(null)}
        title="বিভাগ / টেকনোলজি নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে আপনার ডিপ্লোমা বিভাগ ট্যাপ করুন"
        zIndexClass="z-[70]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[56dvh] overflow-y-auto py-1 px-0.5 touch-pan-y"
        >
          {POLYTECHNIC_DEPARTMENTS.map((dept) => {
            const active = department.trim() === dept;
            return (
              <button
                key={dept}
                type="button"
                onClick={() => {
                  setDepartment(dept === 'অন্যান্য বিভাগ' ? '' : dept);
                  setPickerSheet(null);
                }}
                className={`shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold flex items-center justify-between gap-2 text-left transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-sm'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span className="truncate">{dept}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Sliding Action Sheet: Semester Picker */}
      <ActionSheet
        isOpen={pickerSheet === 'semester'}
        onClose={() => setPickerSheet(null)}
        title="বর্তমান সেমিস্টার নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে আপনার পর্ব বেছে নিন"
        zIndexClass="z-[70]"
      >
        <div
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="flex flex-col gap-2 max-h-[54dvh] overflow-y-auto py-1 px-0.5 touch-pan-y"
        >
          {SEMESTERS.map((s) => {
            const active = semester === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSemester(s);
                  setPickerSheet(null);
                }}
                className={`shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-bold flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'sky-white-gradient text-white border-transparent shadow-sm'
                    : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                }`}
              >
                <span>{s}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </ActionSheet>

      {/* Sliding Action Sheet: Blood Group Picker (Vertical Scrollable List) */}
      <ActionSheet
        isOpen={pickerSheet === 'bloodGroup'}
        onClose={() => setPickerSheet(null)}
        title="রক্তের গ্রুপ নির্বাচন করুন"
        subtitle="উপর-নিচে স্ক্রল করে আপনার রক্তের গ্রুপ বেছে নিন"
        zIndexClass="z-[70]"
      >
        <div className="space-y-3">
          <div
            onPointerDownCapture={(e) => e.stopPropagation()}
            className="flex flex-col gap-2 max-h-[50dvh] overflow-y-auto snap-y py-1 px-0.5 touch-pan-y"
          >
            {BLOOD_GROUPS.map((bg) => {
              const active = bloodGroup === bg;
              return (
                <button
                  key={bg}
                  type="button"
                  onClick={() => {
                    setBloodGroup(bg);
                    setPickerSheet(null);
                  }}
                  className={`snap-center shrink-0 w-full min-h-[48px] px-4 rounded-[18px] border text-sm font-extrabold tabular-nums flex items-center justify-between gap-2 transition-all ${
                    active
                      ? 'sky-white-gradient text-white border-transparent shadow-sm'
                      : 'bg-white/85 border-[#E2E8F0] text-[#0F172A] hover:border-[#38BDF8]/70'
                  }`}
                >
                  <span>{bg}</span>
                  {active && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
          {bloodGroup && (
            <button
              type="button"
              onClick={() => {
                setBloodGroup('');
                setPickerSheet(null);
              }}
              className="w-full min-h-[44px] rounded-[16px] bg-[#FFF1F2] border border-[#FECDD3] text-[#F43F5E] text-xs font-bold"
            >
              রক্তের গ্রুপ মুছে ফেলুন
            </button>
          )}
        </div>
      </ActionSheet>
    </div>
  );
};
