/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { PUT } from "@/app/api/e-procurement/requests/[requestId]/admin-response/route";

let fake: FakeDb;
let session = { userId: "adm", role: "ADMIN", username: "adm", fullName: "Admin" };

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({ assertLoggedIn: () => ({ ok: true, session }) }));

const put = (body: unknown) =>
  PUT(new Request("http://localhost", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ requestId: "R-1" }) });
const saved = () => fake.data.eproc_requests[0];

beforeEach(() => {
  session = { userId: "adm", role: "ADMIN", username: "adm", fullName: "Admin" };
  fake = createFakeDb({
    category_mappings: [],
    notifications: [],
    teams: [],
    users: [],
    eproc_requests: [
      {
        requestId: "R-1",
        takenByAdminId: "adm",
        statusAkhir: "RILIS SPH",
        items: [{ id: "a", merek: "TV", qty: 1, statusBarangAdmin: "Done", statusApprovalItem: "Approve" }],
      },
    ],
  });
});

it("simpan Admin tidak menghapus status akhir dari Leader", async () => {
  expect((await put({ statusAkhir: "", items: saved().items })).status).toBe(200);
  expect(saved().statusAkhir).toBe("RILIS SPH");
});

it("status akhir Admin tetap bisa menggantinya", async () => {
  expect((await put({ statusAkhir: "Rilis Kontrak", items: saved().items })).status).toBe(200);
  expect(saved().statusAkhir).toBe("Rilis Kontrak");
});

it("penilaian Leader tidak tertimpa salinan usang atau suntikan klien", async () => {
  const stale = [{ id: "a", merek: "TV", qty: 1, statusBarangAdmin: "Done", statusApprovalItem: "Cancel" }];
  expect((await put({ items: stale })).status).toBe(200);
  expect(saved().items[0].statusApprovalItem).toBe("Approve");

  fake.data.eproc_requests[0].items[0].statusApprovalItem = undefined;
  expect((await put({ items: [{ id: "a", statusBarangAdmin: "Done", statusApprovalItem: "Approve" }] })).status).toBe(200);
  expect(saved().items[0].statusApprovalItem).toBeUndefined();
});
