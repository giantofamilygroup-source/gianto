import { useEffect, useState } from 'react';
import { Coins, Eye, EyeOff, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { LoggedInResident, UserRole } from '../types.ts';

export type AuthLoginRole = UserRole;

interface AuthModalProps {
  open: boolean;
  initialRole?: AuthLoginRole;
  wargaOnly?: boolean;
  adminConfigured: boolean;
  arisanConfigured: boolean;
  onClose: () => void;
  onAuthenticated: (
    token: string,
    role: AuthLoginRole,
    resident?: LoggedInResident | null
  ) => Promise<void>;
}

export function AuthModal({
  open,
  initialRole = 'pengurus',
  wargaOnly = false,
  adminConfigured,
  arisanConfigured,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [targetRole, setTargetRole] = useState<AuthLoginRole>(wargaOnly ? 'warga' : initialRole);
  const [nik, setNik] = useState('');
  const [showNik, setShowNik] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTargetRole(wargaOnly ? 'warga' : initialRole);
      setNik('');
      setPassword('');
      setConfirmPassword('');
      setError(null);
    }
  }, [open, initialRole, wargaOnly]);

  if (!open) return null;

  const isWarga = targetRole === 'warga';
  const isConfigured =
    targetRole === 'pengurus'
      ? adminConfigured
      : targetRole === 'pengurus_arisan'
        ? arisanConfigured
        : true;
  const roleLabel =
    targetRole === 'warga'
      ? 'Warga'
      : targetRole === 'pengurus'
        ? 'Admin / Pengurus RT'
        : 'Pengurus Arisan';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isWarga) {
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
          role?: AuthLoginRole;
          resident?: LoggedInResident;
          error?: string;
        };
        if (!res.ok || !data.token) {
          setError(data.error ?? 'NIK tidak terdaftar atau gagal masuk.');
          return;
        }
        setNik('');
        await onAuthenticated(data.token, data.role ?? 'warga', data.resident ?? null);
        onClose();
      } catch {
        setError('Tidak dapat terhubung ke server. Pastikan perangkat sedang online untuk login.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isConfigured) {
      if (password.trim().length < 8) {
        setError(`Kata sandi ${roleLabel} minimal 8 karakter.`);
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = isConfigured ? '/api/auth/login' : '/api/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, targetRole }),
      });
      const data = (await res.json()) as {
        token?: string;
        role?: AuthLoginRole;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error ?? `Gagal masuk sebagai ${roleLabel}.`);
        return;
      }
      setPassword('');
      setConfirmPassword('');
      await onAuthenticated(data.token, data.role ?? targetRole, null);
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server. Pastikan perangkat sedang online untuk login.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              {targetRole === 'warga' ? (
                <UserCheck className="w-4 h-4" />
              ) : targetRole === 'pengurus_arisan' ? (
                <Coins className="w-4 h-4" />
              ) : isConfigured ? (
                <Lock className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isWarga
                  ? 'Masuk Mode Warga (NIK)'
                  : isConfigured
                    ? `Masuk ${roleLabel}`
                    : `Buat Kata Sandi ${roleLabel}`}
              </h3>
              <p className="text-xs text-slate-500">
                {targetRole === 'warga'
                  ? 'Akses baca informasi RT, jadwal, kas, dan arisan menggunakan 16 digit NIK.'
                  : targetRole === 'pengurus'
                    ? 'Akses edit seluruh data RT, NIK/KK, surat pengantar, dan pengaturan.'
                    : 'Akses edit khusus Arisan Warga (peserta, setoran, & kocokan) tanpa membuka NIK/KK.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pilihan Peran (disembunyikan saat mode warga) */}
        {!wargaOnly && (
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg text-[11px]">
            <button
              type="button"
              onClick={() => {
                setTargetRole('warga');
                setError(null);
              }}
              className={`py-2 px-2 rounded-md font-semibold transition-colors ${
                targetRole === 'warga'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Warga (NIK)
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetRole('pengurus');
                setError(null);
              }}
              className={`py-2 px-2 rounded-md font-semibold transition-colors ${
                targetRole === 'pengurus'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin RT
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetRole('pengurus_arisan');
                setError(null);
              }}
              className={`py-2 px-2 rounded-md font-semibold transition-colors ${
                targetRole === 'pengurus_arisan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin Arisan
            </button>
          </div>
        )}

        {error && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="space-y-3 text-xs">
          {isWarga ? (
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                NIK Warga (16 Digit Angka)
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
                  placeholder="Masukkan 16 digit NIK..."
                  className="w-full pl-3 pr-9 py-2.5 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNik((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showNik ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {isConfigured
                    ? `Kata Sandi ${roleLabel}`
                    : `Kata Sandi ${roleLabel} Baru (min. 8 karakter)`}
                </label>
                <input
                  required
                  type="password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {!isConfigured && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Ulangi Kata Sandi Baru
                  </label>
                  <input
                    required
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang kata sandi..."
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              )}
            </>
          )}
        </div>

        <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
          >
            {submitting
              ? 'Memverifikasi...'
              : isWarga
                ? 'Masuk Warga'
                : isConfigured
                  ? `Masuk ${roleLabel}`
                  : 'Simpan & Masuk'}
          </button>
        </div>
      </form>
    </div>
  );
}
