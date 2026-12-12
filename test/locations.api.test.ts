/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET } from "@/app/api/locations/route";

let fake: FakeDb;
let loggedIn = true;

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => (loggedIn ? { ok: true } : { ok: false, status: 401, error: "UNAUTHORIZED" }),
}));

beforeEach(() => {
  loggedIn = true;
  fake = createFakeDb({
    province: [{ _id: "p1", name: "JAWA BARAT", deleted_at: null }],
    location: [
      { _id: "l2", kode: "32.73", name: "KOTA BANDUNG", province_id: "p1", deleted_at: null },
      { _id: "l1", kode: "32.04", name: "KABUPATEN BANDUNG", province_id: "p1", deleted_at: null },
      { _id: "l3", kode: "32.99", name: "Sudah Dihapus", province_id: "p1", deleted_at: new Date() },
    ],
  });
});

const call = () => GET(new Request("http://localhost/api/locations"));

it("mengembalikan lokasi aktif urut kode dengan label nama, provinsi", async () => {
  const { data } = await (await call()).json();
  expect(data.map((l: { label: string }) => l.label)).toEqual([
    "KABUPATEN BANDUNG, PROVINSI JAWA BARAT",
    "KOTA BANDUNG, PROVINSI JAWA BARAT",
  ]);
});

it("menolak yang belum login", async () => {
  loggedIn = false;
  expect((await call()).status).toBe(401);
});
