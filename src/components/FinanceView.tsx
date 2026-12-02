import { useMemo, useState } from 'react';
import { Check, Download, Plus, Printer, Trash2, X } from 'lucide-react';
import type { CashTransaction, DuePayment, RTDatabase } from '../types.ts';
import {
  BULAN_ID,
  BULAN_SINGKAT,
  downloadCsv,
  formatRupiah,
  formatTanggalId,
} from '../utils/format.ts';

interface FinanceViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  onToggleDue: (payload: {
    householdId: string;
    tahun: number;
    bulan: number;
    metode: 'Tunai' | 'Transfer' | 'QRIS';
    nominal: number;
  }) => Promise<void>;
  onAddCashflow: (payload: Omit<CashTransaction, 'id'>) => Promise<void>;
  onDeleteCashflow: (id: string) => Promise<void>;
}

export function FinanceView({
  db,
  role,
  onToggleDue,
  onAddCashflow,
  onDeleteCashflow,
}: FinanceViewProps) {
  const isPengurus = role === 'pengurus';
  const [tab, setTab] = useState<'iuran' | 'kas'>('iuran');
  const [tahun, setTahun] = useState<number>(2026);
  const [metodeBayar, setMetodeBayar] = useState<'Tunai' | 'Transfer' | 'QRIS'>('Tunai');
  const [filterJenis, setFilterJenis] = useState<'Semua' | 'Pemasukan' | 'Pengeluaran'>('Semua');
  const [showKasModal, setShowKasModal] = useState(false);
  const [receiptDue, setReceiptDue] = useState<DuePayment | null>(null);

  const [kasForm, setKasForm] = useState<Omit<CashTransaction, 'id'>>({
    tanggal: '2026-12-01',
    jenis: 'Pengeluaran',
    kategori: 'Operasional RT',
    uraian: '',
    nominal: 0,
    penanggungJawab: db.profile.bendahara,
  });

  const totals = useMemo(() => {
    const masuk = db.cashflow
      .filter((c) => c.jenis === 'Pemasukan')
      .reduce((s, c) => s + c.nominal, 0);
    const keluar = db.cashflow
      .filter((c) => c.jenis === 'Pengeluaran')
      .reduce((s, c) => s + c.nominal, 0);
    return { masuk, keluar, saldo: masuk - keluar };
  }, [db.cashflow]);

  const filteredCashflow = useMemo(() => {
    return db.cashflow.filter((c) => {
      if (filterJenis !== 'Semua' && c.jenis !== filterJenis) return false;
      return true;
    });
  }, [db.cashflow, filterJenis]);

  const findDue = (householdId: string, bulan: number): DuePayment | undefined =>
    db.dues.find((d) => d.householdId === householdId && d.tahun === tahun && d.bulan === bulan);

  const handleSaveKas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kasForm.uraian.trim() || kasForm.nominal <= 0) return;
    await onAddCashflow(kasForm);
    setShowKasModal(false);
    setKasForm({
      tanggal: '2026-12-01',
      jenis: 'Pengeluaran',
      kategori: 'Operasional RT',
      uraian: '',
      nominal: 0,
      penanggungJawab: db.profile.bendahara,
    });
  };

  const handleExportKasCsv = () => {
    const headers = ['Tanggal', 'Jenis', 'Kategori', 'Uraian', 'Nominal (Rp)', 'Penanggung Jawab'];
    const rows = filteredCashflow.map((c) => [
      c.tanggal,
      c.jenis,
      c.kategori,
      c.uraian,
      c.nominal,
      c.penanggungJawab,
    ]);
    downloadCsv(`buku-kas-rt${db.profile.rt}.csv`, headers, rows);
  };

  const receiptHousehold = receiptDue
    ? db.households.find((h) => h.id === receiptDue.householdId)
    : null;

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Pemasukan Kas</p>
          <p className="text-xl font-bold text-teal-700 mt-1.5 font-mono tabular-nums">
            {formatRupiah(totals.masuk)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Pengeluaran Kas</p>
          <p className="text-xl font-bold text-rose-700 mt-1.5 font-mono tabular-nums">
            {formatRupiah(totals.keluar)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo Bersih Kas RT</p>
          <p className="text-xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {formatRupiah(totals.saldo)}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('iuran')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'iuran'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Matriks Iuran Bulanan
            </button>
            <button
              type="button"
              onClick={() => setTab('kas')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'kas'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Buku Kas Umum ({db.cashflow.length})
            </button>
          </div>

          {tab === 'iuran' ? (
            <>
              <select
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                aria-label="Pilih Tahun Iuran"
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
              >
                <option value={2025}>Tahun 2025</option>
                <option value={2026}>Tahun 2026</option>
                <option value={2027}>Tahun 2027</option>
              </select>
              {isPengurus && (
                <select
                  value={metodeBayar}
                  onChange={(e) =>
                    setMetodeBayar(e.target.value as 'Tunai' | 'Transfer' | 'QRIS')
                  }
                  aria-label="Metode Pembayaran Default"
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Tunai">Metode Klik: Tunai</option>
                  <option value="Transfer">Metode Klik: Transfer</option>
                  <option value="QRIS">Metode Klik: QRIS</option>
                </select>
              )}
            </>
          ) : (
            <select
              value={filterJenis}
              onChange={(e) =>
                setFilterJenis(e.target.value as 'Semua' | 'Pemasukan' | 'Pengeluaran')
              }
              aria-label="Filter Jenis Transaksi"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="Semua">Semua Transaksi</option>
              <option value="Pemasukan">Hanya Pemasukan</option>
              <option value="Pengeluaran">Hanya Pengeluaran</option>
            </select>
          )}
        </div>

        {isPengurus && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportKasCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor Kas CSV
            </button>
            <button
              type="button"
              onClick={() => setShowKasModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Transaksi Kas
            </button>
          </div>
        )}
      </div>

      {/* Matriks Iuran 12 Bulan */}
      {tab === 'iuran' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              {isPengurus ? (
                <>
                  Klik kotak bulan untuk menandai <strong>Lunas</strong> (otomatis masuk ke Buku Kas
                  sebesar{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(db.profile.nominalIuranWajib)}
                  </span>
                  ) atau klik lagi untuk membatalkan.
                </>
              ) : (
                <>
                  Transparansi status pembayaran iuran bulanan warga (Mode Lihat Saja ·{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(db.profile.nominalIuranWajib)}/bln
                  </span>
                  ).
                </>
              )}
            </p>
            {isPengurus && (
              <span className="text-xs text-slate-500">Klik Struk untuk cetak bukti</span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 min-w-[200px]">Warga / Blok</th>
                  {BULAN_SINGKAT.map((b) => (
                    <th key={b} className="py-3 px-2 text-center w-12">
                      {b}
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right">Total {tahun}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {db.households.map((h) => {
                  const yearlyTotal = db.dues
                    .filter((d) => d.householdId === h.id && d.tahun === tahun)
                    .reduce((s, d) => s + d.nominal, 0);
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">{h.kepalaKeluarga}</p>
                        <p className="text-[11px] text-slate-500">{h.blokRumah}</p>
                      </td>
                      {BULAN_SINGKAT.map((_, idx) => {
                        const bulanNum = idx + 1;
                        const due = findDue(h.id, bulanNum);
                        return (
                          <td key={bulanNum} className="py-2 px-1.5 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <button
                                type="button"
                                disabled={!isPengurus}
                                onClick={() => {
                                  if (!isPengurus) return;
                                  void onToggleDue({
                                    householdId: h.id,
                                    tahun,
                                    bulan: bulanNum,
                                    metode: metodeBayar,
                                    nominal: db.profile.nominalIuranWajib,
                                  });
                                }}
                                title={
                                  due
                                    ? `Lunas ${BULAN_ID[idx]}`
                                    : isPengurus
                                      ? `Tandai Lunas ${BULAN_ID[idx]} ${tahun}`
                                      : `Belum Lunas ${BULAN_ID[idx]} ${tahun}`
                                }
                                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                                  due
                                    ? 'bg-teal-700 border-teal-700 text-white'
                                    : 'bg-white border-slate-200 text-transparent'
                                } ${
                                  isPengurus
                                    ? due
                                      ? 'hover:bg-teal-800 cursor-pointer'
                                      : 'hover:border-teal-500 cursor-pointer'
                                    : 'cursor-default'
                                }`}
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              {isPengurus && due && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptDue(due)}
                                  className="text-[10px] font-mono text-teal-700 hover:underline"
                                >
                                  Struk
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatRupiah(yearlyTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Buku Kas Umum */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Uraian Transaksi</th>
                  <th className="py-3 px-4">Penanggung Jawab</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  {isPengurus && <th className="py-3 px-4 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCashflow.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {formatTanggalId(c.tanggal)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {c.kategori}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-800">{c.uraian}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {c.penanggungJawab}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        c.jenis === 'Pemasukan' ? 'text-teal-700' : 'text-rose-700'
                      }`}
                    >
                      {c.jenis === 'Pemasukan' ? '+' : '-'} {formatRupiah(c.nominal)}
                    </td>
                    {isPengurus && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteCashflow(c.id)}
                          title="Hapus Transaksi"
                          className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah Transaksi Kas */}
      {showKasModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSaveKas}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Catat Transaksi Kas RT</h3>
              <button
                type="button"
                onClick={() => setShowKasModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tanggal</label>
                  <input
                    required
                    type="date"
                    value={kasForm.tanggal}
                    onChange={(e) => setKasForm({ ...kasForm, tanggal: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jenis Transaksi</label>
                  <select
                    value={kasForm.jenis}
                    onChange={(e) =>
                      setKasForm({
                        ...kasForm,
                        jenis: e.target.value as 'Pemasukan' | 'Pengeluaran',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="Pemasukan">Pemasukan</option>
                    <option value="Pengeluaran">Pengeluaran</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori</label>
                <input
                  required
                  type="text"
                  value={kasForm.kategori}
                  onChange={(e) => setKasForm({ ...kasForm, kategori: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  placeholder="Misal: Keamanan & Kebersihan, Donasi, Perbaikan Fasilitas"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Uraian</label>
                <textarea
                  required
                  rows={2}
                  value={kasForm.uraian}
                  onChange={(e) => setKasForm({ ...kasForm, uraian: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  placeholder="Keterangan detail transaksi..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nominal (Rp)</label>
                  <input
                    required
                    type="number"
                    min={1000}
                    step={500}
                    value={kasForm.nominal || ''}
                    onChange={(e) => setKasForm({ ...kasForm, nominal: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Penanggung Jawab</label>
                  <input
                    required
                    type="text"
                    value={kasForm.penanggungJawab}
                    onChange={(e) => setKasForm({ ...kasForm, penanggungJawab: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowKasModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Transaksi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Kwitansi Iuran Siap Cetak */}
      {receiptDue && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 print-sheet">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
              <h3 className="text-sm font-bold text-slate-900">Bukti Pembayaran Iuran RT</h3>
              <button
                type="button"
                onClick={() => setReceiptDue(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 border border-slate-300 rounded-lg p-5 space-y-3 text-xs">
              <div className="border-b border-slate-200 pb-3 text-center">
                <p className="font-bold text-sm text-slate-900">
                  KWITANSI IURAN WARGA RT {db.profile.rt} / RW {db.profile.rw}
                </p>
                <p className="text-slate-500">
                  {db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'} {db.profile.kelurahan},{' '}
                  Kec. {db.profile.kecamatan}, {db.profile.kota}
                </p>
                <p className="font-mono text-[11px] text-slate-600 mt-1">
                  No: {receiptDue.noKwitansi}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Telah Terima Dari</span>
                  <span className="font-semibold text-slate-900">
                    {receiptHousehold?.kepalaKeluarga ?? '-'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Alamat / Blok</span>
                  <span className="text-slate-800">{receiptHousehold?.blokRumah ?? '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Untuk Pembayaran</span>
                  <span className="text-slate-800">
                    Iuran Wajib {BULAN_ID[receiptDue.bulan - 1]} {receiptDue.tahun}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Metode / Tanggal</span>
                  <span className="tabular-nums text-slate-800">
                    {receiptDue.metode} · {formatTanggalId(receiptDue.tanggalBayar)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="font-semibold text-slate-700">Jumlah Lunas</span>
                <span className="text-base font-bold font-mono text-teal-700 tabular-nums">
                  {formatRupiah(receiptDue.nominal)}
                </span>
              </div>

              <div className="pt-4 text-right text-[11px] text-slate-600">
                <p>Bendahara RT {db.profile.rt},</p>
                <p className="mt-8 font-semibold text-slate-900">{db.profile.bendahara}</p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptDue(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Kwitansi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
