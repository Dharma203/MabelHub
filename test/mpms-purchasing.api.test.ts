/** @jest-environment node */
import { createFakeDb } from "./helpers/fake-mongo";

const fake = createFakeDb();
let role = "ADMIN_PURCHASING";

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, roles: readonly string[]) =>
    roles.includes(role)
      ? { ok: true, session: { userId: "u1", fullName: "Sari" } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

import { GET, PATCH, POST } from "@/app/api/mpms/purchasing/route";

const call = (handler: (req: Request) => Promise<Response>, body: unknown) =>
  handler(new Request("http://x/api/mpms/purchasing", { method: "POST", body: JSON.stringify(body) }));

const common = { company: "mabel", dueDate: "2099-01-10", deliveryAddress: "Gudang", terms: "A\n\nB" };
const rfq = { ...common, type: "RFQ", prNumber: "PR-1", vendors: [{ name: "PT Satu" }, { name: "PT Dua" }] };
const po = { ...common, type: "PO", prNumber: "PR-1", vendorName: "PT Satu", items: [{ itemId: "a", harga: 1000 }] };

beforeAll(async () => {
  await fake.db().collection("procurements").insertOne({
    code: "PGD-1",
    status: "DEAL",
    instansi: "Dinas",
    sphNumber: null,
    updatedAt: new Date(),
    items: [{ itemId: "a", spesifikasi: "Spek A", hargaJual: 5000 }],
    prs: [
      {
        prNumber: "PR-1",
        status: "DISETUJUI",
        lokasiKirim: "Gudang",
        items: [{ itemId: "a", nama: "Meja", qty: 2, satuan: "unit", estimasiHpp: 900 }],
      },
      { prNumber: "PR-2", status: "DRAFT", items: [] },
    ],
  });
});

beforeEach(() => {
  role = "ADMIN_PURCHASING";
});

const list = async () => (await GET(new Request("http://x/api/mpms/purchasing"))).json();

it("hanya menampilkan PR disetujui, tanpa harga jual", async () => {
  const json = await list();
  expect(json.prs.map((p: { prNumber: string }) => p.prNumber)).toEqual(["PR-1"]);
  expect(JSON.stringify(json)).not.toContain("5000");
});

it("menolak peran lain", async () => {
  role = "SALES";
  expect((await call(POST, rfq)).status).toBe(403);
});

it("menolak PO sebelum ada RFQ dan PR yang belum disetujui", async () => {
  expect((await call(POST, po)).status).toBe(409);
  expect((await call(POST, { ...rfq, prNumber: "PR-2" })).status).toBe(404);
});

it("membuat RFQ per vendor lalu PO, tanpa barang ganda, dan membatalkan berurutan", async () => {
  expect((await call(POST, { ...rfq, dueDate: "2000-01-01" })).status).toBe(400);
  const created = await call(POST, rfq);
  expect(created.status).toBe(201);
  expect((await created.json()).data.numbers[0]).toMatch(/^0001\/RFQ-MBL\//);
  expect((await call(POST, rfq)).status).toBe(409);

  expect((await call(POST, { ...po, items: [{ itemId: "a", harga: 0 }] })).status).toBe(400);
  expect((await call(POST, po)).status).toBe(201);
  expect((await call(POST, { ...po, vendorName: "PT Dua" })).status).toBe(409);

  // Database palsu tidak memberi _id.
  fake.data.purchase_letters.forEach((l, i) => (l._id = String(i + 1).padStart(24, "0")));
  const letters: { _id: string; type: string; vendor: { name: string } }[] = (await list()).letters;
  const id = (type: string) => letters.find((l) => l.type === type && l.vendor.name === "PT Satu")!._id;
  expect((await call(PATCH, { id: id("RFQ") })).status).toBe(409);
  expect((await call(PATCH, { id: id("PO") })).status).toBe(200);
  expect((await call(PATCH, { id: id("RFQ") })).status).toBe(200);
});

it("memisahkan RFQ dan PO per bendera barang", async () => {
  await fake.db().collection("procurements").insertOne({
    code: "PGD-2",
    status: "DEAL",
    sphNumber: null,
    updatedAt: new Date(),
    items: [{ itemId: "m", bendera: "mabel" }, { itemId: "r", bendera: "ardit" }],
    prs: [{ prNumber: "PR-3", status: "DISETUJUI", items: [{ itemId: "m", nama: "Meja", qty: 1 }, { itemId: "r", nama: "Rak", qty: 1 }] }],
  });
  const numbers = async (body: unknown) => (await (await call(POST, body)).json()).data.numbers as string[];
  expect(await numbers({ ...rfq, prNumber: "PR-3", vendors: [{ name: "PT Tiga" }] })).toEqual([
    expect.stringContaining("RFQ-MBL"),
    expect.stringContaining("RFQ-ARD"),
  ]);
  const items = [{ itemId: "m", harga: 10 }, { itemId: "r", harga: 20 }];
  expect(await numbers({ ...po, prNumber: "PR-3", vendorName: "PT Tiga", items })).toEqual([
    expect.stringContaining("PO-MBL"),
    expect.stringContaining("PO-ARD"),
  ]);
});
