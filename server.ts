import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createSeedDatabase } from './src/seedData.ts';
import type {
  ArisanDraw,
  ArisanGroup,
  ArisanMember,
  ArisanPayment,
  CashTransaction,
  CitizenComplaint,
  ComplaintApprovalStatus,
  ComplaintPriority,
  ComplaintStatus,
  CommunityEvent,
  EmergencyContact,
  Household,
  InventoryItem,
  InventoryLoan,
  OfficialLetter,
  Resident,
  RTDatabase,
  RTProfile,
  RondaSchedule,
} from './src/types.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'rt-database.json');
const AUTH_FILE = path.join(DATA_DIR, 'rt-auth.json');

// Session signing key in memory if env is not set
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

interface AuthStore {
  adminPasscodeHash?: string;
  arisanPasscodeHash?: string;
  updatedAt?: string;
}

// Rate limiter untuk endpoint autentikasi (anti brute-force)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return req.ip || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function ensureDb(): RTDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as RTDatabase;
    let changed = false;
    if (!parsed.arisan) {
      parsed.arisan = createSeedDatabase().arisan;
      changed = true;
    } else {
      const isInitialPreReciprocalSeed =
        parsed.arisan.groups.every((g) => g.sistemSetoran === undefined) &&
        parsed.arisan.payments.length === 6 &&
        parsed.arisan.payments.every((p) => /^ap-[1-6]$/.test(p.id));
      if (isInitialPreReciprocalSeed) {
        parsed.arisan = createSeedDatabase().arisan;
        changed = true;
      } else {
        if (!parsed.arisan.roundRecipients) {
          parsed.arisan.roundRecipients = [];
          changed = true;
        }
        for (const g of parsed.arisan.groups) {
          if (!g.sistemSetoran) {
            g.sistemSetoran = 'Tetap';
            changed = true;
          }
        }
      }
    }
    if (changed) {
      fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
}

function saveDb(db: RTDatabase): void {
  ensureDataDir();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function loadAuthStore(): AuthStore {
  ensureDataDir();
  if (!fs.existsSync(AUTH_FILE)) return {};
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf-8');
    return JSON.parse(raw) as AuthStore;
  } catch {
    return {};
  }
}

function saveAuthStore(store: AuthStore): void {
  ensureDataDir();
  fs.writeFileSync(AUTH_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function verifyPlainSecret(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function getEnvPasscode(): string {
  return (process.env.RT_ADMIN_PASSCODE ?? '').trim();
}

function getArisanEnvPasscode(): string {
  return (process.env.ARISAN_ADMIN_PASSCODE ?? '').trim();
}

function isAdminConfigured(): boolean {
  if (getEnvPasscode().length > 0) return true;
  const auth = loadAuthStore();
  return Boolean(auth.adminPasscodeHash);
}

function isArisanAdminConfigured(): boolean {
  if (getArisanEnvPasscode().length > 0) return true;
  const auth = loadAuthStore();
  return Boolean(auth.arisanPasscodeHash);
}

function verifyAdminPassword(password: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass.length > 0) {
    return verifyPlainSecret(password, envPass);
  }
  const auth = loadAuthStore();
  if (!auth.adminPasscodeHash) return false;
  return verifyPasswordHash(password, auth.adminPasscodeHash);
}

function verifyArisanPassword(password: string): boolean {
  const envPass = getArisanEnvPasscode();
  if (envPass.length > 0) {
    return verifyPlainSecret(password, envPass);
  }
  const auth = loadAuthStore();
  if (!auth.arisanPasscodeHash) return false;
  return verifyPasswordHash(password, auth.arisanPasscodeHash);
}

type SessionRole = 'warga' | 'pengurus' | 'pengurus_arisan';

interface VerifiedSession {
  role: SessionRole;
  residentId?: string;
  residentName?: string;
  blokRumah?: string;
}

function signSessionToken(
  role: SessionRole,
  resident?: { id: string; nama: string; blokRumah: string }
): string {
  const payload = {
    role,
    ...(resident
      ? {
          residentId: resident.id,
          residentName: resident.nama,
          blokRumah: resident.blokRumah,
        }
      : {}),
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string | undefined): VerifiedSession | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      role?: string;
      residentId?: string;
      residentName?: string;
      blokRumah?: string;
      exp?: number;
    };
    if (
      (parsed.role !== 'warga' &&
        parsed.role !== 'pengurus' &&
        parsed.role !== 'pengurus_arisan') ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return {
      role: parsed.role,
      residentId: parsed.residentId,
      residentName: parsed.residentName,
      blokRumah: parsed.blokRumah,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requirePengurus(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session || session.role !== 'pengurus') {
    res.status(401).json({
      error: 'Akses ditolak. Hanya Pengurus RT yang masuk yang dapat mengubah atau melihat data ini.',
    });
    return;
  }
  next();
}

function requireArisanPengurus(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session || (session.role !== 'pengurus' && session.role !== 'pengurus_arisan')) {
    res.status(401).json({
      error: 'Akses ditolak. Hanya Pengurus Arisan atau Pengurus RT yang dapat mengubah data arisan.',
    });
    return;
  }
  next();
}

// Redaksi ketat di sisi server: Warga hanya menerima nama & blok rumah; NIK, NKK, No HP, TTL, berkas surat, dan aduan belum disetujui milik warga lain TIDAK pernah dikirim ke client Warga.
function sanitizeDatabaseForWarga(db: RTDatabase, viewerResidentId?: string): RTDatabase {
  return {
    profile: {
      ...db.profile,
      emailRt: '',
    },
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
    letters: [], // Surat pengantar berisi NIK & data sensitif — disembunyikan total dari mode Warga
    complaints: db.complaints
      .filter((c) => {
        const approval = c.approvalStatus ?? 'Disetujui';
        if (approval === 'Disetujui') return true;
        return Boolean(viewerResidentId && c.pelaporResidentId === viewerResidentId);
      })
      .map((c) => {
        const isOwn = Boolean(viewerResidentId && c.pelaporResidentId === viewerResidentId);
        return {
          ...c,
          approvalStatus: c.approvalStatus ?? 'Disetujui',
          pelapor: isOwn ? c.pelapor : 'Warga',
          pelaporResidentId: undefined,
        };
      }),
    events: db.events,
    ronda: db.ronda,
    inventory: db.inventory,
    loans: db.loans.map((l) => ({
      ...l,
      peminjam: l.blokRumah,
    })),
    contacts: db.contacts,
    arisan: db.arisan ?? { groups: [], members: [], payments: [], draws: [] },
  };
}

function sanitizeObjectKeys<T extends object>(obj: T): T {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = v;
  }
  return clean as T;
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_DATA_URL_LENGTH = 900_000;

function sanitizeImageDataUrl(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (value === '') return '';
  if (
    typeof value === 'string' &&
    value.length <= MAX_IMAGE_DATA_URL_LENGTH &&
    SAFE_IMAGE_DATA_URL_RE.test(value)
  ) {
    return value;
  }
  return undefined;
}

function sanitizeProfileFields(profile: Partial<RTProfile>): Partial<RTProfile> {
  const clean = sanitizeObjectKeys(profile);
  if ('fotoKetuaDataUrl' in clean) {
    const valid = sanitizeImageDataUrl(clean.fotoKetuaDataUrl);
    if (valid === undefined) delete clean.fotoKetuaDataUrl;
    else clean.fotoKetuaDataUrl = valid;
  }
  if ('fotoBannerDataUrl' in clean) {
    const valid = sanitizeImageDataUrl(clean.fotoBannerDataUrl);
    if (valid === undefined) delete clean.fotoBannerDataUrl;
    else clean.fotoBannerDataUrl = valid;
  }
  return clean;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  // Header keamanan HTTP (tetap kompatibel dengan iframe preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '5mb' }));

  // Public non-sensitive RT identity for login page (tanpa data warga, NIK, KK, keuangan, atau arisan)
  app.get('/api/public-profile', (_req, res) => {
    const db = ensureDb();
    res.json({
      profile: {
        rt: db.profile.rt,
        rw: db.profile.rw,
        jenisWilayah: db.profile.jenisWilayah,
        kelurahan: db.profile.kelurahan,
        kecamatan: db.profile.kecamatan,
        kota: db.profile.kota,
        provinsi: db.profile.provinsi,
        kodePos: db.profile.kodePos,
        ketuaRt: db.profile.ketuaRt,
        fotoKetuaDataUrl: db.profile.fotoKetuaDataUrl,
        fotoBannerDataUrl: db.profile.fotoBannerDataUrl,
      },
      adminConfigured: isAdminConfigured(),
      arisanConfigured: isArisanAdminConfigured(),
    });
  });

  // Auth status & session check
  app.get('/api/auth/status', (req, res) => {
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    res.json({
      authenticated: Boolean(session),
      role: session ? session.role : 'warga',
      resident:
        session?.role === 'warga' && session.residentId
          ? {
              id: session.residentId,
              nama: session.residentName ?? '',
              blokRumah: session.blokRumah ?? '',
            }
          : null,
      adminConfigured: isAdminConfigured(),
      arisanConfigured: isArisanAdminConfigured(),
      usingEnvPasscode: getEnvPasscode().length > 0,
      usingArisanEnvPasscode: getArisanEnvPasscode().length > 0,
    });
  });

  // One-time setup kata sandi Pengurus RT atau Pengurus Arisan pertama kali
  app.post('/api/auth/setup', (req, res) => {
    const { password, targetRole } = (req.body ?? {}) as {
      password?: unknown;
      targetRole?: unknown;
    };
    const roleToSetup: 'pengurus' | 'pengurus_arisan' =
      targetRole === 'pengurus_arisan' ? 'pengurus_arisan' : 'pengurus';

    if (roleToSetup === 'pengurus_arisan') {
      if (isArisanAdminConfigured()) {
        res.status(403).json({
          error: 'Kata sandi Pengurus Arisan sudah dikonfigurasi. Gunakan menu login.',
        });
        return;
      }
      if (typeof password !== 'string' || password.trim().length < 8) {
        res.status(400).json({
          error: 'Kata sandi Pengurus Arisan minimal 8 karakter.',
        });
        return;
      }
      const existing = loadAuthStore();
      saveAuthStore({
        ...existing,
        arisanPasscodeHash: hashPassword(password.trim()),
        updatedAt: new Date().toISOString(),
      });
      const token = signSessionToken('pengurus_arisan');
      res.status(201).json({ token, role: 'pengurus_arisan' });
      return;
    }

    if (isAdminConfigured()) {
      res.status(403).json({
        error: 'Kata sandi Pengurus RT sudah dikonfigurasi. Gunakan menu login Pengurus.',
      });
      return;
    }
    if (typeof password !== 'string' || password.trim().length < 8) {
      res.status(400).json({
        error: 'Kata sandi Pengurus RT minimal 8 karakter.',
      });
      return;
    }
    const existing = loadAuthStore();
    saveAuthStore({
      ...existing,
      adminPasscodeHash: hashPassword(password.trim()),
      updatedAt: new Date().toISOString(),
    });
    const token = signSessionToken('pengurus');
    res.status(201).json({ token, role: 'pengurus' });
  });

  // Login Warga (menggunakan NIK) atau Admin/Pengurus (menggunakan kata sandi)
  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(ip);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(
          limit.retryAfterSec / 60
        )} menit.`,
      });
      return;
    }

    const { password, nik, targetRole } = (req.body ?? {}) as {
      password?: unknown;
      nik?: unknown;
      targetRole?: unknown;
    };

    if (targetRole === 'warga') {
      if (typeof nik !== 'string') {
        res.status(400).json({ error: 'NIK wajib diisi.' });
        return;
      }
      const cleanNik = nik.replace(/\D/g, '');
      if (!/^\d{16}$/.test(cleanNik)) {
        res.status(400).json({ error: 'NIK harus terdiri dari 16 digit angka.' });
        return;
      }
      const db = ensureDb();
      let matchedResident: Resident | null = null;
      for (const r of db.residents) {
        const candidate = (r.nik ?? '').replace(/\D/g, '');
        if (candidate.length === 16 && verifyPlainSecret(cleanNik, candidate)) {
          matchedResident = r;
        }
      }
      if (!matchedResident) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'NIK tidak terdaftar sebagai warga RT ini.' });
        return;
      }
      clearAttempts(ip);
      const household = db.households.find((h) => h.id === matchedResident.householdId);
      const residentInfo = {
        id: matchedResident.id,
        nama: matchedResident.nama,
        blokRumah: household?.blokRumah ?? '-',
      };
      const token = signSessionToken('warga', residentInfo);
      res.json({ token, role: 'warga', resident: residentInfo });
      return;
    }

    const roleToLogin: 'pengurus' | 'pengurus_arisan' =
      targetRole === 'pengurus_arisan' ? 'pengurus_arisan' : 'pengurus';

    if (roleToLogin === 'pengurus_arisan') {
      if (!isArisanAdminConfigured()) {
        res.status(400).json({
          error: 'Kata sandi Pengurus Arisan belum dibuat. Silakan atur kata sandi pertama kali.',
        });
        return;
      }
      if (typeof password !== 'string' || password.length === 0) {
        res.status(400).json({ error: 'Kata sandi wajib diisi.' });
        return;
      }
      if (!verifyArisanPassword(password.trim())) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Kata sandi Pengurus Arisan salah.' });
        return;
      }
      clearAttempts(ip);
      const token = signSessionToken('pengurus_arisan');
      res.json({ token, role: 'pengurus_arisan' });
      return;
    }

    if (!isAdminConfigured()) {
      res.status(400).json({
        error: 'Kata sandi Pengurus RT belum dibuat. Silakan atur kata sandi pertama kali.',
      });
      return;
    }
    if (typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Kata sandi wajib diisi.' });
      return;
    }
    if (!verifyAdminPassword(password.trim())) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Kata sandi Pengurus RT salah.' });
      return;
    }

    clearAttempts(ip);
    const token = signSessionToken('pengurus');
    res.json({ token, role: 'pengurus' });
  });

  // Ganti kata sandi Pengurus RT (hanya jika login Pengurus RT dan tidak dikunci ENV)
  app.post('/api/auth/change-password', requirePengurus, (req, res) => {
    if (getEnvPasscode().length > 0) {
      res.status(400).json({
        error: 'Kata sandi dikelola oleh variabel server (RT_ADMIN_PASSCODE).',
      });
      return;
    }
    const { currentPassword, newPassword } = (req.body ?? {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.trim().length < 8
    ) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }
    if (!verifyAdminPassword(currentPassword.trim())) {
      res.status(401).json({ error: 'Kata sandi saat ini tidak cocok.' });
      return;
    }
    const existing = loadAuthStore();
    saveAuthStore({
      ...existing,
      adminPasscodeHash: hashPassword(newPassword.trim()),
      updatedAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  });

  // Atur / reset kata sandi Pengurus Arisan (oleh Pengurus RT)
  app.post('/api/auth/set-arisan-password', requirePengurus, (req, res) => {
    if (getArisanEnvPasscode().length > 0) {
      res.status(400).json({
        error: 'Kata sandi Pengurus Arisan dikelola oleh variabel server (ARISAN_ADMIN_PASSCODE).',
      });
      return;
    }
    const { newPassword } = (req.body ?? {}) as { newPassword?: unknown };
    if (typeof newPassword !== 'string' || newPassword.trim().length < 8) {
      res.status(400).json({ error: 'Kata sandi Pengurus Arisan minimal 8 karakter.' });
      return;
    }
    const existing = loadAuthStore();
    saveAuthStore({
      ...existing,
      arisanPasscodeHash: hashPassword(newPassword.trim()),
      updatedAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  });

  // Load RT database (wajib login sebagai Warga via NIK atau Admin via Kata Sandi; hanya Pengurus RT yang mendapat NIK/NKK/Surat)
  app.get('/api/data', (req, res) => {
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({
        error: 'Silakan masuk terlebih dahulu menggunakan NIK Warga atau kata sandi Admin.',
      });
      return;
    }
    const db = ensureDb();
    if (session.role === 'pengurus') {
      res.json({ role: 'pengurus', data: db });
    } else if (session.role === 'pengurus_arisan') {
      res.json({ role: 'pengurus_arisan', data: sanitizeDatabaseForWarga(db) });
    } else {
      res.json({
        role: 'warga',
        resident: session.residentId
          ? {
              id: session.residentId,
              nama: session.residentName ?? '',
              blokRumah: session.blokRumah ?? '',
            }
          : null,
        data: sanitizeDatabaseForWarga(db, session.residentId),
      });
    }
  });

  // =========================================================================
  // SEMUA ROUTE PERUBAHAN DATA DI BAWAH WAJIB TERAUTENTIKASI SEBAGAI PENGURUS
  // =========================================================================

  app.put('/api/profile', requirePengurus, (req, res) => {
    const db = ensureDb();
    const updated = sanitizeProfileFields((req.body ?? {}) as Partial<RTProfile>);
    db.profile = { ...db.profile, ...updated };
    saveDb(db);
    res.json(db.profile);
  });

  app.post('/api/households', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(req.body as Partial<Household> & Omit<Household, 'id'>);
    if (!payload.kepalaKeluarga || typeof payload.kepalaKeluarga !== 'string') {
      res.status(400).json({ error: 'Nama kepala keluarga wajib diisi.' });
      return;
    }
    const id = payload.id || makeId('kk');
    const existing = db.households.find((h) => h.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: Household = { ...payload, id };
    db.households.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/households/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.households.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Kartu Keluarga tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<Household>);
    db.households[idx] = { ...db.households[idx], ...updated };
    saveDb(db);
    res.json(db.households[idx]);
  });

  app.delete('/api/households/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.households = db.households.filter((h) => h.id !== req.params.id);
    db.residents = db.residents.filter((r) => r.householdId !== req.params.id);
    db.dues = db.dues.filter((d) => d.householdId !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/residents', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(req.body as Partial<Resident> & Omit<Resident, 'id'>);
    if (!payload.nama || typeof payload.nama !== 'string') {
      res.status(400).json({ error: 'Nama warga wajib diisi.' });
      return;
    }
    const id = payload.id || makeId('w');
    const existing = db.residents.find((r) => r.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: Resident = { ...payload, id };
    db.residents.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/residents/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.residents.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data warga tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<Resident>);
    db.residents[idx] = { ...db.residents[idx], ...updated };
    saveDb(db);
    res.json(db.residents[idx]);
  });

  app.delete('/api/residents/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.residents = db.residents.filter((r) => r.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/dues/toggle', requirePengurus, (req, res) => {
    const db = ensureDb();
    const { householdId, tahun, bulan, metode, nominal, dueId, kasId } = (req.body ?? {}) as {
      householdId: string;
      tahun: number;
      bulan: number;
      metode?: 'Tunai' | 'Transfer' | 'QRIS';
      nominal?: number;
      dueId?: string;
      kasId?: string;
    };
    if (!householdId || typeof tahun !== 'number' || typeof bulan !== 'number') {
      res.status(400).json({ error: 'Data iuran tidak valid.' });
      return;
    }
    const existingIdx = db.dues.findIndex(
      (d) => d.householdId === householdId && d.tahun === tahun && d.bulan === bulan
    );
    const household = db.households.find((h) => h.id === householdId);
    const monthNames = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ];

    if (existingIdx !== -1) {
      const removed = db.dues[existingIdx];
      db.dues.splice(existingIdx, 1);
      db.cashflow = db.cashflow.filter((c) => c.duePaymentId !== removed.id);
      saveDb(db);
      res.json({ action: 'removed', dues: db.dues, cashflow: db.cashflow });
      return;
    }

    const amount =
      typeof nominal === 'number' && nominal >= 0 ? nominal : db.profile.nominalIuranWajib;
    const today = new Date().toISOString().slice(0, 10);
    const resolvedDueId = dueId || makeId('due');
    const seq = String(db.dues.length + 1).padStart(3, '0');
    const newDue = {
      id: resolvedDueId,
      householdId,
      tahun,
      bulan,
      nominal: amount,
      tanggalBayar: today,
      noKwitansi: `KW/RT${db.profile.rt}/${tahun}/${String(bulan).padStart(2, '0')}-${seq}`,
      metode: metode ?? ('Tunai' as const),
    };
    db.dues.push(newDue);

    const newKas: CashTransaction = {
      id: kasId || makeId('kas'),
      tanggal: today,
      jenis: 'Pemasukan',
      kategori: 'Iuran Warga',
      uraian: `Iuran ${monthNames[bulan - 1] ?? bulan} ${tahun} — ${household?.kepalaKeluarga ?? 'Warga'} (${household?.blokRumah ?? '-'})`,
      nominal: amount,
      penanggungJawab: db.profile.bendahara,
      duePaymentId: resolvedDueId,
    };
    db.cashflow.unshift(newKas);
    saveDb(db);
    res.json({ action: 'added', due: newDue, dues: db.dues, cashflow: db.cashflow });
  });

  app.post('/api/cashflow', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<CashTransaction> & Omit<CashTransaction, 'id'>
    );
    if (typeof payload.nominal !== 'number' || payload.nominal <= 0) {
      res.status(400).json({ error: 'Nominal transaksi harus lebih dari 0.' });
      return;
    }
    const id = payload.id || makeId('kas');
    const existing = db.cashflow.find((c) => c.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: CashTransaction = { ...payload, id };
    db.cashflow.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.delete('/api/cashflow/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.cashflow = db.cashflow.filter((c) => c.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/letters', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<OfficialLetter> & Omit<OfficialLetter, 'id'>
    );
    const id = payload.id || makeId('srt');
    const existing = db.letters.find((l) => l.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: OfficialLetter = { ...payload, id };
    db.letters.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/letters/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.letters.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Surat tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<OfficialLetter>);
    db.letters[idx] = { ...db.letters[idx], ...updated };
    saveDb(db);
    res.json(db.letters[idx]);
  });

  app.delete('/api/letters/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.letters = db.letters.filter((l) => l.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Warga mengirim aduan ke Pengurus RT (wajib disetujui Pengurus RT sebelum tampil ke warga lain)
  app.post('/api/complaints/submit', (req, res) => {
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({
        error: 'Silakan masuk dengan NIK Warga terlebih dahulu untuk menulis aduan.',
      });
      return;
    }

    const ALLOWED_KATEGORI: CitizenComplaint['kategori'][] = [
      'Infrastruktur',
      'Keamanan',
      'Kebersihan',
      'Sosial',
      'Lainnya',
    ];
    const ALLOWED_PRIORITAS: ComplaintPriority[] = ['Rendah', 'Sedang', 'Tinggi'];

    const body = sanitizeObjectKeys((req.body ?? {}) as Record<string, unknown>);
    const judul = typeof body.judul === 'string' ? body.judul.trim() : '';
    const deskripsi = typeof body.deskripsi === 'string' ? body.deskripsi.trim() : '';
    const kategori = ALLOWED_KATEGORI.includes(body.kategori as CitizenComplaint['kategori'])
      ? (body.kategori as CitizenComplaint['kategori'])
      : 'Lainnya';
    const prioritas = ALLOWED_PRIORITAS.includes(body.prioritas as ComplaintPriority)
      ? (body.prioritas as ComplaintPriority)
      : 'Sedang';
    const ditujukanKepadaRaw =
      typeof body.ditujukanKepada === 'string' ? body.ditujukanKepada.trim() : '';
    const ditujukanKepada =
      ditujukanKepadaRaw.length > 0 ? ditujukanKepadaRaw.slice(0, 100) : 'Pengurus RT';

    if (judul.length < 3 || judul.length > 160) {
      res.status(400).json({ error: 'Judul aduan harus diisi antara 3 hingga 160 karakter.' });
      return;
    }
    if (deskripsi.length < 5 || deskripsi.length > 2000) {
      res.status(400).json({ error: 'Detail aduan harus diisi antara 5 hingga 2000 karakter.' });
      return;
    }

    const db = ensureDb();
    let pelapor = 'Warga';
    let blokRumah = '-';
    let pelaporResidentId: string | undefined = undefined;

    if (session.role === 'warga' && session.residentId) {
      const resident = db.residents.find((r) => r.id === session.residentId);
      const household = resident
        ? db.households.find((h) => h.id === resident.householdId)
        : undefined;
      pelapor = resident?.nama ?? session.residentName ?? 'Warga';
      blokRumah = household?.blokRumah ?? session.blokRumah ?? '-';
      pelaporResidentId = session.residentId;
    } else if (session.role === 'pengurus') {
      pelapor = db.profile.ketuaRt;
      blokRumah = 'Pengurus RT';
    } else if (session.role === 'pengurus_arisan') {
      pelapor = 'Pengurus Arisan';
      blokRumah = 'Pengurus Arisan';
    }

    const item: CitizenComplaint = {
      id: makeId('adu'),
      tanggalLapor: new Date().toISOString().slice(0, 10),
      pelapor,
      ...(pelaporResidentId ? { pelaporResidentId } : {}),
      blokRumah,
      kategori,
      judul,
      deskripsi,
      prioritas,
      status: 'Baru',
      approvalStatus: session.role === 'pengurus' ? 'Disetujui' : 'Menunggu Persetujuan',
      ditujukanKepada,
      tindakLanjut: '',
    };

    db.complaints.unshift(item);
    saveDb(db);
    res.status(201).json({
      complaint: {
        ...item,
        pelaporResidentId: undefined,
      },
    });
  });

  app.post('/api/complaints', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<CitizenComplaint> & Omit<CitizenComplaint, 'id'>
    );
    const id = payload.id || makeId('adu');
    const existing = db.complaints.find((c) => c.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: CitizenComplaint = {
      ...payload,
      approvalStatus: payload.approvalStatus ?? 'Disetujui',
      ditujukanKepada: payload.ditujukanKepada || `Pengurus RT ${db.profile.rt} / RW ${db.profile.rw}`,
      id,
    };
    db.complaints.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/complaints/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.complaints.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Aduan tidak ditemukan' });
      return;
    }
    const raw = sanitizeObjectKeys((req.body ?? {}) as Partial<CitizenComplaint>);
    const allowedStatuses: ComplaintStatus[] = ['Baru', 'Diproses', 'Selesai'];
    const allowedApprovals: ComplaintApprovalStatus[] = [
      'Menunggu Persetujuan',
      'Disetujui',
      'Ditolak',
    ];
    const allowedPriorities: ComplaintPriority[] = ['Rendah', 'Sedang', 'Tinggi'];
    const allowedCategories: CitizenComplaint['kategori'][] = [
      'Infrastruktur',
      'Keamanan',
      'Kebersihan',
      'Sosial',
      'Lainnya',
    ];

    const updated: Partial<CitizenComplaint> = {};
    if (raw.status && allowedStatuses.includes(raw.status)) updated.status = raw.status;
    if (raw.approvalStatus && allowedApprovals.includes(raw.approvalStatus)) {
      updated.approvalStatus = raw.approvalStatus;
    }
    if (raw.prioritas && allowedPriorities.includes(raw.prioritas)) {
      updated.prioritas = raw.prioritas;
    }
    if (raw.kategori && allowedCategories.includes(raw.kategori)) {
      updated.kategori = raw.kategori;
    }
    if (typeof raw.tindakLanjut === 'string') updated.tindakLanjut = raw.tindakLanjut.slice(0, 2000);
    if (typeof raw.judul === 'string' && raw.judul.trim()) updated.judul = raw.judul.trim().slice(0, 160);
    if (typeof raw.deskripsi === 'string' && raw.deskripsi.trim()) {
      updated.deskripsi = raw.deskripsi.trim().slice(0, 2000);
    }
    if (typeof raw.ditujukanKepada === 'string') {
      updated.ditujukanKepada = raw.ditujukanKepada.trim().slice(0, 100);
    }

    db.complaints[idx] = { ...db.complaints[idx], ...updated };
    saveDb(db);
    res.json(db.complaints[idx]);
  });

  app.delete('/api/complaints/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.complaints = db.complaints.filter((c) => c.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/events', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<CommunityEvent> & Omit<CommunityEvent, 'id'>
    );
    const id = payload.id || makeId('evt');
    const existing = db.events.find((e) => e.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: CommunityEvent = { ...payload, id };
    db.events.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/events/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.events.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Agenda tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<CommunityEvent>);
    db.events[idx] = { ...db.events[idx], ...updated };
    saveDb(db);
    res.json(db.events[idx]);
  });

  app.delete('/api/events/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.events = db.events.filter((e) => e.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.put('/api/ronda/:hari', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.ronda.findIndex((r) => r.hari === req.params.hari);
    if (idx === -1) {
      res.status(404).json({ error: 'Hari ronda tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<RondaSchedule>);
    db.ronda[idx] = { ...db.ronda[idx], ...updated };
    saveDb(db);
    res.json(db.ronda[idx]);
  });

  app.post('/api/inventory', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<InventoryItem> & Omit<InventoryItem, 'id'>
    );
    const id = payload.id || makeId('inv');
    const existing = db.inventory.find((i) => i.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: InventoryItem = { ...payload, id };
    db.inventory.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/inventory/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.inventory.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Barang inventaris tidak ditemukan' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<InventoryItem>);
    db.inventory[idx] = { ...db.inventory[idx], ...updated };
    saveDb(db);
    res.json(db.inventory[idx]);
  });

  app.delete('/api/inventory/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.inventory = db.inventory.filter((i) => i.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/loans', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<InventoryLoan> & Omit<InventoryLoan, 'id'>
    );
    const id = payload.id || makeId('pjm');
    const existing = db.loans.find((l) => l.id === id);
    if (existing) {
      res.status(200).json({ loan: existing, inventory: db.inventory });
      return;
    }
    const invIdx = db.inventory.findIndex((i) => i.id === payload.itemId);
    if (invIdx !== -1 && payload.status === 'Dipinjam') {
      db.inventory[invIdx].jumlahTersedia = Math.max(
        0,
        db.inventory[invIdx].jumlahTersedia - payload.jumlah
      );
    }
    const item: InventoryLoan = { ...payload, id };
    db.loans.unshift(item);
    saveDb(db);
    res.status(201).json({ loan: item, inventory: db.inventory });
  });

  app.put('/api/loans/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.loans.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data peminjaman tidak ditemukan' });
      return;
    }
    const prev = db.loans[idx];
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<InventoryLoan>);
    const next = { ...prev, ...updated };
    if (prev.status === 'Dipinjam' && next.status === 'Dikembalikan') {
      const invIdx = db.inventory.findIndex((i) => i.id === prev.itemId);
      if (invIdx !== -1) {
        db.inventory[invIdx].jumlahTersedia = Math.min(
          db.inventory[invIdx].jumlahTotal,
          db.inventory[invIdx].jumlahTersedia + prev.jumlah
        );
      }
    }
    db.loans[idx] = next;
    saveDb(db);
    res.json({ loan: next, inventory: db.inventory });
  });

  app.delete('/api/loans/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.loans = db.loans.filter((l) => l.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/contacts', requirePengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      req.body as Partial<EmergencyContact> & Omit<EmergencyContact, 'id'>
    );
    const id = payload.id || makeId('ktk');
    const existing = db.contacts.find((c) => c.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: EmergencyContact = { ...payload, id };
    db.contacts.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.delete('/api/contacts/:id', requirePengurus, (req, res) => {
    const db = ensureDb();
    db.contacts = db.contacts.filter((c) => c.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // =========================================================================
  // ROUTE ARISAN WARGA (PENGURUS ARISAN ATAU PENGURUS RT)
  // =========================================================================

  const resolveRoundRecipient = (db: RTDatabase, groupId: string, putaran: number): string | undefined => {
    const draw = db.arisan.draws.find((d) => d.groupId === groupId && d.putaran === putaran);
    if (draw?.memberId) return draw.memberId;
    const assigned = db.arisan.roundRecipients?.find(
      (r) => r.groupId === groupId && r.putaran === putaran
    );
    if (assigned?.memberId) return assigned.memberId;
    return db.arisan.payments.find(
      (p) => p.groupId === groupId && p.putaran === putaran && p.penerimaMemberId
    )?.penerimaMemberId;
  };

  const syncDrawTotalForRound = (db: RTDatabase, groupId: string, putaran: number): void => {
    const group = db.arisan.groups.find((g) => g.id === groupId);
    const draw = db.arisan.draws.find((d) => d.groupId === groupId && d.putaran === putaran);
    if (!group || !draw) return;
    if (group.sistemSetoran === 'Bebas') {
      const collected = db.arisan.payments
        .filter((p) => p.groupId === groupId && p.putaran === putaran)
        .reduce((sum, p) => sum + p.nominal, 0);
      draw.nominalDiterima = Math.max(0, collected - (group.kasPotongan ?? 0));
    }
  };

  app.post('/api/arisan/groups', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      (req.body ?? {}) as Partial<ArisanGroup> & Omit<ArisanGroup, 'id'>
    );
    if (!payload.nama || typeof payload.nama !== 'string') {
      res.status(400).json({ error: 'Nama kelompok arisan wajib diisi.' });
      return;
    }
    const id = payload.id || makeId('ars');
    const existing = db.arisan.groups.find((g) => g.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const item: ArisanGroup = {
      ...payload,
      sistemSetoran: payload.sistemSetoran ?? 'Bebas',
      id,
    };
    db.arisan.groups.push(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.put('/api/arisan/groups/:id', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const idx = db.arisan.groups.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Kelompok arisan tidak ditemukan.' });
      return;
    }
    const updated = sanitizeObjectKeys((req.body ?? {}) as Partial<ArisanGroup>);
    db.arisan.groups[idx] = { ...db.arisan.groups[idx], ...updated };
    saveDb(db);
    res.json(db.arisan.groups[idx]);
  });

  app.delete('/api/arisan/groups/:id', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    db.arisan.groups = db.arisan.groups.filter((g) => g.id !== req.params.id);
    db.arisan.members = db.arisan.members.filter((m) => m.groupId !== req.params.id);
    db.arisan.payments = db.arisan.payments.filter((p) => p.groupId !== req.params.id);
    db.arisan.draws = db.arisan.draws.filter((d) => d.groupId !== req.params.id);
    db.arisan.roundRecipients = (db.arisan.roundRecipients ?? []).filter(
      (r) => r.groupId !== req.params.id
    );
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/arisan/round-recipient', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const { groupId, putaran, memberId } = (req.body ?? {}) as {
      groupId?: string;
      putaran?: number;
      memberId?: string;
    };
    if (!groupId || typeof putaran !== 'number' || !memberId) {
      res.status(400).json({ error: 'Data penerima putaran arisan tidak valid.' });
      return;
    }
    const member = db.arisan.members.find((m) => m.id === memberId && m.groupId === groupId);
    if (!member) {
      res.status(404).json({ error: 'Peserta arisan tidak ditemukan.' });
      return;
    }
    db.arisan.roundRecipients ??= [];
    const idx = db.arisan.roundRecipients.findIndex(
      (r) => r.groupId === groupId && r.putaran === putaran
    );
    if (idx !== -1) {
      db.arisan.roundRecipients[idx].memberId = memberId;
    } else {
      db.arisan.roundRecipients.push({ groupId, putaran, memberId });
    }
    // Sinkronkan penerimaMemberId pada setoran yang sudah tercatat di putaran ini
    for (const p of db.arisan.payments) {
      if (p.groupId === groupId && p.putaran === putaran) {
        p.penerimaMemberId = memberId;
      }
    }
    saveDb(db);
    res.json({ ok: true, roundRecipients: db.arisan.roundRecipients });
  });

  app.post('/api/arisan/members', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const payload = sanitizeObjectKeys(
      (req.body ?? {}) as Partial<ArisanMember> & Omit<ArisanMember, 'id'>
    );
    if (!payload.groupId || !payload.nama || typeof payload.nama !== 'string') {
      res.status(400).json({ error: 'Kelompok arisan dan nama peserta wajib diisi.' });
      return;
    }
    const id = payload.id || makeId('am');
    const existing = db.arisan.members.find((m) => m.id === id);
    if (existing) {
      res.status(200).json(existing);
      return;
    }
    const groupMembers = db.arisan.members.filter((m) => m.groupId === payload.groupId);
    const nextUndian =
      typeof payload.noUndian === 'number' && payload.noUndian > 0
        ? payload.noUndian
        : groupMembers.reduce((max, m) => Math.max(max, m.noUndian), 0) + 1;
    const item: ArisanMember = {
      ...payload,
      id,
      noUndian: nextUndian,
      sudahMenang: Boolean(payload.sudahMenang),
    };
    db.arisan.members.push(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.delete('/api/arisan/members/:id', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    db.arisan.members = db.arisan.members.filter((m) => m.id !== req.params.id);
    db.arisan.payments = db.arisan.payments.filter((p) => p.memberId !== req.params.id);
    db.arisan.roundRecipients = (db.arisan.roundRecipients ?? []).filter(
      (r) => r.memberId !== req.params.id
    );
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/arisan/payments/upsert', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const {
      paymentId,
      groupId,
      memberId,
      putaran,
      nominal,
      metode,
      penerimaMemberId,
      catatan,
    } = (req.body ?? {}) as {
      paymentId?: string;
      groupId?: string;
      memberId?: string;
      putaran?: number;
      nominal?: number;
      metode?: 'Tunai' | 'Transfer' | 'QRIS';
      penerimaMemberId?: string;
      catatan?: string;
    };
    if (!groupId || !memberId || typeof putaran !== 'number' || typeof nominal !== 'number' || nominal < 0) {
      res.status(400).json({ error: 'Data nominal setoran arisan tidak valid.' });
      return;
    }

    const resolvedRecipient =
      penerimaMemberId || resolveRoundRecipient(db, groupId, putaran);
    const today = new Date().toISOString().slice(0, 10);
    const existing = db.arisan.payments.find(
      (p) => p.groupId === groupId && p.memberId === memberId && p.putaran === putaran
    );

    if (existing) {
      existing.nominal = nominal;
      existing.metode = metode ?? existing.metode;
      existing.tanggalBayar = today;
      if (resolvedRecipient) existing.penerimaMemberId = resolvedRecipient;
      if (typeof catatan === 'string') existing.catatan = catatan;
      syncDrawTotalForRound(db, groupId, putaran);
      saveDb(db);
      res.json({ action: 'updated', payment: existing, arisan: db.arisan });
      return;
    }

    const newPayment: ArisanPayment = {
      id: paymentId || makeId('ap'),
      groupId,
      memberId,
      putaran,
      nominal,
      tanggalBayar: today,
      metode: metode ?? 'Tunai',
      ...(resolvedRecipient ? { penerimaMemberId: resolvedRecipient } : {}),
      ...(typeof catatan === 'string' && catatan.trim() ? { catatan: catatan.trim() } : {}),
    };
    db.arisan.payments.push(newPayment);
    syncDrawTotalForRound(db, groupId, putaran);
    saveDb(db);
    res.json({ action: 'added', payment: newPayment, arisan: db.arisan });
  });

  app.post('/api/arisan/payments/toggle', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const { groupId, memberId, putaran, metode, nominal, paymentId, penerimaMemberId, catatan } =
      (req.body ?? {}) as {
        groupId?: string;
        memberId?: string;
        putaran?: number;
        metode?: 'Tunai' | 'Transfer' | 'QRIS';
        nominal?: number;
        paymentId?: string;
        penerimaMemberId?: string;
        catatan?: string;
      };
    if (!groupId || !memberId || typeof putaran !== 'number') {
      res.status(400).json({ error: 'Data setoran arisan tidak valid.' });
      return;
    }
    const idx = db.arisan.payments.findIndex(
      (p) => p.groupId === groupId && p.memberId === memberId && p.putaran === putaran
    );
    if (idx !== -1) {
      db.arisan.payments.splice(idx, 1);
      syncDrawTotalForRound(db, groupId, putaran);
      saveDb(db);
      res.json({ action: 'removed', payments: db.arisan.payments, arisan: db.arisan });
      return;
    }
    const group = db.arisan.groups.find((g) => g.id === groupId);
    const amount = typeof nominal === 'number' && nominal >= 0 ? nominal : group?.nominalIuran ?? 0;
    const resolvedRecipient = penerimaMemberId || resolveRoundRecipient(db, groupId, putaran);
    const newPayment: ArisanPayment = {
      id: paymentId || makeId('ap'),
      groupId,
      memberId,
      putaran,
      nominal: amount,
      tanggalBayar: new Date().toISOString().slice(0, 10),
      metode: metode ?? ('Tunai' as const),
      ...(resolvedRecipient ? { penerimaMemberId: resolvedRecipient } : {}),
      ...(typeof catatan === 'string' && catatan.trim() ? { catatan: catatan.trim() } : {}),
    };
    db.arisan.payments.push(newPayment);
    syncDrawTotalForRound(db, groupId, putaran);
    saveDb(db);
    res.json({ action: 'added', payment: newPayment, payments: db.arisan.payments, arisan: db.arisan });
  });

  app.delete('/api/arisan/payments/:id', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const target = db.arisan.payments.find((p) => p.id === req.params.id);
    db.arisan.payments = db.arisan.payments.filter((p) => p.id !== req.params.id);
    if (target) {
      syncDrawTotalForRound(db, target.groupId, target.putaran);
    }
    saveDb(db);
    res.json({ ok: true, arisan: db.arisan });
  });

  app.post('/api/arisan/draws', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const { id, groupId, memberId, putaran, nominalDiterima, tanggalUndi, catatan, advanceRound } =
      (req.body ?? {}) as {
        id?: string;
        groupId?: string;
        memberId?: string;
        putaran?: number;
        nominalDiterima?: number;
        tanggalUndi?: string;
        catatan?: string;
        advanceRound?: boolean;
      };
    if (!groupId || !memberId || typeof putaran !== 'number') {
      res.status(400).json({ error: 'Data undian arisan tidak valid.' });
      return;
    }
    const drawId = id || makeId('ad');
    const existingDraw = db.arisan.draws.find((d) => d.id === drawId);
    if (existingDraw) {
      res.status(200).json({ draw: existingDraw, arisan: db.arisan });
      return;
    }
    const group = db.arisan.groups.find((g) => g.id === groupId);
    const member = db.arisan.members.find((m) => m.id === memberId && m.groupId === groupId);
    if (!group || !member) {
      res.status(404).json({ error: 'Kelompok atau peserta arisan tidak ditemukan.' });
      return;
    }
    const drawDate = tanggalUndi || new Date().toISOString().slice(0, 10);
    const collectedInRound = db.arisan.payments
      .filter((p) => p.groupId === groupId && p.putaran === putaran)
      .reduce((sum, p) => sum + p.nominal, 0);
    const memberCount = db.arisan.members.filter((m) => m.groupId === groupId).length;
    const defaultTotal =
      group.sistemSetoran === 'Bebas'
        ? Math.max(0, collectedInRound - (group.kasPotongan ?? 0))
        : Math.max(0, memberCount * group.nominalIuran - (group.kasPotongan ?? 0));
    const draw: ArisanDraw = {
      id: drawId,
      groupId,
      putaran,
      memberId,
      namaPemenang: member.nama,
      blokRumah: member.blokRumah,
      nominalDiterima:
        group.sistemSetoran === 'Bebas' && collectedInRound > 0
          ? defaultTotal
          : typeof nominalDiterima === 'number'
            ? nominalDiterima
            : defaultTotal,
      tanggalUndi: drawDate,
      catatan: typeof catatan === 'string' ? catatan : '',
    };
    db.arisan.draws.unshift(draw);
    db.arisan.roundRecipients ??= [];
    const rrIdx = db.arisan.roundRecipients.findIndex(
      (r) => r.groupId === groupId && r.putaran === putaran
    );
    if (rrIdx !== -1) {
      db.arisan.roundRecipients[rrIdx].memberId = memberId;
    } else {
      db.arisan.roundRecipients.push({ groupId, putaran, memberId });
    }
    for (const p of db.arisan.payments) {
      if (p.groupId === groupId && p.putaran === putaran) {
        p.penerimaMemberId = memberId;
      }
    }
    member.sudahMenang = true;
    member.menangPutaran = putaran;
    member.tanggalMenang = drawDate;
    if (advanceRound && group.putaranSaatIni === putaran) {
      group.putaranSaatIni = putaran + 1;
    }
    saveDb(db);
    res.status(201).json({ draw, arisan: db.arisan });
  });

  app.delete('/api/arisan/draws/:id', requireArisanPengurus, (req, res) => {
    const db = ensureDb();
    const target = db.arisan.draws.find((d) => d.id === req.params.id);
    db.arisan.draws = db.arisan.draws.filter((d) => d.id !== req.params.id);
    if (target) {
      const m = db.arisan.members.find((mem) => mem.id === target.memberId);
      if (m && m.menangPutaran === target.putaran) {
        m.sudahMenang = false;
        m.menangPutaran = undefined;
        m.tanggalMenang = undefined;
      }
    }
    saveDb(db);
    res.json({ ok: true, arisan: db.arisan });
  });

  app.post('/api/restore', requirePengurus, (req, res) => {
    const candidate = sanitizeObjectKeys(
      (req.body ?? {}) as Record<string, unknown>
    ) as unknown as RTDatabase;
    if (
      !candidate ||
      !candidate.profile ||
      !Array.isArray(candidate.households) ||
      !Array.isArray(candidate.residents)
    ) {
      res.status(400).json({ error: 'Format file cadangan JSON tidak valid.' });
      return;
    }
    candidate.profile = sanitizeProfileFields(candidate.profile) as RTProfile;
    if (!candidate.arisan) {
      candidate.arisan = createSeedDatabase().arisan;
    }
    saveDb(candidate);
    res.json(candidate);
  });

  app.post('/api/reset-seed', requirePengurus, (_req, res) => {
    const seed = createSeedDatabase();
    saveDb(seed);
    res.json(seed);
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const code = result.code.replace(
            'const createWebSocketModuleRunnerTransport =',
            'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} }); const __disabledCreateWebSocketModuleRunnerTransport ='
          );
          res.status(200).type('application/javascript').send(code);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BalaiRT server berjalan di http://localhost:${PORT}`);
  });
}

startServer();
