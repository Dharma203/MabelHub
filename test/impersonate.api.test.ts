/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET, POST } from "@/app/api/auth/impersonate/route";
import { POST as STOP } from "@/app/api/auth/impersonate/stop/route";
import { signSession, verifySession, type SessionPayload } from "@/lib/jwt";

let db: FakeDb;

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  getDbName: () => "test",
  default: Promise.resolve({ db: () => db }),
}));

const ADMIN_ID = "64b000000000000000000001";
const SALES_ID = "64b000000000000000000002";
const LEADER_ID = "64b000000000000000000003";
const OFF_ID = "64b000000000000000000004";
const SA2_ID = "64b000000000000000000005";

const superadmin: SessionPayload = { userId: ADMIN_ID, role: "SUPERADMIN", username: "root", fullName: "Root" };
const salesSession: SessionPayload = { userId: SALES_ID, role: "SALES", username: "sales", fullName: "Sales Satu" };

const cookie = (token: string, origin?: string) =>
  `session=${token}${origin ? `; session_origin=${origin}` : ""}`;
const req = (method: string, headers: Record<string, string>, body?: unknown) =>
  new Request("http://test/api/auth/impersonate", { method, headers, body: body ? JSON.stringify(body) : undefined });
const setCookies = (res: Response) => res.headers.getSetCookie();

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret";
});

beforeEach(() => {
  db = createFakeDb({
    users: [
      { _id: ADMIN_ID, role: "SUPERADMIN", username: "root", fullName: "Root", isActive: true, passwordHash: "x" },
      { _id: SALES_ID, role: "SALES", username: "sales", fullName: "Sales Satu", isActive: true, passwordHash: "x" },
      { _id: LEADER_ID, role: "LEADER_SPECIALIST", username: "leader", fullName: "Leader Satu", isActive: true, passwordHash: "x" },
      { _id: OFF_ID, role: "SALES", username: "off", fullName: "Nonaktif", isActive: false, passwordHash: "x" },
      { _id: SA2_ID, role: "SUPERADMIN", username: "root2", fullName: "Root Dua", isActive: true, passwordHash: "x" },
    ],
    impersonation_logs: [],
  });
});

describe("GET /api/auth/impersonate", () => {
  it("menolak tanpa login dan selain superadmin", async () => {
    expect((await GET(req("GET", {}))).status).toBe(401);
    expect((await GET(req("GET", { cookie: cookie(signSession(salesSession)) }))).status).toBe(403);
  });

  it("memberi akun aktif non-superadmin tanpa hash", async () => {
    const res = await GET(req("GET", { cookie: cookie(signSession(superadmin)) }));
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.map((u: { username: string }) => u.username).sort()).toEqual(["leader", "sales"]);
    expect(JSON.stringify(data)).not.toContain("passwordHash");
  });
});

describe("POST /api/auth/impersonate", () => {
  const start = (userId: unknown, token = signSession(superadmin)) =>
    POST(req("POST", { cookie: cookie(token) }, { userId }));

  it("menolak selain superadmin", async () => {
    expect((await start(LEADER_ID, signSession(salesSession))).status).toBe(403);
  });

  it("menolak id tidak valid, tidak ada, nonaktif, atau sesama superadmin", async () => {
    expect((await start("abc")).status).toBe(400);
    expect((await start("64b0000000000000000000ff")).status).toBe(404);
    expect((await start(OFF_ID)).status).toBe(409);
    expect((await start(SA2_ID)).status).toBe(409);
  });

  it("mengganti sesi ke target, menyimpan sesi asal, dan mencatat log", async () => {
    const original = signSession(superadmin);
    const res = await start(SALES_ID, original);
    expect(res.status).toBe(200);

    const cookies = setCookies(res);
    const session = cookies.find((c) => c.startsWith("session="))!;
    const origin = cookies.find((c) => c.startsWith("session_origin="))!;
    expect(session).toMatch(/HttpOnly/i);
    expect(origin).toContain(original);

    const token = session.split(";")[0].slice("session=".length);
    const payload = verifySession(token)!;
    expect(payload).toMatchObject({ userId: SALES_ID, role: "SALES", impersonatedBy: { userId: ADMIN_ID } });

    const logs = await db.collection("impersonation_logs").find({}).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ adminId: ADMIN_ID, targetId: SALES_ID, targetRole: "SALES" });
  });

  it("tidak boleh bersarang saat sudah Login As", async () => {
    const nested = signSession({ ...superadmin, impersonatedBy: { userId: ADMIN_ID, username: "root", fullName: "Root" } });
    expect((await start(LEADER_ID, nested)).status).toBe(409);
  });
});

describe("POST /api/auth/impersonate/stop", () => {
  const impersonated = (): SessionPayload => ({
    ...salesSession,
    impersonatedBy: { userId: ADMIN_ID, username: "root", fullName: "Root" },
  });

  it("menolak tanpa login dan saat tidak sedang Login As", async () => {
    expect((await STOP(req("POST", {}))).status).toBe(401);
    expect((await STOP(req("POST", { cookie: cookie(signSession(superadmin)) }))).status).toBe(409);
  });

  it("memulihkan sesi superadmin dari cookie asal", async () => {
    const original = signSession(superadmin);
    const res = await STOP(req("POST", { cookie: cookie(signSession(impersonated()), original) }));
    expect(res.status).toBe(200);
    const cookies = setCookies(res);
    expect(cookies.find((c) => c.startsWith("session="))).toContain(original);
    expect(cookies.find((c) => c.startsWith("session_origin="))).toMatch(/Max-Age=0/i);
  });

  it("menghapus sesi bila cookie asal hilang atau milik orang lain", async () => {
    const token = signSession(impersonated());
    const other = signSession({ ...superadmin, userId: SA2_ID });
    for (const origin of [undefined, other, signSession(salesSession)]) {
      const res = await STOP(req("POST", { cookie: cookie(token, origin) }));
      expect(res.status).toBe(401);
      expect(setCookies(res).find((c) => c.startsWith("session="))).toMatch(/Max-Age=0/i);
    }
  });
});
