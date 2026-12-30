/**
 * @jest-environment node
 */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

const mockGate = { ok: true as const, session: { userId: "u1", role: "ADMIN", username: "admin", fullName: "Admin" } };
// Sesi uji ber-role ADMIN, jadi tanpa batasan cakupan.
jest.mock("@/lib/specialist-scope", () => ({
  specialistScope: async () => ({ groups: null, subKategori: null, backupRules: [], activeSpecialistIds: [] }),
}));
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => mockGate,
}));

const mockHolder: { client: unknown } = { client: undefined };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
      return Promise.resolve(mockHolder.client).then(res, rej);
    },
  },
  getDbName: () => "test",
}));

import * as route from "../src/app/api/e-procurement/requests/route";

const DAY = 86_400_000;
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();

/** 6 request; R-5 sudah diambil admin lain dan tetap tampil di antrean. */
function seed() {
  const base = { requestor: "Rina", pemohon: "PT A", lokasi: "Jakarta", items: [{ qty: 2 }] };
  return [
    { ...base, requestId: "R-1", segmen: "RING 1::B2G-R1", tanggalSubmit: iso(10), takenByAdminId: null },
    { ...base, requestId: "R-2", segmen: "RING 1::B2G-R1", tanggalSubmit: iso(5), takenByAdminId: null },
    { ...base, requestId: "R-3", segmen: "RING 2::B2G-R2", tanggalSubmit: iso(4), takenByAdminId: null },
    { ...base, requestId: "R-4", segmen: "RING 4::B2B", tanggalSubmit: iso(1), takenByAdminId: null },
    { ...base, requestId: "R-5", segmen: "RING 4::B2B", tanggalSubmit: iso(2), takenByAdminId: "u9" },
    { ...base, requestId: "R-6", segmen: "RING 2::B2G-R2", tanggalSubmit: iso(9), takenByAdminId: null },
  ];
}

let fake: FakeDb;
const get = (query: string) =>
  route.GET(new Request(`http://localhost/api/e-procurement/requests?${query}`));

beforeEach(() => {
  fake = createFakeDb({ eproc_requests: seed() });
  mockHolder.client = { db: fake.db };
});

describe("GET /api/e-procurement/requests?paginated=1", () => {
  it("semua request, urut terbaru dulu, dengan paginasi", async () => {
    const body = await (await get("paginated=1&page=1&pageSize=2")).json();

    expect(body.pagination).toEqual({ page: 1, pageSize: 2, total: 6, totalPages: 3 });
    expect(body.data.map((r: { requestId: string }) => r.requestId)).toEqual(["R-4", "R-5"]);
    expect(body.data[0]._id).toBeUndefined();
    expect(typeof body.serverNow).toBe("string");
  });

  it("menyertakan proyek MPMS hanya kode, nama, dan status", async () => {
    fake = createFakeDb({
      eproc_requests: seed(),
      eproc_quotations: [{ requestId: "R-4", number: "1/SPH" }],
      procurements: [{ code: "001-PTAX-291226-RN", judul: "Meja Dinas", status: "DEAL", sphNumber: "1/SPH", items: [{ supplierDealPrice: 9 }] }],
    });
    mockHolder.client = { db: fake.db };

    const body = await (await get("paginated=1")).json();

    expect(body.data[0].projects).toEqual([{ code: "001-PTAX-291226-RN", nama: "Meja Dinas", status: "DEAL" }]);
    expect(body.data[1].projects).toBeUndefined();
  });

  it("halaman di luar jangkauan dikembalikan ke halaman terakhir", async () => {
    const body = await (await get("paginated=1&page=99&pageSize=2")).json();
    expect(body.pagination.page).toBe(3);
    expect(body.data.map((r: { requestId: string }) => r.requestId)).toEqual(["R-6", "R-1"]);
  });

  it("pageSize di-clamp ke batas atas", async () => {
    const body = await (await get("paginated=1&page=1&pageSize=5000")).json();
    expect(body.pagination.pageSize).toBe(100);
  });

  it("filter segmen menyempitkan hasil dan mengembalikan opsi filter antrean", async () => {
    const body = await (await get("paginated=1&segmen=RING%204::B2B")).json();
    expect(body.data.map((r: { requestId: string }) => r.requestId)).toEqual(["R-4", "R-5"]);
    expect(body.options.segmen).toEqual(["RING 1::B2G-R1", "RING 2::B2G-R2", "RING 4::B2B"]);
    // opsi diambil dari seluruh antrean, bukan hasil filter aktif
    expect(body.options.requestor).toEqual(["Rina"]);
    expect(body.options.pemohon).toEqual(["PT A"]);
    expect(body.options.lokasi).toEqual(["Jakarta"]);
  });

  it("beberapa nilai sekaligus (multi-pilih) digabung dengan OR", async () => {
    const body = await (
      await get("paginated=1&pemohon=PT%20A,TIDAK%20ADA&requestor=Rina")
    ).json();
    expect(body.data.map((r: { requestId: string }) => r.requestId)).toEqual([
      "R-4",
      "R-5",
      "R-3",
      "R-2",
      "R-6",
      "R-1",
    ]);
  });

  it("sort kolom teks dan kolom angka bisa dibalik", async () => {
    const idDesc = await (await get("paginated=1&sort=requestId&dir=desc")).json();
    expect(idDesc.data.map((r: { requestId: string }) => r.requestId)).toEqual([
      "R-6",
      "R-5",
      "R-4",
      "R-3",
      "R-2",
      "R-1",
    ]);

    const tanggalDesc = await (await get("paginated=1&sort=tanggalSubmit&dir=desc")).json();
    expect(tanggalDesc.data[0].requestId).toBe("R-4");
  });

  it("rentang tanggal masuk menyaring per hari WIB", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const body = await (await get(`paginated=1&dateFrom=${today}&dateTo=${today}`)).json();
    // hanya R-4 (1 hari lalu) yang tidak masuk hari ini; R-3 (4 hari) juga tidak.
    expect(body.data.map((r: { requestId: string }) => r.requestId)).not.toContain("R-1");
  });

  it("filter keterlambatan memisahkan request lewat 3 hari", async () => {
    const late = await (await get("paginated=1&keterlambatan=terlambat")).json();
    expect(late.data.map((r: { requestId: string }) => r.requestId)).toEqual(["R-3", "R-2", "R-6", "R-1"]);

    const normal = await (await get("paginated=1&keterlambatan=normal")).json();
    expect(normal.data.map((r: { requestId: string }) => r.requestId)).toEqual(["R-4", "R-5"]);
  });

  it("tanpa paginated=1 bentuk respons lama tidak berubah", async () => {
    const body = await (await get("mode=all")).json();
    expect(body.pagination).toBeUndefined();
    expect(body.data).toHaveLength(6);
  });
});
