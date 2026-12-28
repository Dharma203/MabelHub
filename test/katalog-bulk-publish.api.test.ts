/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET } from "@/app/api/katalog-produk/route";
import { POST } from "@/app/api/katalog-produk/bulk-publish/route";

let fake: FakeDb;
let role = "ADMIN";

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => ({ ok: true, session: { userId: "a".repeat(24), role } }),
}));

const id = (c: string) => c.repeat(24);
const publish = (body: unknown) => POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }));
const drafts = () => fake.data.katalog_produk.filter((p) => p.statusDraf).map((p) => p._id);

beforeEach(() => {
  role = "ADMIN";
  fake = createFakeDb({
    katalog_produk: [
      { _id: id("a"), namaProduk: "Meja A", kategori: "Meubelair", merek: "Novin", hargaProduk: 100, statusDraf: true },
      { _id: id("b"), namaProduk: "Kursi B", kategori: "Meubelair", merek: "Donati", hargaProduk: 500, statusDraf: true },
      { _id: id("c"), namaProduk: "Genset C", kategori: "Main Product", merek: "Mabo", hargaProduk: 900, statusDraf: true },
      { _id: id("d"), namaProduk: "Meja D", kategori: "Meubelair", merek: "Novin", hargaProduk: 100, statusDraf: false, updatedAt: "lama" },
    ],
  });
});

describe("publikasi massal katalog", () => {
  it("mengaktifkan hanya draf yang dipilih", async () => {
    const res = await publish({ ids: [id("a"), id("d")] });
    expect(res.status).toBe(200);
    expect((await res.json()).count).toBe(1);
    expect(drafts()).toEqual([id("b"), id("c")]);
    expect(fake.data.katalog_produk[3].updatedAt).toBe("lama");
  });

  it("mengaktifkan semua draf yang cocok dengan filter, sama dengan daftar yang tampil", async () => {
    const list = await GET(new Request("http://localhost?status=draft&kategori=Meubelair&minHarga=200"));
    expect((await list.json()).total).toBe(1);
    const res = await publish({ all: true, filters: { kategori: "Meubelair", minHarga: "200" } });
    expect((await res.json()).count).toBe(1);
    expect(drafts()).toEqual([id("a"), id("c")]);
  });

  it("filter kosong mengaktifkan semua draf dan status dari klien diabaikan", async () => {
    const res = await publish({ all: true, filters: { status: "all" } });
    expect((await res.json()).count).toBe(3);
    expect(fake.data.katalog_produk[3].updatedAt).toBe("lama");
  });

  it.each([[{}], [{ ids: [] }], [{ ids: ["bukan-id"] }], [{ all: true }], [null], [{ ids: Array(1001).fill(id("a")) }]])(
    "menolak input tidak valid %#",
    async (body) => {
      expect((await publish(body)).status).toBe(400);
      expect(drafts()).toHaveLength(3);
    },
  );

  it("menolak selain Admin dan Superadmin", async () => {
    role = "SALES";
    expect((await publish({ ids: [id("a")] })).status).toBe(403);
    expect(drafts()).toHaveLength(3);
  });
});
