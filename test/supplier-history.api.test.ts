/** @jest-environment node */
import { ObjectId } from "mongodb";

import { GET as getHistory } from "@/app/api/supplier/[id]/history/route";
import { PUT } from "@/app/api/supplier/[id]/route";
import { diffSupplier } from "@/lib/supplier-history";

import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

let fake: FakeDb;
let role = "ADMIN_SPECIALIST";
const id = new ObjectId();

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => {
  const session = () => ({ userId: "u1", fullName: "Ani", role });
  return {
    assertLoggedIn: () => ({ ok: true, session: session() }),
    assertRole: (_req: Request, allowed: string[]) =>
      allowed.includes(role) ? { ok: true, session: session() } : { ok: false, status: 403, error: "FORBIDDEN" },
    assertSuperadmin: () => (role === "SUPERADMIN" ? { ok: true, session: session() } : { ok: false, status: 403, error: "FORBIDDEN" }),
  };
});

const vendor = { perusahaan: "MABEL SOLUSI MANDIRI", name: "CV Maju", tahun: "2025", kategori: "MEUBELAIR", is_top: false };
const put = (body: object) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id: String(id) }) });
const history = async () =>
  (await (await getHistory(new Request("http://x"), { params: Promise.resolve({ id: String(id) }) })).json()).data;

beforeEach(() => {
  role = "ADMIN_SPECIALIST";
  fake = createFakeDb({ supplier: [{ _id: String(id), ...vendor, deleted_at: null }] });
});

describe("riwayat vendor", () => {
  it("diffSupplier hanya mengembalikan field yang berubah", () => {
    expect(diffSupplier({ ...vendor, sumber: null } as never, { ...vendor, name: "CV Baru", sumber: null, kategori: "MEUBELAIR", pic_name: null, no_telepon: null, alamat: null, is_top: false, tahun_top: null })).toEqual(["name"]);
  });

  it("Admin Specialist boleh mengubah dan tiap perubahan menambah versi berisi data lengkap", async () => {
    expect((await put({ ...vendor, pic_name: "Budi" })).status).toBe(200);
    expect((await put({ ...vendor, pic_name: "Budi", no_telepon: "0812" })).status).toBe(200);
    const rows = await history();
    expect(rows.map((r: { version: number }) => r.version)).toEqual([2, 1]);
    expect(rows[0]).toMatchObject({ action: "update", changed: ["no_telepon"], by: { name: "Ani" } });
    expect(rows[0].snapshot).toMatchObject({ name: "CV Maju", pic_name: "Budi", no_telepon: "0812" });
    expect(rows[1].changed).toEqual(["pic_name"]);
  });

  it("simpan tanpa perubahan tidak membuat versi", async () => {
    await put({ ...vendor });
    expect(await history()).toEqual([]);
  });

  it("menolak peran lain dan vendor yang tidak ada", async () => {
    role = "SALES";
    expect((await put(vendor)).status).toBe(403);
    role = "ADMIN_SPECIALIST";
    fake = createFakeDb({ supplier: [] });
    expect((await put(vendor)).status).toBe(404);
  });
});
