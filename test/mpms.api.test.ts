/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET, POST } from "@/app/api/mpms/route";
import { PATCH } from "@/app/api/mpms/[id]/route";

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
const SUPPLIER = "b".repeat(24);

const item = {
  itemId: "i1",
  nama: "Meja",
  spesifikasi: "",
  qty: 2,
  satuan: "unit",
  offers: [],
  awardedSupplierId: null,
  hargaJual: 1500,
  tayang: true,
};

beforeEach(() => {
  role = "ADMIN_PROCUREMENT";
  fake = createFakeDb({
    procurements: [
      {
        _id: ID,
        code: "PGD-202612-0001",
        judul: "Meja kantor",
        instansi: "Dinas",
        sphNumber: null,
        status: "BELUM",
        biayaLain: 0,
        items: [item],
        requests: [],
        history: [],
        version: 1,
        createdAt: new Date("2026-12-01"),
        updatedAt: new Date("2026-12-01"),
        updated_by: "Ani",
      },
    ],
    supplier: [{ _id: SUPPLIER, name: "CV Kayu", deleted_at: null }],
    eproc_quotations: [
      { requestId: "REQ-1", perusahaan: "mabel", number: "00001/SPH/MBL/XII/2026", issuedAt: new Date("2026-12-02") },
    ],
    eproc_requests: [
      {
        requestId: "REQ-1",
        klpd: "Pemkot",
        items: [
          {
            merek: "Kursi",
            qty: 3,
            hargaTayang: 200,
            statusBarangAdmin: "Done",
            perusahaanAdminItem: "Mabel Solusi Mandiri",
          },
        ],
      },
    ],
  });
});

const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: ID }),
  });

const create = (body: Record<string, unknown>) =>
  POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }));

const list = async () => (await GET(new Request("http://localhost/api/mpms"))).json();

describe("/api/mpms", () => {
  it("menolak Admin Specialist", async () => {
    role = "ADMIN_SPECIALIST";
    expect((await GET(new Request("http://localhost/api/mpms"))).status).toBe(403);
    expect((await create({ judul: "x" })).status).toBe(403);
    expect((await patch({ action: "setStatus", status: "DEAL" })).status).toBe(403);
  });

  it("menghitung margin dari pemenang dan biaya, lalu mengunci harga saat Deal", async () => {
    expect((await patch({ action: "setStatus", status: "DEAL" })).status).toBe(409);
    await patch({ action: "setOffer", itemId: "i1", supplierId: SUPPLIER, hargaBeli: 1000 });
    await patch({ action: "award", itemId: "i1", supplierId: SUPPLIER });
    const res = await patch({ action: "setBiayaLain", biayaLain: 200 });
    expect((await res.json()).data.costing).toMatchObject({
      totalJual: 3000,
      totalBeli: 2000,
      margin: 800,
      marginPct: 26.67,
    });

    expect((await patch({ action: "setStatus", status: "DEAL" })).status).toBe(200);
    expect((await patch({ action: "setHargaJual", itemId: "i1", hargaJual: 1 })).status).toBe(409);
  });

  it("menerapkan request harga yang disetujui dan mencatat riwayat", async () => {
    await patch({ action: "addRequest", itemId: "i1", hargaDiminta: 1400, alasan: "Nego klien" });
    expect((await patch({ action: "addRequest", itemId: "i1", hargaDiminta: 1300, alasan: "Lagi" })).status).toBe(409);
    const [pending] = (await list()).requests;
    expect(pending).toMatchObject({ itemName: "Meja", hargaSekarang: 1500, hargaDiminta: 1400 });

    await patch({ action: "decideRequest", requestId: pending.requestId, approve: true });
    const after = await list();
    expect(after.requests).toEqual([]);
    expect(after.history[0]).toMatchObject({ kind: "HARGA_JUAL", from: 1500, to: 1400, by: "Ani" });
  });

  it("menolak supplier yang tidak ada", async () => {
    const res = await patch({ action: "setOffer", itemId: "i1", supplierId: "c".repeat(24), hargaBeli: 1 });
    expect(res.status).toBe(404);
  });

  it("menyalin barang dari SPH yang dirilis, sekali saja", async () => {
    const sphNumber = "00001/SPH/MBL/XII/2026";
    expect((await create({ sphNumber })).status).toBe(201);
    expect(fake.data.procurements[1]).toMatchObject({
      instansi: "Pemkot",
      items: [{ nama: "Kursi", qty: 3, hargaJual: 200, offers: [] }],
    });
    expect((await create({ sphNumber })).status).toBe(409);
    // Fake DB tidak memberi _id seperti Mongo asli.
    fake.data.procurements[1]._id = "d".repeat(24);
    expect((await list()).sph[0].procurementId).toBe("d".repeat(24));
  });
});
