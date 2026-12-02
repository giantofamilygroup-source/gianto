import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  Plus,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CitizenComplaint,
  ComplaintPriority,
  ComplaintStatus,
  LoggedInResident,
  RTDatabase,
} from '../types.ts';
import { formatTanggalId } from '../utils/format.ts';

interface ComplaintsViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  isAuthenticated: boolean;
  isOnline: boolean;
  loggedInResident: LoggedInResident | null;
  onRequestWargaLogin: () => void;
  onSubmitCitizenComplaint: (data: {
    kategori: CitizenComplaint['kategori'];
    prioritas: ComplaintPriority;
    ditujukanKepada: string;
    judul: string;
    deskripsi: string;
  }) => Promise<void>;
  onAddComplaint: (data: Omit<CitizenComplaint, 'id'>) => Promise<void>;
  onUpdateComplaint: (id: string, data: Partial<CitizenComplaint>) => Promise<void>;
  onDeleteComplaint: (id: string) => Promise<void>;
}

type PengurusFilter = 'Semua' | 'Menunggu Persetujuan' | ComplaintStatus | 'Ditolak';

export function ComplaintsView({
  db,
  role,
  isAuthenticated,
  isOnline,
  loggedInResident,
  onRequestWargaLogin,
  onSubmitCitizenComplaint,
  onAddComplaint,
  onUpdateComplaint,
  onDeleteComplaint,
}: ComplaintsViewProps) {
  const isPengurus = role === 'pengurus';
  const [filterStatus, setFilterStatus] = useState<PengurusFilter>('Semua');
  const [showPengurusModal, setShowPengurusModal] = useState(false);
  const [showCitizenModal, setShowCitizenModal] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const recipientOptions = useMemo(() => {
    const sekList = [db.profile.sekretaris, db.profile.sekretaris2].filter(Boolean).join(' / ');
    const benList = [db.profile.bendahara, db.profile.bendahara2].filter(Boolean).join(' / ');
    return [
      `Pengurus RT ${db.profile.rt} / RW ${db.profile.rw}`,
      `Ketua RT (${db.profile.ketuaRt})`,
      `Sekretaris RT (${sekList})`,
      `Bendahara RT (${benList})`,
      'Seksi Keamanan & Ronda',
      'Seksi Kebersihan & Infrastruktur',
    ];
  }, [db.profile]);

  const [pengurusForm, setPengurusForm] = useState<Omit<CitizenComplaint, 'id'>>({
    tanggalLapor: new Date().toISOString().slice(0, 10),
    pelapor: '',
    blokRumah: '',
    kategori: 'Infrastruktur',
    judul: '',
    deskripsi: '',
    prioritas: 'Sedang',
    status: 'Baru',
    approvalStatus: 'Disetujui',
    ditujukanKepada: `Pengurus RT ${db.profile.rt} / RW ${db.profile.rw}`,
    tindakLanjut: '',
  });

  const [citizenForm, setCitizenForm] = useState<{
    kategori: CitizenComplaint['kategori'];
    prioritas: ComplaintPriority;
    ditujukanKepada: string;
    judul: string;
    deskripsi: string;
  }>({
    kategori: 'Infrastruktur',
    prioritas: 'Sedang',
    ditujukanKepada: `Pengurus RT ${db.profile.rt} / RW ${db.profile.rw}`,
    judul: '',
    deskripsi: '',
  });
  const [citizenSubmitting, setCitizenSubmitting] = useState(false);
  const [citizenError, setCitizenError] = useState<string | null>(null);
  const [citizenSuccess, setCitizenSuccess] = useState<string | null>(null);

  const pendingApprovalCount = useMemo(
    () => db.complaints.filter((c) => c.approvalStatus === 'Menunggu Persetujuan').length,
    [db.complaints]
  );

  // Untuk Warga: pisahkan aduan milik sendiri yang belum disetujui dari aduan yang sudah disetujui
  const myPendingOrRejected = useMemo(() => {
    if (isPengurus) return [];
    return db.complaints.filter((c) => (c.approvalStatus ?? 'Disetujui') !== 'Disetujui');
  }, [db.complaints, isPengurus]);

  const filtered = useMemo(() => {
    return db.complaints.filter((c) => {
      const approval = c.approvalStatus ?? 'Disetujui';
      if (!isPengurus) {
        if (approval !== 'Disetujui') return false;
        if (filterStatus !== 'Semua' && c.status !== filterStatus) return false;
        return true;
      }

      if (filterStatus === 'Menunggu Persetujuan') {
        return approval === 'Menunggu Persetujuan';
      }
      if (filterStatus === 'Ditolak') {
        return approval === 'Ditolak';
      }
      if (filterStatus !== 'Semua') {
        return approval === 'Disetujui' && c.status === filterStatus;
      }
      return true;
    });
  }, [db.complaints, filterStatus, isPengurus]);

  const handleSavePengurus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPengurus || !pengurusForm.judul.trim() || !pengurusForm.pelapor.trim()) return;
    await onAddComplaint({
      ...pengurusForm,
      approvalStatus: 'Disetujui',
    });
    setShowPengurusModal(false);
    setPengurusForm({
      tanggalLapor: new Date().toISOString().slice(0, 10),
      pelapor: '',
      blokRumah: '',
      kategori: 'Infrastruktur',
      judul: '',
      deskripsi: '',
      prioritas: 'Sedang',
      status: 'Baru',
      approvalStatus: 'Disetujui',
      ditujukanKepada: recipientOptions[0],
      tindakLanjut: '',
    });
  };

  const handleSaveCitizen = async (e: React.FormEvent) => {
    e.preventDefault();
    setCitizenError(null);
    if (!navigator.onLine) {
      setCitizenError('Pengiriman aduan ke Pengurus RT memerlukan koneksi internet.');
      return;
    }
    if (citizenForm.judul.trim().length < 3) {
      setCitizenError('Judul aduan minimal 3 karakter.');
      return;
    }
    if (citizenForm.deskripsi.trim().length < 5) {
      setCitizenError('Detail aduan minimal 5 karakter.');
      return;
    }
    setCitizenSubmitting(true);
    try {
      await onSubmitCitizenComplaint({
        kategori: citizenForm.kategori,
        prioritas: citizenForm.prioritas,
        ditujukanKepada: citizenForm.ditujukanKepada,
        judul: citizenForm.judul.trim(),
        deskripsi: citizenForm.deskripsi.trim(),
      });
      setShowCitizenModal(false);
      setCitizenForm({
        kategori: 'Infrastruktur',
        prioritas: 'Sedang',
        ditujukanKepada: recipientOptions[0],
        judul: '',
        deskripsi: '',
      });
      setCitizenSuccess(
        'Aduan berhasil dikirim ke Pengurus RT. Aduan akan tampil untuk warga lain setelah disetujui oleh Pengurus RT.'
      );
      setTimeout(() => setCitizenSuccess(null), 7000);
    } catch (err) {
      setCitizenError(err instanceof Error ? err.message : 'Gagal mengirim aduan.');
    } finally {
      setCitizenSubmitting(false);
    }
  };

  const getPriorityClass = (p: ComplaintPriority) => {
    if (p === 'Tinggi') return 'text-rose-700 font-semibold';
    if (p === 'Sedang') return 'text-amber-700 font-semibold';
    return 'text-slate-600';
  };

  const pengurusTabs: PengurusFilter[] = [
    'Semua',
    'Menunggu Persetujuan',
    'Baru',
    'Diproses',
    'Selesai',
    'Ditolak',
  ];
  const wargaTabs: PengurusFilter[] = ['Semua', 'Baru', 'Diproses', 'Selesai'];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg gap-0.5">
          {(isPengurus ? pengurusTabs : wargaTabs).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                filterStatus === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{st}</span>
              {isPengurus && st === 'Menunggu Persetujuan' && pendingApprovalCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-600 text-white rounded-full tabular-nums">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {isPengurus ? (
          <button
            type="button"
            onClick={() => setShowPengurusModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Catat Aduan Warga
          </button>
        ) : isAuthenticated ? (
          <button
            type="button"
            onClick={() => {
              setCitizenError(null);
              setShowCitizenModal(true);
            }}
            disabled={!isOnline}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Tulis Aduan ke Pengurus RT
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequestWargaLogin}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Masuk NIK untuk Tulis Aduan
          </button>
        )}
      </div>

      {citizenSuccess && (
        <div className="bg-teal-50 border border-teal-200 text-teal-900 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{citizenSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setCitizenSuccess(null)}
            className="text-teal-700 hover:text-teal-950 font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {isPengurus && pendingApprovalCount > 0 && filterStatus !== 'Menunggu Persetujuan' && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Ada <strong>{pendingApprovalCount} aduan baru dari warga</strong> yang menunggu
              persetujuan Pengurus RT sebelum ditampilkan kepada warga lain.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilterStatus('Menunggu Persetujuan')}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap"
          >
            Tinjau Sekarang
          </button>
        </div>
      )}

      {/* Bagian khusus Warga: Aduan yang baru dikirim dan sedang menunggu/ditolak Pengurus RT */}
      {!isPengurus && myPendingOrRejected.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Aduan Saya (Belum Tayang ke Publik)
          </h3>
          <div className="grid grid-cols-1 gap-3">
            {myPendingOrRejected.map((item) => {
              const isRejected = item.approvalStatus === 'Ditolak';
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-2 ${
                    isRejected
                      ? 'bg-rose-50/60 border-rose-200'
                      : 'bg-amber-50/60 border-amber-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className="font-semibold text-slate-900">{item.kategori}</span>
                      <span>·</span>
                      <span className={getPriorityClass(item.prioritas)}>
                        Prioritas {item.prioritas}
                      </span>
                      <span>·</span>
                      <span>{formatTanggalId(item.tanggalLapor)}</span>
                      {item.ditujukanKepada && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-slate-700">
                            Ditujukan: {item.ditujukanKepada}
                          </span>
                        </>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                        isRejected
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {isRejected ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {isRejected
                        ? 'Tidak Disetujui Pengurus RT'
                        : 'Menunggu Persetujuan Pengurus RT'}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900">{item.judul}</h4>
                  <p className="text-xs text-slate-700 leading-relaxed">{item.deskripsi}</p>
                  <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                    {isRejected
                      ? `Catatan Pengurus RT: ${item.tindakLanjut || 'Aduan tidak ditayangkan.'}`
                      : 'Aduan ini hanya terlihat oleh Anda dan Pengurus RT, dan akan tampil untuk warga lain setelah disetujui.'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <MessageSquareWarning className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800">
            {filterStatus === 'Menunggu Persetujuan'
              ? 'Tidak ada aduan warga yang menunggu persetujuan'
              : 'Tidak ada aduan warga pada status ini'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((item) => {
            const approval = item.approvalStatus ?? 'Disetujui';
            const isPendingApproval = approval === 'Menunggu Persetujuan';
            const isRejected = approval === 'Ditolak';

            return (
              <div
                key={item.id}
                className={`bg-white border rounded-xl p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 ${
                  isPendingApproval
                    ? 'border-amber-300 ring-1 ring-amber-200/70'
                    : isRejected
                      ? 'border-rose-200 bg-rose-50/20'
                      : 'border-slate-200'
                }`}
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {isPengurus && isPendingApproval && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px]">
                        <Clock className="w-3 h-3" />
                        Menunggu Persetujuan
                      </span>
                    )}
                    {isPengurus && isRejected && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold text-[11px]">
                        <XCircle className="w-3 h-3" />
                        Ditolak
                      </span>
                    )}
                    <span className="font-semibold text-slate-800">{item.kategori}</span>
                    <span>·</span>
                    <span className={getPriorityClass(item.prioritas)}>
                      Prioritas {item.prioritas}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">{formatTanggalId(item.tanggalLapor)}</span>
                    <span>·</span>
                    <span>
                      {isPengurus ? `Pelapor: ${item.pelapor} (${item.blokRumah})` : item.blokRumah}
                    </span>
                    {item.ditujukanKepada && (
                      <>
                        <span>·</span>
                        <span className="text-teal-800 font-medium">
                          Kepada: {item.ditujukanKepada}
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">{item.judul}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.deskripsi}</p>

                  <div className="pt-2 border-t border-slate-100">
                    {isPengurus && editingNoteId === item.id ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Tulis catatan tindak lanjut Pengurus RT..."
                          className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateComplaint(item.id, { tindakLanjut: noteDraft });
                              setEditingNoteId(null);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <p className="text-slate-700">
                          <span className="font-semibold text-slate-900">Tindak Lanjut RT:</span>{' '}
                          {item.tindakLanjut || 'Belum ada catatan tindak lanjut.'}
                        </p>
                        {isPengurus && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(item.id);
                              setNoteDraft(item.tindakLanjut);
                            }}
                            className="text-teal-700 font-semibold hover:underline"
                          >
                            Ubah Catatan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isPengurus ? (
                    <>
                      {isPendingApproval ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateComplaint(item.id, { approvalStatus: 'Disetujui' })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Setujui &amp; Tayangkan
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateComplaint(item.id, { approvalStatus: 'Ditolak' })}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                        </>
                      ) : isRejected ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateComplaint(item.id, { approvalStatus: 'Disetujui' })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Setujui
                        </button>
                      ) : (
                        <select
                          value={item.status}
                          onChange={(e) =>
                            onUpdateComplaint(item.id, {
                              status: e.target.value as ComplaintStatus,
                            })
                          }
                          aria-label={`Status aduan ${item.judul}`}
                          className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
                        >
                          <option value="Baru">Baru</option>
                          <option value="Diproses">Diproses</option>
                          <option value="Selesai">Selesai</option>
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteComplaint(item.id)}
                        title="Hapus Aduan"
                        className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <span className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg">
                      Status: {item.status}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tulis Aduan untuk Warga */}
      {!isPengurus && showCitizenModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCitizen}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Tulis Aduan ke Pengurus RT</h3>
                {loggedInResident && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pelapor: {loggedInResident.nama} ({loggedInResident.blokRumah})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowCitizenModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-sky-50 border border-sky-200 rounded-lg px-3.5 py-2.5 text-[11px] text-sky-900 leading-relaxed">
              Aduan Anda akan diterima oleh Pengurus RT terlebih dahulu dan{' '}
              <strong>baru muncul untuk warga lainnya setelah disetujui Pengurus RT</strong>.
            </div>

            {citizenError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-3 py-2 text-xs">
                {citizenError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Ditujukan Kepada</label>
                <select
                  value={citizenForm.ditujukanKepada}
                  onChange={(e) =>
                    setCitizenForm({ ...citizenForm, ditujukanKepada: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {recipientOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori</label>
                <select
                  value={citizenForm.kategori}
                  onChange={(e) =>
                    setCitizenForm({
                      ...citizenForm,
                      kategori: e.target.value as CitizenComplaint['kategori'],
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Infrastruktur">Infrastruktur</option>
                  <option value="Keamanan">Keamanan</option>
                  <option value="Kebersihan">Kebersihan</option>
                  <option value="Sosial">Sosial</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Prioritas</label>
                <select
                  value={citizenForm.prioritas}
                  onChange={(e) =>
                    setCitizenForm({
                      ...citizenForm,
                      prioritas: e.target.value as ComplaintPriority,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Rendah">Rendah</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Tinggi">Tinggi</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Judul Aduan</label>
                <input
                  required
                  type="text"
                  maxLength={160}
                  value={citizenForm.judul}
                  onChange={(e) => setCitizenForm({ ...citizenForm, judul: e.target.value })}
                  placeholder="Contoh: Lampu jalan dekat pertigaan mati"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Detail Laporan</label>
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={citizenForm.deskripsi}
                  onChange={(e) => setCitizenForm({ ...citizenForm, deskripsi: e.target.value })}
                  placeholder="Jelaskan lokasi, kejadian, atau usulan perbaikan kepada Pengurus RT..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCitizenModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={citizenSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
              >
                <Send className="w-3.5 h-3.5" />
                {citizenSubmitting ? 'Mengirim...' : 'Kirim ke Pengurus RT'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Catat Aduan untuk Pengurus RT */}
      {isPengurus && showPengurusModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePengurus}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Catat Aduan / Aspirasi Warga</h3>
              <button
                type="button"
                onClick={() => setShowPengurusModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Pelapor</label>
                <input
                  required
                  type="text"
                  value={pengurusForm.pelapor}
                  onChange={(e) => setPengurusForm({ ...pengurusForm, pelapor: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Blok Rumah</label>
                <input
                  required
                  type="text"
                  value={pengurusForm.blokRumah}
                  onChange={(e) => setPengurusForm({ ...pengurusForm, blokRumah: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  placeholder="Blok B1 / No. 03"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Ditujukan Kepada</label>
                <select
                  value={pengurusForm.ditujukanKepada ?? recipientOptions[0]}
                  onChange={(e) =>
                    setPengurusForm({ ...pengurusForm, ditujukanKepada: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {recipientOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori</label>
                <select
                  value={pengurusForm.kategori}
                  onChange={(e) =>
                    setPengurusForm({
                      ...pengurusForm,
                      kategori: e.target.value as CitizenComplaint['kategori'],
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Infrastruktur">Infrastruktur</option>
                  <option value="Keamanan">Keamanan</option>
                  <option value="Kebersihan">Kebersihan</option>
                  <option value="Sosial">Sosial</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Prioritas</label>
                <select
                  value={pengurusForm.prioritas}
                  onChange={(e) =>
                    setPengurusForm({
                      ...pengurusForm,
                      prioritas: e.target.value as ComplaintPriority,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Rendah">Rendah</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Tinggi">Tinggi</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Judul Masalah</label>
                <input
                  required
                  type="text"
                  value={pengurusForm.judul}
                  onChange={(e) => setPengurusForm({ ...pengurusForm, judul: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Detail Laporan</label>
                <textarea
                  required
                  rows={3}
                  value={pengurusForm.deskripsi}
                  onChange={(e) => setPengurusForm({ ...pengurusForm, deskripsi: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowPengurusModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Aduan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
