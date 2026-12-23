/** @jest-environment node */
import { ObjectId } from "mongodb";

import { createFakeDb } from "./helpers/fake-mongo";

const fake = createFakeDb();
let ok = true;

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertSuperadmin: () =>
    ok ? { ok: true, session: { userId: "u1" } } : { ok: false, status: 403, error: "FORBIDDEN" },
}));

import { GET, PATCH } from "@/app/api/sales-segment-mapping/route";

const salesId = new ObjectId();
const adminId = new ObjectId();
const leaderId = new ObjectId();
const patch = (body: unknown) =>
  PATCH(new Request("http://x/api/sales-segment-mapping", { method: "PATCH", body: JSON.stringify(body) }));
const list = async () => (await (await GET(new Request("http://x/api/sales-segment-mapping"))).json()).data;

beforeAll(async () => {
  await fake.db().collection("users").insertMany([
    { _id: String(salesId), fullName: "Sari", username: "sari", role: "SALES" },
    { _id: String(leaderId), fullName: "Zaki", username: "zaki", role: "LEADER_SALES" },
    { _id: String(adminId), fullName: "Adi", username: "adi", role: "ADMIN_SPECIALIST" },
  ]);
});

beforeEach(() => {
  ok = true;
});

it("menyimpan segmen ke field roleSegmen di data user", async () => {
  expect((await patch({ userId: String(salesId), roleSegmen: "b2b" })).status).toBe(200);
  const user = await fake.db().collection("users").findOne({ _id: String(salesId) });
  expect(user?.roleSegmen).toBe("B2B");
  const rows = await list();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ fullName: "Sari", roleSegmen: ["B2B"] });
});

it("segmen kosong menghapus mapping", async () => {
  await patch({ userId: String(salesId), roleSegmen: "B2G" });
  await patch({ userId: String(salesId), roleSegmen: "" });
  expect((await list())[0].roleSegmen).toEqual([]);
});

it("hanya Leader Sales yang boleh lebih dari satu segmen", async () => {
  expect((await patch({ userId: String(salesId), roleSegmen: ["B2B", "B2C"] })).status).toBe(400);
  expect((await patch({ userId: String(leaderId), roleSegmen: ["B2G", "B2B", "B2C"] })).status).toBe(200);
  const user = await fake.db().collection("users").findOne({ _id: String(leaderId) });
  expect(user?.roleSegmen).toEqual(["B2B", "B2C", "B2G"]);
});

it("menolak segmen tidak valid, user bukan sales, dan non-superadmin", async () => {
  expect((await patch({ userId: String(salesId), roleSegmen: "B2G-R1" })).status).toBe(400);
  expect((await patch({ userId: "bukan-id", roleSegmen: "B2B" })).status).toBe(400);
  expect((await patch({ userId: String(adminId), roleSegmen: "B2B" })).status).toBe(404);
  ok = false;
  expect((await patch({ userId: String(salesId), roleSegmen: "B2B" })).status).toBe(403);
});
