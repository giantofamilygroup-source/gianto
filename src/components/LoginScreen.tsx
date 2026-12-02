import { useState } from 'react';
import {
  Coins,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import type { LoggedInResident, PublicRTProfile, UserRole } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface LoginScreenProps {
  publicProfile: PublicRTProfile;
  adminConfigured: boolean;
  arisanConfigured: boolean;
  isOnline: boolean;
  hasCachedOfflineData: boolean;
  onAuthenticated: (
    token: string,
    role: UserRole,
    resident?: LoggedInResident | null
  ) => Promise<void>;
  onEnterOfflineMode: () => void;
}

export function LoginScreen({
  publicProfile,
  adminConfigured,
  arisanConfigured,
  isOnline,
  hasCachedOfflineData,
  onAuthenticated,
  onEnterOfflineMode,
}: LoginScreenProps) {
  const [loginMode, setLoginMode] = useState<'warga' | 'admin'>('warga');
  const [adminSubRole, setAdminSubRole] = useState<'pengurus' | 'pengurus_arisan'>('pengurus');

  const [nik, setNik] = useState('');
  const [showNik, setShowNik] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  const isAdminRoleConfigured =
    adminSubRole === 'pengurus' ? adminConfigured : arisanConfigured;
  const adminLabel = adminSubRole === 'pengurus' ? 'Admin / Pengurus RT' : 'Pengurus Arisan';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!navigator.onLine) {
      setError('Perangkat sedang offline. Gunakan tombol Buka Mode Offline di bawah jika data sudah tersimpan.');
      return;
    }

    if (loginMode === 'warga') {
      const cleanNik = nik.replace(/\D/g, '');
      if (cleanNik.length !== 16) {
        setError('Masukkan 16 digit NIK yang terdaftar di RT ini.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetRole: 'warga', nik: cleanNik }),
        });
        const data = (await res.json()) as {
          token?: string;
          role?: UserRole;
          resident?: LoggedInResident;
          error?: string;
        };
        if (!res.ok || !data.token) {
          setError(data.error ?? 'NIK tidak ditemukan atau gagal masuk.');
          return;
        }
        setNik('');
        await onAuthenticated(data.token, data.role ?? 'warga', data.resident ?? null);
      } catch {
        setError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Mode Admin (Pengurus RT / Pengurus Arisan) menggunakan kata sandi
    if (!isAdminRoleConfigured) {
      if (password.trim().length < 8) {
        setError(`Kata sandi ${adminLabel} minimal 8 karakter.`);
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    } else if (!password.trim()) {
      setError('Masukkan kata sandi Admin terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isAdminRoleConfigured ? '/api/auth/login' : '/api/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, targetRole: adminSubRole }),
      });
      const data = (await res.json()) as {
        token?: string;
        role?: UserRole;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error ?? `Gagal masuk sebagai ${adminLabel}.`);
        return;
      }
      setPassword('');
      setConfirmPassword('');
      await onAuthenticated(data.token, data.role ?? adminSubRole, null);
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-xs">
        {/* Panel Kiri: Identitas Wilayah */}
        <div className="lg:col-span-5 bg-slate-900 text-white flex flex-col justify-between">
          <div className="relative h-48 lg:h-56 bg-slate-800">
            {!bannerFailed ? (
              <img
                src={
                  publicProfile.fotoBannerDataUrl ||
                  '/src/assets/images/papan_rt_gumelem_1796127964067.jpg'
                }
                alt={`Papan RT ${publicProfile.rt} / RW ${publicProfile.rw}`}
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
            <div className="absolute bottom-3 left-5 right-5">
              <span className="inline-block text-[11px] font-semibold tracking-wide text-teal-300 uppercase">
                BalaiRT · Layanan Warga
              </span>
              <h1 className="text-lg font-bold tracking-tight mt-0.5">
                RT {publicProfile.rt} / RW {publicProfile.rw} ·{' '}
                {publicProfile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'}{' '}
                {publicProfile.kelurahan}
              </h1>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4 text-xs text-slate-300 flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <p className="text-slate-200 leading-relaxed">
                Kecamatan {publicProfile.kecamatan}, Kabupaten {publicProfile.kota} · Kode Pos{' '}
                {publicProfile.kodePos}
              </p>
              <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
                  Akses Terpisah &amp; Data Pribadi Aman
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  • <strong>Warga:</strong> Masuk dengan 16 digit NIK (hanya baca, NIK &amp; No. KK
                  warga lain tetap terlindungi).
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  • <strong>Admin:</strong> Masuk dengan kata sandi untuk mengelola administrasi RT
                  atau Arisan Warga.
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-800">
              <span className="text-[11px] text-slate-400 truncate">
                Ketua RT: {publicProfile.ketuaRt}
              </span>
              <PWAInstallButton compact />
            </div>
          </div>
        </div>

        {/* Panel Kanan: Form Login */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Masuk ke BalaiRT</h2>
            <p className="text-xs text-slate-500 mt-1">
              Pilih akses masuk sebagai Warga (menggunakan NIK) atau Admin (menggunakan kata sandi).
            </p>
          </div>

          {/* Pilihan Mode Utama: Warga (NIK) vs Admin (Kata Sandi) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => {
                setLoginMode('warga');
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                loginMode === 'warga'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              Warga (NIK)
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode('admin');
                setError(null);
              }}
              className={`py-2.5 px-3 rounded-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                loginMode === 'admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              Admin (Kata Sandi)
            </button>
          </div>

          {!isOnline && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 space-y-2">
              <p className="flex items-center gap-2 font-semibold">
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                Perangkat Sedang Offline
              </p>
              {hasCachedOfflineData ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px]">
                    Data warga tanpa NIK/KK sudah tersimpan di HP dan tetap bisa dilihat offline.
                  </span>
                  <button
                    type="button"
                    onClick={onEnterOfflineMode}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
                  >
                    Buka Mode Offline
                  </button>
                </div>
              ) : (
                <p className="text-[11px]">
                  Hubungkan ke internet untuk login pertama kali dan menyinkronkan data ke HP.
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {loginMode === 'warga' ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Nomor Induk Kependudukan (NIK 16 Digit)
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showNik ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={16}
                      autoFocus
                      value={nik}
                      onChange={(e) => setNik(e.target.value.replace(/\D/g, '').slice(0, 16))}
                      placeholder="Masukkan 16 digit NIK Anda..."
                      className="w-full pl-3.5 pr-10 py-2.5 border border-slate-200 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNik((v) => !v)}
                      aria-label={showNik ? 'Sembunyikan NIK' : 'Tampilkan NIK'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showNik ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Gunakan NIK yang terdaftar di buku induk warga RT {publicProfile.rt} / RW{' '}
                    {publicProfile.rw}.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Jenis Admin</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSubRole('pengurus');
                        setError(null);
                      }}
                      className={`px-3 py-2 rounded-lg border font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        adminSubRole === 'pengurus'
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Admin / Pengurus RT
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSubRole('pengurus_arisan');
                        setError(null);
                      }}
                      className={`px-3 py-2 rounded-lg border font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        adminSubRole === 'pengurus_arisan'
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Coins className="w-3.5 h-3.5" />
                      Pengurus Arisan
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    {isAdminRoleConfigured
                      ? `Kata Sandi ${adminLabel}`
                      : `Buat Kata Sandi ${adminLabel} Baru (min. 8 karakter)`}
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi..."
                      className="w-full pl-3.5 pr-10 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {!isAdminRoleConfigured && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">
                      Ulangi Kata Sandi Baru
                    </label>
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang kata sandi..."
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !isOnline}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors"
            >
              {submitting
                ? 'Memverifikasi...'
                : loginMode === 'warga'
                  ? 'Masuk sebagai Warga'
                  : isAdminRoleConfigured
                    ? `Masuk sebagai ${adminLabel}`
                    : `Simpan & Masuk sebagai ${adminLabel}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
