// src/lib/sph/holidays.ts
// Libur nasional dan cuti bersama untuk perhitungan SLA jam kerja (WIB).
// Sumber: SKB 3 Menteri (Menag, Menaker, MenPANRB).
//   2026: Nomor 1497/2025, 2/2025, 5/2025 (ditetapkan 19 Sep 2025)
//   2027: SKB ditandatangani 15 Sep 2026 (dirilis setneg.go.id)
// Diperiksa terhadap pemberitaan resmi pada 5 Des 2026.
//
// PERHATIAN:
// - Tanggal Idulfitri dan Iduladha 2027 ditetapkan lewat Keputusan Menteri Agama dan bisa bergeser.
//   Cek ulang sebelum Februari 2027 (sebelum Lebaran).
// - Setiap kuartal 4, tambahkan tahun berikutnya dari SKB baru (terbit sekitar September),
//   lalu perbarui HOLIDAY_COVERAGE.to. Di luar rentang itu SLA dihitung tanpa libur dan
//   tercetak peringatan di log.
//  kedepannya data tanggal merah harus mempunyai kolom input di frontend

export type OffDayKind = "LIBUR_NASIONAL";
export type OffDay = { date: string; name: string; kind: OffDayKind };

const N = "LIBUR_NASIONAL" as const;

export const OFF_DAYS: readonly OffDay[] = [
  // 2026
  { date: "2026-12-25", name: "Kelahiran Yesus Kristus (Natal)", kind: N },
  // 2027: libur nasional (18)
  { date: "2027-01-01", name: "Tahun Baru 2027 Masehi", kind: N },
  { date: "2027-01-05", name: "Isra Mikraj Nabi Muhammad SAW", kind: N },
  { date: "2027-02-06", name: "Tahun Baru Imlek 2578 Kongzili", kind: N },
  { date: "2027-03-08", name: "Hari Suci Nyepi (Tahun Baru Saka 1949)", kind: N },
  { date: "2027-03-10", name: "Hari Raya Idulfitri 1448 H", kind: N },
  { date: "2027-03-11", name: "Hari Raya Idulfitri 1448 H", kind: N },
  { date: "2027-03-26", name: "Wafat Yesus Kristus", kind: N },
  { date: "2027-03-28", name: "Hari Kebangkitan Yesus Kristus (Paskah)", kind: N },
  { date: "2027-05-01", name: "Hari Buruh Internasional", kind: N },
  { date: "2027-05-06", name: "Kenaikan Yesus Kristus", kind: N },
  { date: "2027-05-17", name: "Hari Raya Iduladha 1448 H", kind: N },
  { date: "2027-05-20", name: "Hari Raya Waisak 2571 BE", kind: N },
  { date: "2027-06-01", name: "Hari Lahir Pancasila", kind: N },
  { date: "2027-06-06", name: "1 Muharam Tahun Baru Islam 1449 H", kind: N },
  { date: "2027-08-15", name: "Maulid Nabi Muhammad SAW", kind: N },
  { date: "2027-08-17", name: "Proklamasi Kemerdekaan RI", kind: N },
  { date: "2027-12-25", name: "Kelahiran Yesus Kristus (Natal)", kind: N },
  { date: "2027-12-26", name: "Isra Mikraj Nabi Muhammad SAW", kind: N },
];

export const COMPANY_FOLLOWS_CUTI_BERSAMA = true;

// Rentang tanggal yang datanya sudah lengkap.
export const HOLIDAY_COVERAGE = { from: "2026-12-01", to: "2027-12-31" } as const;

const BY_DATE = new Map(OFF_DAYS.map((d) => [d.date, d]));

// dateKey berformat "YYYY-MM-DD" (tanggal kalender WIB)
export function isCovered(dateKey: string): boolean {
  return dateKey >= HOLIDAY_COVERAGE.from && dateKey <= HOLIDAY_COVERAGE.to;
}

export function isOffDay(dateKey: string, followCutiBersama: boolean = COMPANY_FOLLOWS_CUTI_BERSAMA): boolean {
  const d = BY_DATE.get(dateKey);
  if (!d) return false;
  return d.kind === "LIBUR_NASIONAL" || followCutiBersama;
}

const warned = new Set<string>();
export function warnIfUncovered(dateKey: string): void {
  if (isCovered(dateKey)) return;
  const year = dateKey.slice(0, 4);
  if (warned.has(year)) return;
  warned.add(year);
  console.warn(`[sph] Data libur belum mencakup ${year}: SLA dihitung tanpa libur nasional. Perbarui src/lib/sph/holidays.ts dari SKB 3 Menteri.`);
}