/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET, POST } from "@/app/api/admin-specialist-mappings/route";
import { DELETE, PUT } from "@/app/api/admin-specialist-mappings/[userId]/route";

let db: FakeDb;
let allowed = true;

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  getDbName: () => "test",
  default: Promise.resolve({ db: () => db }),
}));

jest.mock("@/lib/auth-server", () => ({
  assertSuperadmin: () =>
    allowed
      ? { ok: true, session: { userId: "sa", fullName: "Super", role: "SUPERADMIN" } }
      : { ok: false, status: 403, error: "Forbidden" },
}));

const URL_BASE = "http://test/api/admin-specialist-mappings";
const send = (body: unknown) => new Request(URL_BASE, { method: "POST", body: JSON.stringify(body) });
const context = (userId: string) => ({ params: Promise.resolve({ userId }) });
const list = async (search = "") => (await GET(new Request(`${URL_BASE}?${search}`))).json();

beforeEach(() => {
  allowed = true;
  db = createFakeDb({
    users: [
      { _id: "u1", role: "ADMIN_SPECIALIST", fullName: "Admin Office", username: "office", isActive: true },
      { _id: "u2", role: "ADMIN_SPECIALIST", fullName: "Admin Meubel", username: "meubel", isActive: true },
      { _id: "u3", role: "SALES", fullName: "Sales", username: "sales", isActive: true },
    ],
    admin_specialist_mappings: [],
  });
});

const valid = { userId: "u1", spesialisasiUtama: "ELEKTRONIK_OFFICE", otherSpesialisasi: ["ELEKTRONIK_HOME_USE"] };

describe("mapping admin spesialisasi", () => {
  it("menolak selain superadmin", async () => {
    allowed = false;
    expect((await GET(new Request(URL_BASE))).status).toBe(403);
    expect((await POST(send(valid))).status).toBe(403);
    expect((await PUT(send(valid), context("u1"))).status).toBe(403);
    expect((await DELETE(send({}), context("u1"))).status).toBe(403);
  });

  it("membuat mapping dan mengeluarkan admin dari daftar yang belum dipetakan", async () => {
    expect((await POST(send(valid))).status).toBe(201);

    const json = await list();
    expect(json.data).toEqual([expect.objectContaining({ ...valid, fullName: "Admin Office" })]);
    expect(json.unmappedAdmins.map((a: { userId: string }) => a.userId)).toEqual(["u2"]);
  });

  it("menolak input tidak valid, user bukan Admin Specialist, dan duplikat", async () => {
    expect((await POST(send({ ...valid, spesialisasiUtama: "X" }))).status).toBe(400);
    expect((await POST(send({ ...valid, otherSpesialisasi: ["ELEKTRONIK_OFFICE"] }))).status).toBe(400);
    expect((await POST(send({ ...valid, userId: "u3" }))).status).toBe(400);

    await POST(send(valid));
    expect((await POST(send(valid))).status).toBe(409);
  });

  it("mencari dan memfilter berdasarkan spesialisasi utama maupun other", async () => {
    await POST(send(valid));
    await POST(send({ userId: "u2", spesialisasiUtama: "MEUBELAIR", otherSpesialisasi: [] }));

    expect((await list()).data.map((r: { userId: string }) => r.userId)).toEqual(["u2", "u1"]);
    expect((await list("spesialisasi=ELEKTRONIK_HOME_USE")).data).toHaveLength(1);
    expect((await list("q=meubel")).data[0].userId).toBe("u2");
  });

  it("mengubah dan menghapus mapping", async () => {
    await POST(send(valid));

    const update = { spesialisasiUtama: "MEUBELAIR", otherSpesialisasi: [] };
    expect((await PUT(send(update), context("u1"))).status).toBe(200);
    expect((await list()).data[0]).toEqual(expect.objectContaining(update));
    expect((await PUT(send(update), context("u2"))).status).toBe(404);

    expect((await DELETE(send({}), context("u1"))).status).toBe(200);
    expect((await DELETE(send({}), context("u1"))).status).toBe(404);
  });
});
