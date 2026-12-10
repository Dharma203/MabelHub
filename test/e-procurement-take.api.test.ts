/**
 * @jest-environment node
 */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

const ADMIN = {
  ok: true as const,
  session: { userId: "u1", role: "ADMIN", username: "admin", fullName: "Admin Uji" },
};
let mockGate: typeof ADMIN | { ok: false; status: number; error: string } = ADMIN;
jest.mock("@/lib/auth-server", () => ({
  assertAdminOrSuperadmin: () => mockGate,
  assertEProcAdmin: () => mockGate,
}));

const mockHolder: { client: unknown } = { client: undefined };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
      return Promise.resolve(mockHolder.client).then(res, rej);
    },
  },
  getDbName: () => "test",
}));

import * as takeRoute from "../src/app/api/e-procurement/requests/[requestId]/take/route";

const take = (requestId: string) =>
  takeRoute.POST(new Request("http://localhost", { method: "POST" }), {
    params: Promise.resolve({ requestId }),
  });

let fake: FakeDb;
const doc = (requestId: string, takenByAdminId: string | null) => ({
  requestId,
  takenByAdminId,
  takenByAdminName: null,
  takenAt: null,
  requestor: "Rina",
});

beforeEach(() => {
  fake = createFakeDb({
    eproc_requests: [doc("R-1", null), doc("R-2", "u9")],
  });
  mockHolder.client = { db: fake.db };
  mockGate = ADMIN;
});

describe("POST take request", () => {
  it("mengembalikan dokumen hasil update, bukan 409 palsu", async () => {
    const res = await take("R-1");
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data.requestId).toBe("R-1");
    expect(body.data.takenByAdminId).toBe("u1");
    expect(body.data.takenByAdminName).toBe("Admin Uji");
    expect(body.data._id).toBeUndefined();
    expect(fake.data.eproc_requests[0].takenByAdminId).toBe("u1");
  });

  it("request milik admin lain ditolak 409 tanpa mengubah data", async () => {
    const res = await take("R-2");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/sudah diambil/);
    expect(fake.data.eproc_requests[1].takenByAdminId).toBe("u9");
  });

  it("request tidak ada tetap 409", async () => {
    const res = await take("R-TIDAK-ADA");
    expect(res.status).toBe(409);
  });

  it("pengambilan kedua oleh sesi yang sama juga 409 (lock bekerja)", async () => {
    expect((await take("R-1")).status).toBe(200);
    expect((await take("R-1")).status).toBe(409);
  });

  it("tanpa sesi admin: 403", async () => {
    mockGate = { ok: false, status: 403, error: "ADMIN/SUPERADMIN only" };
    const res = await take("R-1");
    expect(res.status).toBe(403);
    expect(fake.data.eproc_requests[0].takenByAdminId).toBeNull();
  });
});
