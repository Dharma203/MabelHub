/**
 * @jest-environment node
 */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

const ADMIN = {
  ok: true as const,
  session: { userId: "u1", role: "ADMIN", username: "admin", fullName: "Admin Uji" },
};
let mockGate: typeof ADMIN | { ok: false; status: number; error: string } = ADMIN;
/** null = ADMIN/SUPERADMIN; berisi kategori = Admin Specialist. */
let mockGroups: string[] | null = null;
jest.mock("@/lib/specialist-scope", () => ({
  specialistScope: async () => ({ groups: mockGroups, subKategori: null, backupRules: [], activeSpecialistIds: [] }),
}));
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
const doc = (requestId: string, claimedBy?: string) => ({
  requestId,
  takenByAdminId: claimedBy ?? null,
  takenByAdminName: null,
  takenAt: null,
  requestor: "Rina",
  items: [{ subKategori: "Kursi" }],
  ...(claimedBy ? { claims: { MEUBELAIR: { userId: claimedBy, fullName: "Admin Lain" } } } : {}),
});

beforeEach(() => {
  fake = createFakeDb({
    eproc_requests: [doc("R-1"), doc("R-2", "u9")],
    category_mappings: [{ subKategori: "Kursi", subKategoriKey: "kursi", group: "MEUBELAIR", aktif: true }],
  });
  mockHolder.client = { db: fake.db };
  mockGate = ADMIN;
  mockGroups = ["MEUBELAIR"];
});

describe("POST take request", () => {
  it("Admin Specialist mengklaim kategori yang masih bebas", async () => {
    const res = await take("R-1");
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data.requestId).toBe("R-1");
    expect(body.data.takenByAdminId).toBe("u1");
    expect(body.data.takenByAdminName).toBe("Admin Uji");
    expect(body.data._id).toBeUndefined();
    expect(fake.data.eproc_requests[0].takenByAdminId).toBe("u1");
  });

  it("kategori milik admin lain ditolak 409 tanpa mengubah data", async () => {
    const res = await take("R-2");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/sudah diambil/);
    expect(fake.data.eproc_requests[1].takenByAdminId).toBe("u9");
  });

  it("request tanpa kategori admin ini: 403", async () => {
    mockGroups = ["MAIN_PRODUCT_DAN_LAINNYA"];
    expect((await take("R-1")).status).toBe(403);
  });

  it("request tidak ada: 404", async () => {
    expect((await take("R-TIDAK-ADA")).status).toBe(404);
  });

  it("ADMIN tidak mengklaim: data tidak berubah", async () => {
    mockGroups = null;
    expect((await take("R-1")).status).toBe(200);
    expect(fake.data.eproc_requests[0].takenByAdminId).toBeNull();
  });

  it("tanpa sesi admin: 403", async () => {
    mockGate = { ok: false, status: 403, error: "ADMIN/SUPERADMIN only" };
    const res = await take("R-1");
    expect(res.status).toBe(403);
    expect(fake.data.eproc_requests[0].takenByAdminId).toBeNull();
  });
});
