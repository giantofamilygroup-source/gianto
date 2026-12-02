import type { RTDatabase } from '../types.ts';

const DB_CACHE_KEY = 'balairt_warga_cache_v1';
const SYNC_QUEUE_KEY = 'balairt_sync_queue_v1';
const LAST_SYNC_KEY = 'balairt_last_sync_v1';

export interface QueuedMutation {
  id: string;
  method: 'POST' | 'PUT' | 'DELETE';
  url: string;
  body?: unknown;
  label: string;
  createdAt: string;
}

export function makeClientId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Pastikan cache offline di localStorage TIDAK pernah menyimpan PII sensitif (NIK, NKK, No HP, Surat)
export function stripPiiForLocalStorage(db: RTDatabase): RTDatabase {
  return {
    profile: { ...db.profile, emailRt: '' },
    households: db.households.map((h) => ({
      id: h.id,
      noKk: 'TERLINDUNGI',
      kepalaKeluarga: h.kepalaKeluarga,
      blokRumah: h.blokRumah,
      alamatLengkap: h.blokRumah,
      statusHunian: h.statusHunian,
      kategoriEkonomi: 'Umum',
      noWa: '',
      tanggalMasuk: '',
      catatan: '',
    })),
    residents: db.residents.map((r) => ({
      id: r.id,
      householdId: r.householdId,
      nik: 'TERLINDUNGI',
      nama: r.nama,
      jenisKelamin: r.jenisKelamin,
      tempatLahir: '',
      tanggalLahir: '',
      hubunganKeluarga: r.hubunganKeluarga,
      agama: '',
      pendidikan: '',
      pekerjaan: '',
      statusPerkawinan: 'Kawin',
      ktpSesuaiDomisili: true,
      noHp: '',
    })),
    dues: db.dues.map((d) => ({
      id: d.id,
      householdId: d.householdId,
      tahun: d.tahun,
      bulan: d.bulan,
      nominal: d.nominal,
      tanggalBayar: '',
      noKwitansi: '',
      metode: d.metode,
    })),
    cashflow: db.cashflow,
    letters: [],
    complaints: db.complaints
      .filter((c) => (c.approvalStatus ?? 'Disetujui') === 'Disetujui')
      .map((c) => ({
        ...c,
        approvalStatus: 'Disetujui' as const,
        pelapor: 'Warga',
        pelaporResidentId: undefined,
      })),
    events: db.events,
    ronda: db.ronda,
    inventory: db.inventory,
    loans: db.loans.map((l) => ({ ...l, peminjam: l.blokRumah })),
    contacts: db.contacts,
    arisan: db.arisan ?? { groups: [], members: [], payments: [], draws: [] },
  };
}

export function loadCachedDatabase(): RTDatabase | null {
  try {
    // Hapus cache lama versi tidak ter-redaksi bila pernah ada
    localStorage.removeItem('balairt_db_cache_v1');
    const raw = localStorage.getItem(DB_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RTDatabase;
  } catch {
    return null;
  }
}

export function saveCachedDatabase(db: RTDatabase): void {
  try {
    const safeDb = stripPiiForLocalStorage(db);
    localStorage.setItem(DB_CACHE_KEY, JSON.stringify(safeDb));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSyncQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(queue: QueuedMutation[]): void {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore
  }
}

export function enqueueMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt'>
): QueuedMutation[] {
  const queue = loadSyncQueue();
  const next: QueuedMutation[] = [
    ...queue,
    {
      ...mutation,
      id: makeClientId('sync'),
      createdAt: new Date().toISOString(),
    },
  ];
  saveSyncQueue(next);
  return next;
}

export function clearSyncQueue(): void {
  try {
    localStorage.removeItem(SYNC_QUEUE_KEY);
  } catch {
    // Ignore
  }
}

export function loadLastSyncTime(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

export function saveLastSyncTime(iso: string): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, iso);
  } catch {
    // Ignore
  }
}

export async function flushSyncQueue(authToken: string | null): Promise<{
  syncedCount: number;
  remainingQueue: QueuedMutation[];
  failed: boolean;
  unauthorized: boolean;
}> {
  const queue = loadSyncQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingQueue: [], failed: false, unauthorized: false };
  }
  if (!authToken) {
    return { syncedCount: 0, remainingQueue: queue, failed: true, unauthorized: true };
  }

  let syncedCount = 0;
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const res = await fetch(item.url, {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
      });

      if (res.status === 401 || res.status === 403) {
        const remaining = queue.slice(i);
        saveSyncQueue(remaining);
        return { syncedCount, remainingQueue: remaining, failed: true, unauthorized: true };
      }

      if (!res.ok && res.status !== 404) {
        const remaining = queue.slice(i);
        saveSyncQueue(remaining);
        return { syncedCount, remainingQueue: remaining, failed: true, unauthorized: false };
      }
      syncedCount++;
    } catch {
      const remaining = queue.slice(i);
      saveSyncQueue(remaining);
      return { syncedCount, remainingQueue: remaining, failed: true, unauthorized: false };
    }
  }

  saveSyncQueue([]);
  saveLastSyncTime(new Date().toISOString());
  return { syncedCount, remainingQueue: [], failed: false, unauthorized: false };
}
