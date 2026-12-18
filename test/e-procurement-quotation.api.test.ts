/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { GET, POST } from "@/app/api/e-procurement/requests/[requestId]/quotations/route";

let fake: FakeDb;
let role = "ADMIN";

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, allowed: string[]) =>
    allowed.includes(role)
      ? { ok: true, session: { userId: "u1", role } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

const done = (perusahaanAdminItem: string) => ({
  merek: "Barang",
  qty: 1,
  hargaPenawaran: 1000,
  statusBarangAdmin: "Done",
  perusahaanAdminItem,
});

const post = (requestId: string) =>
  POST(new Request("http://localhost", { method: "POST" }), {
    params: Promise.resolve({ requestId }),
  });

const numbers = async (requestId: string): Promise<string[]> =>
  (await (await post(requestId)).json()).data.map((d: { number: string }) => d.number);

beforeEach(() => {
  role = "ADMIN";
  fake = createFakeDb({
    eproc_requests: [
      { requestId: "REQ-1", items: [done("MABEL SOLUSI MANDIRI"), done("ARDIT SOLUSI NUSANTARA")] },
      { requestId: "REQ-2", items: [done("MABEL SOLUSI MANDIRI")] },
      { requestId: "REQ-3", items: [{ ...done("MABEL SOLUSI MANDIRI"), statusBarangAdmin: "Proses" }] },
    ],
  });
});

describe("POST /api/e-procurement/requests/[requestId]/quotations", () => {
  it("Sales tidak boleh mengakses request orang lain", async () => {
    role = "SALES";
    expect((await post("REQ-1")).status).toBe(403);
  });

  it("Leader hanya boleh menerbitkan untuk request miliknya atau timnya", async () => {
    role = "LEADER_SPECIALIST";
    fake = createFakeDb({
      teams: [{ leaderId: "u1", memberIds: ["s1"] }],
      eproc_requests: [
        { requestId: "REQ-T", createdBy: { userId: "s1" }, items: [done("MABEL SOLUSI MANDIRI")] },
        { requestId: "REQ-O", createdBy: { userId: "s9" }, items: [done("MABEL SOLUSI MANDIRI")] },
      ],
    });
    expect((await post("REQ-T")).status).toBe(200);
    expect((await post("REQ-O")).status).toBe(403);
  });

  it("Sales baru bisa mengunduh miliknya setelah RILIS SPH", async () => {
    role = "SALES";
    const own = { createdBy: { userId: "u1" }, items: [done("MABEL SOLUSI MANDIRI")] };
    fake = createFakeDb({
      eproc_requests: [
        { requestId: "REQ-W", ...own },
        { requestId: "REQ-R", statusAkhir: "RILIS SPH", ...own },
      ],
    });
    const get = (requestId: string) =>
      GET(new Request("http://localhost"), { params: Promise.resolve({ requestId }) });
    expect((await get("REQ-W")).status).toBe(409);
    expect((await post("REQ-W")).status).toBe(409);
    expect((await (await get("REQ-R")).json()).data.items).toHaveLength(1);
    expect((await post("REQ-R")).status).toBe(200);
  });

  it("404 bila request tidak ada", async () => {
    expect((await post("REQ-X")).status).toBe(404);
  });

  it("409 bila belum ada barang Done", async () => {
    expect((await post("REQ-3")).status).toBe(409);
  });

  it("memberi nomor berurutan lintas penyedia dan request", async () => {
    expect(await numbers("REQ-1")).toEqual([
      expect.stringMatching(/^00001\/SPH\/MBL\//),
      expect.stringMatching(/^00002\/SPH\/ARD\//),
    ]);
    expect(await numbers("REQ-2")).toEqual([expect.stringMatching(/^00003\/SPH\/MBL\//)]);
  });

  it("generate ulang memakai nomor yang sama", async () => {
    const first = await numbers("REQ-1");
    expect(await numbers("REQ-1")).toEqual(first);
    expect(fake.data.eproc_quotations).toHaveLength(2);
  });
});
