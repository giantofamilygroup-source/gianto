import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Camera,
  FileText,
  Home,
  MessageSquareWarning,
  ShieldCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import type { RTDatabase, UserRole } from '../types.ts';
import { BULAN_SINGKAT, calculateAge, formatRupiah, formatTanggalId, getHariIndonesia } from '../utils/format.ts';

export type NavSection =
  | 'dashboard'
  | 'residents'
  | 'finance'
  | 'arisan'
  | 'letters'
  | 'complaints'
  | 'schedule'
  | 'inventory'
  | 'settings';

export type { UserRole };

interface DashboardViewProps {
  db: RTDatabase;
  role: UserRole;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({ db, role, onNavigate }: DashboardViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    setHeroImgFailed(false);
  }, [db.profile.fotoBannerDataUrl]);

  const stats = useMemo(() => {
    const totalKk = db.households.length;
    const totalWarga = db.residents.length;
    const totalPemasukan = db.cashflow
      .filter((c) => c.jenis === 'Pemasukan')
      .reduce((acc, c) => acc + c.nominal, 0);
    const totalPengeluaran = db.cashflow
      .filter((c) => c.jenis === 'Pengeluaran')
      .reduce((acc, c) => acc + c.nominal, 0);
    const saldoKas = totalPemasukan - totalPengeluaran;

    const currentYear = 2026;
    const currentMonth = 12;
    const paidThisMonth = new Set(
      db.dues
        .filter((d) => d.tahun === currentYear && d.bulan === currentMonth)
        .map((d) => d.householdId)
    );
    const lunasCount = db.households.filter((h) => paidThisMonth.has(h.id)).length;

    const pendingLetters = db.letters.filter((l) => l.status !== 'Selesai');
    const pendingApprovalComplaints = db.complaints.filter(
      (c) => c.approvalStatus === 'Menunggu Persetujuan'
    );
    const activeComplaints = db.complaints.filter(
      (c) => (c.approvalStatus ?? 'Disetujui') === 'Disetujui' && c.status !== 'Selesai'
    );

    // Demographic breakdown
    let anak = 0;
    let produktif = 0;
    let lansia = 0;
    let lakiLaki = 0;
    let perempuan = 0;
    for (const r of db.residents) {
      if (r.jenisKelamin === 'Laki-laki') lakiLaki++;
      else perempuan++;
      if (r.tanggalLahir) {
        const age = calculateAge(r.tanggalLahir);
        if (age < 18) anak++;
        else if (age < 60) produktif++;
        else lansia++;
      }
    }

    // Monthly cashflow chart (Sep - Dec 2026)
    const months = [9, 10, 11, 12];
    const monthlySeries = months.map((m) => {
      const prefix = `2026-${String(m).padStart(2, '0')}`;
      const income = db.cashflow
        .filter((c) => c.tanggal.startsWith(prefix) && c.jenis === 'Pemasukan')
        .reduce((s, c) => s + c.nominal, 0);
      const expense = db.cashflow
        .filter((c) => c.tanggal.startsWith(prefix) && c.jenis === 'Pengeluaran')
        .reduce((s, c) => s + c.nominal, 0);
      return { label: BULAN_SINGKAT[m - 1], income, expense };
    });

    const maxBar = Math.max(
      1,
      ...monthlySeries.flatMap((s) => [s.income, s.expense])
    );

    return {
      totalKk,
      totalWarga,
      saldoKas,
      lunasCount,
      pendingLetters,
      pendingApprovalComplaints,
      activeComplaints,
      anak,
      produktif,
      lansia,
      lakiLaki,
      perempuan,
      monthlySeries,
      maxBar,
    };
  }, [db]);

  const todayName = getHariIndonesia();
  const rondaHariIni = db.ronda.find((r) => r.hari === todayName) ?? db.ronda[0];
  const upcomingEvents = db.events.filter((e) => e.status === 'Terjadwal').slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Hero Banner Split: Identitas RT + Aksi Cepat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
          <div className="relative h-48 sm:h-56 bg-slate-100">
            {!heroImgFailed ? (
              <img
                src={
                  db.profile.fotoBannerDataUrl ||
                  '/src/assets/images/papan_rt_gumelem_1796127964067.jpg'
                }
                alt={`Papan RT ${db.profile.rt} / RW ${db.profile.rw} ${db.profile.kelurahan}`}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-teal-800 to-slate-800 flex items-center justify-center">
                <Home className="w-12 h-12 text-teal-200" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent" />
            {role === 'pengurus' && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-950/65 hover:bg-slate-950/85 backdrop-blur-sm border border-white/20 rounded-lg transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                Edit Foto
              </button>
            )}
            <div className="absolute bottom-4 left-5 right-5 text-white">
              <p className="text-xs font-medium text-teal-200">
                RT {db.profile.rt} / RW {db.profile.rw} ·{' '}
                {db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'} {db.profile.kelurahan},{' '}
                {db.profile.kota}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5 text-balance">
                {role === 'pengurus'
                  ? `Selamat Bertugas, ${db.profile.ketuaRt}`
                  : `Guyub Rukun, Maju Bersama Warga RT ${db.profile.rt}`}
              </h2>
            </div>
          </div>

          <div className="p-5 flex flex-wrap items-center justify-between gap-4 bg-white">
            <div className="text-sm text-slate-600">
              <p className="font-medium text-slate-900">Sekretariat Wilayah</p>
              <p className="text-xs text-slate-500 mt-0.5">{db.profile.alamatSekretariat}</p>
            </div>
            {role === 'pengurus' ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('letters')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Buat Surat Pengantar
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('residents')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Catat Warga Baru
                </button>
              </div>
            ) : role === 'pengurus_arisan' ? (
              <button
                type="button"
                onClick={() => onNavigate('arisan')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Kelola Arisan Warga
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('complaints')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquareWarning className="w-3.5 h-3.5" />
                Tulis Aduan Warga
              </button>
            )}
          </div>
        </div>

        {/* Panel Aksi & Situasi Hari Ini */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {role === 'pengurus' ? 'Ringkasan Tugas Pak RT' : 'Informasi Layanan & Lingkungan'}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">Desember 2026</span>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('letters')}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    Permohonan Surat Pengantar
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perlu tanda tangan &amp; cetak arsip
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-amber-700 tabular-nums">
                    {role === 'pengurus' ? `${stats.pendingLetters.length} aktif` : 'Khusus Pengurus'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('complaints')}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    Aduan Lingkungan Warga
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {role === 'pengurus' && stats.pendingApprovalComplaints.length > 0
                      ? `${stats.pendingApprovalComplaints.length} aduan menunggu persetujuan RT`
                      : 'Lampu PJU & saluran air butuh tindak lanjut'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-rose-700 tabular-nums">
                    {role === 'pengurus' && stats.pendingApprovalComplaints.length > 0
                      ? `${stats.pendingApprovalComplaints.length} baru`
                      : `${stats.activeComplaints.length} terbuka`}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    Tagihan Iuran Bulan Desember
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {stats.totalKk - stats.lunasCount} KK belum melunasi bulan ini
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-teal-700 tabular-nums">
                    {stats.lunasCount}/{stats.totalKk} KK
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('arisan')}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    Arisan Warga RT {db.profile.rt}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cek setoran, jadwal kocokan &amp; riwayat pemenang
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-teal-700 tabular-nums">
                    {(db.arisan?.groups ?? []).length} kelompok
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              Ronda Malam ({rondaHariIni.hari})
            </span>
            <span className="truncate max-w-[220px] text-slate-500">
              Koord: {rondaHariIni.koordinator}
            </span>
          </div>
        </div>
      </div>

      {/* 4 KPI Strip (Full-width row below hero split) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Penduduk &amp; KK</p>
          <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {stats.totalWarga} Jiwa
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.totalKk} Kepala Keluarga terdaftar
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo Kas RT Saat Ini</p>
          <p className="text-2xl font-bold text-teal-700 mt-2 font-mono tabular-nums">
            {formatRupiah(stats.saldoKas)}
          </p>
          <p className="text-xs text-slate-500 mt-1 truncate">
            Bendahara: {db.profile.bendahara}
            {db.profile.bendahara2 ? ` & ${db.profile.bendahara2}` : ''}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Kepatuhan Iuran Desember</p>
          <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {stats.totalKk > 0 ? Math.round((stats.lunasCount / stats.totalKk) * 100) : 0}%
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.lunasCount} dari {stats.totalKk} KK · {formatRupiah(db.profile.nominalIuranWajib)}/bln
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {role === 'pengurus' ? 'Surat & Aduan Aktif' : 'Aduan Lingkungan Aktif'}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {role === 'pengurus'
              ? `${stats.pendingLetters.length + stats.activeComplaints.length} Berkas`
              : `${stats.activeComplaints.length} Laporan`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {role === 'pengurus'
              ? `${stats.pendingLetters.length} surat · ${stats.activeComplaints.length} aduan warga`
              : 'Transparansi tindak lanjut lingkungan'}
          </p>
        </div>
      </div>

      {/* Charts & Demografi + Agenda Terdekat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Arus Kas 4 Bulan Terakhir */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Arus Kas RT (September – Desember 2026)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan pemasukan iuran/donasi dan pengeluaran operasional
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              Buka Buku Kas
            </button>
          </div>

          <div className="grid grid-cols-4 gap-4 items-end h-48 pt-4 border-b border-slate-200 pb-2">
            {stats.monthlySeries.map((item) => {
              const incHeight = Math.max(4, Math.round((item.income / stats.maxBar) * 140));
              const expHeight = Math.max(4, Math.round((item.expense / stats.maxBar) * 140));
              return (
                <div key={item.label} className="flex flex-col items-center gap-2">
                  <div className="flex items-end gap-2 h-36">
                    <div
                      title={`Masuk: ${formatRupiah(item.income)}`}
                      style={{ height: `${incHeight}px` }}
                      className="w-6 sm:w-8 bg-teal-600 rounded-t transition-all"
                    />
                    <div
                      title={`Keluar: ${formatRupiah(item.expense)}`}
                      style={{ height: `${expHeight}px` }}
                      className="w-6 sm:w-8 bg-slate-300 rounded-t transition-all"
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-semibold text-slate-800">{item.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      +{Math.round(item.income / 1000)}rb / -{Math.round(item.expense / 1000)}rb
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-teal-600 inline-block" />
                Pemasukan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-slate-300 inline-block" />
                Pengeluaran
              </span>
            </div>
            {role === 'pengurus' ? (
              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span>Anak (&lt;18): {stats.anak}</span>
                <span>·</span>
                <span>Produktif: {stats.produktif}</span>
                <span>·</span>
                <span>Lansia (60+): {stats.lansia}</span>
              </div>
            ) : (
              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span>Laki-laki: {stats.lakiLaki}</span>
                <span>·</span>
                <span>Perempuan: {stats.perempuan}</span>
              </div>
            )}
          </div>
        </div>

        {/* Agenda & Pengumuman Terdekat */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">Agenda &amp; Kegiatan Warga</h3>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                Kelola Jadwal
              </button>
            </div>

            {upcomingEvents.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Belum ada agenda terjadwal. Tambahkan agenda kerja bakti atau rapat warga.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingEvents.map((ev) => (
                  <div key={ev.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-teal-700">{ev.jenis}</span>
                      <span className="tabular-nums">{formatTanggalId(ev.tanggal)}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{ev.judul}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {ev.waktu} · {ev.lokasi}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500 flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              {db.events.length} agenda &amp; {db.inventory.length} aset terdata
            </span>
            <button
              type="button"
              onClick={() => onNavigate('complaints')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              <MessageSquareWarning className="w-3.5 h-3.5" />
              Lihat Aduan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
