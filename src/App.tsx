import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Coins,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  Package,
  RefreshCw,
  Settings,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { ArisanView } from './components/ArisanView.tsx';
import { AuthModal, type AuthLoginRole } from './components/AuthModal.tsx';
import { ComplaintsView } from './components/ComplaintsView.tsx';
import { DashboardView, type NavSection } from './components/DashboardView.tsx';
import { FinanceView } from './components/FinanceView.tsx';
import { InventoryContactsView } from './components/InventoryContactsView.tsx';
import { LettersView } from './components/LettersView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ResidentsView } from './components/ResidentsView.tsx';
import { ScheduleView } from './components/ScheduleView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { createSeedDatabase } from './seedData.ts';
import type {
  ArisanDraw,
  ArisanGroup,
  ArisanMember,
  ArisanPayment,
  CashTransaction,
  CitizenComplaint,
  ComplaintPriority,
  CommunityEvent,
  DuePayment,
  EmergencyContact,
  Household,
  InventoryItem,
  InventoryLoan,
  LoggedInResident,
  OfficialLetter,
  PublicRTProfile,
  Resident,
  RondaSchedule,
  RTDatabase,
  RTProfile,
  UserRole,
} from './types.ts';
import { BULAN_ID } from './utils/format.ts';
import {
  clearSyncQueue,
  enqueueMutation,
  flushSyncQueue,
  loadCachedDatabase,
  loadSyncQueue,
  makeClientId,
  saveCachedDatabase,
  saveLastSyncTime,
  stripPiiForLocalStorage,
} from './utils/offlineStore.ts';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
  { id: 'residents', label: 'Data Warga & KK', icon: Users },
  { id: 'finance', label: 'Iuran & Kas RT', icon: Wallet },
  { id: 'arisan', label: 'Arisan Warga', icon: Coins },
  { id: 'letters', label: 'Surat Pengantar', icon: FileText },
  { id: 'complaints', label: 'Aduan Warga', icon: MessageSquareWarning },
  { id: 'schedule', label: 'Jadwal & Ronda', icon: CalendarDays },
  { id: 'inventory', label: 'Inventaris & Darurat', icon: Package },
  { id: 'settings', label: 'Profil & Pengaturan', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [db, setDb] = useState<RTDatabase | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [db?.profile.fotoKetuaDataUrl]);

  // Keamanan: Token sesi disimpan HANYA di memori JS/React (tidak pernah di localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [offlineReadOnly, setOfflineReadOnly] = useState<boolean>(false);
  const [loggedInResident, setLoggedInResident] = useState<LoggedInResident | null>(null);
  const [role, setRole] = useState<UserRole>('warga');
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [arisanConfigured, setArisanConfigured] = useState<boolean>(false);
  const [usingEnvPasscode, setUsingEnvPasscode] = useState<boolean>(false);
  const [usingArisanEnvPasscode, setUsingArisanEnvPasscode] = useState<boolean>(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialRole, setAuthInitialRole] = useState<AuthLoginRole>('pengurus');
  const [publicProfile, setPublicProfile] = useState<PublicRTProfile>(() => {
    const cached = loadCachedDatabase();
    if (cached?.profile) {
      return {
        rt: cached.profile.rt,
        rw: cached.profile.rw,
        jenisWilayah: cached.profile.jenisWilayah,
        kelurahan: cached.profile.kelurahan,
        kecamatan: cached.profile.kecamatan,
        kota: cached.profile.kota,
        provinsi: cached.profile.provinsi,
        kodePos: cached.profile.kodePos,
        ketuaRt: cached.profile.ketuaRt,
        fotoKetuaDataUrl: cached.profile.fotoKetuaDataUrl,
        fotoBannerDataUrl: cached.profile.fotoBannerDataUrl,
      };
    }
    const seed = createSeedDatabase().profile;
    return {
      rt: seed.rt,
      rw: seed.rw,
      jenisWilayah: seed.jenisWilayah,
      kelurahan: seed.kelurahan,
      kecamatan: seed.kecamatan,
      kota: seed.kota,
      provinsi: seed.provinsi,
      kodePos: seed.kodePos,
      ketuaRt: seed.ketuaRt,
      fotoKetuaDataUrl: seed.fotoKetuaDataUrl,
      fotoBannerDataUrl: seed.fotoBannerDataUrl,
    };
  });

  const hasCachedOfflineData = useMemo(() => Boolean(loadCachedDatabase()), [db]);

  const openAuthModal = useCallback((initial: AuthLoginRole = 'pengurus') => {
    setAuthInitialRole(initial);
    setShowAuthModal(true);
  }, []);

  const [pendingCount, setPendingCount] = useState<number>(() => loadSyncQueue().length);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const updateDbAndSafeCache = useCallback((updater: (prev: RTDatabase) => RTDatabase) => {
    setDb((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      // Cache lokal selalu membuang PII agar aman di perangkat warga
      saveCachedDatabase(next);
      return next;
    });
  }, []);

  const fetchPublicProfile = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const res = await fetch('/api/public-profile');
      if (res.ok) {
        const data = (await res.json()) as {
          profile: PublicRTProfile;
          adminConfigured: boolean;
          arisanConfigured?: boolean;
        };
        if (data.profile) setPublicProfile(data.profile);
        setAdminConfigured(Boolean(data.adminConfigured));
        setArisanConfigured(Boolean(data.arisanConfigured));
      }
    } catch {
      // Abaikan saat offline
    }
  }, []);

  const fetchAuthStatus = useCallback(async (token: string | null) => {
    if (!navigator.onLine) return false;
    try {
      const res = await fetch('/api/auth/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const st = (await res.json()) as {
          authenticated: boolean;
          role: UserRole;
          resident?: LoggedInResident | null;
          adminConfigured: boolean;
          arisanConfigured?: boolean;
          usingEnvPasscode: boolean;
          usingArisanEnvPasscode?: boolean;
        };
        setAdminConfigured(st.adminConfigured);
        setArisanConfigured(Boolean(st.arisanConfigured));
        setUsingEnvPasscode(st.usingEnvPasscode);
        setUsingArisanEnvPasscode(Boolean(st.usingArisanEnvPasscode));
        if (!st.authenticated) {
          if (token) {
            setAuthToken(null);
            setIsAuthenticated(false);
            setLoggedInResident(null);
            setRole('warga');
          }
          return false;
        }
        setRole(st.role);
        setLoggedInResident(st.resident ?? null);
        setIsAuthenticated(true);
        return true;
      }
    } catch {
      // Abaikan saat offline
    }
    return false;
  }, []);

  const syncWithServer = useCallback(
    async (showFeedback = false, tokenOverride?: string | null) => {
      if (syncingRef.current || !navigator.onLine) return;
      const activeToken = tokenOverride !== undefined ? tokenOverride : authToken;
      syncingRef.current = true;
      setIsSyncing(true);

      try {
        if (!activeToken) {
          await fetchPublicProfile();
          return;
        }

        const validSession = await fetchAuthStatus(activeToken);
        if (!validSession) {
          await fetchPublicProfile();
          return;
        }

        const queueBefore = loadSyncQueue().length;
        if (queueBefore > 0 && activeToken) {
          const result = await flushSyncQueue(activeToken);
          setPendingCount(result.remainingQueue.length);
          if (result.unauthorized) {
            setSyncNotice('Sesi berakhir. Masuk kembali untuk menyinkronkan antrean.');
            openAuthModal(role === 'pengurus_arisan' ? 'pengurus_arisan' : 'pengurus');
            return;
          }
          if (result.failed) return;
          if (result.syncedCount > 0) {
            setSyncNotice(`${result.syncedCount} perubahan offline berhasil disinkronkan.`);
            setTimeout(() => setSyncNotice(null), 4000);
          }
        }

        const res = await fetch('/api/data', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (res.status === 401) {
          setAuthToken(null);
          setIsAuthenticated(false);
          setLoggedInResident(null);
          return;
        }
        if (res.ok) {
          const payload = (await res.json()) as {
            role: UserRole;
            resident?: LoggedInResident | null;
            data: RTDatabase;
          };
          setRole(payload.role);
          setLoggedInResident(payload.resident ?? null);
          setIsAuthenticated(true);
          setOfflineReadOnly(false);
          setDb(payload.data);
          saveCachedDatabase(payload.data);
          saveLastSyncTime(new Date().toISOString());
          if (showFeedback && queueBefore === 0) {
            setSyncNotice('Data sudah tersinkron dengan server.');
            setTimeout(() => setSyncNotice(null), 3000);
          }
        }
      } catch {
        // Tetap gunakan data lokal yang ada
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
        setPendingCount(loadSyncQueue().length);
      }
    },
    [authToken, fetchAuthStatus, fetchPublicProfile, openAuthModal, role]
  );

  // Initial load: jika offline dan cache tersedia -> buka Mode Offline (baca saja tanpa PII);
  // jika online -> muat profil publik untuk halaman login (Warga via NIK / Admin via Kata Sandi)
  useEffect(() => {
    const cached = loadCachedDatabase();
    if (!navigator.onLine) {
      if (cached) {
        setDb(cached);
        setOfflineReadOnly(true);
      }
      setLoading(false);
      return;
    }

    if (cached) {
      setDb(cached);
    }
    void fetchPublicProfile().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync ketika koneksi kembali online
  useEffect(() => {
    if (isOnline && authToken) {
      void syncWithServer(false);
    } else if (isOnline && !authToken) {
      void fetchPublicProfile();
    }
  }, [isOnline, authToken, syncWithServer, fetchPublicProfile]);

  const handleAuthenticated = async (
    newToken: string,
    newRole: AuthLoginRole,
    resident?: LoggedInResident | null
  ) => {
    setAuthToken(newToken);
    setRole(newRole);
    setLoggedInResident(resident ?? null);
    setIsAuthenticated(true);
    setOfflineReadOnly(false);
    if (newRole === 'pengurus') setAdminConfigured(true);
    if (newRole === 'pengurus_arisan') setArisanConfigured(true);
    await syncWithServer(true, newToken);
  };

  const handleEnterOfflineMode = () => {
    const cached = loadCachedDatabase();
    if (!cached) return;
    setDb(cached);
    setRole('warga');
    setLoggedInResident(null);
    setIsAuthenticated(false);
    setOfflineReadOnly(true);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setRole('warga');
    setLoggedInResident(null);
    setIsAuthenticated(false);
    setOfflineReadOnly(false);
    clearSyncQueue();
    setPendingCount(0);
    setActiveNav('dashboard');
    setDb((prev) => {
      if (!prev) return prev;
      const safe = stripPiiForLocalStorage(prev);
      saveCachedDatabase(safe);
      return safe;
    });
    if (navigator.onLine) {
      void fetchPublicProfile();
    }
  };

  const sendOrQueue = useCallback(
    async (req: {
      method: 'POST' | 'PUT' | 'DELETE';
      url: string;
      body?: unknown;
      label: string;
      allowArisan?: boolean;
    }) => {
      const hasAccess = req.allowArisan
        ? role === 'pengurus' || role === 'pengurus_arisan'
        : role === 'pengurus';

      if (!hasAccess || !authToken) {
        openAuthModal(req.allowArisan ? 'pengurus_arisan' : 'pengurus');
        return;
      }

      const queuePayload = {
        method: req.method,
        url: req.url,
        body: req.body,
        label: req.label,
      };

      if (!navigator.onLine) {
        const q = enqueueMutation(queuePayload);
        setPendingCount(q.length);
        return;
      }

      try {
        const res = await fetch(req.url, {
          method: req.method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
        });
        if (res.status === 401 || res.status === 403) {
          setAuthToken(null);
          setRole('warga');
          openAuthModal(req.allowArisan ? 'pengurus_arisan' : 'pengurus');
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        saveLastSyncTime(new Date().toISOString());
      } catch {
        const q = enqueueMutation(queuePayload);
        setPendingCount(q.length);
      }
    },
    [role, authToken, openAuthModal]
  );

  const handleSelectNav = (id: NavSection) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  // Handler mutasi khusus Pengurus
  const handleAddHousehold = async (payload: Omit<Household, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: Household = { ...payload, id: makeClientId('kk') };
    updateDbAndSafeCache((prev) => ({ ...prev, households: [item, ...prev.households] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/households',
      body: item,
      label: `Tambah KK ${item.kepalaKeluarga}`,
    });
  };

  const handleUpdateHousehold = async (id: string, payload: Partial<Household>) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      households: prev.households.map((h) => (h.id === id ? { ...h, ...payload } : h)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/households/${id}`,
      body: payload,
      label: 'Update data KK',
    });
  };

  const handleDeleteHousehold = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      households: prev.households.filter((h) => h.id !== id),
      residents: prev.residents.filter((r) => r.householdId !== id),
      dues: prev.dues.filter((d) => d.householdId !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/households/${id}`,
      label: 'Hapus KK',
    });
  };

  const handleAddResident = async (payload: Omit<Resident, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: Resident = { ...payload, id: makeClientId('w') };
    updateDbAndSafeCache((prev) => ({ ...prev, residents: [item, ...prev.residents] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/residents',
      body: item,
      label: `Tambah warga ${item.nama}`,
    });
  };

  const handleUpdateResident = async (id: string, payload: Partial<Resident>) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      residents: prev.residents.map((r) => (r.id === id ? { ...r, ...payload } : r)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/residents/${id}`,
      body: payload,
      label: 'Update data warga',
    });
  };

  const handleDeleteResident = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      residents: prev.residents.filter((r) => r.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/residents/${id}`,
      label: 'Hapus data warga',
    });
  };

  const handleToggleDue = async (payload: {
    householdId: string;
    tahun: number;
    bulan: number;
    metode: 'Tunai' | 'Transfer' | 'QRIS';
    nominal: number;
  }) => {
    if (role !== 'pengurus') return;
    const dueId = makeClientId('due');
    const kasId = makeClientId('kas');
    const today = new Date().toISOString().slice(0, 10);

    updateDbAndSafeCache((prev) => {
      const existingIdx = prev.dues.findIndex(
        (d) =>
          d.householdId === payload.householdId &&
          d.tahun === payload.tahun &&
          d.bulan === payload.bulan
      );

      if (existingIdx !== -1) {
        const removed = prev.dues[existingIdx];
        return {
          ...prev,
          dues: prev.dues.filter((d) => d.id !== removed.id),
          cashflow: prev.cashflow.filter((c) => c.duePaymentId !== removed.id),
        };
      }

      const household = prev.households.find((h) => h.id === payload.householdId);
      const seq = String(prev.dues.length + 1).padStart(3, '0');
      const newDue: DuePayment = {
        id: dueId,
        householdId: payload.householdId,
        tahun: payload.tahun,
        bulan: payload.bulan,
        nominal: payload.nominal,
        tanggalBayar: today,
        noKwitansi: `KW/RT${prev.profile.rt}/${payload.tahun}/${String(payload.bulan).padStart(
          2,
          '0'
        )}-${seq}`,
        metode: payload.metode,
      };
      const newKas: CashTransaction = {
        id: kasId,
        tanggal: today,
        jenis: 'Pemasukan',
        kategori: 'Iuran Warga',
        uraian: `Iuran ${BULAN_ID[payload.bulan - 1] ?? payload.bulan} ${payload.tahun} — ${
          household?.kepalaKeluarga ?? 'Warga'
        } (${household?.blokRumah ?? '-'})`,
        nominal: payload.nominal,
        penanggungJawab: prev.profile.bendahara,
        duePaymentId: dueId,
      };
      return {
        ...prev,
        dues: [...prev.dues, newDue],
        cashflow: [newKas, ...prev.cashflow],
      };
    });

    await sendOrQueue({
      method: 'POST',
      url: '/api/dues/toggle',
      body: { ...payload, dueId, kasId },
      label: 'Update iuran warga',
    });
  };

  const handleAddCashflow = async (payload: Omit<CashTransaction, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: CashTransaction = { ...payload, id: makeClientId('kas') };
    updateDbAndSafeCache((prev) => ({ ...prev, cashflow: [item, ...prev.cashflow] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/cashflow',
      body: item,
      label: 'Catat transaksi kas',
    });
  };

  const handleDeleteCashflow = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      cashflow: prev.cashflow.filter((c) => c.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/cashflow/${id}`,
      label: 'Hapus transaksi kas',
    });
  };

  const handleAddLetter = async (payload: Omit<OfficialLetter, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: OfficialLetter = { ...payload, id: makeClientId('srt') };
    updateDbAndSafeCache((prev) => ({ ...prev, letters: [item, ...prev.letters] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/letters',
      body: item,
      label: `Buat surat ${item.nomorSurat}`,
    });
  };

  const handleUpdateLetter = async (id: string, payload: Partial<OfficialLetter>) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      letters: prev.letters.map((l) => (l.id === id ? { ...l, ...payload } : l)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/letters/${id}`,
      body: payload,
      label: 'Update status surat',
    });
  };

  const handleDeleteLetter = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      letters: prev.letters.filter((l) => l.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/letters/${id}`,
      label: 'Hapus surat',
    });
  };

  const handleSubmitCitizenComplaint = async (payload: {
    kategori: CitizenComplaint['kategori'];
    prioritas: ComplaintPriority;
    ditujukanKepada: string;
    judul: string;
    deskripsi: string;
  }) => {
    if (!authToken) {
      openAuthModal('warga');
      throw new Error('Silakan masuk dengan NIK terlebih dahulu untuk menulis aduan.');
    }
    const res = await fetch('/api/complaints/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { complaint?: CitizenComplaint; error?: string };
    if (res.status === 401) {
      setAuthToken(null);
      setIsAuthenticated(false);
      setLoggedInResident(null);
      openAuthModal('warga');
      throw new Error(data.error ?? 'Sesi berakhir. Silakan masuk kembali.');
    }
    if (!res.ok || !data.complaint) {
      throw new Error(data.error ?? 'Gagal mengirim aduan ke Pengurus RT.');
    }
    const created = data.complaint;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      complaints: [created, ...prev.complaints],
    }));
  };

  const handleAddComplaint = async (payload: Omit<CitizenComplaint, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: CitizenComplaint = {
      ...payload,
      approvalStatus: payload.approvalStatus ?? 'Disetujui',
      id: makeClientId('adu'),
    };
    updateDbAndSafeCache((prev) => ({ ...prev, complaints: [item, ...prev.complaints] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/complaints',
      body: item,
      label: 'Catat aduan warga',
    });
  };

  const handleUpdateComplaint = async (id: string, payload: Partial<CitizenComplaint>) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => (c.id === id ? { ...c, ...payload } : c)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/complaints/${id}`,
      body: payload,
      label: 'Update aduan warga',
    });
  };

  const handleDeleteComplaint = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      complaints: prev.complaints.filter((c) => c.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/complaints/${id}`,
      label: 'Hapus aduan warga',
    });
  };

  const handleAddEvent = async (payload: Omit<CommunityEvent, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: CommunityEvent = { ...payload, id: makeClientId('evt') };
    updateDbAndSafeCache((prev) => ({ ...prev, events: [item, ...prev.events] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/events',
      body: item,
      label: 'Tambah agenda warga',
    });
  };

  const handleUpdateEvent = async (id: string, payload: Partial<CommunityEvent>) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, ...payload } : e)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/events/${id}`,
      body: payload,
      label: 'Update agenda warga',
    });
  };

  const handleDeleteEvent = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/events/${id}`,
      label: 'Hapus agenda warga',
    });
  };

  const handleUpdateRonda = async (
    hari: RondaSchedule['hari'],
    payload: Partial<RondaSchedule>
  ) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      ronda: prev.ronda.map((r) => (r.hari === hari ? { ...r, ...payload } : r)),
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/ronda/${hari}`,
      body: payload,
      label: `Update jadwal ronda ${hari}`,
    });
  };

  const handleAddInventory = async (payload: Omit<InventoryItem, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: InventoryItem = { ...payload, id: makeClientId('inv') };
    updateDbAndSafeCache((prev) => ({ ...prev, inventory: [item, ...prev.inventory] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/inventory',
      body: item,
      label: 'Tambah aset inventaris',
    });
  };

  const handleDeleteInventory = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => i.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/inventory/${id}`,
      label: 'Hapus aset inventaris',
    });
  };

  const handleAddLoan = async (payload: Omit<InventoryLoan, 'id'>) => {
    if (role !== 'pengurus') return;
    const loan: InventoryLoan = { ...payload, id: makeClientId('pjm') };
    updateDbAndSafeCache((prev) => ({
      ...prev,
      loans: [loan, ...prev.loans],
      inventory: prev.inventory.map((inv) =>
        inv.id === payload.itemId && payload.status === 'Dipinjam'
          ? { ...inv, jumlahTersedia: Math.max(0, inv.jumlahTersedia - payload.jumlah) }
          : inv
      ),
    }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/loans',
      body: loan,
      label: 'Catat peminjaman barang',
    });
  };

  const handleReturnLoan = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => {
      const target = prev.loans.find((l) => l.id === id);
      if (!target || target.status === 'Dikembalikan') return prev;
      return {
        ...prev,
        loans: prev.loans.map((l) => (l.id === id ? { ...l, status: 'Dikembalikan' } : l)),
        inventory: prev.inventory.map((inv) =>
          inv.id === target.itemId
            ? {
                ...inv,
                jumlahTersedia: Math.min(inv.jumlahTotal, inv.jumlahTersedia + target.jumlah),
              }
            : inv
        ),
      };
    });
    await sendOrQueue({
      method: 'PUT',
      url: `/api/loans/${id}`,
      body: { status: 'Dikembalikan' },
      label: 'Pengembalian barang inventaris',
    });
  };

  const handleAddContact = async (payload: Omit<EmergencyContact, 'id'>) => {
    if (role !== 'pengurus') return;
    const item: EmergencyContact = { ...payload, id: makeClientId('ktk') };
    updateDbAndSafeCache((prev) => ({ ...prev, contacts: [item, ...prev.contacts] }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/contacts',
      body: item,
      label: 'Tambah kontak darurat',
    });
  };

  const handleDeleteContact = async (id: string) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      contacts: prev.contacts.filter((c) => c.id !== id),
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/contacts/${id}`,
      label: 'Hapus kontak darurat',
    });
  };

  const handleUpdateProfile = async (profile: RTProfile) => {
    if (role !== 'pengurus') return;
    updateDbAndSafeCache((prev) => ({ ...prev, profile }));
    await sendOrQueue({
      method: 'PUT',
      url: '/api/profile',
      body: profile,
      label: 'Update profil RT',
    });
  };

  const handleRestoreBackup = async (data: RTDatabase) => {
    if (role !== 'pengurus') return;
    setDb(data);
    saveCachedDatabase(data);
    await sendOrQueue({
      method: 'POST',
      url: '/api/restore',
      body: data,
      label: 'Pulihkan cadangan database',
    });
  };

  const handleResetSeed = async () => {
    if (role !== 'pengurus') return;
    const seed = createSeedDatabase();
    setDb(seed);
    saveCachedDatabase(seed);
    await sendOrQueue({
      method: 'POST',
      url: '/api/reset-seed',
      label: 'Reset data contoh',
    });
  };

  // Handler mutasi Arisan Warga (Pengurus Arisan atau Pengurus RT)
  const canEditArisan = role === 'pengurus' || role === 'pengurus_arisan';

  const handleAddArisanGroup = async (payload: Omit<ArisanGroup, 'id'>) => {
    if (!canEditArisan) return;
    const item: ArisanGroup = { ...payload, id: makeClientId('ars') };
    updateDbAndSafeCache((prev) => ({
      ...prev,
      arisan: {
        ...prev.arisan,
        groups: [...prev.arisan.groups, item],
      },
    }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/groups',
      body: item,
      label: `Tambah kelompok arisan ${item.nama}`,
      allowArisan: true,
    });
  };

  const handleUpdateArisanGroup = async (id: string, payload: Partial<ArisanGroup>) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      arisan: {
        ...prev.arisan,
        groups: prev.arisan.groups.map((g) => (g.id === id ? { ...g, ...payload } : g)),
      },
    }));
    await sendOrQueue({
      method: 'PUT',
      url: `/api/arisan/groups/${id}`,
      body: payload,
      label: 'Update kelompok arisan',
      allowArisan: true,
    });
  };

  const handleDeleteArisanGroup = async (id: string) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      arisan: {
        groups: prev.arisan.groups.filter((g) => g.id !== id),
        members: prev.arisan.members.filter((m) => m.groupId !== id),
        payments: prev.arisan.payments.filter((p) => p.groupId !== id),
        draws: prev.arisan.draws.filter((d) => d.groupId !== id),
        roundRecipients: (prev.arisan.roundRecipients ?? []).filter((r) => r.groupId !== id),
      },
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/arisan/groups/${id}`,
      label: 'Hapus kelompok arisan',
      allowArisan: true,
    });
  };

  const handleSetArisanRoundRecipient = async (
    groupId: string,
    putaran: number,
    memberId: string
  ) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => {
      const existing = prev.arisan.roundRecipients ?? [];
      const exists = existing.some((r) => r.groupId === groupId && r.putaran === putaran);
      const nextRecipients = exists
        ? existing.map((r) =>
            r.groupId === groupId && r.putaran === putaran ? { ...r, memberId } : r
          )
        : [...existing, { groupId, putaran, memberId }];
      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          roundRecipients: nextRecipients,
          payments: prev.arisan.payments.map((p) =>
            p.groupId === groupId && p.putaran === putaran
              ? { ...p, penerimaMemberId: memberId }
              : p
          ),
        },
      };
    });
    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/round-recipient',
      body: { groupId, putaran, memberId },
      label: `Pilih penerima arisan putaran #${putaran}`,
      allowArisan: true,
    });
  };

  const handleAddArisanMember = async (payload: Omit<ArisanMember, 'id'>) => {
    if (!canEditArisan) return;
    const existingGroupMembers = (db?.arisan.members ?? []).filter(
      (m) => m.groupId === payload.groupId
    );
    const nextUndian =
      typeof payload.noUndian === 'number' && payload.noUndian > 0
        ? payload.noUndian
        : existingGroupMembers.reduce((max, m) => Math.max(max, m.noUndian), 0) + 1;
    const item: ArisanMember = {
      ...payload,
      id: makeClientId('am'),
      noUndian: nextUndian,
    };
    updateDbAndSafeCache((prev) => ({
      ...prev,
      arisan: {
        ...prev.arisan,
        members: [...prev.arisan.members, item],
      },
    }));
    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/members',
      body: item,
      label: `Tambah peserta arisan ${item.nama}`,
      allowArisan: true,
    });
  };

  const handleDeleteArisanMember = async (id: string) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => ({
      ...prev,
      arisan: {
        ...prev.arisan,
        members: prev.arisan.members.filter((m) => m.id !== id),
        payments: prev.arisan.payments.filter((p) => p.memberId !== id),
        roundRecipients: (prev.arisan.roundRecipients ?? []).filter((r) => r.memberId !== id),
      },
    }));
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/arisan/members/${id}`,
      label: 'Hapus peserta arisan',
      allowArisan: true,
    });
  };

  const handleToggleArisanPayment = async (
    groupId: string,
    memberId: string,
    putaran: number,
    metode: 'Tunai' | 'Transfer' | 'QRIS'
  ) => {
    if (!canEditArisan) return;
    const paymentId = makeClientId('ap');
    const today = new Date().toISOString().slice(0, 10);

    updateDbAndSafeCache((prev) => {
      const existingIdx = prev.arisan.payments.findIndex(
        (p) => p.groupId === groupId && p.memberId === memberId && p.putaran === putaran
      );
      if (existingIdx !== -1) {
        const target = prev.arisan.payments[existingIdx];
        const nextPayments = prev.arisan.payments.filter((p) => p.id !== target.id);
        const group = prev.arisan.groups.find((g) => g.id === groupId);
        const nextDraws =
          group?.sistemSetoran === 'Bebas'
            ? prev.arisan.draws.map((d) => {
                if (d.groupId !== groupId || d.putaran !== putaran) return d;
                const collected = nextPayments
                  .filter((p) => p.groupId === groupId && p.putaran === putaran)
                  .reduce((s, p) => s + p.nominal, 0);
                return { ...d, nominalDiterima: Math.max(0, collected - (group.kasPotongan ?? 0)) };
              })
            : prev.arisan.draws;
        return {
          ...prev,
          arisan: {
            ...prev.arisan,
            payments: nextPayments,
            draws: nextDraws,
          },
        };
      }
      const group = prev.arisan.groups.find((g) => g.id === groupId);
      const receiverId =
        prev.arisan.draws.find((d) => d.groupId === groupId && d.putaran === putaran)?.memberId ??
        prev.arisan.roundRecipients?.find((r) => r.groupId === groupId && r.putaran === putaran)
          ?.memberId;
      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          payments: [
            ...prev.arisan.payments,
            {
              id: paymentId,
              groupId,
              memberId,
              putaran,
              nominal: group?.nominalIuran ?? 0,
              tanggalBayar: today,
              metode,
              ...(receiverId ? { penerimaMemberId: receiverId } : {}),
            },
          ],
        },
      };
    });

    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/payments/toggle',
      body: { groupId, memberId, putaran, metode, paymentId },
      label: 'Update setoran arisan',
      allowArisan: true,
    });
  };

  const handleUpsertArisanPayment = async (payload: {
    groupId: string;
    memberId: string;
    putaran: number;
    nominal: number;
    metode: 'Tunai' | 'Transfer' | 'QRIS';
    penerimaMemberId?: string;
    catatan?: string;
  }) => {
    if (!canEditArisan) return;
    const paymentId = makeClientId('ap');
    const today = new Date().toISOString().slice(0, 10);

    updateDbAndSafeCache((prev) => {
      const group = prev.arisan.groups.find((g) => g.id === payload.groupId);
      const resolvedRecipient =
        payload.penerimaMemberId ??
        prev.arisan.draws.find(
          (d) => d.groupId === payload.groupId && d.putaran === payload.putaran
        )?.memberId ??
        prev.arisan.roundRecipients?.find(
          (r) => r.groupId === payload.groupId && r.putaran === payload.putaran
        )?.memberId;

      const existing = prev.arisan.payments.find(
        (p) =>
          p.groupId === payload.groupId &&
          p.memberId === payload.memberId &&
          p.putaran === payload.putaran
      );

      let nextPayments: ArisanPayment[];
      if (existing) {
        nextPayments = prev.arisan.payments.map((p) =>
          p.id === existing.id
            ? {
                ...p,
                nominal: payload.nominal,
                metode: payload.metode,
                tanggalBayar: today,
                ...(resolvedRecipient ? { penerimaMemberId: resolvedRecipient } : {}),
                ...(payload.catatan !== undefined ? { catatan: payload.catatan } : {}),
              }
            : p
        );
      } else {
        nextPayments = [
          ...prev.arisan.payments,
          {
            id: paymentId,
            groupId: payload.groupId,
            memberId: payload.memberId,
            putaran: payload.putaran,
            nominal: payload.nominal,
            tanggalBayar: today,
            metode: payload.metode,
            ...(resolvedRecipient ? { penerimaMemberId: resolvedRecipient } : {}),
            ...(payload.catatan ? { catatan: payload.catatan } : {}),
          },
        ];
      }

      const nextDraws =
        group?.sistemSetoran === 'Bebas'
          ? prev.arisan.draws.map((d) => {
              if (d.groupId !== payload.groupId || d.putaran !== payload.putaran) return d;
              const collected = nextPayments
                .filter((p) => p.groupId === payload.groupId && p.putaran === payload.putaran)
                .reduce((s, p) => s + p.nominal, 0);
              return { ...d, nominalDiterima: Math.max(0, collected - (group.kasPotongan ?? 0)) };
            })
          : prev.arisan.draws;

      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          payments: nextPayments,
          draws: nextDraws,
        },
      };
    });

    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/payments/upsert',
      body: { paymentId, ...payload },
      label: `Catat setoran arisan putaran #${payload.putaran}`,
      allowArisan: true,
    });
  };

  const handleDeleteArisanPayment = async (paymentId: string) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => {
      const target = prev.arisan.payments.find((p) => p.id === paymentId);
      const nextPayments = prev.arisan.payments.filter((p) => p.id !== paymentId);
      const group = target ? prev.arisan.groups.find((g) => g.id === target.groupId) : undefined;
      const nextDraws =
        target && group?.sistemSetoran === 'Bebas'
          ? prev.arisan.draws.map((d) => {
              if (d.groupId !== target.groupId || d.putaran !== target.putaran) return d;
              const collected = nextPayments
                .filter((p) => p.groupId === target.groupId && p.putaran === target.putaran)
                .reduce((s, p) => s + p.nominal, 0);
              return { ...d, nominalDiterima: Math.max(0, collected - (group.kasPotongan ?? 0)) };
            })
          : prev.arisan.draws;
      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          payments: nextPayments,
          draws: nextDraws,
        },
      };
    });
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/arisan/payments/${paymentId}`,
      label: 'Hapus setoran arisan',
      allowArisan: true,
    });
  };

  const handleRecordArisanDraw = async (payload: {
    groupId: string;
    memberId: string;
    putaran: number;
    nominalDiterima: number;
    tanggalUndi: string;
    catatan: string;
    advanceRound: boolean;
  }) => {
    if (!canEditArisan) return;
    const drawId = makeClientId('ad');

    updateDbAndSafeCache((prev) => {
      const group = prev.arisan.groups.find((g) => g.id === payload.groupId);
      const member = prev.arisan.members.find(
        (m) => m.id === payload.memberId && m.groupId === payload.groupId
      );
      if (!member) return prev;
      const collected = prev.arisan.payments
        .filter((p) => p.groupId === payload.groupId && p.putaran === payload.putaran)
        .reduce((s, p) => s + p.nominal, 0);
      const resolvedAmount =
        group?.sistemSetoran === 'Bebas' && collected > 0
          ? Math.max(0, collected - (group.kasPotongan ?? 0))
          : payload.nominalDiterima;
      const newDraw: ArisanDraw = {
        id: drawId,
        groupId: payload.groupId,
        putaran: payload.putaran,
        memberId: payload.memberId,
        namaPemenang: member.nama,
        blokRumah: member.blokRumah,
        nominalDiterima: resolvedAmount,
        tanggalUndi: payload.tanggalUndi,
        catatan: payload.catatan,
      };
      const existingRecipients = prev.arisan.roundRecipients ?? [];
      const hasRr = existingRecipients.some(
        (r) => r.groupId === payload.groupId && r.putaran === payload.putaran
      );
      const nextRecipients = hasRr
        ? existingRecipients.map((r) =>
            r.groupId === payload.groupId && r.putaran === payload.putaran
              ? { ...r, memberId: payload.memberId }
              : r
          )
        : [
            ...existingRecipients,
            { groupId: payload.groupId, putaran: payload.putaran, memberId: payload.memberId },
          ];
      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          draws: [newDraw, ...prev.arisan.draws],
          roundRecipients: nextRecipients,
          payments: prev.arisan.payments.map((p) =>
            p.groupId === payload.groupId && p.putaran === payload.putaran
              ? { ...p, penerimaMemberId: payload.memberId }
              : p
          ),
          members: prev.arisan.members.map((m) =>
            m.id === payload.memberId
              ? {
                  ...m,
                  sudahMenang: true,
                  menangPutaran: payload.putaran,
                  tanggalMenang: payload.tanggalUndi,
                }
              : m
          ),
          groups: prev.arisan.groups.map((g) =>
            g.id === payload.groupId &&
            payload.advanceRound &&
            g.putaranSaatIni === payload.putaran
              ? { ...g, putaranSaatIni: payload.putaran + 1 }
              : g
          ),
        },
      };
    });

    await sendOrQueue({
      method: 'POST',
      url: '/api/arisan/draws',
      body: { id: drawId, ...payload },
      label: `Catat pemenang arisan putaran #${payload.putaran}`,
      allowArisan: true,
    });
  };

  const handleDeleteArisanDraw = async (id: string) => {
    if (!canEditArisan) return;
    updateDbAndSafeCache((prev) => {
      const target = prev.arisan.draws.find((d) => d.id === id);
      return {
        ...prev,
        arisan: {
          ...prev.arisan,
          draws: prev.arisan.draws.filter((d) => d.id !== id),
          members: target
            ? prev.arisan.members.map((m) =>
                m.id === target.memberId && m.menangPutaran === target.putaran
                  ? {
                      ...m,
                      sudahMenang: false,
                      menangPutaran: undefined,
                      tanggalMenang: undefined,
                    }
                  : m
              )
            : prev.arisan.members,
        },
      };
    });
    await sendOrQueue({
      method: 'DELETE',
      url: `/api/arisan/draws/${id}`,
      label: 'Hapus riwayat undian arisan',
      allowArisan: true,
    });
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    if (role !== 'pengurus' || !authToken) {
      throw new Error('Silakan masuk sebagai Pengurus RT terlebih dahulu.');
    }
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? 'Gagal mengubah kata sandi.');
    }
  };

  const handleSetArisanPassword = async (newPassword: string) => {
    if (role !== 'pengurus' || !authToken) {
      throw new Error('Hanya Pengurus RT yang dapat mengatur kata sandi Pengurus Arisan.');
    }
    const res = await fetch('/api/auth/set-arisan-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ newPassword }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? 'Gagal menyimpan kata sandi Pengurus Arisan.');
    }
    setArisanConfigured(true);
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Beranda';

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex">
        <div className="hidden lg:block w-64 bg-white border-r border-slate-200 p-5 space-y-4">
          <div className="h-7 w-32 bg-slate-200 rounded animate-pulse" />
          <div className="space-y-2 pt-4">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-9 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 space-y-6">
          <div className="h-10 w-64 bg-slate-200 rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if ((!isAuthenticated && !offlineReadOnly) || !db) {
    return (
      <LoginScreen
        publicProfile={publicProfile}
        adminConfigured={adminConfigured}
        arisanConfigured={arisanConfigured}
        isOnline={isOnline}
        hasCachedOfflineData={hasCachedOfflineData}
        onAuthenticated={handleAuthenticated}
        onEnterOfflineMode={handleEnterOfflineMode}
      />
    );
  }

  const pendingLettersCount = db.letters.filter((l) => l.status !== 'Selesai').length;
  const openComplaintsCount =
    role === 'pengurus'
      ? db.complaints.filter(
          (c) =>
            c.approvalStatus === 'Menunggu Persetujuan' ||
            ((c.approvalStatus ?? 'Disetujui') === 'Disetujui' && c.status !== 'Selesai')
        ).length
      : db.complaints.filter(
          (c) => (c.approvalStatus ?? 'Disetujui') === 'Disetujui' && c.status !== 'Selesai'
        ).length;

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="px-5 py-5 border-b border-slate-200">
          <p className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            BalaiRT
          </p>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            RT {db.profile.rt} / RW {db.profile.rw} ·{' '}
            {db.profile.jenisWilayah === 'Desa' ? 'Desa' : 'Kel.'} {db.profile.kelurahan}
          </p>
        </div>

        <nav className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const countHint =
              role === 'pengurus' && item.id === 'letters' && pendingLettersCount > 0
                ? pendingLettersCount
                : item.id === 'complaints' && openComplaintsCount > 0
                  ? openComplaintsCount
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'letters' && role !== 'pengurus' ? (
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  countHint !== null && (
                    <span className="font-mono text-[11px] font-semibold text-amber-700 tabular-nums">
                      {countHint}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <PWAInstallButton />

        {role === 'pengurus' || role === 'pengurus_arisan' ? (
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {role === 'pengurus' ? 'Keluar Mode Admin RT' : 'Keluar Admin Arisan'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isAuthenticated ? 'Keluar Akun Warga' : 'Keluar Mode Offline'}
          </button>
        )}

        <div className="flex items-center gap-3 pt-1">
          {!avatarFailed ? (
            <img
              src={db.profile.fotoKetuaDataUrl || '/src/assets/images/avatar_pak_rt_1796125020026.jpg'}
              alt={db.profile.ketuaRt}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-teal-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
              RT
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              {role === 'warga' && loggedInResident ? loggedInResident.nama : db.profile.ketuaRt}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {role === 'pengurus'
                ? 'Admin RT (Edit Penuh)'
                : role === 'pengurus_arisan'
                  ? 'Admin Arisan (Edit Arisan)'
                  : loggedInResident
                    ? `Warga · ${loggedInResident.blokRumah}`
                    : 'Mode Offline (Baca Saja)'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white border-r border-slate-200 shrink-0 no-print">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex no-print">
          <div className="w-64 bg-white h-full border-r border-slate-200 relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup Menu"
              className="absolute top-4 right-3 p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, primary actions on right */}
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka Navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 font-medium hidden sm:inline">BalaiRT</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-bold text-slate-900 truncate">{currentNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="lg:hidden">
              <PWAInstallButton compact />
            </div>
            {role === 'pengurus' ? (
              activeNav !== 'letters' ? (
                <button
                  type="button"
                  onClick={() => setActiveNav('letters')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Layanan Surat
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveNav('residents')}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Data Warga
                </button>
              )
            ) : role === 'pengurus_arisan' ? (
              <button
                type="button"
                onClick={() => setActiveNav(activeNav === 'arisan' ? 'dashboard' : 'arisan')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Coins className="w-3.5 h-3.5" />
                {activeNav === 'arisan' ? 'Beranda RT' : 'Kelola Arisan'}
              </button>
            ) : (
              activeNav !== 'complaints' && (
                <button
                  type="button"
                  onClick={() => setActiveNav('complaints')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageSquareWarning className="w-3.5 h-3.5" />
                  Tulis Aduan
                </button>
              )
            )}
          </div>
        </header>

        {/* Real Connectivity & Auto-Sync Status Strip */}
        {(!isOnline || offlineReadOnly || pendingCount > 0 || isSyncing || syncNotice) && (
          <div
            className={`px-4 sm:px-6 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-2 no-print ${
              !isOnline
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : offlineReadOnly && !authToken
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : isSyncing || pendingCount > 0
                    ? 'bg-sky-50 border-sky-200 text-sky-900'
                    : 'bg-teal-50 border-teal-200 text-teal-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {!isOnline ? (
                <>
                  <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Mode Offline:</strong> Aplikasi tetap bisa digunakan.{' '}
                    {pendingCount > 0
                      ? `${pendingCount} perubahan tersimpan di HP dan akan otomatis terkirim saat online.`
                      : 'Data publik warga tersedia offline (NIK & No. KK tetap terlindungi).'}
                  </span>
                </>
              ) : offlineReadOnly && !authToken ? (
                <>
                  <RefreshCw className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>
                    Koneksi kembali online. Masuk dengan <strong>NIK Warga</strong> atau{' '}
                    <strong>Kata Sandi Admin</strong> untuk menyinkronkan data terbaru.
                  </span>
                </>
              ) : isSyncing ? (
                <>
                  <RefreshCw className="w-4 h-4 text-sky-700 animate-spin shrink-0" />
                  <span>Menyinkronkan perubahan offline ke server...</span>
                </>
              ) : pendingCount > 0 ? (
                <>
                  <RefreshCw className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>
                    Ada <strong>{pendingCount} perubahan</strong> menunggu sinkronisasi ke server.
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{syncNotice}</span>
                </>
              )}
            </div>

            {isOnline && offlineReadOnly && !authToken ? (
              <button
                type="button"
                onClick={() => openAuthModal('warga')}
                className="px-3 py-1 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md whitespace-nowrap"
              >
                Masuk &amp; Sinkronkan
              </button>
            ) : (
              isOnline &&
              pendingCount > 0 &&
              !isSyncing && (
                <button
                  type="button"
                  onClick={() => void syncWithServer(true)}
                  className="px-3 py-1 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md whitespace-nowrap"
                >
                  Sinkronkan Sekarang
                </button>
              )
            )}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              db={db}
              role={role}
              onNavigate={handleSelectNav}
            />
          )}

          {activeNav === 'residents' && (
            <ResidentsView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              onAddHousehold={handleAddHousehold}
              onUpdateHousehold={handleUpdateHousehold}
              onDeleteHousehold={handleDeleteHousehold}
              onAddResident={handleAddResident}
              onUpdateResident={handleUpdateResident}
              onDeleteResident={handleDeleteResident}
            />
          )}

          {activeNav === 'finance' && (
            <FinanceView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              onToggleDue={handleToggleDue}
              onAddCashflow={handleAddCashflow}
              onDeleteCashflow={handleDeleteCashflow}
            />
          )}

          {activeNav === 'arisan' && (
            <ArisanView
              db={db}
              role={role}
              onAddGroup={handleAddArisanGroup}
              onUpdateGroup={handleUpdateArisanGroup}
              onDeleteGroup={handleDeleteArisanGroup}
              onSetRoundRecipient={handleSetArisanRoundRecipient}
              onAddMember={handleAddArisanMember}
              onDeleteMember={handleDeleteArisanMember}
              onTogglePayment={handleToggleArisanPayment}
              onUpsertPayment={handleUpsertArisanPayment}
              onDeletePayment={handleDeleteArisanPayment}
              onRecordDraw={handleRecordArisanDraw}
              onDeleteDraw={handleDeleteArisanDraw}
            />
          )}

          {activeNav === 'letters' && (
            <LettersView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              onAddLetter={handleAddLetter}
              onUpdateLetter={handleUpdateLetter}
              onDeleteLetter={handleDeleteLetter}
            />
          )}

          {activeNav === 'complaints' && (
            <ComplaintsView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              isAuthenticated={isAuthenticated}
              isOnline={isOnline}
              loggedInResident={loggedInResident}
              onRequestWargaLogin={() => openAuthModal('warga')}
              onSubmitCitizenComplaint={handleSubmitCitizenComplaint}
              onAddComplaint={handleAddComplaint}
              onUpdateComplaint={handleUpdateComplaint}
              onDeleteComplaint={handleDeleteComplaint}
            />
          )}

          {activeNav === 'schedule' && (
            <ScheduleView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              onAddEvent={handleAddEvent}
              onUpdateEvent={handleUpdateEvent}
              onDeleteEvent={handleDeleteEvent}
              onUpdateRonda={handleUpdateRonda}
            />
          )}

          {activeNav === 'inventory' && (
            <InventoryContactsView
              db={db}
              role={role === 'pengurus' ? 'pengurus' : 'warga'}
              onAddInventory={handleAddInventory}
              onDeleteInventory={handleDeleteInventory}
              onAddLoan={handleAddLoan}
              onReturnLoan={handleReturnLoan}
              onAddContact={handleAddContact}
              onDeleteContact={handleDeleteContact}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsView
              db={db}
              role={role}
              arisanConfigured={arisanConfigured}
              usingEnvPasscode={usingEnvPasscode}
              usingArisanEnvPasscode={usingArisanEnvPasscode}
              onLogout={handleLogout}
              onChangePassword={handleChangePassword}
              onSetArisanPassword={handleSetArisanPassword}
              onUpdateProfile={handleUpdateProfile}
              onRestoreBackup={handleRestoreBackup}
              onResetSeed={handleResetSeed}
            />
          )}
        </main>
      </div>

      <AuthModal
        open={showAuthModal}
        initialRole={authInitialRole}
        wargaOnly={role === 'warga'}
        adminConfigured={adminConfigured}
        arisanConfigured={arisanConfigured}
        onClose={() => setShowAuthModal(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
