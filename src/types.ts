export type UserRole = 'warga' | 'pengurus' | 'pengurus_arisan';
export type ResidenceStatus = 'Tetap' | 'Kontrak' | 'Kost';
export type EconomicTier = 'Umum' | 'Penerima Bansos' | 'Lansia Rentan';
export type Gender = 'Laki-laki' | 'Perempuan';
export type FamilyRole = 'Kepala Keluarga' | 'Istri' | 'Anak' | 'Orang Tua' | 'Lainnya';

export interface RTProfile {
  rt: string;
  rw: string;
  jenisWilayah?: 'Desa' | 'Kelurahan';
  kelurahan: string;
  kecamatan: string;
  kota: string;
  provinsi: string;
  kodePos: string;
  alamatSekretariat: string;
  ketuaRt: string;
  sekretaris: string;
  sekretaris2?: string;
  bendahara: string;
  bendahara2?: string;
  teleponRt: string;
  emailRt: string;
  nominalIuranWajib: number;
  periodeAktif: string;
  fotoKetuaDataUrl?: string;
  fotoBannerDataUrl?: string;
}

export interface PublicRTProfile {
  rt: string;
  rw: string;
  jenisWilayah?: 'Desa' | 'Kelurahan';
  kelurahan: string;
  kecamatan: string;
  kota: string;
  provinsi: string;
  kodePos: string;
  ketuaRt: string;
  fotoKetuaDataUrl?: string;
  fotoBannerDataUrl?: string;
}

export interface LoggedInResident {
  id: string;
  nama: string;
  blokRumah: string;
}

export interface Household {
  id: string;
  noKk: string;
  kepalaKeluarga: string;
  blokRumah: string;
  alamatLengkap: string;
  statusHunian: ResidenceStatus;
  kategoriEkonomi: EconomicTier;
  noWa: string;
  tanggalMasuk: string;
  catatan: string;
}

export interface Resident {
  id: string;
  householdId: string;
  nik: string;
  nama: string;
  jenisKelamin: Gender;
  tempatLahir: string;
  tanggalLahir: string;
  hubunganKeluarga: FamilyRole;
  agama: string;
  pendidikan: string;
  pekerjaan: string;
  statusPerkawinan: 'Belum Kawin' | 'Kawin' | 'Cerai Hidup' | 'Cerai Mati';
  ktpSesuaiDomisili: boolean;
  noHp: string;
}

export interface DuePayment {
  id: string;
  householdId: string;
  tahun: number;
  bulan: number; // 1-12
  nominal: number;
  tanggalBayar: string;
  noKwitansi: string;
  metode: 'Tunai' | 'Transfer' | 'QRIS';
}

export interface CashTransaction {
  id: string;
  tanggal: string;
  jenis: 'Pemasukan' | 'Pengeluaran';
  kategori: string;
  uraian: string;
  nominal: number;
  penanggungJawab: string;
  duePaymentId?: string;
}

export type LetterType =
  | 'Pengantar KTP / KK'
  | 'Keterangan Domisili'
  | 'Keterangan Tidak Mampu (SKTM)'
  | 'Pengantar Pindah Domisili'
  | 'Keterangan Usaha Mikro'
  | 'Izin Keramaian / Acara'
  | 'Keterangan Kelahiran / Kematian';

export type LetterStatus = 'Menunggu' | 'Disetujui' | 'Selesai';

export interface OfficialLetter {
  id: string;
  nomorSurat: string;
  tanggalSurat: string;
  jenisSurat: LetterType;
  residentId: string;
  namaPemohon: string;
  nikPemohon: string;
  tempatTanggalLahir: string;
  jenisKelamin: Gender;
  agama: string;
  pekerjaan: string;
  alamatPemohon: string;
  keperluan: string;
  status: LetterStatus;
  catatanPakRt: string;
}

export type ComplaintStatus = 'Baru' | 'Diproses' | 'Selesai';
export type ComplaintPriority = 'Rendah' | 'Sedang' | 'Tinggi';
export type ComplaintApprovalStatus = 'Menunggu Persetujuan' | 'Disetujui' | 'Ditolak';

export interface CitizenComplaint {
  id: string;
  tanggalLapor: string;
  pelapor: string;
  pelaporResidentId?: string;
  blokRumah: string;
  kategori: 'Infrastruktur' | 'Keamanan' | 'Kebersihan' | 'Sosial' | 'Lainnya';
  judul: string;
  deskripsi: string;
  prioritas: ComplaintPriority;
  status: ComplaintStatus;
  approvalStatus?: ComplaintApprovalStatus;
  ditujukanKepada?: string;
  tindakLanjut: string;
}

export interface CommunityEvent {
  id: string;
  tanggal: string;
  waktu: string;
  judul: string;
  jenis: 'Kerja Bakti' | 'Rapat Warga' | 'Posyandu' | 'Pengumuman' | 'Kegiatan Sosial';
  lokasi: string;
  penanggungJawab: string;
  isiPengumuman: string;
  status: 'Terjadwal' | 'Selesai';
}

export interface RondaSchedule {
  hari: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu';
  koordinator: string;
  anggota: string[];
  jamMulai: string;
  jamSelesai: string;
  catatanPos: string;
}

export interface InventoryItem {
  id: string;
  kodeBarang: string;
  namaBarang: string;
  kategori: 'Tenda & Kursi' | 'Audio & Elektronik' | 'Kebersihan' | 'Keamanan' | 'Lainnya';
  jumlahTotal: number;
  jumlahTersedia: number;
  kondisi: 'Baik' | 'Perlu Perbaikan' | 'Rusak';
  lokasiSimpan: string;
}

export interface InventoryLoan {
  id: string;
  itemId: string;
  namaBarang: string;
  peminjam: string;
  blokRumah: string;
  jumlah: number;
  tanggalPinjam: string;
  tanggalKembaliRencana: string;
  keperluan: string;
  status: 'Dipinjam' | 'Dikembalikan';
}

export interface EmergencyContact {
  id: string;
  namaLayanan: string;
  kategori: 'Keamanan' | 'Kesehatan' | 'Kebakaran & Bencana' | 'Pemerintahan' | 'Utilitas';
  namaPetugas: string;
  nomorTelepon: string;
  keterangan: string;
}

export type ArisanSistemSetoran = 'Bebas' | 'Tetap';

export interface ArisanGroup {
  id: string;
  nama: string;
  jadwal: string;
  lokasi: string;
  sistemSetoran?: ArisanSistemSetoran;
  nominalIuran: number;
  kasPotongan: number;
  putaranSaatIni: number;
  tanggalKocokanBerikutnya: string;
  koordinator: string;
  status: 'Aktif' | 'Selesai';
}

export interface ArisanMember {
  id: string;
  groupId: string;
  nama: string;
  blokRumah: string;
  noUndian: number;
  sudahMenang: boolean;
  menangPutaran?: number;
  tanggalMenang?: string;
}

export interface ArisanPayment {
  id: string;
  groupId: string;
  memberId: string;
  putaran: number;
  nominal: number;
  tanggalBayar: string;
  metode: 'Tunai' | 'Transfer' | 'QRIS';
  penerimaMemberId?: string;
  catatan?: string;
}

export interface ArisanDraw {
  id: string;
  groupId: string;
  putaran: number;
  memberId: string;
  namaPemenang: string;
  blokRumah: string;
  nominalDiterima: number;
  tanggalUndi: string;
  catatan: string;
}

export interface ArisanRoundRecipient {
  groupId: string;
  putaran: number;
  memberId: string;
}

export interface ArisanDatabase {
  groups: ArisanGroup[];
  members: ArisanMember[];
  payments: ArisanPayment[];
  draws: ArisanDraw[];
  roundRecipients?: ArisanRoundRecipient[];
}

export interface RTDatabase {
  profile: RTProfile;
  households: Household[];
  residents: Resident[];
  dues: DuePayment[];
  cashflow: CashTransaction[];
  letters: OfficialLetter[];
  complaints: CitizenComplaint[];
  events: CommunityEvent[];
  ronda: RondaSchedule[];
  inventory: InventoryItem[];
  loans: InventoryLoan[];
  contacts: EmergencyContact[];
  arisan: ArisanDatabase;
}
