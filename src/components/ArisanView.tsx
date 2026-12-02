import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Coins,
  Copy,
  Dices,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ArisanGroup,
  ArisanMember,
  ArisanPayment,
  ArisanSistemSetoran,
  RTDatabase,
  UserRole,
} from '../types.ts';
import {
  getMemberReciprocalSummary,
  getReciprocalObligationForRound,
  getRoundRecipientId,
} from '../utils/arisanSync.ts';
import { formatRupiah, formatTanggalId } from '../utils/format.ts';

interface ArisanViewProps {
  db: RTDatabase;
  role: UserRole;
  onAddGroup: (payload: Omit<ArisanGroup, 'id'>) => Promise<void>;
  onUpdateGroup: (id: string, payload: Partial<ArisanGroup>) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onSetRoundRecipient: (groupId: string, putaran: number, memberId: string) => Promise<void>;
  onAddMember: (payload: Omit<ArisanMember, 'id'>) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
  onTogglePayment: (
    groupId: string,
    memberId: string,
    putaran: number,
    metode: 'Tunai' | 'Transfer' | 'QRIS'
  ) => Promise<void>;
  onUpsertPayment: (payload: {
    groupId: string;
    memberId: string;
    putaran: number;
    nominal: number;
    metode: 'Tunai' | 'Transfer' | 'QRIS';
    penerimaMemberId?: string;
    catatan?: string;
  }) => Promise<void>;
  onDeletePayment: (paymentId: string) => Promise<void>;
  onRecordDraw: (payload: {
    groupId: string;
    memberId: string;
    putaran: number;
    nominalDiterima: number;
    tanggalUndi: string;
    catatan: string;
    advanceRound: boolean;
  }) => Promise<void>;
  onDeleteDraw: (id: string) => Promise<void>;
}

type ArisanSubTab = 'members' | 'ledger' | 'draw' | 'history';

function secureRandomIndex(length: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % length;
}

export function ArisanView({
  db,
  role,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onSetRoundRecipient,
  onAddMember,
  onDeleteMember,
  onTogglePayment,
  onUpsertPayment,
  onDeletePayment,
  onRecordDraw,
  onDeleteDraw,
}: ArisanViewProps) {
  const canEdit = role === 'pengurus' || role === 'pengurus_arisan';
  const arisan = db.arisan ?? {
    groups: [],
    members: [],
    payments: [],
    draws: [],
    roundRecipients: [],
  };

  const [selectedGroupId, setSelectedGroupId] = useState<string>(arisan.groups[0]?.id ?? '');
  const [subTab, setSubTab] = useState<ArisanSubTab>('members');
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Tunai' | 'Transfer' | 'QRIS'>('Tunai');
  const [selectedRound, setSelectedRound] = useState<number>(
    arisan.groups[0]?.putaranSaatIni ?? 1
  );
  const [ledgerMemberId, setLedgerMemberId] = useState<string>('');

  // Modal Kelompok
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ArisanGroup | null>(null);
  const [groupForm, setGroupForm] = useState<Omit<ArisanGroup, 'id'>>({
    nama: '',
    jadwal: '',
    lokasi: '',
    sistemSetoran: 'Bebas',
    nominalIuran: 0,
    kasPotongan: 0,
    putaranSaatIni: 1,
    tanggalKocokanBerikutnya: new Date().toISOString().slice(0, 10),
    koordinator: '',
    status: 'Aktif',
  });

  // Modal Peserta
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memberForm, setMemberForm] = useState({
    residentPickId: '',
    nama: '',
    blokRumah: '',
  });

  // Modal Input / Edit Nominal Setoran Bebas
  const [paymentModalMember, setPaymentModalMember] = useState<ArisanMember | null>(null);
  const [paymentModalNominal, setPaymentModalNominal] = useState<string>('');
  const [paymentModalMetode, setPaymentModalMetode] = useState<'Tunai' | 'Transfer' | 'QRIS'>(
    'Tunai'
  );
  const [paymentModalCatatan, setPaymentModalCatatan] = useState<string>('');
  const [paymentModalRecipientId, setPaymentModalRecipientId] = useState<string>('');
  const [paymentModalObligation, setPaymentModalObligation] = useState<number>(0);

  // Kocokan / Undian state
  const [onlyPaidEligible, setOnlyPaidEligible] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinCandidateName, setSpinCandidateName] = useState<string | null>(null);
  const [pickedWinnerId, setPickedWinnerId] = useState<string>('');
  const [drawCatatan, setDrawCatatan] = useState<string>('');
  const [advanceRound, setAdvanceRound] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => arisan.groups.find((g) => g.id === selectedGroupId) ?? arisan.groups[0] ?? null,
    [arisan.groups, selectedGroupId]
  );

  const isBebasMode = (activeGroup?.sistemSetoran ?? 'Tetap') === 'Bebas';

  useEffect(() => {
    if (activeGroup) {
      setSelectedGroupId(activeGroup.id);
      setSelectedRound(activeGroup.putaranSaatIni);
    }
  }, [activeGroup?.id, activeGroup?.putaranSaatIni]);

  const groupMembers = useMemo(
    () =>
      activeGroup
        ? arisan.members
            .filter((m) => m.groupId === activeGroup.id)
            .sort((a, b) => a.noUndian - b.noUndian)
        : [],
    [arisan.members, activeGroup]
  );

  useEffect(() => {
    if (groupMembers.length === 0) {
      setLedgerMemberId('');
    } else if (!groupMembers.some((m) => m.id === ledgerMemberId)) {
      setLedgerMemberId(groupMembers[0].id);
    }
  }, [groupMembers, ledgerMemberId]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groupMembers;
    return groupMembers.filter(
      (m) =>
        m.nama.toLowerCase().includes(q) ||
        m.blokRumah.toLowerCase().includes(q) ||
        String(m.noUndian).includes(q)
    );
  }, [groupMembers, search]);

  const roundPayments = useMemo(() => {
    if (!activeGroup) return new Map<string, ArisanPayment>();
    const map = new Map<string, ArisanPayment>();
    for (const p of arisan.payments) {
      if (p.groupId === activeGroup.id && p.putaran === selectedRound) {
        map.set(p.memberId, p);
      }
    }
    return map;
  }, [arisan.payments, activeGroup, selectedRound]);

  const roundRecipientId = useMemo(
    () =>
      activeGroup ? getRoundRecipientId(arisan, activeGroup.id, selectedRound) : undefined,
    [arisan, activeGroup, selectedRound]
  );

  const roundRecipientMember = useMemo(
    () => groupMembers.find((m) => m.id === roundRecipientId) ?? null,
    [groupMembers, roundRecipientId]
  );

  const roundAlreadyDrawn = useMemo(
    () =>
      Boolean(
        activeGroup &&
          arisan.draws.some((d) => d.groupId === activeGroup.id && d.putaran === selectedRound)
      ),
    [arisan.draws, activeGroup, selectedRound]
  );

  const activeRoundRecipientId = useMemo(
    () =>
      activeGroup
        ? getRoundRecipientId(arisan, activeGroup.id, activeGroup.putaranSaatIni)
        : undefined,
    [arisan, activeGroup]
  );

  useEffect(() => {
    if (subTab === 'draw' && activeRoundRecipientId && !pickedWinnerId) {
      const m = groupMembers.find((x) => x.id === activeRoundRecipientId && !x.sudahMenang);
      if (m) {
        setPickedWinnerId(m.id);
        setSpinCandidateName(`${m.nama} (#${m.noUndian})`);
      }
    }
  }, [subTab, activeRoundRecipientId, groupMembers, pickedWinnerId]);

  const groupDraws = useMemo(
    () =>
      activeGroup
        ? arisan.draws
            .filter((d) => d.groupId === activeGroup.id)
            .sort((a, b) => b.putaran - a.putaran)
        : [],
    [arisan.draws, activeGroup]
  );

  const eligibleMembers = useMemo(() => {
    const belumMenang = groupMembers.filter((m) => !m.sudahMenang);
    if (!onlyPaidEligible) return belumMenang;
    return belumMenang.filter((m) => roundPayments.has(m.id));
  }, [groupMembers, onlyPaidEligible, roundPayments]);

  const expectedPayersCount =
    isBebasMode && roundRecipientId
      ? Math.max(0, groupMembers.length - 1)
      : groupMembers.length;

  const paidCount = groupMembers.filter(
    (m) => !(isBebasMode && m.id === roundRecipientId) && roundPayments.has(m.id)
  ).length;

  const collectedAmount = Array.from(roundPayments.values()).reduce((s, p) => s + p.nominal, 0);

  const collectedForActiveRound = useMemo(() => {
    if (!activeGroup) return 0;
    return arisan.payments
      .filter((p) => p.groupId === activeGroup.id && p.putaran === activeGroup.putaranSaatIni)
      .reduce((s, p) => s + p.nominal, 0);
  }, [arisan.payments, activeGroup]);

  const estimatedPrize = activeGroup
    ? isBebasMode
      ? Math.max(0, collectedForActiveRound - (activeGroup.kasPotongan ?? 0))
      : Math.max(0, groupMembers.length * activeGroup.nominalIuran - (activeGroup.kasPotongan ?? 0))
    : 0;

  const householdBlockMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const h of db.households) {
      m.set(h.id, h.blokRumah);
    }
    return m;
  }, [db.households]);

  const ledgerSummary = useMemo(() => {
    if (!activeGroup || !ledgerMemberId) return null;
    return getMemberReciprocalSummary(arisan, activeGroup.id, ledgerMemberId, groupMembers);
  }, [arisan, activeGroup, ledgerMemberId, groupMembers]);

  const openNewGroup = () => {
    setEditingGroup(null);
    setGroupForm({
      nama: '',
      jadwal: 'Minggu ke-2 setiap bulan · Pukul 10.00 WIB',
      lokasi: `Balai RT ${db.profile.rt} / Bergilir`,
      sistemSetoran: 'Bebas',
      nominalIuran: 0,
      kasPotongan: 0,
      putaranSaatIni: 1,
      tanggalKocokanBerikutnya: new Date().toISOString().slice(0, 10),
      koordinator: db.profile.bendahara,
      status: 'Aktif',
    });
    setShowGroupModal(true);
  };

  const openEditGroup = (g: ArisanGroup) => {
    setEditingGroup(g);
    setGroupForm({
      nama: g.nama,
      jadwal: g.jadwal,
      lokasi: g.lokasi,
      sistemSetoran: g.sistemSetoran ?? 'Tetap',
      nominalIuran: g.nominalIuran,
      kasPotongan: g.kasPotongan,
      putaranSaatIni: g.putaranSaatIni,
      tanggalKocokanBerikutnya: g.tanggalKocokanBerikutnya,
      koordinator: g.koordinator,
      status: g.status,
    });
    setShowGroupModal(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingGroup) {
      await onUpdateGroup(editingGroup.id, groupForm);
    } else {
      await onAddGroup(groupForm);
    }
    setShowGroupModal(false);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const nextNo = groupMembers.reduce((max, m) => Math.max(max, m.noUndian), 0) + 1;
    await onAddMember({
      groupId: activeGroup.id,
      nama: memberForm.nama.trim(),
      blokRumah: memberForm.blokRumah.trim(),
      noUndian: nextNo,
      sudahMenang: false,
    });
    setMemberForm({ residentPickId: '', nama: '', blokRumah: '' });
    setShowMemberModal(false);
  };

  const openPaymentModal = (
    member: ArisanMember,
    wajibKembali: number,
    existingPayment: ArisanPayment | undefined,
    sourceRounds: { putaran: number; nominal: number }[]
  ) => {
    setPaymentModalMember(member);
    setPaymentModalObligation(wajibKembali);
    setPaymentModalRecipientId(roundRecipientId ?? '');
    if (existingPayment) {
      setPaymentModalNominal(String(existingPayment.nominal));
      setPaymentModalMetode(existingPayment.metode);
      setPaymentModalCatatan(existingPayment.catatan ?? '');
    } else {
      const defaultNominal =
        wajibKembali > 0
          ? wajibKembali
          : activeGroup && activeGroup.nominalIuran > 0
            ? activeGroup.nominalIuran
            : 0;
      setPaymentModalNominal(defaultNominal > 0 ? String(defaultNominal) : '');
      setPaymentModalMetode(paymentMethod);
      setPaymentModalCatatan(
        wajibKembali > 0 && sourceRounds.length > 0
          ? `Mengembalikan setoran Putaran ${sourceRounds.map((s) => `#${s.putaran}`).join(', ')}`
          : ''
      );
    }
  };

  const handleSavePaymentModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !paymentModalMember) return;
    const nominal = Number(paymentModalNominal);
    if (!Number.isFinite(nominal) || nominal <= 0) return;

    const targetRecipient = paymentModalRecipientId || roundRecipientId;
    if (targetRecipient && targetRecipient !== roundRecipientId) {
      await onSetRoundRecipient(activeGroup.id, selectedRound, targetRecipient);
    }

    await onUpsertPayment({
      groupId: activeGroup.id,
      memberId: paymentModalMember.id,
      putaran: selectedRound,
      nominal,
      metode: paymentModalMetode,
      penerimaMemberId: targetRecipient || undefined,
      catatan: paymentModalCatatan.trim() || undefined,
    });
    setPaymentModalMember(null);
  };

  const handleSpinDraw = () => {
    if (!canEdit || eligibleMembers.length === 0 || isSpinning) return;
    setIsSpinning(true);
    setPickedWinnerId('');

    let ticks = 0;
    const maxTicks = 18;
    const timer = window.setInterval(() => {
      ticks++;
      const preview = eligibleMembers[secureRandomIndex(eligibleMembers.length)];
      setSpinCandidateName(`${preview.nama} (#${preview.noUndian})`);
      if (ticks >= maxTicks) {
        window.clearInterval(timer);
        const winner = eligibleMembers[secureRandomIndex(eligibleMembers.length)];
        setSpinCandidateName(`${winner.nama} (#${winner.noUndian})`);
        setPickedWinnerId(winner.id);
        setIsSpinning(false);
      }
    }, 80);
  };

  const handleConfirmDraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !pickedWinnerId) return;
    await onRecordDraw({
      groupId: activeGroup.id,
      memberId: pickedWinnerId,
      putaran: activeGroup.putaranSaatIni,
      nominalDiterima: estimatedPrize,
      tanggalUndi: new Date().toISOString().slice(0, 10),
      catatan:
        drawCatatan.trim() ||
        (isBebasMode
          ? `Total setoran bebas terkumpul${
              activeGroup.kasPotongan > 0
                ? ` (pot. kas ${formatRupiah(activeGroup.kasPotongan)})`
                : ''
            }`
          : activeGroup.kasPotongan > 0
            ? `Potongan kas arisan ${formatRupiah(activeGroup.kasPotongan)}`
            : 'Lunas diserahkan'),
      advanceRound,
    });
    setPickedWinnerId('');
    setSpinCandidateName(null);
    setDrawCatatan('');
    setSubTab('history');
  };

  const handleCopyAnnouncement = async (draw: (typeof groupDraws)[number]) => {
    if (!activeGroup) return;
    const text = [
      `*HASIL KOCOKAN ${activeGroup.nama.toUpperCase()}*`,
      `RT ${db.profile.rt} / RW ${db.profile.rw} ${db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'} ${db.profile.kelurahan}`,
      ``,
      `• Putaran ke-${draw.putaran}`,
      `• Tanggal: ${formatTanggalId(draw.tanggalUndi)}`,
      `• Pemenang: *${draw.namaPemenang}* (${draw.blokRumah})`,
      `• Perolehan Dana: *${formatRupiah(draw.nominalDiterima)}*`,
      draw.catatan ? `• Catatan: ${draw.catatan}` : '',
      ``,
      `Terima kasih kepada seluruh warga yang sudah berpartisipasi. Hubungi Koordinator (${activeGroup.koordinator}) untuk sinkronisasi setoran.`,
    ]
      .filter(Boolean)
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedId(draw.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Banner Status Role Arisan */}
      <div
        className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          canEdit
            ? 'bg-teal-50 border-teal-200 text-teal-950'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              canEdit ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {canEdit ? <Coins className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </div>
          <div>
            <p className="text-xs font-bold">
              {canEdit
                ? role === 'pengurus'
                  ? 'Mode Pengurus RT Aktif — Akses Edit Arisan Terbuka'
                  : 'Mode Pengurus Arisan Aktif — Hak Edit Arisan Terbuka'
                : 'Mode Anggota Arisan (Baca Saja)'}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {canEdit
                ? 'Pengurus dapat memilih penerima giliran, mencatat nominal setoran bebas atau pengembalian yang otomatis tersinkron, serta mengocok pemenang.'
                : 'Anggota dapat memantau setoran, kewajiban pengembalian timbal-balik antar anggota, dan riwayat pemenang. Hanya Pengurus Arisan yang dapat mengedit.'}
            </p>
          </div>
        </div>
      </div>

      {/* Pemilih Kelompok Arisan */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {arisan.groups.map((g) => {
            const selected = activeGroup?.id === g.id;
            const modeLabel = (g.sistemSetoran ?? 'Tetap') === 'Bebas' ? 'Setoran Bebas' : 'Tetap';
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedGroupId(g.id);
                  setSelectedRound(g.putaranSaatIni);
                  setPickedWinnerId('');
                  setSpinCandidateName(null);
                }}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-2 ${
                  selected
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{g.nama}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    selected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {modeLabel}
                </span>
              </button>
            );
          })}
          {arisan.groups.length === 0 && (
            <span className="text-xs text-slate-500">Belum ada kelompok arisan terdaftar.</span>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openNewGroup}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Kelompok Baru
            </button>
            {activeGroup && (
              <>
                <button
                  type="button"
                  onClick={() => openEditGroup(activeGroup)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteGroup(activeGroup.id)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {activeGroup && (
        <>
          {/* KPI Strip Kelompok Aktif */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 font-medium">Putaran Saat Ini</p>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                Putaran ke-{activeGroup.putaranSaatIni}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Kocokan: {formatTanggalId(activeGroup.tanggalKocokanBerikutnya)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 font-medium">Peserta Arisan</p>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {groupMembers.length} Anggota
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {groupMembers.filter((m) => !m.sudahMenang).length} belum dapat giliran
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 font-medium">
                Setoran Putaran #{selectedRound}
              </p>
              <p className="text-xl font-bold text-teal-700 mt-1 tabular-nums">
                {paidCount}/{expectedPayersCount} Tercatat
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                Terkumpul: {formatRupiah(collectedAmount)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 font-medium">
                {isBebasMode ? 'Sistem Setoran Bebas' : 'Perolehan Pemenang'}
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                {isBebasMode
                  ? formatRupiah(collectedAmount)
                  : formatRupiah(estimatedPrize)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 truncate">
                {isBebasMode
                  ? roundRecipientMember
                    ? `Penerima #${selectedRound}: ${roundRecipientMember.nama}`
                    : 'Nominal bebas · Saling mengembalikan'
                  : `Iuran ${formatRupiah(activeGroup.nominalIuran)} · Pot. kas ${formatRupiah(activeGroup.kasPotongan)}`}
              </p>
            </div>
          </div>

          {/* Info Jadwal & Sub-tab */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="text-xs text-slate-600 space-y-0.5">
              <p className="font-semibold text-slate-900">
                {activeGroup.nama}{' '}
                <span className="text-[11px] font-medium text-teal-700">
                  ·{' '}
                  {isBebasMode
                    ? 'Setoran Tidak Ditentukan (Saling Sinkron Mengembalikan)'
                    : 'Setoran Tetap'}
                </span>
              </p>
              <p>
                {activeGroup.jadwal} · Lokasi: {activeGroup.lokasi} · Koordinator:{' '}
                <strong>{activeGroup.koordinator}</strong>
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setSubTab('members')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subTab === 'members'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Anggota &amp; Setoran
              </button>
              <button
                type="button"
                onClick={() => setSubTab('ledger')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subTab === 'ledger'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Buku Timbal Balik
              </button>
              <button
                type="button"
                onClick={() => setSubTab('draw')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subTab === 'draw'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Dices className="w-3.5 h-3.5" />
                Kocok Pemenang
              </button>
              <button
                type="button"
                onClick={() => setSubTab('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subTab === 'history'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                Riwayat ({groupDraws.length})
              </button>
            </div>
          </div>

          {/* SUBTAB 1: ANGGOTA & SETORAN */}
          {subTab === 'members' && (
            <div className="space-y-4">
              {/* Bar Penerima Putaran untuk Sistem Setoran Bebas & Sinkron */}
              {isBebasMode && (
                <div
                  className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                    roundRecipientMember
                      ? 'bg-teal-50/70 border-teal-200'
                      : 'bg-amber-50 border-amber-200'
                  }`}
                >
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-slate-900">
                      Penerima Giliran Putaran ke-{selectedRound}:{' '}
                      {roundRecipientMember ? (
                        <span className="text-teal-800">
                          {roundRecipientMember.nama} ({roundRecipientMember.blokRumah})
                        </span>
                      ) : (
                        <span className="text-amber-800">Belum Ditentukan</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {roundRecipientMember
                        ? `Anggota yang pernah menerima setoran dari ${roundRecipientMember.nama} wajib mengembalikan nominal yang sama. Anggota lain bebas mengisi nominal setoran.`
                        : 'Pilih penerima putaran terlebih dahulu agar sistem otomatis menghitung kewajiban pengembalian antar anggota.'}
                    </p>
                  </div>

                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!roundAlreadyDrawn && (
                        <select
                          value={roundRecipientId ?? ''}
                          onChange={(e) => {
                            if (e.target.value) {
                              void onSetRoundRecipient(
                                activeGroup.id,
                                selectedRound,
                                e.target.value
                              );
                            }
                          }}
                          className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">-- Pilih Penerima Putaran #{selectedRound} --</option>
                          {groupMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              #{m.noUndian} · {m.nama}
                              {m.sudahMenang ? ` (Sudah menang #${m.menangPutaran})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                      {!roundAlreadyDrawn && (
                        <button
                          type="button"
                          onClick={() => setSubTab('draw')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-white border border-teal-300 hover:bg-teal-50 rounded-lg"
                        >
                          <Dices className="w-3.5 h-3.5" />
                          Kocok / Finalisasi
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari nama peserta / blok..."
                        className="pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg w-56 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <select
                      value={selectedRound}
                      onChange={(e) => setSelectedRound(Number(e.target.value))}
                      className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
                    >
                      {Array.from(
                        { length: Math.max(activeGroup.putaranSaatIni, 1) },
                        (_, i) => i + 1
                      ).map((r) => (
                        <option key={r} value={r}>
                          Putaran ke-{r} {r === activeGroup.putaranSaatIni ? '(Aktif)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={paymentMethod}
                        onChange={(e) =>
                          setPaymentMethod(e.target.value as 'Tunai' | 'Transfer' | 'QRIS')
                        }
                        className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Tunai">Metode: Tunai</option>
                        <option value="Transfer">Metode: Transfer</option>
                        <option value="QRIS">Metode: QRIS</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowMemberModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Tambah Peserta
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4 font-semibold w-14">No.</th>
                        <th className="py-3 px-4 font-semibold">Nama Anggota</th>
                        <th className="py-3 px-4 font-semibold">Status Giliran</th>
                        {isBebasMode && (
                          <th className="py-3 px-4 font-semibold">Sinkronisasi Kewajiban</th>
                        )}
                        <th className="py-3 px-4 font-semibold">
                          Setoran Putaran #{selectedRound}
                        </th>
                        {canEdit && <th className="py-3 px-4 font-semibold text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMembers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={(isBebasMode ? 5 : 4) + (canEdit ? 1 : 0)}
                            className="py-10 text-center text-slate-500"
                          >
                            Belum ada peserta arisan yang cocok.
                          </td>
                        </tr>
                      ) : (
                        filteredMembers.map((m) => {
                          const paid = roundPayments.get(m.id);
                          const isRecipient = isBebasMode && m.id === roundRecipientId;
                          const obligation = isBebasMode
                            ? getReciprocalObligationForRound(
                                arisan,
                                activeGroup.id,
                                selectedRound,
                                m.id,
                                roundRecipientId
                              )
                            : {
                                wajibKembali: 0,
                                receivedFromRecipient: 0,
                                returnedToRecipient: 0,
                                sourceRounds: [],
                              };

                          return (
                            <tr
                              key={m.id}
                              className={
                                isRecipient ? 'bg-teal-50/50' : 'hover:bg-slate-50/60'
                              }
                            >
                              <td className="py-3 px-4 font-mono font-semibold text-slate-600 tabular-nums">
                                #{m.noUndian}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-900">{m.nama}</p>
                                <p className="text-[11px] text-slate-500">{m.blokRumah}</p>
                              </td>
                              <td className="py-3 px-4">
                                {isRecipient ? (
                                  <span className="inline-flex items-center gap-1 text-teal-800 font-bold">
                                    <Trophy className="w-3.5 h-3.5" />
                                    Penerima Putaran #{selectedRound}
                                  </span>
                                ) : m.sudahMenang ? (
                                  <span className="inline-flex items-center gap-1 text-teal-700 font-semibold">
                                    <Trophy className="w-3.5 h-3.5" />
                                    Menang Putaran #{m.menangPutaran}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Belum Menang</span>
                                )}
                              </td>

                              {isBebasMode && (
                                <td className="py-3 px-4">
                                  {isRecipient ? (
                                    <span className="text-[11px] font-semibold text-teal-700">
                                      Menerima {formatRupiah(collectedAmount)}
                                    </span>
                                  ) : !roundRecipientMember ? (
                                    <span className="text-[11px] text-slate-400">
                                      Menunggu penerima putaran
                                    </span>
                                  ) : obligation.wajibKembali > 0 ? (
                                    <div>
                                      <p className="font-mono font-bold text-slate-900 tabular-nums">
                                        Wajib {formatRupiah(obligation.wajibKembali)}
                                      </p>
                                      <p className="text-[11px] text-slate-500">
                                        Sesuai setoran Putaran{' '}
                                        {obligation.sourceRounds
                                          .map((s) => `#${s.putaran}`)
                                          .join(', ')}
                                      </p>
                                    </div>
                                  ) : (
                                    <div>
                                      <p className="font-medium text-slate-700">Setoran Bebas</p>
                                      <p className="text-[11px] text-slate-400">
                                        Belum ada hutang balik ke {roundRecipientMember.nama}
                                      </p>
                                    </div>
                                  )}
                                </td>
                              )}

                              <td className="py-3 px-4">
                                {isRecipient ? (
                                  <span className="text-[11px] text-teal-700 font-medium">
                                    Tuan rumah / penerima
                                  </span>
                                ) : paid ? (
                                  <div>
                                    <p className="inline-flex items-center gap-1 font-mono font-bold text-teal-700 tabular-nums">
                                      <Check className="w-3.5 h-3.5" />
                                      {formatRupiah(paid.nominal)}
                                      <span className="font-sans font-normal text-slate-500">
                                        ({paid.metode})
                                      </span>
                                    </p>
                                    {isBebasMode && obligation.wajibKembali > 0 && (
                                      <p
                                        className={`text-[11px] font-semibold mt-0.5 ${
                                          paid.nominal === obligation.wajibKembali
                                            ? 'text-teal-700'
                                            : paid.nominal < obligation.wajibKembali
                                              ? 'text-amber-700'
                                              : 'text-sky-700'
                                        }`}
                                      >
                                        {paid.nominal === obligation.wajibKembali
                                          ? 'Sesuai / Lunas'
                                          : paid.nominal < obligation.wajibKembali
                                            ? `Kurang ${formatRupiah(obligation.wajibKembali - paid.nominal)}`
                                            : `Lebih +${formatRupiah(paid.nominal - obligation.wajibKembali)}`}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <span
                                    className={`font-medium ${
                                      isBebasMode && obligation.wajibKembali > 0
                                        ? 'text-rose-700 font-semibold'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    {isBebasMode && obligation.wajibKembali > 0
                                      ? `Belum Kembalikan (${formatRupiah(obligation.wajibKembali)})`
                                      : 'Belum Setor'}
                                  </span>
                                )}
                              </td>

                              {canEdit && (
                                <td className="py-3 px-4 text-right">
                                  <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                    {!isRecipient &&
                                      (isBebasMode ? (
                                        <>
                                          {!paid && obligation.wajibKembali > 0 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void onUpsertPayment({
                                                  groupId: activeGroup.id,
                                                  memberId: m.id,
                                                  putaran: selectedRound,
                                                  nominal: obligation.wajibKembali,
                                                  metode: paymentMethod,
                                                  penerimaMemberId: roundRecipientId,
                                                  catatan: `Mengembalikan setoran Putaran ${obligation.sourceRounds
                                                    .map((s) => `#${s.putaran}`)
                                                    .join(', ')}`,
                                                })
                                              }
                                              className="px-2.5 py-1.5 text-[11px] font-semibold bg-teal-700 text-white hover:bg-teal-800 rounded-md whitespace-nowrap"
                                            >
                                              Bayar Pas
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openPaymentModal(
                                                m,
                                                obligation.wajibKembali,
                                                paid,
                                                obligation.sourceRounds
                                              )
                                            }
                                            className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                                              paid
                                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                : obligation.wajibKembali > 0
                                                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                  : 'bg-teal-700 text-white hover:bg-teal-800'
                                            }`}
                                          >
                                            {paid
                                              ? 'Ubah Nominal'
                                              : obligation.wajibKembali > 0
                                                ? 'Nominal Lain'
                                                : 'Input Setoran'}
                                          </button>
                                          {paid && (
                                            <button
                                              type="button"
                                              onClick={() => void onDeletePayment(paid.id)}
                                              title="Batalkan setoran"
                                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onTogglePayment(
                                              activeGroup.id,
                                              m.id,
                                              selectedRound,
                                              paymentMethod
                                            )
                                          }
                                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                                            paid
                                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                              : 'bg-teal-700 text-white hover:bg-teal-800'
                                          }`}
                                        >
                                          {paid ? 'Batalkan' : 'Catat Lunas'}
                                        </button>
                                      ))}
                                    <button
                                      type="button"
                                      onClick={() => onDeleteMember(m.id)}
                                      title="Keluarkan peserta"
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 2: BUKU TIMBAL BALIK (SALING SINKRON) */}
          {subTab === 'ledger' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Buku Sinkronisasi Setoran Timbal-Balik
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Pilih nama anggota untuk memeriksa berapa setoran yang pernah diterima dari orang
                    lain dan kewajiban mengembalikan yang sesuai.
                  </p>
                </div>
                <select
                  value={ledgerMemberId}
                  onChange={(e) => setLedgerMemberId(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white min-w-[220px]"
                >
                  {groupMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{m.noUndian} · {m.nama} ({m.blokRumah})
                    </option>
                  ))}
                </select>
              </div>

              {ledgerSummary && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500 font-medium">Total Diterima</p>
                      <p className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
                        {formatRupiah(ledgerSummary.totalDiterima)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Saat mendapat giliran arisan
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500 font-medium">Total Sudah Disetor</p>
                      <p className="text-lg font-bold text-teal-700 mt-1 font-mono tabular-nums">
                        {formatRupiah(ledgerSummary.totalDisetor)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Ke giliran anggota lain
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500 font-medium">
                        Kewajiban Belum Kembali
                      </p>
                      <p className="text-lg font-bold text-rose-700 mt-1 font-mono tabular-nums">
                        {formatRupiah(ledgerSummary.totalKewajibanBelumKembali)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Harus dikembalikan saat giliran mereka
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500 font-medium">Hak Akan Diterima Balik</p>
                      <p className="text-lg font-bold text-sky-700 mt-1 font-mono tabular-nums">
                        {formatRupiah(ledgerSummary.totalHakBelumKembali)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Dari anggota yang pernah disetor
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Anggota Lain</th>
                            <th className="py-3 px-4 font-semibold">Dia Setor ke Anda</th>
                            <th className="py-3 px-4 font-semibold">Anda Setor ke Dia</th>
                            <th className="py-3 px-4 font-semibold">Status Sinkron</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ledgerSummary.rows.map((row) => (
                            <tr key={row.otherMember.id} className="hover:bg-slate-50/60">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-900">
                                  #{row.otherMember.noUndian} · {row.otherMember.nama}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {row.otherMember.blokRumah}
                                </p>
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                                  {formatRupiah(row.otherGaveToMe)}
                                </p>
                                {row.roundsOtherGave.length > 0 && (
                                  <p className="text-[11px] text-slate-500">
                                    Putaran{' '}
                                    {row.roundsOtherGave
                                      .map((r) => `#${r.putaran} (${formatRupiah(r.nominal)})`)
                                      .join(', ')}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                                  {formatRupiah(row.iGaveToOther)}
                                </p>
                                {row.roundsIGave.length > 0 && (
                                  <p className="text-[11px] text-slate-500">
                                    Putaran{' '}
                                    {row.roundsIGave
                                      .map((r) => `#${r.putaran} (${formatRupiah(r.nominal)})`)
                                      .join(', ')}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                {row.netDebtToOther > 0 ? (
                                  <span className="font-semibold text-rose-700">
                                    Wajib kembalikan {formatRupiah(row.netDebtToOther)}
                                  </span>
                                ) : row.netOwedByOther > 0 ? (
                                  <span className="font-semibold text-sky-700">
                                    Dia wajib kembalikan {formatRupiah(row.netOwedByOther)}
                                  </span>
                                ) : row.otherGaveToMe > 0 || row.iGaveToOther > 0 ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                                    <Check className="w-3.5 h-3.5" />
                                    Impas / Sesuai
                                  </span>
                                ) : (
                                  <span className="text-slate-400">Belum ada setoran</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* SUBTAB 3: KOCOK / UNDI PEMENANG */}
          {subTab === 'draw' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Kocok Arisan Putaran ke-{activeGroup.putaranSaatIni}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {eligibleMembers.length} peserta memenuhi syarat undian (belum pernah menang).
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyPaidEligible}
                      onChange={(e) => setOnlyPaidEligible(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    Hanya yang sudah bayar
                  </label>
                </div>

                {/* Kotak Hasil Putaran Kocokan */}
                <div className="bg-slate-900 text-white rounded-xl p-6 text-center space-y-2">
                  <p className="text-xs uppercase tracking-wider text-teal-300 font-semibold">
                    {isSpinning
                      ? 'Mengocok Nama Peserta...'
                      : pickedWinnerId
                        ? 'Kandidat Pemenang Terpilih'
                        : 'Siap Mengocok Pemenang'}
                  </p>
                  <p className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {spinCandidateName ?? '— Belum Dikocok —'}
                  </p>
                  <p className="text-xs text-slate-300 font-mono">
                    {isBebasMode
                      ? `Total Terkumpul Putaran #${activeGroup.putaranSaatIni}: ${formatRupiah(estimatedPrize)}`
                      : `Estimasi Perolehan: ${formatRupiah(estimatedPrize)}`}
                  </p>
                </div>

                {canEdit ? (
                  <form onSubmit={handleConfirmDraw} className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={eligibleMembers.length === 0 || isSpinning}
                        onClick={handleSpinDraw}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
                      >
                        <Dices className="w-4 h-4" />
                        {isSpinning ? 'Mengocok...' : 'Kocok Acak Otomatis'}
                      </button>

                      <span className="text-xs text-slate-500">atau pilih manual:</span>

                      <select
                        value={pickedWinnerId}
                        onChange={(e) => {
                          setPickedWinnerId(e.target.value);
                          const m = eligibleMembers.find((x) => x.id === e.target.value);
                          setSpinCandidateName(m ? `${m.nama} (#${m.noUndian})` : null);
                        }}
                        className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">-- Pilih Pemenang Manual --</option>
                        {eligibleMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            #{m.noUndian} — {m.nama} ({m.blokRumah})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Catatan Kocokan (Opsional)
                        </label>
                        <input
                          type="text"
                          value={drawCatatan}
                          onChange={(e) => setDrawCatatan(e.target.value)}
                          placeholder="Misal: Disaksikan warga di Balai RT"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div className="flex items-end pb-2">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={advanceRound}
                            onChange={(e) => setAdvanceRound(e.target.checked)}
                            className="rounded border-slate-300 text-teal-700"
                          />
                          Otomatis buka Putaran ke-{activeGroup.putaranSaatIni + 1}
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                      {isBebasMode && pickedWinnerId && (
                        <button
                          type="button"
                          disabled={isSpinning}
                          onClick={async () => {
                            await onSetRoundRecipient(
                              activeGroup.id,
                              activeGroup.putaranSaatIni,
                              pickedWinnerId
                            );
                            setSubTab('members');
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg"
                        >
                          Tetapkan Penerima &amp; Catat Setoran Dulu
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={!pickedWinnerId || isSpinning}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg"
                      >
                        <Trophy className="w-4 h-4" />
                        Simpan Hasil Kocokan
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600">
                    Kocokan dan pencatatan pemenang hanya dapat dilakukan oleh Pengurus Arisan.
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Peserta Menunggu Giliran ({eligibleMembers.length})
                </h4>
                {eligibleMembers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Semua peserta pada kelompok ini sudah mendapat giliran menang.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {eligibleMembers.map((m) => {
                      const payment = arisan.payments.find(
                        (p) =>
                          p.groupId === activeGroup.id &&
                          p.putaran === activeGroup.putaranSaatIni &&
                          p.memberId === m.id
                      );
                      return (
                        <div key={m.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-slate-900">
                              #{m.noUndian} · {m.nama}
                            </p>
                            <p className="text-[11px] text-slate-500">{m.blokRumah}</p>
                          </div>
                          <span
                            className={`text-[11px] font-semibold font-mono ${
                              payment ? 'text-teal-700' : 'text-amber-700'
                            }`}
                          >
                            {payment ? formatRupiah(payment.nominal) : 'Belum Setor'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 4: RIWAYAT PEMENANG */}
          {subTab === 'history' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Putaran</th>
                      <th className="py-3 px-4 font-semibold">Tanggal Undi</th>
                      <th className="py-3 px-4 font-semibold">Nama Pemenang</th>
                      <th className="py-3 px-4 font-semibold">Blok</th>
                      <th className="py-3 px-4 font-semibold">Perolehan</th>
                      <th className="py-3 px-4 font-semibold">Catatan</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupDraws.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          Belum ada riwayat pemenang kocokan pada kelompok ini.
                        </td>
                      </tr>
                    ) : (
                      groupDraws.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            #{d.putaran}
                          </td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums">
                            {formatTanggalId(d.tanggalUndi)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {d.namaPemenang}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{d.blokRumah}</td>
                          <td className="py-3 px-4 font-mono font-semibold text-teal-700 tabular-nums">
                            {formatRupiah(d.nominalDiterima)}
                          </td>
                          <td className="py-3 px-4 text-slate-500">{d.catatan || '-'}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyAnnouncement(d)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                              >
                                {copiedId === d.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-teal-700" />
                                    Tersalin
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Salin Info WA
                                  </>
                                )}
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteDraw(d.id)}
                                  title="Batalkan riwayat undian"
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Input / Edit Nominal Setoran Bebas */}
      {canEdit && paymentModalMember && activeGroup && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePaymentModal}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Catat Setoran — {paymentModalMember.nama}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Putaran ke-{selectedRound} · {activeGroup.nama}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalMember(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!roundRecipientId && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-xs">
                <label className="block font-semibold text-amber-900">
                  Pilih Penerima Putaran #{selectedRound} (Agar Saling Sinkron):
                </label>
                <select
                  required
                  value={paymentModalRecipientId}
                  onChange={(e) => setPaymentModalRecipientId(e.target.value)}
                  className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih siapa yang menerima arisan --</option>
                  {groupMembers
                    .filter((m) => m.id !== paymentModalMember.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        #{m.noUndian} · {m.nama}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {paymentModalObligation > 0 && (
              <div className="bg-teal-50 border border-teal-200 rounded-lg p-3 text-xs text-teal-950 flex items-center justify-between gap-2">
                <span>
                  Kewajiban pengembalian sesuai setoran sebelumnya:{' '}
                  <strong className="font-mono">{formatRupiah(paymentModalObligation)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setPaymentModalNominal(String(paymentModalObligation))}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-teal-700 text-white rounded-md shrink-0"
                >
                  Samakan
                </button>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nominal Setoran (Rp)</label>
                <input
                  required
                  type="number"
                  min={1000}
                  step={500}
                  value={paymentModalNominal}
                  onChange={(e) => setPaymentModalNominal(e.target.value)}
                  placeholder="Contoh: 50000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono text-sm font-bold"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[20000, 25000, 50000, 75000, 100000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPaymentModalNominal(String(preset))}
                      className="px-2.5 py-1 text-[11px] font-mono font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                    >
                      {formatRupiah(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Metode Pembayaran</label>
                <select
                  value={paymentModalMetode}
                  onChange={(e) =>
                    setPaymentModalMetode(e.target.value as 'Tunai' | 'Transfer' | 'QRIS')
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Tunai">Tunai</option>
                  <option value="Transfer">Transfer</option>
                  <option value="QRIS">QRIS</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Catatan (Opsional)</label>
                <input
                  type="text"
                  value={paymentModalCatatan}
                  onChange={(e) => setPaymentModalCatatan(e.target.value)}
                  placeholder="Misal: Mengembalikan setoran Putaran #1"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaymentModalMember(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Setoran
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah / Edit Kelompok Arisan */}
      {canEdit && showGroupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveGroup}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingGroup ? 'Edit Kelompok Arisan' : 'Tambah Kelompok Arisan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Nama Kelompok Arisan</label>
                <input
                  required
                  type="text"
                  value={groupForm.nama}
                  onChange={(e) => setGroupForm({ ...groupForm, nama: e.target.value })}
                  placeholder="Contoh: Arisan PKK RT 02"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Sistem Setoran</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        value: 'Bebas',
                        title: 'Setoran Bebas (Timbal Balik)',
                        desc: 'Nominal tidak ditentukan, otomatis sinkron mengembalikan sesuai setoran sebelumnya',
                      },
                      {
                        value: 'Tetap',
                        title: 'Setoran Tetap (Sama Rata)',
                        desc: 'Semua peserta menyetor nominal yang sama setiap putaran',
                      },
                    ] as { value: ArisanSistemSetoran; title: string; desc: string }[]
                  ).map((opt) => {
                    const active = (groupForm.sistemSetoran ?? 'Bebas') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setGroupForm({
                            ...groupForm,
                            sistemSetoran: opt.value,
                            nominalIuran: opt.value === 'Bebas' ? 0 : groupForm.nominalIuran || 25000,
                          })
                        }
                        className={`p-2.5 text-left rounded-lg border transition-colors ${
                          active
                            ? 'bg-teal-50 border-teal-600 text-teal-950'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <p className="font-bold text-xs">{opt.title}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Jadwal Pertemuan</label>
                <input
                  required
                  type="text"
                  value={groupForm.jadwal}
                  onChange={(e) => setGroupForm({ ...groupForm, jadwal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lokasi</label>
                <input
                  required
                  type="text"
                  value={groupForm.lokasi}
                  onChange={(e) => setGroupForm({ ...groupForm, lokasi: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Koordinator / Ketua</label>
                <input
                  required
                  type="text"
                  value={groupForm.koordinator}
                  onChange={(e) => setGroupForm({ ...groupForm, koordinator: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {(groupForm.sistemSetoran ?? 'Bebas') === 'Bebas'
                    ? 'Nominal Acuan Awal (0 = Bebas)'
                    : 'Setoran / Putaran (Rp)'}
                </label>
                <input
                  required
                  type="number"
                  min={(groupForm.sistemSetoran ?? 'Bebas') === 'Bebas' ? 0 : 1000}
                  step={1000}
                  value={groupForm.nominalIuran}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, nominalIuran: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Potongan Kas (Rp)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step={1000}
                  value={groupForm.kasPotongan}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, kasPotongan: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Putaran Aktif</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={groupForm.putaranSaatIni}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, putaranSaatIni: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Tanggal Kocokan Berikutnya
                </label>
                <input
                  required
                  type="date"
                  value={groupForm.tanggalKocokanBerikutnya}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, tanggalKocokanBerikutnya: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Kelompok
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah Peserta Arisan */}
      {canEdit && showMemberModal && activeGroup && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMember}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Tambah Peserta — {activeGroup.nama}
              </h3>
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Pilih Cepat dari Daftar Warga RT (Opsional)
                </label>
                <select
                  value={memberForm.residentPickId}
                  onChange={(e) => {
                    const r = db.residents.find((x) => x.id === e.target.value);
                    setMemberForm({
                      residentPickId: e.target.value,
                      nama: r ? r.nama : memberForm.nama,
                      blokRumah: r ? householdBlockMap.get(r.householdId) ?? '' : memberForm.blokRumah,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Ketik manual atau pilih warga --</option>
                  {db.residents.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nama} ({householdBlockMap.get(r.householdId) ?? '-'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Peserta</label>
                <input
                  required
                  type="text"
                  value={memberForm.nama}
                  onChange={(e) => setMemberForm({ ...memberForm, nama: e.target.value })}
                  placeholder="Nama lengkap peserta arisan"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Blok / Alamat Rumah</label>
                <input
                  required
                  type="text"
                  value={memberForm.blokRumah}
                  onChange={(e) => setMemberForm({ ...memberForm, blokRumah: e.target.value })}
                  placeholder="Contoh: Blok A2 / No. 03"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Simpan Peserta
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
