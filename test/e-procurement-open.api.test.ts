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

import * as openRoute from "../src/app/api/e-procurement/requests/[requestId]/open/route";
import * as statusRoute from "../src/app/api/e-procurement/requests/[requestId]/status/route";

const open = (requestId: string) =>
  openRoute.POST(new Request("http://localhost", { method: "POST" }), {
    params: Promise.resolve({ requestId }),
  });

const setStatus = (requestId: string, status: string) =>
  statusRoute.POST(
    new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
    { params: Promise.resolve({ requestId }) },
  );

const isDate = (v: unknown) => Object.prototype.toString.call(v) === "[object Date]";

const baseDoc = (requestId: string, over: Record<string, unknown> = {}) => ({
  requestId,
  requestor: "Rina",
  pemohon: "PT A",
  statusUsulan: "Masuk",
  takenByAdminId: null,
  takenByAdminName: null,
  takenAt: null,
  draftingStartedAt: null,
  statusUsulanResolvedAt: null,
  ...over,
});

let fake: FakeDb;

beforeEach(() => {
  fake = createFakeDb({
    eproc_requests: [
      baseDoc("R-1"),
      baseDoc("R-2", {
        statusUsulan: "Drafting",
        takenByAdminId: "u9",
        takenByAdminName: "Admin Lain",
      }),
      baseDoc("R-3", { statusUsulan: "Done", takenByAdminId: "u1" }),
      baseDoc("R-4", {
        statusUsulan: "Drafting",
        takenByAdminId: "u1",
        draftingStartedAt: new Date("2026-12-08T00:00:00.000Z"),
      }),
      baseDoc("R-5", { statusUsulan: "Hold", takenByAdminId: "u1" }),
      baseDoc("R-6", { items: [{ subKategori: "Kursi" }] }),
      baseDoc("R-7", {
        statusUsulan: "Drafting",
        items: [{ subKategori: "Kursi" }],
        claims: { MEUBELAIR: { userId: "u9", fullName: "Admin Lain", draftingStartedAt: new Date() } },
      }),
    ],
    category_mappings: [{ subKategori: "Kursi", subKategoriKey: "kursi", group: "MEUBELAIR", aktif: true }],
  });
  mockGroups = null;
  mockHolder.client = { db: fake.db };
  mockGate = ADMIN;
});

describe("POST open request", () => {
  it("ADMIN membuka request: status Drafting tanpa mengklaim", async () => {
    const res = await open("R-1");
    expect(res.status).toBe(200);
    expect((await res.json()).data.statusUsulan).toBe("Drafting");
    expect(fake.data.eproc_requests[0].takenByAdminId).toBeNull();
  });

  it("Admin Specialist mengklaim kategorinya, sekali saja jam mulainya", async () => {
    mockGroups = ["MEUBELAIR"];
    const first = await open("R-6");
    expect(first.status).toBe(200);

    const body = await first.json();
    expect(body.data.statusUsulan).toBe("Drafting");
    expect(body.data.takenByAdminId).toBe("u1");
    expect(body.data.takenByAdminName).toBe("Admin Uji");
    expect(body.data._id).toBeUndefined();

    const claim = () => fake.data.eproc_requests[5].claims?.MEUBELAIR ?? fake.data.eproc_requests[5]["claims.MEUBELAIR"];
    const startedAt = claim().draftingStartedAt;
    expect(isDate(startedAt)).toBe(true);

    // Open kedua melanjutkan hitungan yang sama, tidak mereset jam mulai.
    const again = await open("R-6");
    expect(again.status).toBe(200);
    expect(new Date(claim().draftingStartedAt).getTime()).toBe(new Date(startedAt).getTime());
  });

  it("kategori yang dipegang specialist lain ditolak tanpa mengubah data", async () => {
    mockGroups = ["MEUBELAIR"];
    const res = await open("R-7");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/admin lain/);
    expect(fake.data.eproc_requests[6].claims.MEUBELAIR.userId).toBe("u9");
  });

  it("request Done tidak bisa dibuka lagi", async () => {
    const res = await open("R-3");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/done/);
  });

  it("request tidak ditemukan: 404", async () => {
    expect((await open("R-TIDAK-ADA")).status).toBe(404);
  });

  it("tanpa sesi admin: 403", async () => {
    mockGate = { ok: false, status: 403, error: "ADMIN/SUPERADMIN only" };
    expect((await open("R-1")).status).toBe(403);
    expect(fake.data.eproc_requests[0].takenByAdminId).toBeNull();
  });
});

describe("POST status request", () => {
  it("Drafting ke Hold mencatat waktu selesai", async () => {
    const res = await setStatus("R-4", "Hold");
    expect(res.status).toBe(200);
    expect((await res.json()).data.statusUsulan).toBe("Hold");
    expect(isDate(fake.data.eproc_requests[3].statusUsulanResolvedAt)).toBe(true);
  });

  it("Hold ke Drafting menghapus waktu selesai", async () => {
    fake.data.eproc_requests[4].statusUsulanResolvedAt = new Date();
    const res = await setStatus("R-5", "Drafting");
    expect(res.status).toBe(200);
    expect((await res.json()).data.statusUsulan).toBe("Drafting");
    expect(fake.data.eproc_requests[4].statusUsulanResolvedAt).toBeNull();
  });

  it("Cancel dari Drafting diizinkan dan final", async () => {
    expect((await setStatus("R-4", "Cancel")).status).toBe(200);
    expect(fake.data.eproc_requests[3].statusUsulan).toBe("Cancel");
    expect((await setStatus("R-4", "Drafting")).status).toBe(409);
  });

  it("Done tidak bisa diubah dari halaman detail", async () => {
    expect((await setStatus("R-3", "Hold")).status).toBe(409);
  });

  it("status di luar daftar ditolak 400", async () => {
    expect((await setStatus("R-4", "Proses")).status).toBe(400);
    expect((await setStatus("R-4", "ngawur")).status).toBe(400);
  });

  it("specialist tanpa klaim tidak bisa mengubah status: 403", async () => {
    mockGroups = ["MEUBELAIR"];
    const res = await setStatus("R-7", "Cancel");
    expect(res.status).toBe(403);
    expect(fake.data.eproc_requests[6].statusUsulan).toBe("Drafting");
  });

  it("request tidak ditemukan: 404", async () => {
    expect((await setStatus("R-TIDAK-ADA", "Hold")).status).toBe(404);
  });
});
