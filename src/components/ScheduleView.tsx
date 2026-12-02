import { useState } from 'react';
import { CalendarDays, Check, Copy, Edit3, Plus, Shield, Trash2, X } from 'lucide-react';
import type { CommunityEvent, RondaSchedule, RTDatabase } from '../types.ts';
import { formatTanggalId } from '../utils/format.ts';

interface ScheduleViewProps {
  db: RTDatabase;
  role: 'warga' | 'pengurus';
  onAddEvent: (data: Omit<CommunityEvent, 'id'>) => Promise<void>;
  onUpdateEvent: (id: string, data: Partial<CommunityEvent>) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onUpdateRonda: (hari: RondaSchedule['hari'], data: Partial<RondaSchedule>) => Promise<void>;
}

export function ScheduleView({
  db,
  role,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
  onUpdateRonda,
}: ScheduleViewProps) {
  const isPengurus = role === 'pengurus';
  const [tab, setTab] = useState<'agenda' | 'ronda'>('agenda');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingRonda, setEditingRonda] = useState<RondaSchedule | null>(null);
  const [anggotaInput, setAnggotaInput] = useState('');

  const [eventForm, setEventForm] = useState<Omit<CommunityEvent, 'id'>>({
    tanggal: '2026-12-10',
    waktu: '07:30 - 10:00 WIB',
    judul: '',
    jenis: 'Kerja Bakti',
    lokasi: `Balai Warga RT ${db.profile.rt}`,
    penanggungJawab: db.profile.ketuaRt,
    isiPengumuman: '',
    status: 'Terjadwal',
  });

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const buildWhatsappBroadcast = (ev: CommunityEvent) => {
    const wilayahPrefix = db.profile.jenisWilayah === 'Desa' ? 'DESA' : 'KEL.';
    return [
      `*PENGUMUMAN RT ${db.profile.rt} / RW ${db.profile.rw} ${wilayahPrefix} ${db.profile.kelurahan.toUpperCase()}*`,
      ``,
      `Assalamu'alaikum Wr. Wb. / Salam Sejahtera,`,
      `Yth. Bapak/Ibu Warga RT ${db.profile.rt},`,
      ``,
      `Dengan ini kami informasikan kegiatan *${ev.judul}*:`,
      `• Hari/Tanggal: ${formatTanggalId(ev.tanggal)}`,
      `• Waktu: ${ev.waktu}`,
      `• Lokasi: ${ev.lokasi}`,
      `• Penanggung Jawab: ${ev.penanggungJawab}`,
      ``,
      `${ev.isiPengumuman}`,
      ``,
      `Terima kasih atas perhatian dan partisipasi warga.`,
      `Hormat kami,`,
      `Ketua RT ${db.profile.rt} (${db.profile.ketuaRt})`,
    ].join('\n');
  };

  const buildRondaBroadcast = () => {
    const lines = db.ronda.map(
      (r) =>
        `• *${r.hari}* (${r.jamMulai}-${r.jamSelesai}): Koord. ${r.koordinator} | Anggota: ${r.anggota.join(', ')}`
    );
    return [
      `*JADWAL RONDA / SISKAMLING RT ${db.profile.rt} / RW ${db.profile.rw}*`,
      ``,
      ...lines,
      ``,
      `Mohon kehadiran petugas tepat waktu di Pos Ronda. Terima kasih.`,
    ].join('\n');
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventForm.judul.trim()) return;
    await onAddEvent(eventForm);
    setShowEventModal(false);
    setEventForm({
      tanggal: '2026-12-10',
      waktu: '07:30 - 10:00 WIB',
      judul: '',
      jenis: 'Kerja Bakti',
      lokasi: `Balai Warga RT ${db.profile.rt}`,
      penanggungJawab: db.profile.ketuaRt,
      isiPengumuman: '',
      status: 'Terjadwal',
    });
  };

  const handleSaveRonda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRonda) return;
    const anggotaList = anggotaInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await onUpdateRonda(editingRonda.hari, {
      koordinator: editingRonda.koordinator,
      jamMulai: editingRonda.jamMulai,
      jamSelesai: editingRonda.jamSelesai,
      catatanPos: editingRonda.catatanPos,
      anggota: anggotaList,
    });
    setEditingRonda(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('agenda')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'agenda'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Agenda &amp; Pengumuman WA ({db.events.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ronda')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'ronda'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Jadwal Ronda / Siskamling
          </button>
        </div>

        {tab === 'agenda' ? (
          isPengurus ? (
            <button
              type="button"
              onClick={() => setShowEventModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Agenda / Pengumuman
            </button>
          ) : null
        ) : (
          <button
            type="button"
            onClick={() => copyText('ronda-all', buildRondaBroadcast())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
          >
            {copiedId === 'ronda-all' ? (
              <>
                <Check className="w-4 h-4" />
                Jadwal Disalin
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Salin Broadcast Ronda WA
              </>
            )}
          </button>
        )}
      </div>

      {tab === 'agenda' ? (
        <div className="grid grid-cols-1 gap-4">
          {db.events.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <CalendarDays className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">Belum ada agenda warga</p>
            </div>
          ) : (
            db.events.map((ev) => (
              <div
                key={ev.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-teal-700">{ev.jenis}</span>
                    <span>·</span>
                    <span className="tabular-nums font-medium text-slate-700">
                      {formatTanggalId(ev.tanggal)} ({ev.waktu})
                    </span>
                    <span>·</span>
                    <span>{ev.lokasi}</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">{ev.judul}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{ev.isiPengumuman}</p>
                  <p className="text-xs text-slate-500">
                    Penanggung Jawab: <span className="text-slate-700">{ev.penanggungJawab}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(ev.id, buildWhatsappBroadcast(ev))}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg whitespace-nowrap"
                  >
                    {copiedId === ev.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Salin Format WA
                      </>
                    )}
                  </button>
                  {isPengurus ? (
                    <>
                      <select
                        value={ev.status}
                        onChange={(e) =>
                          onUpdateEvent(ev.id, {
                            status: e.target.value as CommunityEvent['status'],
                          })
                        }
                        aria-label={`Status agenda ${ev.judul}`}
                        className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        <option value="Terjadwal">Terjadwal</option>
                        <option value="Selesai">Selesai</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onDeleteEvent(ev.id)}
                        title="Hapus Agenda"
                        className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <span className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg">
                      {ev.status}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {db.ronda.map((r) => (
            <div key={r.hari} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-teal-700" />
                  <h3 className="text-base font-bold text-slate-900">Malam {r.hari}</h3>
                </div>
                {isPengurus && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRonda({ ...r });
                      setAnggotaInput(r.anggota.join(', '));
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Atur Regu
                  </button>
                )}
              </div>

              <div className="text-xs space-y-1.5">
                <p className="text-slate-500">
                  Jam Jaga:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {r.jamMulai} – {r.jamSelesai} WIB
                  </span>
                </p>
                <p className="text-slate-500">
                  Koordinator: <span className="font-semibold text-slate-900">{r.koordinator}</span>
                </p>
                <div>
                  <p className="text-slate-500 mb-1">Petugas Jaga:</p>
                  <ul className="space-y-0.5 text-slate-800 font-medium">
                    {r.anggota.map((nama, idx) => (
                      <li key={`${r.hari}-${idx}`} className="tabular-nums">
                        {idx + 1}. {nama}
                      </li>
                    ))}
                  </ul>
                </div>
                {r.catatanPos && (
                  <p className="pt-2 border-t border-slate-100 text-slate-500">
                    Catatan: {r.catatanPos}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah Agenda */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEvent}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Tambah Agenda / Pengumuman</h3>
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tanggal</label>
                <input
                  required
                  type="date"
                  value={eventForm.tanggal}
                  onChange={(e) => setEventForm({ ...eventForm, tanggal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Waktu</label>
                <input
                  required
                  type="text"
                  value={eventForm.waktu}
                  onChange={(e) => setEventForm({ ...eventForm, waktu: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Jenis Kegiatan</label>
                <select
                  value={eventForm.jenis}
                  onChange={(e) =>
                    setEventForm({
                      ...eventForm,
                      jenis: e.target.value as CommunityEvent['jenis'],
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Kerja Bakti">Kerja Bakti</option>
                  <option value="Rapat Warga">Rapat Warga</option>
                  <option value="Posyandu">Posyandu</option>
                  <option value="Pengumuman">Pengumuman</option>
                  <option value="Kegiatan Sosial">Kegiatan Sosial</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Penanggung Jawab</label>
                <input
                  required
                  type="text"
                  value={eventForm.penanggungJawab}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, penanggungJawab: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Judul Kegiatan</label>
                <input
                  required
                  type="text"
                  value={eventForm.judul}
                  onChange={(e) => setEventForm({ ...eventForm, judul: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Lokasi</label>
                <input
                  required
                  type="text"
                  value={eventForm.lokasi}
                  onChange={(e) => setEventForm({ ...eventForm, lokasi: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Isi Pengumuman / Keterangan
                </label>
                <textarea
                  required
                  rows={3}
                  value={eventForm.isiPengumuman}
                  onChange={(e) => setEventForm({ ...eventForm, isiPengumuman: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Agenda
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Regu Ronda */}
      {editingRonda && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRonda}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Atur Regu Ronda Malam {editingRonda.hari}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRonda(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Koordinator Jaga</label>
                <input
                  required
                  type="text"
                  value={editingRonda.koordinator}
                  onChange={(e) =>
                    setEditingRonda({ ...editingRonda, koordinator: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jam Mulai</label>
                  <input
                    required
                    type="text"
                    value={editingRonda.jamMulai}
                    onChange={(e) =>
                      setEditingRonda({ ...editingRonda, jamMulai: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jam Selesai</label>
                  <input
                    required
                    type="text"
                    value={editingRonda.jamSelesai}
                    onChange={(e) =>
                      setEditingRonda({ ...editingRonda, jamSelesai: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Daftar Anggota (pisahkan dengan koma)
                </label>
                <textarea
                  rows={2}
                  value={anggotaInput}
                  onChange={(e) => setAnggotaInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Catatan Pos Ronda</label>
                <input
                  type="text"
                  value={editingRonda.catatanPos}
                  onChange={(e) =>
                    setEditingRonda({ ...editingRonda, catatanPos: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingRonda(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Regu
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
