import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { RTDatabase, RTProfile, UserRole } from '../types.ts';
import { compressImageFile } from '../utils/image.ts';

interface SettingsViewProps {
  db: RTDatabase;
  role: UserRole;
  arisanConfigured: boolean;
  usingEnvPasscode: boolean;
  usingArisanEnvPasscode: boolean;
  onLogout: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onSetArisanPassword: (newPassword: string) => Promise<void>;
  onUpdateProfile: (profile: RTProfile) => Promise<void>;
  onRestoreBackup: (data: RTDatabase) => Promise<void>;
  onResetSeed: () => Promise<void>;
}

export function SettingsView({
  db,
  role,
  arisanConfigured,
  usingEnvPasscode,
  usingArisanEnvPasscode,
  onLogout,
  onChangePassword,
  onSetArisanPassword,
  onUpdateProfile,
  onRestoreBackup,
  onResetSeed,
}: SettingsViewProps) {
  const isPengurus = role === 'pengurus';
  const [form, setForm] = useState<RTProfile>(db.profile);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [arisanNewPwd, setArisanNewPwd] = useState('');
  const [arisanPwdMsg, setArisanPwdMsg] = useState<string | null>(null);
  const [arisanPwdError, setArisanPwdError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState<'ketua' | 'banner' | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSavedMsg, setPhotoSavedMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ketuaPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(db.profile);
  }, [db.profile]);

  if (!isPengurus) {
    return (
      <div className="space-y-6 max-w-2xl">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Akses Pengaturan &amp; Hak Edit Pengurus RT
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {role === 'pengurus_arisan' ? (
                  <>
                    Anda sedang masuk sebagai <strong>Pengurus Arisan</strong>. Hak edit Anda
                    khusus untuk mengelola kelompok, setoran, dan kocokan di menu{' '}
                    <strong>Arisan Warga</strong>. Data pribadi warga (NIK &amp; No. KK) serta
                    pengaturan RT tetap terkunci.
                  </>
                ) : (
                  <>
                    Anda sedang menggunakan aplikasi dalam <strong>Mode Warga (Baca Saja)</strong>.
                    Seluruh pengubahan data, pencatatan iuran/kas, cetak surat pengantar, dan data
                    pribadi (NIK &amp; No. KK) hanya dapat diakses oleh Pengurus RT yang telah login.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1.5">
            <p className="font-semibold text-slate-900">
              Identitas Wilayah RT {db.profile.rt} / RW {db.profile.rw}
            </p>
            <p className="text-slate-600">
              {db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'} {db.profile.kelurahan}, Kec.{' '}
              {db.profile.kecamatan}, {db.profile.kota} {db.profile.kodePos}
            </p>
            <p className="text-slate-600">Sekretariat: {db.profile.alamatSekretariat}</p>
            <p className="text-slate-600">
              Ketua RT: <strong>{db.profile.ketuaRt}</strong> · Kontak: {db.profile.teleponRt}
            </p>
            <p className="text-slate-600">
              Sekretaris 1: {db.profile.sekretaris}
              {db.profile.sekretaris2 ? ` · Sekretaris 2: ${db.profile.sekretaris2}` : ''}
            </p>
            <p className="text-slate-600">
              Bendahara 1: {db.profile.bendahara}
              {db.profile.bendahara2 ? ` · Bendahara 2: ${db.profile.bendahara2}` : ''}
            </p>
          </div>

          {role === 'pengurus_arisan' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
              >
                <LogOut className="w-4 h-4" />
                Keluar Mode Pengurus Arisan
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile(form);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdError(null);
    if (newPassword.trim().length < 8) {
      setPwdError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPwdMsg('Kata sandi Pengurus berhasil diperbarui.');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cadangan-balairt-rt${db.profile.rt}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as RTDatabase;
      if (!parsed.profile || !Array.isArray(parsed.households)) {
        setErrorMsg('Format file JSON tidak sesuai struktur database BalaiRT.');
        return;
      }
      await onRestoreBackup(parsed);
      setForm(parsed.profile);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch {
      setErrorMsg('Gagal membaca file JSON. Pastikan file cadangan valid.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Status Sesi Pengurus */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-slate-900">Mode Pengurus RT Aktif</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Hak akses penuh untuk mengelola data warga (NIK/KK), keuangan, surat, dan pengaturan.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar &amp; Kunci Akses Pengurus
        </button>
      </div>

      {/* Edit Foto Profil Ketua RT & Banner Balai Warga */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Foto Profil &amp; Banner RT</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Unggah foto Ketua RT dan foto Balai Warga/Lingkungan (JPG, PNG, atau WebP). Gambar
              otomatis diperkecil agar ringan saat offline.
            </p>
          </div>
          {photoSavedMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
              <Check className="w-4 h-4" />
              {photoSavedMsg}
            </span>
          )}
        </div>

        {photoError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {photoError}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Foto Profil Ketua RT */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <p className="text-xs font-bold text-slate-900">Foto Profil Ketua RT</p>
            <div className="flex items-center gap-4">
              <img
                src={
                  form.fotoKetuaDataUrl || '/src/assets/images/avatar_pak_rt_1796125020026.jpg'
                }
                alt={form.ketuaRt}
                className="w-20 h-20 rounded-full object-cover border border-slate-200 bg-white shrink-0"
              />
              <div className="space-y-2 min-w-0">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Tampil di menu samping untuk seluruh warga &amp; pengurus.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={photoBusy !== null}
                    onClick={() => ketuaPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {photoBusy === 'ketua' ? 'Memproses...' : 'Pilih Foto'}
                  </button>
                  {form.fotoKetuaDataUrl && (
                    <button
                      type="button"
                      disabled={photoBusy !== null}
                      onClick={async () => {
                        setPhotoError(null);
                        setPhotoSavedMsg(null);
                        const next = { ...form, fotoKetuaDataUrl: '' };
                        setForm(next);
                        await onUpdateProfile(next);
                        setPhotoSavedMsg('Foto profil dikembalikan ke bawaan.');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                </div>
                <input
                  ref={ketuaPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setPhotoError(null);
                    setPhotoSavedMsg(null);
                    setPhotoBusy('ketua');
                    try {
                      const dataUrl = await compressImageFile(file, 360, 360, 0.84);
                      const next = { ...form, fotoKetuaDataUrl: dataUrl };
                      setForm(next);
                      await onUpdateProfile(next);
                      setPhotoSavedMsg('Foto Ketua RT diperbarui.');
                    } catch (err) {
                      setPhotoError(
                        err instanceof Error ? err.message : 'Gagal memproses foto Ketua RT.'
                      );
                    } finally {
                      setPhotoBusy(null);
                    }
                  }}
                />
              </div>
            </div>
          </div>

          {/* Foto Banner Balai Warga */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <p className="text-xs font-bold text-slate-900">Foto Banner Balai Warga</p>
            <div className="space-y-3">
              <img
                src={
                  form.fotoBannerDataUrl || '/src/assets/images/papan_rt_gumelem_1796127964067.jpg'
                }
                alt="Papan RT 02 RW 02 Desa Gumelem Kulon"
                referrerPolicy="no-referrer"
                className="w-full h-28 rounded-lg object-cover border border-slate-200 bg-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  Tampil di kartu utama halaman Beranda.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={photoBusy !== null}
                    onClick={() => bannerPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {photoBusy === 'banner' ? 'Memproses...' : 'Pilih Banner'}
                  </button>
                  {form.fotoBannerDataUrl && (
                    <button
                      type="button"
                      disabled={photoBusy !== null}
                      onClick={async () => {
                        setPhotoError(null);
                        setPhotoSavedMsg(null);
                        const next = { ...form, fotoBannerDataUrl: '' };
                        setForm(next);
                        await onUpdateProfile(next);
                        setPhotoSavedMsg('Banner dikembalikan ke bawaan.');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                </div>
                <input
                  ref={bannerPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setPhotoError(null);
                    setPhotoSavedMsg(null);
                    setPhotoBusy('banner');
                    try {
                      const dataUrl = await compressImageFile(file, 1200, 600, 0.82);
                      const next = { ...form, fotoBannerDataUrl: dataUrl };
                      setForm(next);
                      await onUpdateProfile(next);
                      setPhotoSavedMsg('Foto Banner Balai Warga diperbarui.');
                    } catch (err) {
                      setPhotoError(
                        err instanceof Error ? err.message : 'Gagal memproses foto banner.'
                      );
                    } finally {
                      setPhotoBusy(null);
                    }
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Form Profil RT */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Identitas Wilayah &amp; Pengurus RT
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Data ini otomatis digunakan pada Kop Surat Pengantar, Kwitansi Iuran, dan Broadcast
              WhatsApp.
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
              <Check className="w-4 h-4" />
              Perubahan Tersimpan
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nomor RT</label>
            <input
              required
              type="text"
              value={form.rt}
              onChange={(e) => setForm({ ...form, rt: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nomor RW</label>
            <input
              required
              type="text"
              value={form.rw}
              onChange={(e) => setForm({ ...form, rw: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Kode Pos</label>
            <input
              type="text"
              value={form.kodePos}
              onChange={(e) => setForm({ ...form, kodePos: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Jenis Wilayah</label>
            <select
              value={form.jenisWilayah ?? 'Desa'}
              onChange={(e) =>
                setForm({ ...form, jenisWilayah: e.target.value as 'Desa' | 'Kelurahan' })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="Desa">Desa</option>
              <option value="Kelurahan">Kelurahan</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Nama {form.jenisWilayah === 'Kelurahan' ? 'Kelurahan' : 'Desa'}
            </label>
            <input
              required
              type="text"
              value={form.kelurahan}
              onChange={(e) => setForm({ ...form, kelurahan: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Kecamatan</label>
            <input
              required
              type="text"
              value={form.kecamatan}
              onChange={(e) => setForm({ ...form, kecamatan: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Kabupaten / Kota</label>
            <input
              required
              type="text"
              value={form.kota}
              onChange={(e) => setForm({ ...form, kota: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Alamat Sekretariat RT</label>
            <input
              required
              type="text"
              value={form.alamatSekretariat}
              onChange={(e) => setForm({ ...form, alamatSekretariat: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nama Ketua RT</label>
            <input
              required
              type="text"
              value={form.ketuaRt}
              onChange={(e) => setForm({ ...form, ketuaRt: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sekretaris 1</label>
            <input
              required
              type="text"
              value={form.sekretaris}
              onChange={(e) => setForm({ ...form, sekretaris: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sekretaris 2</label>
            <input
              type="text"
              placeholder="Nama Sekretaris 2"
              value={form.sekretaris2 ?? ''}
              onChange={(e) => setForm({ ...form, sekretaris2: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Bendahara 1</label>
            <input
              required
              type="text"
              value={form.bendahara}
              onChange={(e) => setForm({ ...form, bendahara: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Bendahara 2</label>
            <input
              type="text"
              placeholder="Nama Bendahara 2"
              value={form.bendahara2 ?? ''}
              onChange={(e) => setForm({ ...form, bendahara2: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Telepon / WA Resmi RT</label>
            <input
              type="text"
              value={form.teleponRt}
              onChange={(e) => setForm({ ...form, teleponRt: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Nominal Iuran Wajib / Bulan (Rp)
            </label>
            <input
              required
              type="number"
              min={0}
              step={5000}
              value={form.nominalIuranWajib}
              onChange={(e) => setForm({ ...form, nominalIuranWajib: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            <Save className="w-4 h-4" />
            Simpan Pengaturan RT
          </button>
        </div>
      </form>

      {/* Keamanan Kata Sandi Pengurus */}
      {!usingEnvPasscode && (
        <form
          onSubmit={handlePasswordChange}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900">Keamanan Akun Pengurus</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ubah kata sandi secara berkala untuk menjaga keamanan data warga.
            </p>
          </div>
          {pwdError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {pwdError}
            </p>
          )}
          {pwdMsg && (
            <p className="text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {pwdMsg}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kata Sandi Saat Ini</label>
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Kata Sandi Baru (min. 8 karakter)
              </label>
              <input
                required
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              Perbarui Kata Sandi
            </button>
          </div>
        </form>
      )}

      {/* Kata Sandi Pengurus Arisan */}
      {!usingArisanEnvPasscode && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setArisanPwdMsg(null);
            setArisanPwdError(null);
            if (arisanNewPwd.trim().length < 8) {
              setArisanPwdError('Kata sandi Pengurus Arisan minimal 8 karakter.');
              return;
            }
            try {
              await onSetArisanPassword(arisanNewPwd);
              setArisanNewPwd('');
              setArisanPwdMsg('Kata sandi Pengurus Arisan berhasil disimpan.');
            } catch (err) {
              setArisanPwdError(
                err instanceof Error ? err.message : 'Gagal menyimpan kata sandi Pengurus Arisan.'
              );
            }
          }}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Akses Pengurus Arisan Warga
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {arisanConfigured
                ? 'Kata sandi Pengurus Arisan sudah aktif. Anda dapat mengganti/mengatur ulang sandi khusus koordinator arisan di sini.'
                : 'Atur kata sandi khusus untuk Pengurus Arisan agar dapat mengelola setoran & kocokan arisan tanpa membuka data NIK/KK.'}
            </p>
          </div>
          {arisanPwdError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {arisanPwdError}
            </p>
          )}
          {arisanPwdMsg && (
            <p className="text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {arisanPwdMsg}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-3 text-xs">
            <input
              required
              type="password"
              value={arisanNewPwd}
              onChange={(e) => setArisanNewPwd(e.target.value)}
              placeholder="Kata sandi Pengurus Arisan (min. 8 karakter)"
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
            >
              Simpan Sandi Arisan
            </button>
          </div>
        </form>
      )}

      {/* Cadangan & Pemulihan Data */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Cadangan &amp; Pemulihan Data</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Unduh seluruh data kependudukan, kas, iuran, surat, dan inventaris sebagai arsip JSON
            atau pulihkan dari file cadangan.
          </p>
        </div>

        {errorMsg && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <Download className="w-4 h-4" />
            Unduh Cadangan JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg"
          >
            <Upload className="w-4 h-4" />
            Pulihkan dari File JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileUpload}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
            >
              <RotateCcw className="w-4 h-4" />
              Reset ke Data Contoh
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onResetSeed();
                  setConfirmReset(false);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Ya, Reset Sekarang
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
