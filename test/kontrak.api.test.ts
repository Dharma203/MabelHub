/** @jest-environment node */
import { createFakeDb } from "./helpers/fake-mongo";

const A = "a".repeat(24);
const B = "b".repeat(24);
const fake = createFakeDb({
  procurements: [
    { _id: A, code: "K-A", status: "BELUM", sphNumber: "1", updatedAt: new Date(), projectDocumentations: [] },
    { _id: B, code: "K-B", status: "DEAL", sphNumbers: ["2"], kontrak: { nomor: "N-1", tanggal: "2026-12-17" }, sales: { userId: "s2" }, updatedAt: new Date() },
  ],
  eproc_quotations: [{ number: "1", requestId: "R1", perusahaan: "mabel", issuedAt: new Date() }],
  eproc_requests: [{ requestId: "R1", createdBy: { userId: "admin" }, assignedTo: { userId: "s1" } }],
  teams: [{ leaderId: "lead", memberIds: ["s1"] }],
});
let session = { userId: "s1", role: "SALES", fullName: "Sari" };
const storage = {
  put: jest.fn(async () => undefined),
  delete: jest.fn(async () => undefined),
  getSignedUrl: async (key: string) => ({ url: `https://s3.test/${key}` }),
};

jest.mock("@/lib/storage", () => ({ getStorage: () => storage }));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, roles: readonly string[]) =>
    roles.includes(session.role) ? { ok: true, session } : { ok: false, status: 403, error: "FORBIDDEN" },
}));

import { GET } from "@/app/api/qms/kontrak/route";
import { POST } from "@/app/api/qms/kontrak/[id]/dokumentasi/route";
import { DELETE, GET as OPEN } from "@/app/api/qms/kontrak/[id]/dokumentasi/[docId]/route";

const as = (userId: string, role = "SALES") => (session = { userId, role, fullName: userId });
const codes = async () => (await (await GET(new Request("http://x"))).json()).data.map((r: { code: string }) => r.code);
const upload = (id: string, name: string, content: string) => {
  const form = new FormData();
  form.append("file", new File([content], name));
  return POST(new Request("http://x", { method: "POST", body: form }), { params: Promise.resolve({ id }) });
};
const at = (id: string, docId: string) => ({ params: Promise.resolve({ id, docId }) });

it("sales hanya melihat miliknya, leader melihat timnya", async () => {
  as("s1");
  expect(await codes()).toEqual(["K-A"]);
  as("s2");
  expect(await codes()).toEqual(["K-B"]);
  expect((await (await GET(new Request("http://x"))).json()).data[0].kontraks).toEqual([{ nomor: "N-1", tanggal: "2026-12-17" }]);
  as("admin");
  expect(await codes()).toEqual([]);
  as("lead", "LEADER_SALES");
  expect(await codes()).toEqual(["K-A"]);
});

it("role lain ditolak", async () => {
  as("x", "SUPERADMIN");
  expect((await GET(new Request("http://x"))).status).toBe(403);
});

it("unggah, buka, dan hapus hanya untuk kontrak sendiri", async () => {
  as("s1");
  expect((await upload(B, "a.pdf", "%PDF-1")).status).toBe(404);
  expect((await upload(A, "a.pdf", "bukan pdf")).status).toBe(400);
  expect((await upload(A, "besar.pdf", "%PDF" + "x".repeat(2 * 1024 * 1024))).status).toBe(413);
  const res = await upload(A, "a.pdf", "%PDF-1");
  expect(res.status).toBe(201);
  const { docId } = (await res.json()).data;

  as("s2");
  expect((await OPEN(new Request("http://x"), at(A, docId))).status).toBe(404);
  expect((await DELETE(new Request("http://x"), at(A, docId))).status).toBe(404);

  as("s1");
  const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response("%PDF-1"));
  const opened = await OPEN(new Request("http://x/f?download=1"), at(A, docId));
  expect(opened.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''a.pdf");
  expect(String(fetchSpy.mock.calls[0][0])).toContain("kontrak-dokumentasi/");
  expect((await DELETE(new Request("http://x"), at(A, docId))).status).toBe(200);
  expect(fake.data.procurements[0].projectDocumentations).toEqual([]);
  expect(storage.delete).toHaveBeenCalled();
});
