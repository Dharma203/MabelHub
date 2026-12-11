/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

let fake: FakeDb;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertSuperadmin: () => ({ ok: true, session: { role: "SUPERADMIN" } }),
}));
jest.mock("@/lib/roles", () => jest.requireActual("../src/lib/roles"));

import { POST } from "../src/app/api/category-mappings/rename/route";

const rename = (from: string, to: string) =>
  POST(new Request("http://localhost", { method: "POST", body: JSON.stringify({ from, to }) }));

beforeEach(() => {
  fake = createFakeDb({
    category_mappings: [
      { subKategori: "SMART TV", subKategoriKey: "smart tv", group: "ELEKTRONIK_HOME_USE" },
      { subKategori: "PRINTER", subKategoriKey: "printer", group: "ELEKTRONIK_OFFICE" },
    ],
    Parameters: [{ _id: "global", sub_kategori: ["SMART TV", "PRINTER"] }],
    eproc_requests: [
      {
        requestId: "A",
        items: [{ subKategori: "Smart  TV", qty: 2 }, { subKategori: "PRINTER", qty: 1 }],
      },
      { requestId: "B", items: [{ subKategori: "SMART TV BOX" }] },
    ],
  });
});

it("mengganti nama di pemetaan, Parameter, dan barang request", async () => {
  const res = await rename("SMART TV", "Televisi Pintar");
  expect(res.status).toBe(200);
  expect((await res.json()).data.updatedRequests).toBe(1);

  expect(fake.data.category_mappings[0]).toMatchObject({
    subKategori: "TELEVISI PINTAR",
    subKategoriKey: "televisi pintar",
    group: "ELEKTRONIK_HOME_USE",
  });
  expect(fake.data.Parameters[0].sub_kategori).toEqual(["TELEVISI PINTAR", "PRINTER"]);
  expect(fake.data.eproc_requests[0].items).toEqual([
    { subKategori: "TELEVISI PINTAR", qty: 2 },
    { subKategori: "PRINTER", qty: 1 },
  ]);
  // Nama yang hanya mirip tidak ikut berubah.
  expect(fake.data.eproc_requests[1].items[0].subKategori).toBe("SMART TV BOX");
});

it("menolak nama yang sudah dipakai tanpa mengubah data", async () => {
  expect((await rename("SMART TV", "printer")).status).toBe(409);
  expect(fake.data.eproc_requests[0].items[0].subKategori).toBe("Smart  TV");
});

it("menolak sub kategori yang tidak ada dan nama kosong", async () => {
  expect((await rename("KULKAS", "LEMARI ES")).status).toBe(404);
  expect((await rename("PRINTER", "   ")).status).toBe(400);
});
