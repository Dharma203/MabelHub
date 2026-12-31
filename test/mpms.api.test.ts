/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET, POST } from "@/app/api/mpms/route";
import { GET as GET_ONE, PATCH } from "@/app/api/mpms/[id]/route";
import { GET as GET_APPROVALS, POST as DECIDE } from "@/app/api/mpms/approvals/route";

let fake: FakeDb;
let role = "ADMIN_PROCUREMENT";

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, allowed: string[]) =>
    allowed.includes(role)
      ? { ok: true, session: { userId: "u1", role, fullName: "Ani" } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

const ID = "a".repeat(24);
const APPROVED = { by: "Leader", byId: "l1", at: new Date("2026-12-02") };
const PR_INPUT = { alasan: "Pesanan klien", tanggalKebutuhan: "2027-01-15", lokasiKirim: "Gudang Dinas" };
const SPH = "00001/SPH/MBL/XII/2026";

const item = {
  itemId: "i1",
  nama: "Meja",
  spesifikasi: "Kayu jati",
  qty: 2,
  satuan: "unit",
  offers: [{ supplierId: "s1", supplierName: "CV Kayu", hargaBeli: 900, catatan: "" }],
  awardedSupplierId: null,
  hargaJual: 1500,
};

const procurement = (extra: Record<string, unknown> = {}) => ({
  _id: ID,
  code: "PGD-202612-0001",
  judul: "Meja kantor",
  instansi: "Dinas",
  sphNumber: SPH,
  status: "NEGOSIASI",
  biayaLain: 0,
  items: [item],
  requests: [],
  history: [],
  version: 1,
  createdAt: new Date("2026-12-01"),
  updatedAt: new Date("2026-12-01"),
  updated_by: "Ani",
  ...extra,
});

const seed = (extra: Record<string, unknown> = {}) =>
  createFakeDb({
    procurements: [procurement(extra)],
    eproc_quotations: [
      { requestId: "REQ-1", perusahaan: "mabel", number: SPH, issuedAt: new Date("2026-12-02"), persetujuanLeader: APPROVED },
      { requestId: "REQ-2", perusahaan: "mabel", number: "00002/SPH/MBL/XII/2026", issuedAt: new Date("2026-12-03"), persetujuanLeader: APPROVED },
    ],
    eproc_requests: [
      { requestId: "REQ-1", klpd: "Dinas", items: [] },
      {
        requestId: "REQ-2",
        klpd: "Pemkot",
        assignedTo: { userId: "s9", fullName: "Budi Santoso" },
        items: [
          { merek: "Kursi", qty: 3, hargaPenawaran: 200, statusBarangAdmin: "Done", perusahaanAdminItem: "Mabel Solusi Mandiri" },
        ],
      },
    ],
  });

beforeEach(() => {
  role = "ADMIN_PROCUREMENT";
  fake = seed();
});

const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: ID }),
  });
const create = (body: Record<string, unknown>) =>
  POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }));
const list = async () => (await GET(new Request("http://localhost/api/mpms"))).json();
const stored = () => fake.data.procurements[0];

describe("hak akses /api/mpms", () => {
  it.each(["ADMIN_SPECIALIST", "PURCHASING", "ADMIN_SALES", "SALES", "LEADER_SPECIALIST", "LEADER_PROJECT", "ADMIN"])(
    "menolak %s membaca dan menulis field komersial",
    async (other) => {
      role = other;
      expect((await GET(new Request("http://localhost/api/mpms"))).status).toBe(403);
      expect((await GET_ONE(new Request("http://localhost"), { params: Promise.resolve({ id: ID }) })).status).toBe(403);
      expect((await create({ sphNumbers: ["00002/SPH/MBL/XII/2026"] })).status).toBe(403);
      for (const action of ["setDealPrice", "setBiayaLain", "saveKontrak", "setHargaKontrak", "createPr"]) {
        expect((await patch({ action, itemId: "i1", dealPrice: 1 })).status).toBe(403);
      }
      expect(stored()).toEqual(procurement());
    },
  );

  it("mengizinkan Superadmin", async () => {
    role = "SUPERADMIN";
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1400 })).status).toBe(200);
  });
});

describe("field referensi Admin Spesialis", () => {
  it.each(["addItem", "editItem", "setOffer", "setHargaJual"])("Procurement tidak bisa %s", async (action) => {
    const res = await patch({ action, itemId: "i1", nama: "X", spesifikasi: "X", qty: 9, hargaBeli: 1, hargaJual: 1 });
    expect(res.status).toBe(403);
    expect(stored()).toEqual(procurement());
  });

  it("field referensi yang disisipkan pada aksi lain diabaikan", async () => {
    await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1400, spesifikasi: "X", qty: 99, hargaJual: 1 });
    expect(stored().items[0]).toMatchObject({ spesifikasi: "Kayu jati", qty: 2, hargaJual: 1500, offers: item.offers });
  });

  it("Procurement bisa memvalidasi dengan komentar", async () => {
    expect((await patch({ action: "review", itemId: "i1", status: "PERLU_PERBAIKAN" })).status).toBe(400);
    expect((await patch({ action: "review", itemId: "i1", status: "PERLU_PERBAIKAN", komentar: "Ukuran?" })).status).toBe(200);
    expect(stored().items[0].review).toMatchObject({ status: "PERLU_PERBAIKAN", komentar: "Ukuran?", by: "Ani" });
  });
});

describe("harga khusus", () => {
  it("hanya bisa diajukan, tidak bisa disetujui", async () => {
    expect((await patch({ action: "addRequest", itemId: "i1", hargaDiminta: 1300, alasan: "Nego" })).status).toBe(200);
    const [request] = stored().requests;
    const res = await patch({ action: "decideRequest", requestId: request.requestId, approve: true });
    expect(res.status).toBe(403);
    expect(stored().requests[0].status).toBe("PENDING");
    expect(stored().items[0].supplierDealPrice ?? null).toBeNull();

    expect((await patch({ action: "cancelRequest", requestId: request.requestId })).status).toBe(200);
    expect(stored().requests[0].status).toBe("CANCELLED");
  });
});

describe("deal, costing, dan kontrak", () => {
  it("menghitung margin, mengunci harga saat Deal, lalu membuka harga kontrak", async () => {
    expect((await patch({ action: "setStatus", status: "DEAL" })).status).toBe(409);
    await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1000 });
    const res = await patch({ action: "setBiayaLain", biayaLain: 200 });
    expect((await res.json()).data.costing).toMatchObject({ totalJual: 3000, totalDeal: 2000, margin: 800, marginPct: 26.67 });

    expect((await patch({ action: "setStatus", status: "DEAL" })).status).toBe(200);
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1 })).status).toBe(409);
    expect((await patch({ action: "setHargaKontrak", itemId: "i1", hargaKontrak: 1500 })).status).toBe(200);
    expect((await patch({ action: "setHargaKontrak", itemId: "i1", hargaKontrak: 1600 })).status).toBe(400);
    expect((await patch({ action: "setHargaKontrak", itemId: "i1", hargaKontrak: 1600, alasan: "Adendum" })).status).toBe(200);
    const after = await list();
    expect(after.history[0]).toMatchObject({ kind: "HARGA_KONTRAK", from: 1500, to: 1600, note: "Adendum" });
    // Margin mengikuti harga kontrak.
    expect(after.data[0].costing).toMatchObject({ totalJual: 3200, margin: 1000 });
  });

  it("ambang margin berasal dari konfigurasi", async () => {
    delete process.env.MPMS_MIN_MARGIN_PCT;
    expect((await list()).config.minMarginPct).toBeNull();
    process.env.MPMS_MIN_MARGIN_PCT = "12.5";
    expect((await list()).config.minMarginPct).toBe(12.5);
    delete process.env.MPMS_MIN_MARGIN_PCT;
  });
});

describe("SPH Released dan PR", () => {
  it("memuat semua SPH dan memproses masing-masing sekali", async () => {
    const before = (await list()).sph;
    expect(before.map((s: { procurementId: string | null }) => s.procurementId)).toEqual([null, ID]);
    const sphNumber = "00002/SPH/MBL/XII/2026";
    expect((await create({ sphNumbers: [sphNumber], nama: "Kursi Pemkot" })).status).toBe(201);
    expect(fake.data.procurements[1]).toMatchObject({
      instansi: "Pemkot",
      judul: "Kursi Pemkot",
      code: expect.stringMatching(/^001-PEMK-\d{6}-BSA$/),
      sales: { userId: "s9", name: "Budi Santoso" },
      items: [{ nama: "Kursi", qty: 3, hargaJual: 200, supplierDealPrice: null }],
    });
    expect((await create({ sphNumbers: [sphNumber], nama: "Kursi Pemkot" })).status).toBe(409);
  });

  it("tidak membuat proyek tanpa SPH Released", async () => {
    expect((await create({ judul: "Manual" })).status).toBe(400);
    expect((await create({ sphNumbers: ["tidak-ada"], nama: "X" })).status).toBe(404);
  });

  it.each([null, "99999/SPH/MBL/XII/2026"])("PR ditolak untuk SPH non-Released (%s)", async (sphNumber) => {
    fake = seed({ sphNumber });
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(409);
    expect(stored().prs ?? []).toEqual([]);
    expect(fake.data.counters ?? []).toEqual([]);
  });

  it("membuat, mengajukan, dan membatalkan PR", async () => {
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(200);
    expect(stored().prs[0]).toMatchObject({ status: "DRAFT", ...PR_INPUT, items: [{ nama: "Meja", qty: 2 }] });
    expect(stored().prs[0].prNumber).toMatch(/^PR-\d{6}-0001$/);
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(409);
    expect((await patch({ action: "submitPr" })).status).toBe(200);
    expect(stored().prs[0].status).toBe("MENUNGGU_PERSETUJUAN");
    expect((await patch({ action: "setStatus", status: "BATAL" })).status).toBe(409);
    expect((await patch({ action: "cancelPr" })).status).toBe(200);
    expect((await patch({ action: "setStatus", status: "BATAL" })).status).toBe(200);
  });
});

describe("jejak dan alasan", () => {
  it("mewajibkan alasan saat mengubah Deal Price atau biaya lain", async () => {
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1400 })).status).toBe(200);
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1400 })).status).toBe(200);
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1300 })).status).toBe(400);
    expect((await patch({ action: "setDealPrice", itemId: "i1", dealPrice: 1300, note: "Nego ulang" })).status).toBe(200);
    expect((await patch({ action: "setBiayaLain", biayaLain: 100 })).status).toBe(200);
    expect((await patch({ action: "setBiayaLain", biayaLain: 200 })).status).toBe(400);
    expect((await patch({ action: "setBiayaLain", biayaLain: 200, note: "Ongkir naik" })).status).toBe(200);
  });

  it("tidak membaca dealPrice versi lama (harga jual) sebagai harga beli", async () => {
    fake = seed({ items: [{ ...item, dealPrice: 1400, costing: 1000 }] });
    expect((await list()).data[0].costing).toMatchObject({ totalDeal: 0, belumLengkap: 1 });
  });

  it("mencatat pemilihan supplier sekali per perubahan", async () => {
    await patch({ action: "award", itemId: "i1", supplierId: "s1" });
    await patch({ action: "award", itemId: "i1", supplierId: "s1" });
    expect(stored().history).toEqual([expect.objectContaining({ kind: "PILIH_SUPPLIER", from: null, to: "CV Kayu" })]);
  });

  it.each([
    { alasan: "" },
    { tanggalKebutuhan: "2027-02-30" },
    { lokasiKirim: " " },
  ])("menolak PR tanpa isian wajib %o", async (override) => {
    expect((await patch({ action: "createPr", ...PR_INPUT, ...override })).status).toBe(400);
    expect(fake.data.counters ?? []).toEqual([]);
  });

  it("menyertakan request sumber pada detail proyek", async () => {
    const res = await GET_ONE(new Request("http://localhost"), { params: Promise.resolve({ id: ID }) });
    expect((await res.json()).sources).toMatchObject([{ requestId: "REQ-1" }]);
  });
});

describe("persetujuan Leader", () => {
  const decide = (body: Record<string, unknown>) =>
    DECIDE(
      new Request("http://localhost", { method: "POST", body: JSON.stringify({ procurementId: ID, ...body }) }),
    );
  const queue = () => GET_APPROVALS(new Request("http://localhost/api/mpms/approvals"));

  /** Procurement mengajukan PR dan harga khusus, lalu sesi berpindah ke `as`. */
  async function submitted(as = "SUPERADMIN") {
    await patch({ action: "createPr", ...PR_INPUT });
    await patch({ action: "submitPr" });
    await patch({ action: "addRequest", itemId: "i1", hargaDiminta: 800, alasan: "Volume" });
    role = as;
    return { pr: stored().prs[0].prNumber, khusus: stored().requests[0].requestId };
  }

  it.each(["ADMIN_PROCUREMENT", "ADMIN_SPECIALIST", "PURCHASING", "SALES", "LEADER_PROJECT"])(
    "menolak %s",
    async (other) => {
      const ref = await submitted(other);
      expect((await queue()).status).toBe(403);
      expect((await decide({ type: "pr", ref: ref.pr, decision: "APPROVED" })).status).toBe(403);
      expect(stored().prs[0].status).toBe("MENUNGGU_PERSETUJUAN");
    },
  );

  it("menyetujui PR dan harga khusus", async () => {
    const ref = await submitted();
    expect((await (await queue()).json()).pr).toHaveLength(1);
    expect((await decide({ type: "harga-khusus", ref: ref.khusus, decision: "APPROVED" })).status).toBe(200);
    expect(stored().items[0].supplierDealPrice).toBe(800);
    expect((await decide({ type: "pr", ref: ref.pr, decision: "APPROVED" })).status).toBe(200);
    expect(stored().prs[0]).toMatchObject({ status: "DISETUJUI", decidedBy: "Ani" });
    expect((await decide({ type: "pr", ref: ref.pr, decision: "REJECTED", note: "x" })).status).toBe(409);
    role = "ADMIN_PROCUREMENT";
    expect((await patch({ action: "cancelPr" })).status).toBe(409);
  });

  it("mewajibkan alasan penolakan, lalu PR baru boleh dibuat", async () => {
    const ref = await submitted();
    expect((await decide({ type: "pr", ref: ref.pr, decision: "REJECTED" })).status).toBe(400);
    expect((await decide({ type: "pr", ref: ref.pr, decision: "REJECTED", note: "Belum perlu" })).status).toBe(200);
    role = "ADMIN_PROCUREMENT";
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(200);
  });

  it("membatasi Leader pada request miliknya dan timnya", async () => {
    const ref = await submitted("LEADER_SPECIALIST");
    expect((await (await queue()).json()).pr).toEqual([]);
    expect((await decide({ type: "pr", ref: ref.pr, decision: "APPROVED" })).status).toBe(403);

    fake.data.teams = [{ leaderId: "u1", memberIds: ["sales1"] }];
    fake.data.eproc_requests[0].createdBy = { userId: "sales1" };
    expect((await (await queue()).json()).pr).toHaveLength(1);
    expect((await decide({ type: "pr", ref: ref.pr, decision: "APPROVED" })).status).toBe(200);
  });
});

describe("persetujuan SPH oleh Leader", () => {
  const NEW_SPH = "00002/SPH/MBL/XII/2026";
  const approve = (ref: string) =>
    DECIDE(new Request("http://localhost", { method: "POST", body: JSON.stringify({ type: "sph", ref }) }));
  const unapprove = () => fake.data.eproc_quotations.forEach((q) => delete q.persetujuanLeader);

  beforeEach(unapprove);

  it("SPH bernomor tetapi belum disetujui bukan Released", async () => {
    expect((await list()).sph.map((s: { released: boolean }) => s.released)).toEqual([false, false]);
    expect((await create({ sphNumbers: [NEW_SPH], nama: "Proyek" })).status).toBe(409);
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(409);
  });

  it("setelah disetujui, SPH bisa diproses dan dibuatkan PR", async () => {
    role = "SUPERADMIN";
    expect((await approve(NEW_SPH)).status).toBe(200);
    expect((await approve(SPH)).status).toBe(200);
    expect((await approve(SPH)).status).toBe(409);
    expect((await approve("tidak-ada")).status).toBe(404);
    role = "ADMIN_PROCUREMENT";
    expect((await create({ sphNumbers: [NEW_SPH], nama: "Proyek" })).status).toBe(201);
    expect((await patch({ action: "createPr", ...PR_INPUT })).status).toBe(200);
  });

  it.each(["ADMIN_PROCUREMENT", "ADMIN_SALES", "LEADER_PROJECT", "SALES"])("menolak %s", async (other) => {
    role = other;
    expect((await approve(NEW_SPH)).status).toBe(403);
    expect(fake.data.eproc_quotations[1].persetujuanLeader).toBeUndefined();
  });

  it("membatasi Leader pada request timnya", async () => {
    role = "LEADER_SPECIALIST";
    expect((await approve(NEW_SPH)).status).toBe(403);
    fake.data.eproc_requests[1].createdBy = { userId: "u1" };
    const queue = await (await GET_APPROVALS(new Request("http://localhost/api/mpms/approvals"))).json();
    expect(queue.sph).toEqual([expect.objectContaining({ number: NEW_SPH, total: 600, disetujui: null })]);
    expect((await approve(NEW_SPH)).status).toBe(200);
  });
});

describe("SPH dari Usulan Sales", () => {
  const NUMBER = "00003/SPH/MBL/XII/2026";
  const line = { spesifikasi: "i5", uom: "Set", opsi: "utama" };

  beforeEach(() => {
    fake.data.eproc_quotations.push({ requestId: "REQ-3", perusahaan: "sales:mabel", number: NUMBER, issuedAt: new Date("2026-12-04"), persetujuanLeader: APPROVED });
    fake.data.eproc_requests.push({
      requestId: "REQ-3",
      pemohon: "PT Contoh",
      items: [],
      usulanSales: {
        perusahaan: "mabel",
        items: [
          { ...line, nama: "Laptop", qty: 2, harga: 8000 },
          { ...line, nama: "Laptop cadangan", qty: 2, harga: 7000, opsi: "alternatif" },
        ],
      },
    });
  });

  const laptop = { nama: "Laptop", spesifikasi: "i5", qty: 2, satuan: "Set", hargaJual: 8000 };

  it("Proses mengambil barang penawaran utama", async () => {
    expect((await create({ sphNumbers: [NUMBER], nama: "Proyek" })).status).toBe(201);
    const created = fake.data.procurements[1];
    expect(created.items).toHaveLength(1);
    expect(created.items[0]).toMatchObject(laptop);
  });

  it("antrean Leader menampilkan barang dan totalnya", async () => {
    role = "SUPERADMIN";
    const queue = await (await GET_APPROVALS(new Request("http://localhost/api/mpms/approvals"))).json();
    expect(queue.sph.find((s: { number: string }) => s.number === NUMBER)).toMatchObject({
      items: [{ nama: "Laptop", qty: 2, harga: 8000 }],
      total: 16000,
    });
  });

  it("proyek yang terlanjur kosong bisa mengambil barangnya sekali", async () => {
    fake.data.procurements[0].sphNumber = NUMBER;
    fake.data.procurements[0].items = [];
    expect((await patch({ action: "syncItems" })).status).toBe(200);
    expect(stored().items).toHaveLength(1);
    expect(stored().items[0]).toMatchObject(laptop);
    expect((await patch({ action: "syncItems" })).status).toBe(409);
  });

  it("proyek yang sudah punya barang tidak tertimpa", async () => {
    fake.data.procurements[0].sphNumber = NUMBER;
    expect((await patch({ action: "syncItems" })).status).toBe(409);
    expect(stored().items).toEqual([item]);
  });
});

describe("isian harga langsung", () => {
  it("kontrak dan harga kontrak bisa diisi sebelum Deal", async () => {
    expect((await patch({ action: "saveKontrak", nomor: "K-01", sphNumbers: SPH })).status).toBe(200);
    expect((await patch({ action: "setHargaKontrak", itemId: "i1", hargaKontrak: 1450 })).status).toBe(200);
    expect(stored()).toMatchObject({ status: "NEGOSIASI", kontraks: [{ nomor: "K-01", sphNumbers: [SPH] }], items: [{ hargaKontrak: 1450 }] });
  });

  it("kontrak terkunci saat proyek Batal", async () => {
    fake = seed({ status: "BATAL" });
    expect((await patch({ action: "saveKontrak", nomor: "K-01", sphNumbers: SPH })).status).toBe(409);
    expect((await patch({ action: "setHargaKontrak", itemId: "i1", hargaKontrak: 1450 })).status).toBe(409);
  });

  it("harga beli referensi: isian pertama bebas, koreksi butuh alasan", async () => {
    const set = (hargaBeli: number, note = "") => patch({ action: "setHargaBeli", itemId: "i1", hargaBeli, note });
    expect((await set(0)).status).toBe(400);
    expect((await set(900)).status).toBe(200);
    expect((await set(950)).status).toBe(400);
    expect((await set(950, "Salah input")).status).toBe(200);
    expect(stored().items[0]).toMatchObject({ hargaBeliReferensi: 950, offers: item.offers });
    expect(stored().history.at(-1)).toMatchObject({ kind: "HARGA_BELI", from: 900, to: 950, note: "Salah input" });
  });

  it("harga beli referensi terkunci saat Deal", async () => {
    fake = seed({ status: "DEAL" });
    expect((await patch({ action: "setHargaBeli", itemId: "i1", hargaBeli: 900 })).status).toBe(409);
  });
});

describe("nama proyek", () => {
  it("bisa diubah dan tercatat di riwayat, tidak boleh kosong", async () => {
    expect((await patch({ action: "setNama", nama: "  " })).status).toBe(400);
    expect((await patch({ action: "setNama", nama: "Meja Sekolah" })).status).toBe(200);
    expect(stored().judul).toBe("Meja Sekolah");
    expect(stored().history.at(-1)).toMatchObject({ kind: "NAMA", from: "Meja kantor", to: "Meja Sekolah" });
  });
});

describe("gabungan SPH", () => {
  const SECOND = "00002/SPH/MBL/XII/2026";
  const THIRD = "00003/SPH/MBL/XII/2026";
  const request = (requestId: string, userId: string, merek: string) => ({
    requestId,
    klpd: "Pemkot",
    assignedTo: { userId, fullName: "Budi Santoso" },
    items: [{ merek, qty: 1, hargaPenawaran: 100, statusBarangAdmin: "Done", perusahaanAdminItem: "Mabel Solusi Mandiri" }],
  });

  beforeEach(() => {
    fake.data.eproc_quotations.push({ requestId: "REQ-3", perusahaan: "mabel", number: THIRD, issuedAt: new Date("2026-12-04"), persetujuanLeader: APPROVED });
    fake.data.eproc_requests[1] = request("REQ-2", "s1", "Kursi");
    fake.data.eproc_requests.push(request("REQ-3", "s1", "Lemari"));
  });

  it("membuat satu proyek dari beberapa SPH dan tiap barang menyimpan asalnya", async () => {
    expect((await create({ sphNumbers: [SECOND, THIRD], nama: "Gabungan" })).status).toBe(201);
    expect(fake.data.procurements[1]).toMatchObject({
      sphNumbers: [SECOND, THIRD],
      items: [{ nama: "Kursi", sphNumber: SECOND }, { nama: "Lemari", sphNumber: THIRD }],
    });
    expect((await create({ sphNumbers: [THIRD], nama: "Dobel" })).status).toBe(409);
  });

  it("menolak SPH dari sales berbeda", async () => {
    fake.data.eproc_requests[2] = request("REQ-3", "s2", "Lemari");
    expect((await create({ sphNumbers: [SECOND, THIRD], nama: "Gabungan" })).status).toBe(409);
    expect(fake.data.procurements).toHaveLength(1);
  });

  it("menambah SPH ke proyek lama yang masih menyimpan sphNumber", async () => {
    fake.data.procurements[0].sphNumber = SECOND;
    expect((await patch({ action: "addSph", sphNumber: SPH })).status).toBe(409);
    expect((await patch({ action: "addSph", sphNumber: THIRD })).status).toBe(200);
    expect(stored().sphNumbers).toEqual([SECOND, THIRD]);
    expect(stored().items).toMatchObject([{ nama: "Meja", sphNumber: SECOND }, { nama: "Lemari", sphNumber: THIRD }]);
    expect((await create({ sphNumbers: [THIRD], nama: "Dobel" })).status).toBe(409);
  });

  it("melepas SPH beserta barangnya; SPH terakhir ditahan", async () => {
    fake.data.procurements[0].sphNumber = SECOND;
    await patch({ action: "addSph", sphNumber: THIRD });
    await patch({ action: "saveKontrak", nomor: "K-1", sphNumbers: `${SECOND}\n${THIRD}` });
    expect((await patch({ action: "removeSph", sphNumber: "tidak-ada" })).status).toBe(404);
    expect((await patch({ action: "removeSph", sphNumber: THIRD })).status).toBe(200);
    expect(stored().sphNumbers).toEqual([SECOND]);
    expect(stored().items).toMatchObject([{ nama: "Meja" }]);
    expect(stored().items).toHaveLength(1);
    expect(stored().kontraks).toMatchObject([{ nomor: "K-1", sphNumbers: [SECOND] }]);
    expect((await patch({ action: "removeSph", sphNumber: SECOND })).status).toBe(409);
  });
});

describe("link InaProc barang", () => {
  const LINK = "https://katalog.inaproc.id/x/meja";

  it("diambil dari request asal SPH untuk barang lama, dan hanya http(s)", async () => {
    fake.data.eproc_requests[0].items = [
      { merek: "Meja", qty: 2, hargaPenawaran: 100, statusBarangAdmin: "Done", perusahaanAdminItem: "Mabel Solusi Mandiri", linkInaproc: LINK },
    ];
    const read = async () => (await (await GET_ONE(new Request("http://localhost"), { params: Promise.resolve({ id: ID }) })).json()).data.items[0];
    expect((await read()).linkInaproc).toBe(LINK);

    fake.data.eproc_requests[0].items[0].linkInaproc = "javascript:alert(1)";
    expect((await read()).linkInaproc).toBeUndefined();
  });
});

describe("Timestamp Klik", () => {
  it("diisi manual, bisa dikosongkan, dan menolak format salah", async () => {
    const klik = (waktuKlik: string) => patch({ action: "setKlik", itemId: "i1", waktuKlik });
    expect((await klik("2026-02-30T10:00")).status).toBe(400);
    expect((await klik("kemarin")).status).toBe(400);
    expect((await klik("2026-12-29T14:30")).status).toBe(200);
    expect(stored().items[0].waktuKlik).toBe("2026-12-29T14:30");
    expect((await klik("")).status).toBe(200);
    expect(stored().items[0].waktuKlik).toBeUndefined();
    expect(stored().history.map((h: { kind: string }) => h.kind)).toEqual(["KLIK", "KLIK"]);
  });
});

describe("bendera per barang", () => {
  const ubah = (extra: Record<string, unknown> = {}) =>
    patch({ action: "setBendera", itemId: "i1", bendera: "ardit", alasan: "Stok di Ardit", ...extra });

  it("wajib alasan dan bendera dikenal, lalu tercatat di riwayat", async () => {
    expect((await ubah({ alasan: " " })).status).toBe(400);
    expect((await ubah({ bendera: "lain" })).status).toBe(400);
    expect((await ubah()).status).toBe(200);
    expect(stored().items[0].bendera).toBe("ardit");
    expect(stored().history.at(-1)).toMatchObject({ kind: "BENDERA", to: "Ardit Solusi Nusantara", note: "Stok di Ardit" });
  });

  it("terkunci setelah barang masuk PO aktif", async () => {
    fake.data.purchase_letters = [{ procurementId: ID, type: "PO", status: "AKTIF", items: [{ itemId: "i1" }] }];
    expect((await ubah()).status).toBe(409);
    fake.data.purchase_letters[0].status = "BATAL";
    expect((await ubah()).status).toBe(200);
  });
});

describe("banyak kontrak", () => {
  const save = (extra: Record<string, unknown>) => patch({ action: "saveKontrak", sphNumbers: SPH, ...extra });

  it("menambah, mengubah, dan menghapus kontrak; SPH yang sama boleh dipakai dua kali", async () => {
    expect((await save({ nomor: "K-1" })).status).toBe(200);
    expect((await save({ nomor: "K-2", tanggal: "2026-12-30" })).status).toBe(200);
    expect((await save({ nomor: "k-1" })).status).toBe(409);
    expect((await save({ nomor: "K-3", sphNumbers: "asing" })).status).toBe(400);
    const [first] = stored().kontraks;
    expect((await save({ kontrakId: first.kontrakId, nomor: "K-1A" })).status).toBe(200);
    expect(stored().kontraks.map((k: { nomor: string }) => k.nomor)).toEqual(["K-1A", "K-2"]);
    expect((await patch({ action: "deleteKontrak", kontrakId: first.kontrakId })).status).toBe(200);
    expect(stored().kontraks).toHaveLength(1);
  });

  it("boleh tanpa SPH dan menyimpan keterangan", async () => {
    expect((await save({ nomor: "K-9", sphNumbers: "", keterangan: " Penunjukan langsung " })).status).toBe(200);
    expect(stored().kontraks).toMatchObject([{ nomor: "K-9", sphNumbers: [], keterangan: "Penunjukan langsung" }]);
  });

  it("membaca kontrak tunggal dari dokumen lama", async () => {
    fake.data.procurements[0].kontrak = { nomor: "LAMA-1", tanggal: "" };
    expect((await save({ nomor: "K-2" })).status).toBe(200);
    expect(stored().kontraks).toMatchObject([{ nomor: "LAMA-1", sphNumbers: [SPH] }, { nomor: "K-2" }]);
  });
});
