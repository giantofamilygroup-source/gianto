import { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  Lock,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  EconomicTier,
  FamilyRole,
  Gender,
  Household,
  ResidenceStatus,
  Resident,
  RTDatabase,
} from '../types.ts';
import { calculateAge, downloadCsv, formatTanggalId } from '../utils/format.ts';

interface ResidentsViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  onAddHousehold: (data: Omit<Household, 'id'>) => Promise<void>;
  onUpdateHousehold: (id: string, data: Partial<Household>) => Promise<void>;
  onDeleteHousehold: (id: string) => Promise<void>;
  onAddResident: (data: Omit<Resident, 'id'>) => Promise<void>;
  onUpdateResident: (id: string, data: Partial<Resident>) => Promise<void>;
  onDeleteResident: (id: string) => Promise<void>;
}

const emptyHouseholdForm = (): Omit<Household, 'id'> => ({
  noKk: '',
  kepalaKeluarga: '',
  blokRumah: '',
  alamatLengkap: '',
  statusHunian: 'Tetap',
  kategoriEkonomi: 'Umum',
  noWa: '',
  tanggalMasuk: '2026-12-01',
  catatan: '',
});

const emptyResidentForm = (householdId = ''): Omit<Resident, 'id'> => ({
  householdId,
  nik: '',
  nama: '',
  jenisKelamin: 'Laki-laki',
  tempatLahir: '',
  tanggalLahir: '1990-01-01',
  hubunganKeluarga: 'Kepala Keluarga',
  agama: 'Islam',
  pendidikan: 'SLTA',
  pekerjaan: '',
  statusPerkawinan: 'Kawin',
  ktpSesuaiDomisili: true,
  noHp: '',
});

export function ResidentsView({
  db,
  role,
  onAddHousehold,
  onUpdateHousehold,
  onDeleteHousehold,
  onAddResident,
  onUpdateResident,
  onDeleteResident,
}: ResidentsViewProps) {
  const isPengurus = role === 'pengurus';
  const [tab, setTab] = useState<'kk' | 'warga'>('warga');
  const [search, setSearch] = useState('');
  const [filterHunian, setFilterHunian] = useState<string>('Semua');
  const [filterEkonomi, setFilterEkonomi] = useState<string>('Semua');

  const [selectedKkId, setSelectedKkId] = useState<string | null>(null);
  const [showKkModal, setShowKkModal] = useState(false);
  const [editingKkId, setEditingKkId] = useState<string | null>(null);
  const [kkForm, setKkForm] = useState<Omit<Household, 'id'>>(emptyHouseholdForm());

  const [showResidentModal, setShowResidentModal] = useState(false);
  const [editingResidentId, setEditingResidentId] = useState<string | null>(null);
  const [residentForm, setResidentForm] = useState<Omit<Resident, 'id'>>(emptyResidentForm());
  const [confirmDeleteId, setConfirmDeleteId] = useState<{ type: 'kk' | 'warga'; id: string } | null>(
    null
  );

  const selectedKk = useMemo(
    () => db.households.find((h) => h.id === selectedKkId) ?? null,
    [db.households, selectedKkId]
  );

  const filteredHouseholds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.households.filter((h) => {
      if (filterHunian !== 'Semua' && h.statusHunian !== filterHunian) return false;
      if (isPengurus && filterEkonomi !== 'Semua' && h.kategoriEkonomi !== filterEkonomi) {
        return false;
      }
      if (!q) return true;
      return (
        h.kepalaKeluarga.toLowerCase().includes(q) ||
        h.blokRumah.toLowerCase().includes(q) ||
        (isPengurus && (h.noKk.includes(q) || h.alamatLengkap.toLowerCase().includes(q)))
      );
    });
  }, [db.households, search, filterHunian, filterEkonomi, isPengurus]);

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.residents.filter((r) => {
      const kk = db.households.find((h) => h.id === r.householdId);
      if (filterHunian !== 'Semua' && kk?.statusHunian !== filterHunian) return false;
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        (kk?.blokRumah.toLowerCase().includes(q) ?? false) ||
        (isPengurus && (r.nik.includes(q) || r.pekerjaan.toLowerCase().includes(q)))
      );
    });
  }, [db.residents, db.households, search, filterHunian, isPengurus]);

  const openNewKk = () => {
    if (!isPengurus) return;
    setEditingKkId(null);
    setKkForm(emptyHouseholdForm());
    setShowKkModal(true);
  };

  const openEditKk = (h: Household) => {
    if (!isPengurus) return;
    setEditingKkId(h.id);
    setKkForm({
      noKk: h.noKk,
      kepalaKeluarga: h.kepalaKeluarga,
      blokRumah: h.blokRumah,
      alamatLengkap: h.alamatLengkap,
      statusHunian: h.statusHunian,
      kategoriEkonomi: h.kategoriEkonomi,
      noWa: h.noWa,
      tanggalMasuk: h.tanggalMasuk,
      catatan: h.catatan,
    });
    setShowKkModal(true);
  };

  const handleSaveKk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPengurus || !kkForm.kepalaKeluarga.trim() || !kkForm.noKk.trim()) return;
    if (editingKkId) {
      await onUpdateHousehold(editingKkId, kkForm);
    } else {
      await onAddHousehold(kkForm);
    }
    setShowKkModal(false);
  };

  const openNewResident = (defaultKkId?: string) => {
    if (!isPengurus) return;
    setEditingResidentId(null);
    setResidentForm(emptyResidentForm(defaultKkId ?? db.households[0]?.id ?? ''));
    setShowResidentModal(true);
  };

  const openEditResident = (r: Resident) => {
    if (!isPengurus) return;
    setEditingResidentId(r.id);
    setResidentForm({
      householdId: r.householdId,
      nik: r.nik,
      nama: r.nama,
      jenisKelamin: r.jenisKelamin,
      tempatLahir: r.tempatLahir,
      tanggalLahir: r.tanggalLahir,
      hubunganKeluarga: r.hubunganKeluarga,
      agama: r.agama,
      pendidikan: r.pendidikan,
      pekerjaan: r.pekerjaan,
      statusPerkawinan: r.statusPerkawinan,
      ktpSesuaiDomisili: r.ktpSesuaiDomisili,
      noHp: r.noHp,
    });
    setShowResidentModal(true);
  };

  const handleSaveResident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPengurus || !residentForm.nama.trim() || !residentForm.nik.trim() || !residentForm.householdId) {
      return;
    }
    if (editingResidentId) {
      await onUpdateResident(editingResidentId, residentForm);
    } else {
      await onAddResident(residentForm);
    }
    setShowResidentModal(false);
  };

  const handleExportCsv = () => {
    if (!isPengurus) return;
    const headers = [
      'No. KK',
      'Blok Rumah',
      'Status Hunian',
      'NIK',
      'Nama Lengkap',
      'Hubungan Keluarga',
      'Jenis Kelamin',
      'Tempat Lahir',
      'Tanggal Lahir',
      'Usia',
      'Agama',
      'Pendidikan',
      'Pekerjaan',
      'KTP Domisili',
      'No. HP',
    ];
    const rows = db.residents.map((r) => {
      const kk = db.households.find((h) => h.id === r.householdId);
      return [
        kk?.noKk ?? '-',
        kk?.blokRumah ?? '-',
        kk?.statusHunian ?? '-',
        r.nik,
        r.nama,
        r.hubunganKeluarga,
        r.jenisKelamin,
        r.tempatLahir,
        r.tanggalLahir,
        calculateAge(r.tanggalLahir),
        r.agama,
        r.pendidikan,
        r.pekerjaan,
        r.ktpSesuaiDomisili ? 'Ya' : 'Luar Daerah',
        r.noHp,
      ];
    });
    downloadCsv(`data-warga-rt${db.profile.rt}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Privacy Notice untuk Mode Warga */}
      {!isPengurus && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start sm:items-center gap-3 text-xs text-slate-600">
          <Lock className="w-4 h-4 text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
          <p>
            <strong>Privasi Terlindungi (Mode Warga):</strong> Hanya nama warga dan blok rumah yang
            ditampilkan. NIK, Nomor KK, kontak pribadi, serta hak ubah data dikunci dan hanya dapat
            diakses oleh Pengurus RT.
          </p>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('warga')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'warga'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Nama Warga ({db.residents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('kk')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'kk'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kepala Keluarga ({db.households.length})
            </button>
          </div>

          <div className="relative min-w-[220px] sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isPengurus
                  ? 'Cari Nama, NIK, No. KK, Blok...'
                  : 'Cari Nama Warga atau Blok...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <select
            value={filterHunian}
            onChange={(e) => setFilterHunian(e.target.value)}
            aria-label="Filter Status Hunian"
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="Semua">Semua Hunian</option>
            <option value="Tetap">Warga Tetap</option>
            <option value="Kontrak">Kontrak</option>
            <option value="Kost">Kost</option>
          </select>

          {isPengurus && tab === 'kk' && (
            <select
              value={filterEkonomi}
              onChange={(e) => setFilterEkonomi(e.target.value)}
              aria-label="Filter Kategori Ekonomi"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="Semua">Semua Kategori</option>
              <option value="Umum">Umum</option>
              <option value="Penerima Bansos">Penerima Bansos</option>
              <option value="Lansia Rentan">Lansia Rentan</option>
            </select>
          )}
        </div>

        {isPengurus && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
            <button
              type="button"
              onClick={() => openNewResident()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Warga
            </button>
            <button
              type="button"
              onClick={openNewKk}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah KK
            </button>
          </div>
        )}
      </div>

      {/* Table View */}
      {tab === 'kk' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredHouseholds.length === 0 ? (
            <div className="p-10 text-center">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">
                Belum ada data Kepala Keluarga yang cocok
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">
                      {isPengurus ? 'Kepala Keluarga & No. KK' : 'Nama Kepala Keluarga'}
                    </th>
                    <th className="py-3 px-4">Blok Rumah</th>
                    <th className="py-3 px-4">Status Hunian</th>
                    {isPengurus && <th className="py-3 px-4">Kategori</th>}
                    <th className="py-3 px-4 text-right">Anggota</th>
                    {isPengurus && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredHouseholds.map((h) => {
                    const memberCount = db.residents.filter((r) => r.householdId === h.id).length;
                    return (
                      <tr key={h.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{h.kepalaKeluarga}</p>
                          {isPengurus && (
                            <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                              KK: {h.noKk} · WA: {h.noWa || '-'}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-800">{h.blokRumah}</p>
                          {isPengurus && (
                            <p className="text-xs text-slate-500 truncate max-w-[220px]">
                              {h.alamatLengkap}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700">
                          {h.statusHunian}
                        </td>
                        {isPengurus && (
                          <td className="py-3 px-4 text-xs">
                            <span
                              className={
                                h.kategoriEkonomi === 'Umum'
                                  ? 'text-slate-600'
                                  : 'font-semibold text-amber-700'
                              }
                            >
                              {h.kategoriEkonomi}
                            </span>
                          </td>
                        )}
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                          {memberCount} jiwa
                        </td>
                        {isPengurus && (
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedKkId(h.id)}
                                title="Lihat Detail Anggota KK"
                                className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-md transition-colors"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditKk(h)}
                                title="Edit KK"
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId({ type: 'kk', id: h.id })}
                                title="Hapus KK"
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredResidents.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">Tidak ada nama warga yang cocok</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">{isPengurus ? 'Nama & NIK' : 'Nama Warga'}</th>
                    <th className="py-3 px-4">Blok / Hubungan</th>
                    <th className="py-3 px-4">{isPengurus ? 'JK / Usia' : 'Jenis Kelamin'}</th>
                    {isPengurus && <th className="py-3 px-4">Pekerjaan &amp; Pendidikan</th>}
                    {isPengurus && <th className="py-3 px-4">Domisili KTP</th>}
                    {isPengurus && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredResidents.map((r) => {
                    const kk = db.households.find((h) => h.id === r.householdId);
                    const age = calculateAge(r.tanggalLahir);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{r.nama}</p>
                          {isPengurus && (
                            <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                              NIK: {r.nik}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-semibold text-slate-800">
                            {kk?.blokRumah ?? '-'}
                          </p>
                          <p className="text-xs text-slate-500">{r.hubunganKeluarga}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                          {isPengurus
                            ? `${r.jenisKelamin === 'Laki-laki' ? 'L' : 'P'} · ${age} thn`
                            : r.jenisKelamin}
                        </td>
                        {isPengurus && (
                          <td className="py-3 px-4">
                            <p className="text-xs font-medium text-slate-800">
                              {r.pekerjaan || '-'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {r.pendidikan} · {r.agama}
                            </p>
                          </td>
                        )}
                        {isPengurus && (
                          <td className="py-3 px-4 text-xs">
                            <span
                              className={
                                r.ktpSesuaiDomisili
                                  ? 'text-teal-700 font-medium'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {r.ktpSesuaiDomisili ? 'KTP Setempat' : 'KTP Luar Daerah'}
                            </span>
                          </td>
                        )}
                        {isPengurus && (
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditResident(r)}
                                title="Edit Warga"
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId({ type: 'warga', id: r.id })}
                                title="Hapus Warga"
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Detail Slide-Over / Modal untuk KK (Hanya Pengurus) */}
      {isPengurus && selectedKk && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
          <div className="w-full max-w-xl bg-white h-full overflow-y-auto p-6 flex flex-col justify-between border-l border-slate-200">
            <div>
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">
                    No. KK: {selectedKk.noKk}
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                    Keluarga {selectedKk.kepalaKeluarga}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedKk.blokRumah} · {selectedKk.alamatLengkap}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedKkId(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500">Status Hunian:</span>{' '}
                  <span className="font-semibold text-slate-900">{selectedKk.statusHunian}</span>
                </div>
                <div>
                  <span className="text-slate-500">Kategori:</span>{' '}
                  <span className="font-semibold text-slate-900">{selectedKk.kategoriEkonomi}</span>
                </div>
                <div>
                  <span className="text-slate-500">WhatsApp:</span>{' '}
                  <span className="font-mono text-slate-900">{selectedKk.noWa || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Terdaftar:</span>{' '}
                  <span className="tabular-nums text-slate-900">
                    {formatTanggalId(selectedKk.tanggalMasuk)}
                  </span>
                </div>
              </div>

              {selectedKk.catatan && (
                <p className="mt-3 text-xs text-slate-600">
                  <span className="font-semibold">Catatan:</span> {selectedKk.catatan}
                </p>
              )}

              <div className="mt-6 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">Anggota Keluarga</h4>
                <button
                  type="button"
                  onClick={() => openNewResident(selectedKk.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Tambah Anggota
                </button>
              </div>

              <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {db.residents
                  .filter((r) => r.householdId === selectedKk.id)
                  .map((r) => (
                    <div key={r.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{r.nama}</p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {r.hubunganKeluarga} · {r.jenisKelamin} · {calculateAge(r.tanggalLahir)} thn
                          · {r.pekerjaan}
                        </p>
                        <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                          NIK: {r.nik}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditResident(r)}
                        className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah/Edit KK (Hanya Pengurus) */}
      {isPengurus && showKkModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveKk}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingKkId ? 'Edit Data Kartu Keluarga' : 'Tambah Kartu Keluarga Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowKkModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor KK (16 digit)</label>
                <input
                  required
                  type="text"
                  value={kkForm.noKk}
                  onChange={(e) => setKkForm({ ...kkForm, noKk: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Kepala Keluarga</label>
                <input
                  required
                  type="text"
                  value={kkForm.kepalaKeluarga}
                  onChange={(e) => setKkForm({ ...kkForm, kepalaKeluarga: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Blok / Nomor Rumah</label>
                <input
                  required
                  type="text"
                  value={kkForm.blokRumah}
                  onChange={(e) => setKkForm({ ...kkForm, blokRumah: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">No. WhatsApp Aktif</label>
                <input
                  type="text"
                  value={kkForm.noWa}
                  onChange={(e) => setKkForm({ ...kkForm, noWa: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Alamat Lengkap</label>
                <input
                  required
                  type="text"
                  value={kkForm.alamatLengkap}
                  onChange={(e) => setKkForm({ ...kkForm, alamatLengkap: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status Hunian</label>
                <select
                  value={kkForm.statusHunian}
                  onChange={(e) =>
                    setKkForm({ ...kkForm, statusHunian: e.target.value as ResidenceStatus })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Tetap">Tetap</option>
                  <option value="Kontrak">Kontrak</option>
                  <option value="Kost">Kost</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori Ekonomi</label>
                <select
                  value={kkForm.kategoriEkonomi}
                  onChange={(e) =>
                    setKkForm({ ...kkForm, kategoriEkonomi: e.target.value as EconomicTier })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Umum">Umum</option>
                  <option value="Penerima Bansos">Penerima Bansos</option>
                  <option value="Lansia Rentan">Lansia Rentan</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tanggal Masuk</label>
                <input
                  type="date"
                  value={kkForm.tanggalMasuk}
                  onChange={(e) => setKkForm({ ...kkForm, tanggalMasuk: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Catatan</label>
                <input
                  type="text"
                  value={kkForm.catatan}
                  onChange={(e) => setKkForm({ ...kkForm, catatan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowKkModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Kartu Keluarga
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah/Edit Penduduk (Hanya Pengurus) */}
      {isPengurus && showResidentModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveResident}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingResidentId ? 'Edit Data Warga' : 'Tambah Data Warga'}
              </h3>
              <button
                type="button"
                onClick={() => setShowResidentModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Kartu Keluarga (KK)</label>
                <select
                  required
                  value={residentForm.householdId}
                  onChange={(e) => setResidentForm({ ...residentForm, householdId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {db.households.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.blokRumah} — {h.kepalaKeluarga} ({h.noKk})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">NIK (16 digit)</label>
                <input
                  required
                  type="text"
                  value={residentForm.nik}
                  onChange={(e) => setResidentForm({ ...residentForm, nik: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  required
                  type="text"
                  value={residentForm.nama}
                  onChange={(e) => setResidentForm({ ...residentForm, nama: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={residentForm.jenisKelamin}
                  onChange={(e) =>
                    setResidentForm({ ...residentForm, jenisKelamin: e.target.value as Gender })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Hubungan Keluarga</label>
                <select
                  value={residentForm.hubunganKeluarga}
                  onChange={(e) =>
                    setResidentForm({
                      ...residentForm,
                      hubunganKeluarga: e.target.value as FamilyRole,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Kepala Keluarga">Kepala Keluarga</option>
                  <option value="Istri">Istri</option>
                  <option value="Anak">Anak</option>
                  <option value="Orang Tua">Orang Tua</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={residentForm.tempatLahir}
                  onChange={(e) => setResidentForm({ ...residentForm, tempatLahir: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={residentForm.tanggalLahir}
                  onChange={(e) =>
                    setResidentForm({ ...residentForm, tanggalLahir: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Agama</label>
                <select
                  value={residentForm.agama}
                  onChange={(e) => setResidentForm({ ...residentForm, agama: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Islam">Islam</option>
                  <option value="Kristen">Kristen</option>
                  <option value="Katolik">Katolik</option>
                  <option value="Hindu">Hindu</option>
                  <option value="Buddha">Buddha</option>
                  <option value="Konghucu">Konghucu</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pendidikan</label>
                <input
                  type="text"
                  value={residentForm.pendidikan}
                  onChange={(e) => setResidentForm({ ...residentForm, pendidikan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pekerjaan</label>
                <input
                  type="text"
                  value={residentForm.pekerjaan}
                  onChange={(e) => setResidentForm({ ...residentForm, pekerjaan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status Perkawinan</label>
                <select
                  value={residentForm.statusPerkawinan}
                  onChange={(e) =>
                    setResidentForm({
                      ...residentForm,
                      statusPerkawinan: e.target.value as Resident['statusPerkawinan'],
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Kawin">Kawin</option>
                  <option value="Belum Kawin">Belum Kawin</option>
                  <option value="Cerai Hidup">Cerai Hidup</option>
                  <option value="Cerai Mati">Cerai Mati</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">No. HP / WA</label>
                <input
                  type="text"
                  value={residentForm.noHp}
                  onChange={(e) => setResidentForm({ ...residentForm, noHp: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="ktpDomisili"
                  type="checkbox"
                  checked={residentForm.ktpSesuaiDomisili}
                  onChange={(e) =>
                    setResidentForm({ ...residentForm, ktpSesuaiDomisili: e.target.checked })
                  }
                  className="rounded border-slate-300 text-teal-700"
                />
                <label htmlFor="ktpDomisili" className="text-slate-700 font-medium">
                  KTP sesuai domisili RT ini
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowResidentModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Warga
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {isPengurus && confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Konfirmasi Penghapusan</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmDeleteId.type === 'kk'
                ? 'Menghapus Kartu Keluarga juga akan menghapus seluruh anggota keluarga dan riwayat iuran terkait. Lanjutkan?'
                : 'Apakah Anda yakin ingin menghapus data warga ini dari daftar kependudukan RT?'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (confirmDeleteId.type === 'kk') {
                    await onDeleteHousehold(confirmDeleteId.id);
                    if (selectedKkId === confirmDeleteId.id) setSelectedKkId(null);
                  } else {
                    await onDeleteResident(confirmDeleteId.id);
                  }
                  setConfirmDeleteId(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Hapus Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
