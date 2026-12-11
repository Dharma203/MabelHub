/**
 * @jest-environment node
 */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

const HOME = "507f1f77bcf86cd799439011";
const OFFICE = "507f1f77bcf86cd799439012";

const mockSession = { userId: HOME, role: "ADMIN_SPECIALIST", username: "home", fullName: "Home" };
const mockGate = () => ({ ok: true as const, session: mockSession });
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => mockGate(),
  assertEProcAdmin: () => mockGate(),
  assertRole: () => mockGate(),
}));

jest.mock("jose", () => ({
  jwtVerify: jest.fn(async () => {
    throw new Error("token tidak valid");
  }),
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

jest.mock("@/lib/api-helpers", () => ({ toObjectId: (v: string) => v }));

import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import * as list from "../src/app/api/e-procurement/requests/route";
import * as detail from "../src/app/api/e-procurement/requests/[requestId]/detail/route";
import * as history from "../src/app/api/e-procurement/requests/[requestId]/history/route";
import * as photos from "../src/app/api/e-procurement/requests/[requestId]/brand-photos/route";
import * as takeover from "../src/app/api/e-procurement/requests/[requestId]/takeover/route";
import * as open from "../src/app/api/e-procurement/requests/[requestId]/open/route";

const mapping = (subKategori: string, group: string, picUtamaId: string | null = null) => ({
  subKategori,
  subKategoriKey: subKategori.toLowerCase(),
  group,
  picUtamaId,
  aktif: true,
});

let fake: FakeDb;
beforeEach(() => {
  mockSession.userId = HOME;
  mockSession.role = "ADMIN_SPECIALIST";
  fake = createFakeDb({
    users: [
      { _id: HOME, role: "ADMIN_SPECIALIST", isActive: true, specialistCategories: ["ELEKTRONIK_HOME_USE"] },
      { _id: OFFICE, role: "ADMIN_SPECIALIST", isActive: true, specialistCategories: ["ELEKTRONIK_OFFICE"] },
    ],
    category_mappings: [
      mapping("SMART TV", "ELEKTRONIK_HOME_USE", HOME),
      mapping("PRINTER", "ELEKTRONIK_OFFICE", OFFICE),
      mapping("KURSI", "MEUBELAIR"),
    ],
    teams: [{ leaderId: "leader", memberIds: ["sales-1"] }],
    eproc_requests: [
      { requestId: "HOME", items: [{ subKategori: "SMART TV" }], brandPhotos: {} },
      { requestId: "MEBEL", items: [{ subKategori: "KURSI" }], brandPhotos: {} },
      { requestId: "CAMPUR", items: [{ subKategori: "SMART TV" }, { subKategori: "KURSI" }] },
      { requestId: "BUATAN", items: [{ subKategori: "KURSI" }], createdBy: { userId: HOME } },
    ],
    eproc_history: [{ requestId: "MEBEL", action: "x" }],
  });
  // history memakai .sort() pada cursor; fake sudah mendukungnya.
  mockHolder.client = { db: fake.db };
});

const ctx = (requestId: string) => ({ params: Promise.resolve({ requestId }) });
const req = (path = "") => new Request(`http://localhost/api/e-procurement/requests${path}`);

type Row = { requestId: string; items: Array<{ subKategori: string }> };

describe("isolasi kategori Admin Specialist", () => {
  it("list tanpa paginated=1 tidak memuat request atau barang kategori lain", async () => {
    const body: { data: Row[] } = await (await list.GET(req("?mode=all"))).json();
    expect(body.data.map((r) => r.requestId).sort()).toEqual(["BUATAN", "CAMPUR", "HOME"]);
    const campur = body.data.find((r) => r.requestId === "CAMPUR");
    expect(campur?.items.map((i) => i.subKategori)).toEqual(["SMART TV"]);
  });

  it("role lain tetap menerima seluruh list", async () => {
    mockSession.role = "ADMIN";
    const body = await (await list.GET(req("?mode=all"))).json();
    expect(body.data).toHaveLength(4);
  });

  it.each([
    ["detail", detail.GET],
    ["history", history.GET],
    ["brand-photos", photos.GET],
  ])("%s menolak kategori lain dan mengizinkan kategori sendiri", async (_name, GET) => {
    expect((await GET(req(), ctx("MEBEL"))).status).toBe(403);
    expect((await GET(req(), ctx("HOME"))).status).toBe(200);
    expect((await GET(req(), ctx("BUATAN"))).status).toBe(200);
  });
});

describe("Sales dan Leader dibatasi per pemilik", () => {
  beforeEach(() => {
    fake.data.eproc_requests.splice(
      0,
      Infinity,
      { requestId: "S1", items: [], createdBy: { userId: "sales-1" } },
      { requestId: "S2", items: [], createdBy: { userId: "sales-2" } },
      { requestId: "L", items: [], assignedTo: { userId: "leader" } },
    );
  });
  const ids = async () => {
    const body: { data: Row[] } = await (await list.GET(req("?mode=all"))).json();
    return body.data.map((r) => r.requestId).sort();
  };

  it("sales hanya melihat miliknya", async () => {
    Object.assign(mockSession, { userId: "sales-1", role: "SALES" });
    expect(await ids()).toEqual(["S1"]);
    expect((await history.GET(req(), ctx("S2"))).status).toBe(403);
    expect((await photos.GET(req(), ctx("S2"))).status).toBe(403);
  });

  it("leader melihat miliknya dan timnya", async () => {
    Object.assign(mockSession, { userId: "leader", role: "LEADER" });
    expect(await ids()).toEqual(["L", "S1"]);
    expect((await history.GET(req(), ctx("S2"))).status).toBe(403);
  });
});

describe("PIC backup Elektronik", () => {
  /** Request Home Use yang dilihat admin Office. */
  const asOffice = (over: Record<string, unknown> = {}) => {
    mockSession.userId = OFFICE;
    mockSession.fullName = "Office";
    fake.data.eproc_requests.splice(0, Infinity, {
      requestId: "TV",
      statusUsulan: "Masuk",
      tanggalSubmit: new Date().toISOString(),
      items: [{ subKategori: "SMART TV" }],
      ...over,
    });
  };
  const take = () =>
    takeover.POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ group: "ELEKTRONIK_HOME_USE" }),
      }),
      ctx("TV"),
    );
  const lama = { tanggalSubmit: "2026-12-01T01:00:00.000Z" };

  it("bisa melihat request subgrup lain, tapi hanya sebagai penonton", async () => {
    asOffice();
    const body = await (await detail.GET(req(), ctx("TV"))).json();
    expect(body.data.items).toHaveLength(1);
    expect(body.data.viewOnly).toBe(true);
    expect(body.data.backupActions).toMatchObject([{ type: "take", allowed: false }]);
  });

  it("Open tidak mengklaim kategori backup", async () => {
    asOffice();
    expect((await open.POST(req(), ctx("TV"))).status).toBe(403);
    expect(fake.data.eproc_requests[0].claims).toBeUndefined();
  });

  it("belum 4 jam kerja dan PIC utama aktif: ditolak", async () => {
    asOffice();
    expect((await take()).status).toBe(409);
  });

  it("lewat 4 jam kerja: boleh diambil dan tercatat di riwayat", async () => {
    asOffice(lama);
    expect((await take()).status).toBe(200);
    expect(fake.data.eproc_requests[0].claims.ELEKTRONIK_HOME_USE.userId).toBe(OFFICE);
    expect(fake.data.eproc_history.at(-1).action).toMatch(/backup/);
  });

  it("PIC utama nonaktif: boleh diambil tanpa menunggu", async () => {
    asOffice();
    fake.data.users[0].isActive = false;
    expect((await take()).status).toBe(200);
  });

  it("klaim orang lain bisa diambil alih kapan saja", async () => {
    asOffice({
      claims: {
        ELEKTRONIK_HOME_USE: { userId: HOME, fullName: "Home", takenAt: new Date(), draftingStartedAt: new Date() },
      },
    });
    expect((await take()).status).toBe(200);
    expect(fake.data.eproc_history.at(-1).action).toBe("Mengambil alih ELEKTRONIK HOME USE dari Home");
  });

  it("admin di luar keluarga Elektronik ditolak", async () => {
    asOffice(lama);
    fake.data.users[1].specialistCategories = ["MEUBELAIR"];
    expect((await take()).status).toBe(403);
    expect((await detail.GET(req(), ctx("TV"))).status).toBe(403);
  });
});

describe("kategori tambahan", () => {
  it("Admin Specialist melihat dan bisa mengklaim request dari kategori buatan", async () => {
    mockSession.userId = OFFICE;
    fake.data.users[1].specialistCategories = ["ALAT_TULIS"];
    fake.data.specialist_categories = [{ key: "ALAT_TULIS" }];
    fake.data.category_mappings.push(mapping("PULPEN", "ALAT_TULIS", OFFICE));
    fake.data.eproc_requests.splice(0, Infinity, {
      requestId: "ATK",
      statusUsulan: "Masuk",
      items: [{ subKategori: "PULPEN" }],
    });

    expect((await open.POST(req(), ctx("ATK"))).status).toBe(200);
    expect(fake.data.eproc_requests[0].claims.ALAT_TULIS.userId).toBe(OFFICE);
  });
});

describe("middleware: file unggahan tidak publik", () => {
  const status = async (path: string) =>
    (await middleware(new NextRequest(`http://localhost${path}`))).status;

  it("API berakhiran ekstensi gambar tetap butuh sesi", async () => {
    expect(await status("/api/uploads/e-procurement/a.jpg")).toBe(401);
    expect(await status("/api/e-procurement/requests/x.csv")).toBe(401);
  });

  it("akses statis ke foto e-procurement dialihkan ke login", async () => {
    expect(await status("/uploads/e-procurement/a.jpg")).toBe(307);
  });

  it("aset publik biasa tetap lolos", async () => {
    expect(await status("/logo.png")).toBe(200);
  });
});
