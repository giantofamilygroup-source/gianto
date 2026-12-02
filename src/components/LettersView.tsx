import { useMemo, useState } from 'react';
import { CheckCircle2, FileText, Lock, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import type { LetterStatus, LetterType, OfficialLetter, RTDatabase } from '../types.ts';
import { formatTanggalId, getRomanMonth } from '../utils/format.ts';

interface LettersViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  onAddLetter: (data: Omit<OfficialLetter, 'id'>) => Promise<void>;
  onUpdateLetter: (id: string, data: Partial<OfficialLetter>) => Promise<void>;
  onDeleteLetter: (id: string) => Promise<void>;
}

const LETTER_TYPES: LetterType[] = [
  'Pengantar KTP / KK',
  'Keterangan Domisili',
  'Keterangan Tidak Mampu (SKTM)',
  'Pengantar Pindah Domisili',
  'Keterangan Usaha Mikro',
  'Izin Keramaian / Acara',
  'Keterangan Kelahiran / Kematian',
];

export function LettersView({
  db,
  role,
  onAddLetter,
  onUpdateLetter,
  onDeleteLetter,
}: LettersViewProps) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'Semua' | LetterStatus>('Semua');
  const [showModal, setShowModal] = useState(false);
  const [previewLetter, setPreviewLetter] = useState<OfficialLetter | null>(null);

  const generateNomorSurat = (tanggal: string) => {
    const seq = String(db.letters.length + 1).padStart(3, '0');
    const rom = getRomanMonth(tanggal);
    const yr = tanggal.slice(0, 4) || '2026';
    return `${seq}/SP-RT${db.profile.rt}/${rom}/${yr}`;
  };

  const buildInitialForm = (): Omit<OfficialLetter, 'id'> => {
    const firstResident = db.residents[0];
    const kk = db.households.find((h) => h.id === firstResident?.householdId);
    const today = '2026-12-01';
    return {
      nomorSurat: generateNomorSurat(today),
      tanggalSurat: today,
      jenisSurat: 'Pengantar KTP / KK',
      residentId: firstResident?.id ?? '',
      namaPemohon: firstResident?.nama ?? '',
      nikPemohon: firstResident?.nik ?? '',
      tempatTanggalLahir: firstResident
        ? `${firstResident.tempatLahir}, ${formatTanggalId(firstResident.tanggalLahir)}`
        : '',
      jenisKelamin: firstResident?.jenisKelamin ?? 'Laki-laki',
      agama: firstResident?.agama ?? 'Islam',
      pekerjaan: firstResident?.pekerjaan ?? '',
      alamatPemohon: kk
        ? `${kk.alamatLengkap}, RT ${db.profile.rt} / RW ${db.profile.rw}`
        : '',
      keperluan: '',
      status: 'Menunggu',
      catatanPakRt: '',
    };
  };

  const [form, setForm] = useState<Omit<OfficialLetter, 'id'>>(buildInitialForm);

  const handleSelectResident = (residentId: string) => {
    const res = db.residents.find((r) => r.id === residentId);
    if (!res) return;
    const kk = db.households.find((h) => h.id === res.householdId);
    setForm((prev) => ({
      ...prev,
      residentId: res.id,
      namaPemohon: res.nama,
      nikPemohon: res.nik,
      tempatTanggalLahir: `${res.tempatLahir}, ${formatTanggalId(res.tanggalLahir)}`,
      jenisKelamin: res.jenisKelamin,
      agama: res.agama,
      pekerjaan: res.pekerjaan,
      alamatPemohon: kk
        ? `${kk.alamatLengkap}, RT ${db.profile.rt} / RW ${db.profile.rw}`
        : prev.alamatPemohon,
    }));
  };

  const filteredLetters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.letters.filter((l) => {
      if (filterStatus !== 'Semua' && l.status !== filterStatus) return false;
      if (!q) return true;
      return (
        l.namaPemohon.toLowerCase().includes(q) ||
        l.nomorSurat.toLowerCase().includes(q) ||
        l.jenisSurat.toLowerCase().includes(q) ||
        l.nikPemohon.includes(q)
      );
    });
  }, [db.letters, search, filterStatus]);

  if (role !== 'pengurus') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Layanan Surat Pengantar Khusus Pengurus RT
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Arsip dan pembuatan surat pengantar memuat data pribadi warga (NIK, No. KK, dan alamat
          lengkap). Demi menjaga kerahasiaan data pribadi, menu ini dikunci dalam Mode Warga.
        </p>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.namaPemohon.trim() || !form.keperluan.trim()) return;
    await onAddLetter(form);
    setShowModal(false);
  };

  const getStatusTextClass = (status: LetterStatus) => {
    if (status === 'Selesai') return 'text-teal-700 font-semibold';
    if (status === 'Disetujui') return 'text-sky-700 font-semibold';
    return 'text-amber-700 font-semibold';
  };

  const getStatementBody = (letter: OfficialLetter) => {
    const wilayahLabel = db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kelurahan';
    switch (letter.jenisSurat) {
      case 'Keterangan Domisili':
        return `Orang tersebut di atas benar-benar berdomisili dan bertempat tinggal di wilayah RT ${db.profile.rt} / RW ${db.profile.rw}, ${wilayahLabel} ${db.profile.kelurahan}, Kecamatan ${db.profile.kecamatan}, ${db.profile.kota}.`;
      case 'Keterangan Tidak Mampu (SKTM)':
        return `Berdasarkan pendataan dan pengamatan pengurus RT ${db.profile.rt} / RW ${db.profile.rw}, yang bersangkutan adalah benar warga kami yang tergolong keluarga kurang mampu secara ekonomi.`;
      case 'Keterangan Usaha Mikro':
        return `Yang bersangkutan adalah benar warga berdomisili di wilayah RT ${db.profile.rt} / RW ${db.profile.rw} dan memiliki kegiatan usaha mikro/rumahan yang berjalan dengan baik serta tidak mengganggu ketertiban lingkungan.`;
      case 'Izin Keramaian / Acara':
        return `Pengurus RT ${db.profile.rt} / RW ${db.profile.rw} memberikan pengantar permohonan izin pelaksanaan kegiatan/acara warga sebagaimana keperluan tersebut di bawah ini, dengan tetap menjaga ketertiban dan keamanan lingkungan.`;
      default:
        return `Orang tersebut di atas adalah benar warga kami yang tercatat pada wilayah RT ${db.profile.rt} / RW ${db.profile.rw}, ${wilayahLabel} ${db.profile.kelurahan}, Kecamatan ${db.profile.kecamatan}, ${db.profile.kota}.`;
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['Semua', 'Menunggu', 'Disetujui', 'Selesai'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor surat, pemohon, NIK..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setForm(buildInitialForm());
            setShowModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Buat Surat Pengantar
        </button>
      </div>

      {/* Daftar Surat */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        {filteredLetters.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">Belum ada surat pengantar</p>
            <p className="text-xs text-slate-500 mt-1">
              Buat surat pengantar resmi untuk warga dengan nomor surat otomatis.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nomor &amp; Tanggal Surat</th>
                  <th className="py-3 px-4">Jenis Surat</th>
                  <th className="py-3 px-4">Pemohon</th>
                  <th className="py-3 px-4">Keperluan</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLetters.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {l.nomorSurat}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {formatTanggalId(l.tanggalSurat)}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800">
                      {l.jenisSurat}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-semibold text-slate-900">{l.namaPemohon}</p>
                      <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                        NIK: {l.nikPemohon}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px]">
                      <p className="line-clamp-2">{l.keperluan}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <select
                        value={l.status}
                        onChange={(e) =>
                          onUpdateLetter(l.id, { status: e.target.value as LetterStatus })
                        }
                        aria-label={`Status surat ${l.nomorSurat}`}
                        className={`bg-transparent border border-slate-200 rounded-md px-2 py-1 text-xs ${getStatusTextClass(
                          l.status
                        )}`}
                      >
                        <option value="Menunggu">Menunggu</option>
                        <option value="Disetujui">Disetujui</option>
                        <option value="Selesai">Selesai</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewLetter(l)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Pratinjau / Cetak
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLetter(l.id)}
                          title="Hapus Surat"
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Buat Surat Baru */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Buat Surat Pengantar Resmi</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor Surat</label>
                <input
                  required
                  type="text"
                  value={form.nomorSurat}
                  onChange={(e) => setForm({ ...form, nomorSurat: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tanggal Surat</label>
                <input
                  required
                  type="date"
                  value={form.tanggalSurat}
                  onChange={(e) => setForm({ ...form, tanggalSurat: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Jenis Surat</label>
                <select
                  value={form.jenisSurat}
                  onChange={(e) => setForm({ ...form, jenisSurat: e.target.value as LetterType })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {LETTER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Pilih Warga Terdaftar (Isi Otomatis)
                </label>
                <select
                  value={form.residentId}
                  onChange={(e) => handleSelectResident(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50"
                >
                  {db.residents.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nama} — NIK {r.nik}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Pemohon</label>
                <input
                  required
                  type="text"
                  value={form.namaPemohon}
                  onChange={(e) => setForm({ ...form, namaPemohon: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">NIK Pemohon</label>
                <input
                  required
                  type="text"
                  value={form.nikPemohon}
                  onChange={(e) => setForm({ ...form, nikPemohon: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Alamat Domisili</label>
                <input
                  required
                  type="text"
                  value={form.alamatPemohon}
                  onChange={(e) => setForm({ ...form, alamatPemohon: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Keperluan Surat</label>
                <textarea
                  required
                  rows={2}
                  value={form.keperluan}
                  onChange={(e) => setForm({ ...form, keperluan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  placeholder="Contoh: Pengurusan perpanjangan KTP / pembuatan SKCK / administrasi sekolah..."
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Catatan Pak RT</label>
                <input
                  type="text"
                  value={form.catatanPakRt}
                  onChange={(e) => setForm({ ...form, catatanPakRt: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Surat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pratinjau & Cetak A4 Resmi */}
      {previewLetter && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl p-6 sm:p-8 print-sheet my-auto">
            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-slate-200 no-print">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau Cetak Surat Resmi (Ukuran A4)
                </h3>
                <p className="text-xs text-slate-500">
                  Siap dicetak untuk ditandatangani &amp; distempel Ketua RT
                </p>
              </div>
              <div className="flex items-center gap-2">
                {previewLetter.status !== 'Selesai' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateLetter(previewLetter.id, { status: 'Disetujui' });
                      setPreviewLetter({ ...previewLetter, status: 'Disetujui' });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Setujui Surat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewLetter(null)}
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Dokumen Formal Kop Surat RT */}
            <div className="text-slate-950 text-[13px] leading-relaxed font-serif">
              <div className="text-center border-b-4 border-double border-slate-900 pb-3 mb-5">
                <p className="text-xs font-bold tracking-wider uppercase">
                  PEMERINTAH {db.profile.kota}
                </p>
                <p className="text-xs font-semibold uppercase">
                  KECAMATAN {db.profile.kecamatan} ·{' '}
                  {db.profile.jenisWilayah === 'Desa' ? 'DESA' : 'KELURAHAN'} {db.profile.kelurahan}
                </p>
                <p className="text-base font-bold uppercase mt-0.5">
                  RUKUN TETANGGA {db.profile.rt} / RUKUN WARGA {db.profile.rw}
                </p>
                <p className="text-[11px] text-slate-700 mt-0.5">
                  Sekretariat: {db.profile.alamatSekretariat} · Telp: {db.profile.teleponRt}
                </p>
              </div>

              <div className="text-center mb-6">
                <p className="text-sm font-bold underline uppercase">
                  SURAT {previewLetter.jenisSurat}
                </p>
                <p className="text-xs font-mono mt-1">Nomor: {previewLetter.nomorSurat}</p>
              </div>

              <p className="mb-4">
                Yang bertanda tangan di bawah ini Ketua RT {db.profile.rt} / RW {db.profile.rw}{' '}
                {db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kelurahan'} {db.profile.kelurahan},{' '}
                Kecamatan {db.profile.kecamatan}, {db.profile.kota}, menerangkan dengan
                sesungguhnya bahwa:
              </p>

              <table className="w-full mb-5 text-[13px]">
                <tbody>
                  <tr>
                    <td className="py-1 w-44">Nama Lengkap</td>
                    <td className="py-1 w-4">:</td>
                    <td className="py-1 font-bold">{previewLetter.namaPemohon}</td>
                  </tr>
                  <tr>
                    <td className="py-1">NIK</td>
                    <td className="py-1">:</td>
                    <td className="py-1 font-mono">{previewLetter.nikPemohon}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Tempat / Tgl. Lahir</td>
                    <td className="py-1">:</td>
                    <td className="py-1">{previewLetter.tempatTanggalLahir}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Jenis Kelamin</td>
                    <td className="py-1">:</td>
                    <td className="py-1">{previewLetter.jenisKelamin}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Agama</td>
                    <td className="py-1">:</td>
                    <td className="py-1">{previewLetter.agama}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Pekerjaan</td>
                    <td className="py-1">:</td>
                    <td className="py-1">{previewLetter.pekerjaan}</td>
                  </tr>
                  <tr>
                    <td className="py-1 align-top">Alamat</td>
                    <td className="py-1 align-top">:</td>
                    <td className="py-1">{previewLetter.alamatPemohon}</td>
                  </tr>
                </tbody>
              </table>

              <p className="mb-3">{getStatementBody(previewLetter)}</p>

              <p className="mb-4">
                Surat pengantar/keterangan ini diberikan kepada yang bersangkutan untuk keperluan:{' '}
                <strong>{previewLetter.keperluan}</strong>.
              </p>

              <p className="mb-8">
                Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan
                sebagaimana mestinya.
              </p>

              <div className="flex justify-between items-end pt-4">
                <div className="text-center w-48">
                  <p className="text-xs text-slate-600">Mengetahui,</p>
                  <p className="text-xs font-semibold">Ketua RW {db.profile.rw}</p>
                  <div className="h-16" />
                  <p className="text-xs border-t border-slate-400 pt-1">
                    ( ........................................ )
                  </p>
                </div>

                <div className="text-center w-56">
                  <p className="text-xs">
                    {db.profile.kota}, {formatTanggalId(previewLetter.tanggalSurat)}
                  </p>
                  <p className="text-xs font-semibold">Ketua RT {db.profile.rt}</p>
                  <div className="h-16" />
                  <p className="text-xs font-bold underline">{db.profile.ketuaRt}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
