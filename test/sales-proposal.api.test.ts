/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET as list, POST } from "@/app/api/e-procurement/proposals/route";
import { DELETE, GET as getDetail, PUT } from "@/app/api/e-procurement/proposals/[requestId]/route";
import { GET as listRequests } from "@/app/api/e-procurement/requests/route";

let fake: FakeDb;
const SALES = "a".repeat(24);
const OTHER = "b".repeat(24);
const LEADER = "c".repeat(24);
const ADMIN = "d".repeat(24);
const PRODUCT = "e".repeat(24);
let session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => ({ ok: true, session }),
  assertRole: (_req: Request, allowed: string[]) =>
    allowed.includes(session.role)
      ? { ok: true, session }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

jest.mock("@/lib/specialist-scope", () => ({
  specialistScope: async () => ({ groups: null, subKategori: null, backupRules: [], activeSpecialistIds: [] }),
}));

const body = {
  perusahaan: "mabel",
  segmen: "B2B",
  pemohon: "PT Contoh Sejahtera",
  tanggalSurat: "2026-07-17",
  items: [{ id: "1", nama: "Meja", qty: 2, harga: 1000, uom: "Unit", statusStok: "Ready" }],
};

const request = (method: string, payload?: unknown) =>
  new Request("http://localhost", { method, body: payload ? JSON.stringify(payload) : undefined });
const context = (requestId: string) => ({ params: Promise.resolve({ requestId }) });

beforeEach(() => {
  session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };
  fake = createFakeDb({
    users: [
      { _id: SALES, fullName: "Hary", role: "SALES", salesCode: "HRY" },
      { _id: OTHER, fullName: "Sinta", role: "SALES" },
      { _id: LEADER, fullName: "Arie", role: "LEADER_SPECIALIST", salesCode: "AR" },
      { _id: ADMIN, fullName: "Admin", role: "ADMIN" },
    ],
    teams: [{ leaderId: LEADER, memberIds: [SALES] }],
    katalog_produk: [{ _id: PRODUCT, hargaProduk: 1500, hargaPartner: 900 }],
    eproc_requests: [
      { requestId: "REQ-1", createdBy: { userId: SALES }, assignedTo: { userId: SALES }, items: [] },
      { requestId: "REQ-2", createdBy: { userId: OTHER }, assignedTo: { userId: OTHER }, items: [] },
    ],
  });
});

const find = (requestId: string) => fake.data.eproc_requests.find((d) => d.requestId === requestId);

describe("POST /api/e-procurement/proposals", () => {
  it("membuat dokumen ber-requestId standar dengan nomor surat dan notifikasi", async () => {
    const res = await POST(request("POST", body));
    expect(res.status).toBe(201);
    const { data } = await res.json();
    // Format dan counter sama dengan Form Quotation: nomor-kodeSales-tanggalBuat-kodeCustomer.
    expect(data.requestId).toMatch(/^001-HRY-\d{6}-[A-Z]{4}$/);
    expect(fake.data.counters).toContainEqual(expect.objectContaining({ _id: "eproc_request", seq: 1 }));
    expect(data.proposal.noSurat).toMatch(/^00001\/SPH\/MBL\//);
    expect(find(data.requestId)).toMatchObject({ source: "SALES_PROPOSAL", statusRing: "RING 4" });
    expect(fake.data.notifications.map((n) => n.userId).sort()).toEqual([LEADER, ADMIN].sort());
    expect(fake.data.notifications.find((n) => n.userId === LEADER)).toMatchObject({ portal: "qms", kind: "proposal", link: expect.stringContaining("/qms/leader/approval-usulan/") });
  });

  it("mendaftarkan produk manual ke katalog sekali saja", async () => {
    const items = [
      { ...body.items[0], nama: "Meja (Custom)", hargaTayang: 1200 },
      { id: "2", produkId: PRODUCT, nama: "Dari Katalog", qty: 1, harga: 1000, uom: "Unit", statusStok: "Ready" },
    ];
    const first = await (await POST(request("POST", { ...body, items }))).json();
    await PUT(request("PUT", { ...body, items }), context(first.data.requestId));
    await POST(request("POST", { ...body, items: [{ ...items[0], nama: "MEJA (custom)" }] }));

    expect(fake.data.katalog_produk).toHaveLength(2);
    expect(fake.data.katalog_produk[1]).toMatchObject({
      namaProduk: "Meja (Custom)",
      hargaProduk: 1200,
      satuanProduk: "Unit",
      statusDraf: false,
      sumber: "SALES_PROPOSAL",
    });
  });

  it("dokumen usulan tidak muncul di antrean e-procurement", async () => {
    await POST(request("POST", body));
    session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
    const res = await listRequests(new Request("http://localhost/api/e-procurement/requests"));
    const ids = (await res.json()).data.map((d: { requestId: string }) => d.requestId);
    expect(ids.sort()).toEqual(["REQ-1", "REQ-2"]);
  });

  it("dokumen usulan ikut tampil di daftar approval, hanya untuk Superadmin/Admin (dan Admin/Leader Sales)", async () => {
    const { data } = await (await POST(request("POST", body))).json();
    const list = async () => {
      const res = await listRequests(new Request("http://localhost?paginated=1&includeProposals=1"));
      return (await res.json()).data.map((d: { requestId: string }) => d.requestId);
    };

    expect(await list()).not.toContain(data.requestId);

    session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
    expect(await list()).toEqual(expect.arrayContaining(["REQ-1", "REQ-2", data.requestId]));
  });

  it("Admin Sales melihat dokumen usulan di daftar untuk dashboard", async () => {
    const { data } = await (await POST(request("POST", body))).json();
    session = { userId: ADMIN, role: "ADMIN_SALES", username: "as", fullName: "Admin Sales" };
    const res = await listRequests(new Request("http://localhost?paginated=1&includeProposals=1"));
    const ids = (await res.json()).data.map((d: { requestId: string }) => d.requestId);
    expect(ids).toContain(data.requestId);
  });

  it("menolak harga katalog di bawah harga partner tanpa menyimpan apa pun", async () => {
    const res = await POST(
      request("POST", { ...body, items: [{ ...body.items[0], produkId: PRODUCT, harga: 800 }] }),
    );
    expect(res.status).toBe(400);
    expect(fake.data.eproc_requests).toHaveLength(2);
  });

  it("Sales tidak boleh membuat usulan atas nama Sales lain", async () => {
    expect((await POST(request("POST", { ...body, salesUserId: OTHER }))).status).toBe(403);
  });

  it("menolak role di luar daftar", async () => {
    session = { ...session, role: "TELEMARKETING" };
    expect((await POST(request("POST", body))).status).toBe(403);
  });
});

describe("/api/e-procurement/proposals/[requestId]", () => {
  it("revisi mempertahankan nomor surat dan mencatat riwayat", async () => {
    const first = (await (await PUT(request("PUT", body), context("REQ-1"))).json()).data.proposal;
    const revised = { ...body, items: [{ ...body.items[0], qty: 5 }] };
    const second = (await (await PUT(request("PUT", revised), context("REQ-1"))).json()).data.proposal;

    expect(second.noSurat).toBe(first.noSurat);
    expect(second.revisi).toBe(1);
    expect(find("REQ-1")?.usulanSales.items[0].qty).toBe(5);
    expect(fake.data.eproc_history[1].action).toContain("Meja: qty 2 -> 5");
  });

  it("ganti perusahaan menerbitkan nomor baru", async () => {
    await PUT(request("PUT", body), context("REQ-1"));
    const res = await PUT(request("PUT", { ...body, perusahaan: "ardit" }), context("REQ-1"));
    expect((await res.json()).data.proposal.noSurat).toMatch(/^00002\/SPH\/ARD\//);
  });

  it("Sales tidak bisa membuka atau mengubah request orang lain", async () => {
    expect((await getDetail(request("GET"), context("REQ-2"))).status).toBe(403);
    expect((await PUT(request("PUT", body), context("REQ-2"))).status).toBe(403);
  });

  it("Leader bisa membuka request anggota timnya", async () => {
    session = { userId: LEADER, role: "LEADER_SPECIALIST", username: "arie", fullName: "Arie" };
    expect((await getDetail(request("GET"), context("REQ-1"))).status).toBe(200);
  });

  it("404 bila request tidak ada", async () => {
    expect((await getDetail(request("GET"), context("REQ-X"))).status).toBe(404);
  });
});

describe("daftar dan hapus usulan", () => {
  const ids = async (query = "") => {
    const res = await list(new Request(`http://localhost?paginated=1${query}`));
    return (await res.json()).data.map((d: { requestId: string }) => d.requestId);
  };

  it("hanya menampilkan usulan milik sendiri, bisa dicari", async () => {
    await PUT(request("PUT", body), context("REQ-1"));
    session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
    await PUT(request("PUT", { ...body, pemohon: "RS Sehat" }), context("REQ-2"));

    expect(await ids("&sort=requestId&dir=asc")).toEqual(["REQ-1", "REQ-2"]);
    expect(await ids("&q=sehat")).toEqual(["REQ-2"]);
    expect(await ids("&perusahaan=ardit")).toEqual([]);

    session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };
    expect(await ids()).toEqual(["REQ-1"]);
  });

  it("menghapus usulan dari request tanpa menghapus request-nya", async () => {
    await PUT(request("PUT", body), context("REQ-1"));
    expect((await DELETE(request("DELETE"), context("REQ-1"))).status).toBe(200);
    expect(find("REQ-1")).toBeDefined();
    expect(find("REQ-1")?.usulanSales).toBeUndefined();
    expect((await DELETE(request("DELETE"), context("REQ-1"))).status).toBe(404);
  });

  it("menghapus dokumen usulan yang tidak berasal dari request", async () => {
    const { data } = await (await POST(request("POST", body))).json();
    await DELETE(request("DELETE"), context(data.requestId));
    expect(find(data.requestId)).toBeUndefined();
  });

  it("Sales tidak bisa menghapus usulan orang lain", async () => {
    session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
    await PUT(request("PUT", body), context("REQ-2"));
    session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };
    expect((await DELETE(request("DELETE"), context("REQ-2"))).status).toBe(403);
    expect(find("REQ-2")?.usulanSales).toBeDefined();
  });
});

describe("filter, urutan, dan cakupan daftar usulan", () => {
  const admin = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
  const sales = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };
  const fetchList = async (query = "") =>
    (await list(new Request(`http://localhost?paginated=1${query}`))).json();
  const ids = async (query: string) =>
    (await fetchList(query)).data.map((d: { requestId: string }) => d.requestId);
  const item = (harga: number) => [{ ...body.items[0], harga }];

  beforeEach(async () => {
    session = admin;
    await PUT(request("PUT", { ...body, pemohon: "PT Satu, Tbk", items: item(5000) }), context("REQ-1"));
    await PUT(request("PUT", { ...body, pemohon: "RS Dua", items: item(1000) }), context("REQ-2"));
  });

  it("mengurutkan berdasarkan total dan sales", async () => {
    expect(await ids("&sort=total&dir=asc")).toEqual(["REQ-2", "REQ-1"]);
    expect(await ids("&sort=total&dir=desc&pageSize=1")).toEqual(["REQ-1"]);
    expect(await ids("&sort=sales&dir=desc")).toEqual(["REQ-2", "REQ-1"]);
  });

  it("menyaring banyak pemohon dan sales, serta mengirim opsinya", async () => {
    expect(await ids(`&pemohon=${encodeURIComponent("PT Satu, Tbk")}`)).toEqual(["REQ-1"]);
    expect(await ids("&sales=Hary&sales=Sinta&sort=requestId&dir=asc")).toEqual(["REQ-1", "REQ-2"]);
    expect(await ids("&sales=Sinta")).toEqual(["REQ-2"]);
    expect((await fetchList()).options).toEqual({ pemohon: ["PT Satu, Tbk", "RS Dua"], sales: ["Hary", "Sinta"] });
  });

  it("Sales tidak melihat usulan Sales lain walau request-nya miliknya", async () => {
    await PUT(request("PUT", { ...body, salesUserId: OTHER }), context("REQ-1"));
    session = sales;
    expect(await ids("&sales=Sinta")).toEqual([]);
    expect((await fetchList()).options.sales).toEqual([]);
    expect((await getDetail(request("GET"), context("REQ-1"))).status).toBe(403);
    expect((await DELETE(request("DELETE"), context("REQ-1"))).status).toBe(403);
  });
});
