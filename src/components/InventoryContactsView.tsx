import { useState } from 'react';
import { CheckCircle2, Package, PhoneCall, Plus, Trash2, X } from 'lucide-react';
import type {
  EmergencyContact,
  InventoryItem,
  InventoryLoan,
  RTDatabase,
} from '../types.ts';
import { formatTanggalId } from '../utils/format.ts';

interface InventoryContactsViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  onAddInventory: (data: Omit<InventoryItem, 'id'>) => Promise<void>;
  onDeleteInventory: (id: string) => Promise<void>;
  onAddLoan: (data: Omit<InventoryLoan, 'id'>) => Promise<void>;
  onReturnLoan: (id: string) => Promise<void>;
  onAddContact: (data: Omit<EmergencyContact, 'id'>) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
}

export function InventoryContactsView({
  db,
  role,
  onAddInventory,
  onDeleteInventory,
  onAddLoan,
  onReturnLoan,
  onAddContact,
  onDeleteContact,
}: InventoryContactsViewProps) {
  const isPengurus = role === 'pengurus';
  const [tab, setTab] = useState<'inventaris' | 'kontak'>('inventaris');
  const [showInvModal, setShowInvModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);

  const [invForm, setInvForm] = useState<Omit<InventoryItem, 'id'>>({
    kodeBarang: `RT${db.profile.rt}-BRG-${String(db.inventory.length + 1).padStart(2, '0')}`,
    namaBarang: '',
    kategori: 'Tenda & Kursi',
    jumlahTotal: 1,
    jumlahTersedia: 1,
    kondisi: 'Baik',
    lokasiSimpan: 'Gudang Balai Warga',
  });

  const [loanForm, setLoanForm] = useState<Omit<InventoryLoan, 'id'>>({
    itemId: db.inventory[0]?.id ?? '',
    namaBarang: db.inventory[0]?.namaBarang ?? '',
    peminjam: '',
    blokRumah: '',
    jumlah: 1,
    tanggalPinjam: '2026-12-01',
    tanggalKembaliRencana: '2026-12-03',
    keperluan: '',
    status: 'Dipinjam',
  });

  const [contactForm, setContactForm] = useState<Omit<EmergencyContact, 'id'>>({
    namaLayanan: '',
    kategori: 'Keamanan',
    namaPetugas: '',
    nomorTelepon: '',
    keterangan: '',
  });

  const handleSaveInv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invForm.namaBarang.trim()) return;
    await onAddInventory({ ...invForm, jumlahTersedia: invForm.jumlahTotal });
    setShowInvModal(false);
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedItem = db.inventory.find((i) => i.id === loanForm.itemId);
    if (!selectedItem || !loanForm.peminjam.trim()) return;
    await onAddLoan({
      ...loanForm,
      namaBarang: selectedItem.namaBarang,
      status: 'Dipinjam',
    });
    setShowLoanModal(false);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.namaLayanan.trim() || !contactForm.nomorTelepon.trim()) return;
    await onAddContact(contactForm);
    setShowContactModal(false);
    setContactForm({
      namaLayanan: '',
      kategori: 'Keamanan',
      namaPetugas: '',
      nomorTelepon: '',
      keterangan: '',
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('inventaris')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'inventaris'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inventaris &amp; Peminjaman ({db.inventory.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('kontak')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'kontak'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kontak Darurat &amp; Mitra ({db.contacts.length})
          </button>
        </div>

        {isPengurus && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'inventaris' ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowLoanModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Peminjaman
                </button>
                <button
                  type="button"
                  onClick={() => setShowInvModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Aset RT
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowContactModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Kontak Darurat
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'inventaris' ? (
        <div className="space-y-6">
          {/* Daftar Aset */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
              <Package className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">Daftar Aset Milik RT</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Kode &amp; Nama Barang</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Lokasi Simpan</th>
                    <th className="py-3 px-4">Kondisi</th>
                    <th className="py-3 px-4 text-right">Tersedia / Total</th>
                    {isPengurus && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {db.inventory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 text-xs">{item.namaBarang}</p>
                        <p className="text-[11px] font-mono text-slate-500">{item.kodeBarang}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{item.kategori}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{item.lokasiSimpan}</td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={
                            item.kondisi === 'Baik'
                              ? 'text-teal-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {item.kondisi}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                        {item.jumlahTersedia} / {item.jumlahTotal}
                      </td>
                      {isPengurus && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteInventory(item.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md"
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

          {/* Log Peminjaman Warga */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-semibold text-slate-900">
                Riwayat Peminjaman Inventaris oleh Warga
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Barang &amp; Jumlah</th>
                    <th className="py-3 px-4">Peminjam</th>
                    <th className="py-3 px-4">Tanggal Pinjam – Kembali</th>
                    <th className="py-3 px-4">Keperluan</th>
                    <th className="py-3 px-4 text-right">Status / Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {db.loans.map((loan) => (
                    <tr key={loan.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {loan.namaBarang} ({loan.jumlah} unit)
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {loan.peminjam} · {loan.blokRumah}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {formatTanggalId(loan.tanggalPinjam)} s.d.{' '}
                        {formatTanggalId(loan.tanggalKembaliRencana)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{loan.keperluan}</td>
                      <td className="py-3 px-4 text-right">
                        {loan.status === 'Dipinjam' ? (
                          isPengurus ? (
                            <button
                              type="button"
                              onClick={() => onReturnLoan(loan.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Tandai Kembali
                            </button>
                          ) : (
                            <span className="text-amber-700 font-medium">Sedang Dipinjam</span>
                          )
                        ) : (
                          <span className="text-slate-500 font-medium">Sudah Dikembalikan</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {db.contacts.map((c) => (
            <div
              key={c.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-teal-700">{c.kategori}</span>
                  {isPengurus && (
                    <button
                      type="button"
                      onClick={() => onDeleteContact(c.id)}
                      className="p-1 text-slate-400 hover:text-rose-700 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">{c.namaLayanan}</h3>
                <p className="text-xs text-slate-600 mt-0.5">Petugas: {c.namaPetugas}</p>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">{c.keterangan}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {c.nomorTelepon}
                </span>
                <a
                  href={`tel:${c.nomorTelepon.replace(/[^0-9+]/g, '')}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Hubungi
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah Aset */}
      {showInvModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveInv}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Tambah Aset Inventaris RT</h3>
              <button type="button" onClick={() => setShowInvModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kode Barang</label>
                  <input
                    required
                    type="text"
                    value={invForm.kodeBarang}
                    onChange={(e) => setInvForm({ ...invForm, kodeBarang: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jumlah Unit</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={invForm.jumlahTotal}
                    onChange={(e) =>
                      setInvForm({ ...invForm, jumlahTotal: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Barang</label>
                <input
                  required
                  type="text"
                  value={invForm.namaBarang}
                  onChange={(e) => setInvForm({ ...invForm, namaBarang: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kategori</label>
                  <select
                    value={invForm.kategori}
                    onChange={(e) =>
                      setInvForm({
                        ...invForm,
                        kategori: e.target.value as InventoryItem['kategori'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="Tenda & Kursi">Tenda &amp; Kursi</option>
                    <option value="Audio & Elektronik">Audio &amp; Elektronik</option>
                    <option value="Kebersihan">Kebersihan</option>
                    <option value="Keamanan">Keamanan</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kondisi</label>
                  <select
                    value={invForm.kondisi}
                    onChange={(e) =>
                      setInvForm({
                        ...invForm,
                        kondisi: e.target.value as InventoryItem['kondisi'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="Baik">Baik</option>
                    <option value="Perlu Perbaikan">Perlu Perbaikan</option>
                    <option value="Rusak">Rusak</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lokasi Penyimpanan</label>
                <input
                  required
                  type="text"
                  value={invForm.lokasiSimpan}
                  onChange={(e) => setInvForm({ ...invForm, lokasiSimpan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowInvModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg"
              >
                Simpan Aset
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Catat Peminjaman */}
      {showLoanModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLoan}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Catat Peminjaman Inventaris</h3>
              <button type="button" onClick={() => setShowLoanModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pilih Barang</label>
                <select
                  value={loanForm.itemId}
                  onChange={(e) => setLoanForm({ ...loanForm, itemId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {db.inventory.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.namaBarang} (Tersedia: {i.jumlahTersedia})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nama Peminjam</label>
                  <input
                    required
                    type="text"
                    value={loanForm.peminjam}
                    onChange={(e) => setLoanForm({ ...loanForm, peminjam: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Blok Rumah</label>
                  <input
                    required
                    type="text"
                    value={loanForm.blokRumah}
                    onChange={(e) => setLoanForm({ ...loanForm, blokRumah: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jumlah</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={loanForm.jumlah}
                    onChange={(e) => setLoanForm({ ...loanForm, jumlah: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tgl Pinjam</label>
                  <input
                    required
                    type="date"
                    value={loanForm.tanggalPinjam}
                    onChange={(e) => setLoanForm({ ...loanForm, tanggalPinjam: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tgl Kembali</label>
                  <input
                    required
                    type="date"
                    value={loanForm.tanggalKembaliRencana}
                    onChange={(e) =>
                      setLoanForm({ ...loanForm, tanggalKembaliRencana: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Keperluan</label>
                <input
                  required
                  type="text"
                  value={loanForm.keperluan}
                  onChange={(e) => setLoanForm({ ...loanForm, keperluan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowLoanModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg"
              >
                Simpan Peminjaman
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah Kontak */}
      {showContactModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveContact}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Tambah Kontak Darurat / Mitra</h3>
              <button type="button" onClick={() => setShowContactModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Layanan / Instansi</label>
                <input
                  required
                  type="text"
                  value={contactForm.namaLayanan}
                  onChange={(e) => setContactForm({ ...contactForm, namaLayanan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kategori</label>
                  <select
                    value={contactForm.kategori}
                    onChange={(e) =>
                      setContactForm({
                        ...contactForm,
                        kategori: e.target.value as EmergencyContact['kategori'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="Keamanan">Keamanan</option>
                    <option value="Kesehatan">Kesehatan</option>
                    <option value="Kebakaran & Bencana">Kebakaran &amp; Bencana</option>
                    <option value="Pemerintahan">Pemerintahan</option>
                    <option value="Utilitas">Utilitas</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nomor Telepon</label>
                  <input
                    required
                    type="text"
                    value={contactForm.nomorTelepon}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, nomorTelepon: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Petugas / PIC</label>
                <input
                  type="text"
                  value={contactForm.namaPetugas}
                  onChange={(e) => setContactForm({ ...contactForm, namaPetugas: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={contactForm.keterangan}
                  onChange={(e) => setContactForm({ ...contactForm, keterangan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg"
              >
                Simpan Kontak
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
