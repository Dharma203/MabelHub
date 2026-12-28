/** @jest-environment node */
import { ObjectId } from "mongodb";

import { createFakeDb } from "./helpers/fake-mongo";

const fake = createFakeDb();
let role = "ADMIN_PROCUREMENT";

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, roles: readonly string[]) =>
    roles.includes(role)
      ? { ok: true, session: { userId: "u1", fullName: "Dewi" } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

import { GET, PATCH } from "@/app/api/harga-b2c/route";

const id = new ObjectId();
const patch = (body: unknown) =>
  PATCH(new Request("http://x/api/harga-b2c", { method: "PATCH", body: JSON.stringify(body) }));

beforeAll(async () => {
  await fake.db().collection("katalog_produk").insertOne({
    _id: String(id),
    namaProduk: "HDe AIO 24",
    kategori: "Main Product + Lainnya",
    hargaProduk: 100,
    hargaPartner: 60,
  });
});

beforeEach(() => {
  role = "ADMIN_PROCUREMENT";
});

it("menyimpan lalu menampilkan Harga B2C beserta pengubahnya", async () => {
  expect((await patch({ id: String(id), hargaB2C: "15.000.000" })).status).toBe(200);
  const json = await (await GET(new Request("http://x/api/harga-b2c?search=aio"))).json();
  expect(json.data[0]).toMatchObject({ id: String(id), hargaB2C: 15000000, hargaB2CUpdatedBy: "Dewi" });
  expect(json.pagination.total).toBe(1);
});

it("harga kosong menghapus Harga B2C", async () => {
  await patch({ id: String(id), hargaB2C: 5000 });
  await patch({ id: String(id), hargaB2C: "" });
  const json = await (await GET(new Request("http://x/api/harga-b2c"))).json();
  expect(json.data[0].hargaB2C).toBeUndefined();
});

it("menolak input tidak valid dan produk yang tidak ada", async () => {
  expect((await patch({ id: String(id), hargaB2C: -5 })).status).toBe(400);
  expect((await patch({ id: "bukan-id", hargaB2C: 5 })).status).toBe(400);
  expect((await patch({ id: String(new ObjectId()), hargaB2C: 5 })).status).toBe(404);
});

it("hanya Superadmin, Leader Project, dan Admin Procurement", async () => {
  role = "SALES";
  expect((await patch({ id: String(id), hargaB2C: 5 })).status).toBe(403);
  expect((await GET(new Request("http://x/api/harga-b2c"))).status).toBe(403);
  role = "LEADER_PROJECT";
  expect((await patch({ id: String(id), hargaB2C: 5 })).status).toBe(200);
});
