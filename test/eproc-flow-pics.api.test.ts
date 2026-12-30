/**
 * @jest-environment node
 */
import { GET } from "@/app/api/e-procurement/requests/[requestId]/flow-pics/route";
import { createFakeDb } from "./helpers/fake-mongo";

const id = (n: number) => String(n).padStart(24, "0");
const mockDb = createFakeDb({
  eproc_requests: [{ requestId: "R1", createdBy: { userId: id(1) }, items: [] }],
  teams: [{ memberIds: [id(1)], specialistLeaderId: id(2) }],
  users: [
    { _id: id(2), role: "LEADER_SPECIALIST", fullName: "Lia" },
    { _id: id(3), role: "LEADER_SPECIALIST", fullName: "Leo" },
    { _id: id(4), role: "ADMIN_SPECIALIST", fullName: "Ani", specialistCategories: ["A"] },
    { _id: id(5), role: "ADMIN_SPECIALIST", fullName: "Budi", specialistCategories: ["A"] },
    { _id: id(6), role: "ADMIN_SPECIALIST", fullName: "Nonaktif", specialistCategories: ["A"], isActive: false },
  ],
});
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: Promise.resolve({ db: () => mockDb }), getDbName: () => "test" }));
jest.mock("@/lib/auth-server", () => ({ assertLoggedIn: () => ({ ok: true, session: { userId: "x", role: "SUPERADMIN" } }) }));

const call = (requestId: string) => GET(new Request("http://x"), { params: Promise.resolve({ requestId }) });

describe("GET flow-pics", () => {
  it("leader tim pemilik request dan calon PIC aktif per kategori", async () => {
    const res = await call("R1");
    expect(await res.json()).toEqual({ data: { leaders: ["Lia"], candidates: { A: ["Ani", "Budi"] } } });
  });
  it("404 bila request tidak ada", async () => {
    expect((await call("R9")).status).toBe(404);
  });
});
